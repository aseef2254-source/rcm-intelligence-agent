// Release acceptance: actual loopback HTTP, isolated temporary files,
// zero paid requests, no production data. Nonzero exit on any failed check.
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeServer} from '../src/server.mjs';
import {RuntimeStore} from '../src/runtime-store.mjs';
const dir=await mkdtemp(join(tmpdir(),'rcm-acceptance-'));
const store=new RuntimeStore(join(dir,'scenario.json'));
const servers=[];
let checks=0;
function check(label,fn){fn();checks++;console.log('PASS '+label);}
async function start(){
 const server=makeServer({store,scenarioMode:true});servers.push(server);
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 const origin='http://127.0.0.1:'+server.address().port;
 const call=async(path,payload)=>{
  const r=await fetch(origin+'/runtime/api/'+path,payload===undefined?{}:{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(!r.ok)throw Error('Acceptance request failed: '+path+' ('+r.status+')');return r.json();
 };
 return {server,origin,call,close:()=>new Promise(ok=>server.close(ok))};
}
try{
 let app=await start();
 let state=await app.call('status');
 check('isolated empty runtime and scenario stage 1',()=>{assert.equal(state.queue.length,0);assert.equal(state.scenario.stage,0);assert.equal(state.scenario.stale,true)});
 state=await app.call('scan',{});
 check('discover nine tasks with two urgent priorities',()=>{assert.equal(state.stats.open,9);assert.equal(state.stats.critical,2);assert.equal(state.stats.pending,8);assert.equal(state.scenario.stale,false)});
 const task=state.queue.find(t=>t.id==='TASK-SIM-101');
 state=await app.call('execute',{id:task.id,note:'Fictional acceptance marker',reviewToken:task.reviewToken});
 check('approved marker independently verified',()=>{assert.equal(state.kind,'execution_verified');assert.equal(state.executions[0].status,'verified');assert.equal(state.stats.pending,7)});
 const receipt=await (await fetch(app.origin+'/portal/api/receipts/'+state.executions[0].operationId)).json();
 check('portal receipt matches current marker without modifying billing record',()=>{assert.equal(receipt.recordId,'SIM-101');assert.equal(receipt.result,'marker_recorded')});
 const original=await (await fetch(app.origin+'/portal/api/records/SIM-101')).json();
 check('source balance and claim status remain unchanged',()=>{assert.equal(original.balance,1800);assert.equal(original.status,'unsubmitted')});
 const lab=await app.call('lab');
 check('practice lab covers six workflows and 24 cases',()=>{assert.equal(lab.cases.length,24);assert.equal(new Set(lab.cases.map(c=>c.input.workflow)).size,6);assert.ok(lab.cases.every(c=>c.assessment.execution==='disabled'))});
 for(let stage=0;stage<3;stage++){
  state=await app.call('scenario-advance',{stage});
  check('stage '+(stage+2)+' requires fresh scan',()=>assert.equal(state.scenario.stale,true));
  state=await app.call('scan',{});
  check('stage '+(stage+2)+' refreshed with current evidence',()=>{assert.equal(state.scenario.stale,false);assert.equal(state.scenario.stage,stage+1)});
 }
 check('new urgent claim prioritized on final workday',()=>assert.equal(state.queue.find(t=>t.id==='TASK-SIM-115').priority,'P0'));
 const report=await app.call('report?date=2027-01-08');
 check('date-scoped report contains current backlog',()=>{assert.equal(report.date,'2027-01-08');assert.equal(report.currentBacklog.open,state.stats.open)});
 await app.close();app=await start();state=await app.call('status');
 check('restart preserves final stage and verified receipt',()=>{assert.equal(state.scenario.stage,3);assert.equal(state.executions[0].status,'verified');assert.equal(state.scenario.stale,false)});
 console.log('Release acceptance: '+checks+' checks passed. All records fictional; no model/API calls.');
}finally{
 await Promise.all(servers.filter(s=>s.listening).map(s=>new Promise(ok=>s.close(ok))));await rm(dir,{recursive:true,force:true});
}
