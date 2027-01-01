import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,copyFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeServer} from '../src/server.mjs';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {clientWorkspace,scopedRecords} from '../src/client-scope.mjs';
import {tick} from '../src/runtime.mjs';
const NOW='2027-01-01T08:00:00.000Z';
async function pair(t,scenarioMode=true){
 const dir=await mkdtemp(join(tmpdir(),'rcm-client-'));
 const apps=[];
 t.after(async()=>{for(const a of apps)await new Promise(ok=>a.server.close(ok));await rm(dir,{recursive:true,force:true});});
 for(const profile of ['practice-a','practice-b']){
  const workspace=clientWorkspace(profile),store=new RuntimeStore(join(dir,profile+'.json'),{workspace}),portalStore=new RuntimeStore(store.path+'.portal.json',{workspace});
  const server=makeServer({store,portalStore,scenarioMode,enableScheduler:!scenarioMode,now:()=>NOW});
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  const origin='http://127.0.0.1:'+server.address().port;
  const get=path=>fetch(origin+path);
  const post=(kind,body={})=>fetch(origin+'/runtime/api/'+kind,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  apps.push({server,store,portalStore,workspace,get,post});
 }
 return apps;
}
async function result(response){const r=await response;const d=await r.json();assert.equal(r.status,200,JSON.stringify(d));return d;}
function noForeign(value,foreign){
 const s=JSON.stringify(value);
 assert.ok(!s.includes(foreign),s.slice(0,1000));
 for(const id of [0,1,2,3].flatMap(stage=>scopedRecords(stage,foreign).map(r=>r.id)))assert.ok(!s.includes(id),'Foreign record: '+id);
}
test('dedicated portals expose only own records and reject foreign paths and workspace parameters',async t=>{
 const [a,b]=await pair(t);
 for(const [own,other] of [[a,b],[b,a]]){
  const list=await result(own.get('/portal/api/worklist'));
  assert.deepEqual(list.ids,scopedRecords(0,own.workspace).map(r=>r.id));
  for(const id of scopedRecords(0,other.workspace).map(r=>r.id)){
   assert.equal((await own.get('/portal/api/records/'+id)).status,404);
   assert.equal((await own.get('/portal/record/'+id)).status,404);
  }
  noForeign(await (await own.get('/portal')).text(),other.workspace);
  assert.equal((await own.get('/runtime/api/report?workspace='+encodeURIComponent(other.workspace))).status,403);
  assert.equal((await own.post('workload',{workspace:other.workspace})).status,403);
  assert.equal((await own.get('/runtime/api/lab')).status,404);
  assert.equal((await own.get('/src/fixtures.mjs')).status,404);
  assert.ok(!(await (await own.get('/')).text()).includes(other.workspace));
 }
});
test('independent managed shifts, experience, reports, decisions and scenario stages',async t=>{
 const [a,b]=await pair(t);
 const before=await result(b.get('/runtime/api/status'));assert.equal(before.queue.length,0);
 const da=await result(a.post('workload',{strategy:'portfolio',limit:3}));
 assert.equal(da.kind,'workload_completed');assert.equal(da.prevention.status,'available');assert.equal(da.operations.status,'available');assert.equal(da.workflowCycle.status,'available');
 noForeign(da,b.workspace);
 assert.equal((await result(b.get('/runtime/api/status'))).queue.length,0);
 const db=await result(b.post('workload',{strategy:'portfolio',limit:3}));assert.equal(db.kind,'workload_completed');noForeign(db,a.workspace);
 for(const [x,y] of [[a,b],[b,a]]){
  const state=await x.store.read();assert.equal(state.clientScope,x.workspace);assert.equal(state.lastSourceObservation.workspace,x.workspace);
  noForeign(state,y.workspace);
  const report=await result(x.get('/runtime/api/report?date=2027-01-01'));assert.equal(report.workspace,x.workspace);assert.equal(report.activity.completedScans,1);noForeign(report,y.workspace);
 }
 const task=da.queue.find(x=>x.id==='TASK-SIM-101');assert.ok(task.reviewToken);
 const denied=await b.post('review',{id:task.id,reviewToken:task.reviewToken,decision:'approve',note:'Synthetic cross-client attempt'});assert.notEqual(denied.status,200);
 const lane=da.workflowCycle.rows.find(x=>x.actions.includes('approve_marker'));assert.ok(lane);
 const done=await result(a.post('workflow-decision',{id:lane.taskId,token:lane.token,decision:'approve_marker',note:'Synthetic client A marker'}));
 assert.equal(done.kind,'execution_verified');const receipt=done.executions[0];assert.ok(receipt);
 assert.equal((await b.get('/portal/api/receipts/'+receipt.operationId)).status,404);
 assert.equal((await b.portalStore.read()).portalReceipts,undefined);
 await result(a.post('scenario-advance',{stage:0}));
 assert.equal((await result(b.get('/runtime/api/status'))).scenario.stage,0);
 const next=await result(a.post('scan'));assert.equal(next.prevention.status,'available');assert.equal(next.prevention.baselineRevision,'demo-stage-0');noForeign(next,b.workspace);
});
test('cross-client schedules and persisted snapshot copies fail closed',async t=>{
 const [a,b]=await pair(t,false);
 assert.equal((await a.post('schedule',{minutes:15,mode:'workload',workspace:b.workspace})).status,403);
 const scheduled=await result(a.post('schedule',{minutes:15,mode:'workload'}));assert.equal(scheduled.schedule.workspace,a.workspace);
 assert.equal((await b.store.read()).schedule.intervalMs,null);
 await result(a.post('pause'));await result(a.post('scan'));
 await copyFile(a.store.path,b.store.path);
 await assert.rejects(b.store.read(),/binding mismatch/);
 assert.equal((await b.get('/runtime/api/status')).status,500);
 assert.throws(()=>makeServer({store:a.store,portalStore:b.portalStore}),/agree/);
 assert.throws(()=>makeServer({store:a.store,portalStore:a.store}),/separate/);
});
test('foreign or incomplete source list and foreign record never persist in checkpoints',async t=>{
 const [a,b]=await pair(t);
 const ids=scopedRecords(0,a.workspace).map(r=>r.id),foreign=scopedRecords(0,b.workspace)[0];
 const badList={readRevision:async()=>'demo-stage-0',listIds:async()=>[...ids,foreign.id],readRecord:async()=>{throw Error('must not read')}};
 const badRecord={readRevision:async()=>'demo-stage-0',listIds:async()=>ids,readRecord:async id=>({...foreign,id})};
 const relabelled={...badRecord,readRecord:async id=>({...foreign,id,workspace:a.workspace})};
 for(const adapter of [badList,badRecord,relabelled]){
  const r=await tick({store:a.store,adapter,now:NOW,force:true,maxAttempts:4});assert.equal(r.kind,'retry_wait');
  const state=await a.store.read();assert.equal(state.work.tasks.length,0);assert.equal(state.active.records.length,0);noForeign(state,b.workspace);
 }
 const state=await a.store.read();state.work.tasks=[{id:'TASK-'+foreign.id,workspace:b.workspace,synthetic:true}];
 await assert.rejects(a.store.write(state),/foreign/i);
 const saved=JSON.parse(await readFile(a.store.path,'utf8'));noForeign(saved,b.workspace);
});
