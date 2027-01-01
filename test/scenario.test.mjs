import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {makeServer} from '../src/server.mjs';
import {HttpPortalAdapter} from '../src/portal-adapter.mjs';
import {recordsForStage,stageInfo} from '../src/scenario.mjs';
import {discover} from '../src/discovery.mjs';
import {tick} from '../src/runtime.mjs';
const NOW='2027-01-01T08:00:00.000Z';
async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'rcm-scenario-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'state.json')),portalStore=new RuntimeStore(join(dir,'portal.json'));
 const start=async()=>{const server=makeServer({store,portalStore,scenarioMode:true});await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 const origin='http://127.0.0.1:'+server.address().port;
 const close=()=>new Promise(ok=>server.close(ok));t.after(()=>{if(server.listening)return close()});
 const get=async path=>fetch(origin+'/runtime/api/'+path);
 const post=async(path,body={})=>fetch(origin+'/runtime/api/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 return {get,post,close,adapter:new HttpPortalAdapter(origin)};};
 return {store,portalStore,start};
}
test('four scripted snapshots are valid, immutable from caller changes, workspace scoped',()=>{
 for(let n=0;n<4;n++){assert.ok(discover(recordsForStage(n)).length);assert.equal(stageInfo(n).revision,'demo-stage-'+n);}
 const r=recordsForStage(0);r[0].balance=0;assert.equal(recordsForStage(0)[0].balance,1800);assert.throws(()=>recordsForStage(4));
});
test('replay advances only after scan, detects stale work, preserves reviews and opens changed tasks across restart',async t=>{
 const {store,portalStore,start}=await setup(t);let app=await start();
 assert.equal((await app.post('scenario-advance',{stage:0})).status,409);
 let d=await (await app.post('scan')).json();assert.equal(d.scenario.stale,false);assert.equal(d.scenario.date,'2027-01-01');
 const task=d.queue.find(t=>t.id==='TASK-SIM-101'),changed=d.queue.find(t=>t.id==='TASK-SIM-106');
 assert.equal((await app.post('review',{id:task.id,reviewToken:task.reviewToken,note:'Demo reviewed',decision:'approve'})).status,200);
 await app.post('review',{id:changed.id,reviewToken:changed.reviewToken,note:'Demo returned',decision:'return'});
 d=await (await app.post('scenario-advance',{stage:0})).json();assert.equal(d.scenario.stale,true);assert.equal(d.scenario.date,'2027-01-02');
 assert.equal((await app.post('scenario-advance',{stage:1})).status,409);
 assert.equal((await app.post('review',{id:changed.id,reviewToken:changed.reviewToken,note:'Old review',decision:'approve'})).status,409);
 await app.close();app=await start();
 assert.equal((await (await app.get('status')).json()).scenario.stage,1);
 d=await (await app.post('scan')).json();assert.equal(d.scenario.stale,false);assert.ok(!d.queue.some(t=>t.id===task.id));assert.equal(d.queue.find(t=>t.id===changed.id).status,'proposed');assert.equal(d.queue.find(t=>t.id==='TASK-SIM-110').blocked,false);
 const afterFirst=d.audit.length;d=await (await app.post('scan')).json();assert.equal(d.audit.length,afterFirst);
 await app.post('scenario-advance',{stage:1});d=await (await app.post('scan')).json();
 assert.equal(d.scenario.date,'2027-01-04');assert.ok(d.queue.some(t=>t.id==='TASK-SIM-114'));assert.ok(!d.queue.some(t=>t.id==='TASK-SIM-109'));
 assert.ok(d.audit.some(e=>e.taskId==='TASK-SIM-109'&&e.event==='source_retired'));
 await app.post('scenario-advance',{stage:2});d=await (await app.post('scan')).json();
 assert.equal(d.scenario.date,'2027-01-08');assert.equal(d.queue.find(t=>t.id==='TASK-SIM-115').priority,'P0');assert.equal(d.scenario.canAdvance,false);assert.equal((await app.post('scenario-advance',{stage:3})).status,409);
 assert.equal((await store.read()).lastSourceRevision,'demo-stage-3');assert.equal((await portalStore.read()).scenarioStage,3);
});
test('revision change with same IDs discards inconsistent scan; previous complete queue remains intact',async t=>{
 const {store}=await setup(t);const records=recordsForStage(0);let revision='demo-stage-0',reads=0;
 const adapter={readRevision:async()=>revision,listIds:async()=>records.map(r=>r.id),readRecord:async id=>{reads++;if(reads===3)revision='demo-stage-1';return records.find(r=>r.id===id)}};
 let r=await tick({store,adapter,force:true,now:NOW});assert.equal(r.kind,'retry_wait');assert.equal(r.state.work.tasks.length,0);assert.equal(r.state.active.phase,'list');
 r=await tick({store,adapter,force:true,now:NOW});assert.equal(r.kind,'completed');assert.equal(r.state.lastSourceRevision,'demo-stage-1');
});
test('revision changes during checkpoint resume discard saved records before further reads',async t=>{
 const {store}=await setup(t);const records=recordsForStage(0);let revision='demo-stage-0',reads=0;
 const adapter={readRevision:async()=>revision,listIds:async()=>records.map(r=>r.id),readRecord:async id=>{reads++;return records.find(r=>r.id===id)}};
 let r=await tick({store,adapter,force:true,now:NOW,maxReads:3});assert.equal(r.kind,'checkpointed');revision='demo-stage-1';
 r=await tick({store,adapter,force:true,now:NOW});assert.equal(r.kind,'retry_wait');assert.equal(reads,3);assert.equal(r.state.active.records.length,0);
});
test('stage change invalidates old marker preflight and new marker verifies changed source',async t=>{
 const {start}=await setup(t);const app=await start();let d=await (await app.post('scan')).json();const old=d.queue.find(t=>t.id==='TASK-SIM-106');
 await app.post('scenario-advance',{stage:0});
 assert.equal((await app.post('execute',{id:old.id,reviewToken:old.reviewToken,note:'Old evidence'})).status,409);
 d=await (await app.post('scan')).json();const fresh=d.queue.find(t=>t.id===old.id);assert.notEqual(fresh.reviewToken,old.reviewToken);
 assert.equal((await app.post('execute',{id:old.id,reviewToken:old.reviewToken,note:'Old token'})).status,409);
 const result=await (await app.post('execute',{id:fresh.id,reviewToken:fresh.reviewToken,note:'Demo new marker'})).json();assert.equal(result.kind,'execution_verified');assert.equal((await app.adapter.readRecord('SIM-106')).balance,620);
});
