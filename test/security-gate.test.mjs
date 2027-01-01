import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SecurityGate} from '../src/security-gate.mjs';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {makeServer} from '../src/server.mjs';
import {HttpPortalAdapter} from '../src/portal-adapter.mjs';
const keys={supervisor:'1'.repeat(64),operator:'2'.repeat(64),viewer:'3'.repeat(64)};
const NOW='2027-01-01T08:00:00.000Z';
async function setup(t,options={}){
 const dir=await mkdtemp(join(tmpdir(),'rcm-secure-')),workspace='Demo Practice A';
 const store=new RuntimeStore(join(dir,'state.json'),{workspace});
 let time=1000000;
 const open=()=>SecurityGate.open({path:join(dir,'security.json'),workspace,keys,clock:()=>time,idleMs:1000,maxMs:5000});
 const gate=await open(),server=makeServer({store,security:gate,now:()=>NOW,...options});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(async()=>{await new Promise(ok=>server.close(ok));await rm(dir,{recursive:true,force:true});});
 const origin='http://127.0.0.1:'+server.address().port;
 const get=(p,c='',h={})=>fetch(origin+p,{headers:{Cookie:c,...h},redirect:'manual'});
 const post=(p,data={},c='',h={})=>fetch(origin+p,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:c,...h},body:JSON.stringify(data),redirect:'manual'});
 const login=async role=>{const r=await post('/security/login',{role,key:keys[role]});assert.equal(r.status,200,await r.clone().text());const cookie=r.headers.get('set-cookie');assert.match(cookie,/HttpOnly; SameSite=Strict/);return cookie.split(';')[0];};
 return {gate,store,get,post,login,open,origin,advance:n=>time+=n};
}
async function ok(p){const r=await p,d=await r.json();assert.equal(r.status,200,JSON.stringify(d));return d;}
test('secure access is required, roles enforced and only internal transport can write markers',async t=>{
 const s=await setup(t);
 assert.equal((await s.get('/')).status,303);
 for(const p of ['/runtime/api/status','/portal','/portal/api/worklist','/security/audit','/app.mjs'])assert.equal((await s.get(p)).status,401);
 const v=await s.login('viewer'),o=await s.login('operator'),a=await s.login('supervisor');
 assert.equal((await s.post('/runtime/api/scan',{},a)).status,423);
 assert.equal((await s.post('/security/resume',{},o)).status,403);
 await ok(s.post('/security/resume',{},a));
 assert.equal((await s.post('/runtime/api/scan',{},v)).status,403);
 assert.equal((await s.get('/security/audit',v)).status,403);
 const scan=await ok(s.post('/runtime/api/workload',{strategy:'portfolio'},o));assert.equal(scan.kind,'workload_completed');
 const task=scan.workflowCycle.rows.find(r=>r.actions.includes('approve_marker'));assert.ok(task);
 const data={id:task.taskId,token:task.token,decision:'approve_marker',note:'Fictional supervisor approval'};
 assert.equal((await s.post('/runtime/api/workflow-decision',data,o)).status,403);
 assert.equal((await s.post('/runtime/api/workflow-decision',data,a,{Origin:'https://example.com'})).status,403);
 assert.equal((await s.post('/portal/api/markers',{},a)).status,403);
 const result=await ok(s.post('/runtime/api/workflow-decision',data,a));assert.equal(result.kind,'execution_verified');
 assert.equal((await s.get('/runtime/api/status','',{'X-RCM-Agent':s.gate.internalToken})).status,401);
 assert.equal((await s.get('/portal/api/worklist','',{'X-RCM-Agent':s.gate.internalToken})).status,200);
 const audit=await ok(s.get('/security/audit',a));assert.ok(audit.events.some(e=>e.actor==='pilot-supervisor'&&e.action==='runtime-workflow-decision'));assert.ok(audit.events.some(e=>e.action==='portal-marker'));
 const raw=await readFile(s.gate.path,'utf8');for(const key of Object.values(keys))assert.ok(!raw.includes(key));assert.ok(!raw.includes(s.gate.internalToken));assert.ok(!raw.includes(data.note));
});
test('stop is persistent, resume requires supervisor and disables prior schedule; stale sessions expire',async t=>{
 const s=await setup(t,{enableScheduler:true});
 const a=await s.login('supervisor'),o=await s.login('operator');
 await ok(s.post('/security/resume',{},a));await ok(s.post('/runtime/api/schedule',{minutes:15},a));
 await ok(s.post('/security/stop',{},o));assert.equal((await s.post('/runtime/api/scan',{},a)).status,423);
 assert.equal((await s.post('/portal/api/markers',{},'',{'X-RCM-Agent':s.gate.internalToken})).status,423);
 assert.equal(JSON.parse(await readFile(s.gate.path,'utf8')).stopped,true);await assert.rejects(s.open(),/locked/);
 await ok(s.post('/security/resume',{},a));assert.equal((await s.store.read()).schedule.intervalMs,null);
 s.advance(900);assert.equal((await s.get('/runtime/api/status',a)).status,200);
 s.advance(101);assert.equal((await s.get('/runtime/api/status',a)).status,401);
 const fresh=await s.login('supervisor');await ok(s.post('/security/logout',{},fresh));assert.equal((await s.get('/runtime/api/status',fresh)).status,401);
});
test('login restrictions, global rate limit, fail-closed malformed keys and security ledger binding',async t=>{
 const s=await setup(t);
 assert.equal((await s.post('/security/login',{role:'supervisor',key:keys.supervisor},'',{Origin:'https://evil.invalid'})).status,403);
 for(let i=0;i<8;i++)assert.equal((await s.post('/security/login',{role:'supervisor',key:'0'.repeat(64)})).status,401);
 assert.equal((await s.post('/security/login',{role:'supervisor',key:keys.supervisor})).status,429);
 assert.throws(()=>new SecurityGate({path:s.gate.path,workspace:'Demo Practice A',keys:{...keys,viewer:keys.operator}}),/distinct/);
 s.gate.close();await assert.rejects(SecurityGate.open({path:s.gate.path,workspace:'Demo Practice B',keys}),/Invalid/);const restarted=await s.open();assert.equal(restarted.stopped,true);restarted.close();
});
test('stop during scan prevents publication of completed work and invalidates old run epoch',async t=>{
 let release,entered,gate;
 const waiting=new Promise(ok=>release=ok),seen=new Promise(ok=>entered=ok);
 const s=await setup(t,{adapterFor:origin=>{const real=new HttpPortalAdapter(origin,fetch,gate.internalToken);return {readRevision:()=>real.readRevision(),listIds:()=>real.listIds(),readRecord:async id=>{entered();await waiting;return real.readRecord(id);}};}});gate=s.gate;
 const a=await s.login('supervisor'),o=await s.login('operator');await ok(s.post('/security/resume',{},a));
 const run=s.post('/runtime/api/scan',{},o);await seen;await ok(s.post('/security/stop',{},a));release();
 const result=await ok(run);assert.equal(result.kind,'retry_wait');assert.equal((await s.store.read()).work.tasks.length,0);
});
