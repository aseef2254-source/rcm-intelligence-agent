import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore,emptyRuntime} from '../src/runtime-store.mjs';
import {makeServer} from '../src/server.mjs';
import {summarize} from '../src/monitor.mjs';
import {PORTAL_RECORDS} from '../src/portal-data.mjs';
import {reconcileWork} from '../src/runtime.mjs';

const NOW='2027-01-01T08:00:00.000Z';
async function local(t,opts={}){
 const dir=await mkdtemp(join(tmpdir(),'rcm-api-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'db.json'));
 const start=async(extra={})=>{
  const server=makeServer({store,now:()=>NOW,...opts,...extra});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const origin='http://127.0.0.1:'+server.address().port;
  const close=()=>new Promise(resolve=>server.close(resolve));t.after(()=>{if(server.listening)return close()});
  const get=async path=>fetch(origin+'/runtime/api/'+path);
  const post=async(path,data={},headers={})=>fetch(origin+'/runtime/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...headers},body:JSON.stringify(data)});
  return{server,origin,close,get,post};
 };
 return{store,start};
}
test('management API scan, review, repeat scan and restart share the durable queue',async t=>{
 const {start}=await local(t);let app=await start();
 let r=await app.post('scan');assert.equal(r.status,200);let data=await r.json();
 assert.equal(data.stats.open,9);assert.equal(data.stats.pending,8);assert.equal(data.alerts.filter(a=>a.severity==='critical').length,2);
 const task=data.queue.find(x=>x.id==='TASK-SIM-101');assert.ok(task.reviewToken>0);
 r=await app.post('review',{id:task.id,decision:'approve',note:'Reviewed fictional source.',reviewToken:task.reviewToken});
 assert.equal(r.status,200);data=await r.json();assert.equal(data.stats.open,8);
 await app.post('scan');await app.close();app=await start();data=await (await app.get('status')).json();
 assert.equal(data.stats.open,8);assert.equal(data.stats.pending,7);assert.equal(data.audit.filter(a=>a.event==='proposal_created').length,8);assert.equal(data.runs.length,2);
});
test('stale review token, missing rationale, extra action fields and cross-origin writes are rejected',async t=>{
 const {start}=await local(t);const app=await start();
 const d=await (await app.post('scan')).json();const task=d.queue.find(t=>t.id==='TASK-SIM-101');
 assert.equal((await app.post('review',{id:task.id,decision:'approve',note:'Demo only.',reviewToken:task.reviewToken+1})).status,409);
 assert.equal((await app.post('review',{id:task.id,decision:'approve',note:'',reviewToken:task.reviewToken})).status,400);
 assert.equal((await app.post('scan',{url:'https://example.com'})).status,400);
 assert.equal((await app.post('scan',{}, {Origin:'https://example.com'})).status,403);
 assert.equal((await app.post('scan',{}, {'Content-Type':'text/plain'})).status,415);
 assert.equal((await app.get('scan')).status,405);
 const {request}=await import('node:http');
 const status=await new Promise((resolve,reject)=>{const req=request(app.origin+'/runtime/api/status',{headers:{Host:'example.com'}},res=>{res.resume();resolve(res.statusCode)});req.on('error',reject);req.end()});
 assert.equal(status,403);
});
test('return-to-review escalation remains when source evidence has not changed',async t=>{
 const {start}=await local(t);const app=await start();
 let d=await (await app.post('scan')).json();const task=d.queue.find(t=>t.id==='TASK-SIM-101');
 const r=await app.post('review',{id:task.id,decision:'return',note:'Await fictional evidence.',reviewToken:task.reviewToken});assert.equal(r.status,200);
 d=await (await app.post('scan')).json();
 assert.ok(d.alerts.some(a=>a.taskId===task.id&&a.title==='Waiting for new evidence'));
 assert.equal(d.queue.find(t=>t.id===task.id).status,'awaiting_followup');
});
test('monitor reports overdue schedule, retry states, high-risk blocked dependencies',()=>{
 const state=emptyRuntime();state.work=reconcileWork(state.work,PORTAL_RECORDS,NOW.slice(0,10),NOW);
 state.schedule={intervalMs:300000,nextRunAt:'2027-01-01T07:45:00.000Z'};
 let summary=summarize(state,NOW);
 assert.ok(summary.alerts.some(a=>a.id==='schedule:late'));assert.ok(summary.alerts.some(a=>a.id==='dependency:TASK-SIM-110'));
 state.active={id:'x',status:'failed',records:[],ids:[],attempts:3};
 summary=summarize(state,NOW);assert.ok(summary.alerts.some(a=>a.id==='run:failed'));
 state.active.status='retry_wait';assert.ok(summarize(state,NOW).alerts.some(a=>a.id==='run:retry'));
});
test('schedule is explicitly enabled, timer executes once, pause clears next scan', {timeout:10000}, async t=>{
 const {start}=await local(t,{enableScheduler:true});const app=await start();
 assert.equal((await app.post('schedule',{minutes:0})).status,400);
 assert.equal((await app.post('schedule',{minutes:15})).status,200);
 let d;
 for(let i=0;i<12;i++){await new Promise(resolve=>setTimeout(resolve,250));d=await (await app.get('status')).json();if(d.runs.length)break;}
 assert.equal(d.runs.length,1);assert.equal(d.stats.pending,8);
 assert.equal((await app.post('pause')).status,200);
 d=await (await app.get('status')).json();assert.equal(d.schedule.intervalMs,null);assert.equal(d.schedule.nextRunAt,null);
});
test('timer cannot be configured through a server with no scheduler', async t=>{
 const {start}=await local(t);const app=await start();assert.equal((await app.post('schedule',{minutes:15})).status,409);
});
test('report API exposes date-scoped counts and primary-source directory, rejects unexpected scope',async t=>{
 const {start}=await local(t);const app=await start();
 const data=await (await app.post('scan')).json();assert.ok(data.queue.every(t=>t.brief.policy.status==='unverified'));
 const report=await (await app.get('report?date=2027-01-01')).json();
 assert.equal(report.activity.completedScans,1);assert.equal(report.activity.proposalsCreated,8);assert.equal(report.currentBacklog.open,9);
 assert.equal((await app.get('report?date=2027-02-30')).status,400);
 assert.equal((await app.get('report?date=2027-01-01&workspace=Other')).status,400);
 assert.equal((await app.get('report?date=2027-01-01&unknown=x')).status,400);
 const sources=await (await app.get('sources')).json();assert.equal(sources.sources.length,5);
});
test('follow-up API persists reschedule with rationale, rejects stale token and invalid date',async t=>{
 const {start}=await local(t);let app=await start();
 let data=await (await app.post('scan')).json();const task=data.queue.find(t=>t.blocked);
 const token=task.memory.followup.token;
 assert.equal((await app.post('followup',{id:task.id,due:'2027-02-30',note:'Demo reason',token})).status,400);
 assert.equal((await app.post('followup',{id:task.id,due:'2027-01-04',note:'',token})).status,400);
 assert.equal((await app.post('followup',{id:task.id,due:'2027-01-04',note:'Sample',token,sendMessage:true})).status,400);
 assert.equal((await app.post('followup',{id:task.id,due:'2027-01-04',note:'Demo reason',token})).status,200);
 assert.equal((await app.post('followup',{id:task.id,due:'2027-01-05',note:'Old token',token})).status,409);
 await app.close();app=await start();
 data=await (await app.get('status')).json();const f=data.queue.find(t=>t.id===task.id).memory.followup;
 assert.equal(f.due,'2027-01-04');assert.equal(f.deferrals,1);
 const report=await (await app.get('report?date=2027-01-01')).json();
 assert.equal(report.activity.followupsScheduled,1);assert.equal(report.activity.followupsRescheduled,1);
});
test('practice lab is read-only and does not add evidence or modify the operational queue',async t=>{
 const {start}=await local(t);const app=await start();
 const before=await (await app.post('scan')).json();const lab=await (await app.get('lab')).json();
 assert.equal(lab.cases.length,24);assert.equal(new Set(lab.cases.map(c=>c.input.workflow)).size,6);
 const after=await (await app.get('status')).json();assert.deepEqual(after.audit,before.audit);assert.equal(after.queue.filter(x=>x.practiceExample).length,6);
 assert.equal((await app.post('lab',{})).status,404);
});
