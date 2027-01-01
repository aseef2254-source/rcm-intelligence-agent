import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {runDailyWork} from '../src/daily-workload.mjs';
import {recordsForStage,revisionFor,stageInfo} from '../src/scenario.mjs';
import {reviewPersisted,configureSchedule} from '../src/runtime.mjs';
import {makeServer} from '../src/server.mjs';
const NOW='2027-01-01T08:00:00.000Z';
async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'rcm-workload-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'state.json'));let stage=0,reads=0;
 const adapter={readRevision:async()=>revisionFor(stage),listIds:async()=>recordsForStage(stage).map(r=>r.id),readRecord:async id=>{reads++;return structuredClone(recordsForStage(stage).find(r=>r.id===id));},recordMarker:async()=>assert.fail('unexpected write')};
 return {store,adapter,setStage:v=>stage=v,reads:()=>reads};
}
test('automatic workload investigates highest priority first, escalates blocked cases and never approves',async t=>{
 const s=await setup(t),r=await runDailyWork({...s,now:NOW});
 assert.equal(r.kind,'workload_completed');assert.equal(r.report.rows.length,9);assert.equal(r.report.counts.investigated,9);
 assert.deepEqual(r.report.rows.map(x=>x.priority),r.report.rows.map(x=>x.priority).sort());
 assert.ok(r.report.rows.some(x=>x.decision==='escalate'));assert.equal(r.state.work.tasks.filter(x=>x.status==='reviewed').length,0);assert.equal(r.state.executions,undefined);
 assert.equal(r.state.activeWorkload,null);assert.equal(r.state.workloadRuns.length,1);
 const before=s.reads(),again=await runDailyWork({...s,store:new RuntimeStore(s.store.path),now:NOW});assert.equal(again.report.counts.reused,9);assert.equal(again.report.counts.investigated,0);assert.equal(s.reads()-before,recordsForStage(0).length);
 assert.equal(again.state.work.audit.filter(x=>x.event==='advisory_investigation').length,9);
});
test('scope and limit constrain investigation; cached tasks do not consume next shift budget',async t=>{
 const s=await setup(t),workspace='Demo Practice A';
 const first=await runDailyWork({...s,now:NOW,workspace,limit:1});
 assert.equal(first.report.counts.investigated,1);assert.ok(first.report.counts.deferred_limit>0);assert.ok(first.report.rows.every(r=>r.workspace===workspace));
 const next=await runDailyWork({...s,now:NOW,workspace,limit:1});
 assert.equal(next.report.counts.reused,1);assert.equal(next.report.counts.investigated,1);
 await assert.rejects(runDailyWork({...s,now:NOW,workspace:'actual client'}),/scope/);
 await assert.rejects(runDailyWork({...s,now:NOW,limit:13}),/limit/);
});
test('returned work waits for new evidence and revised source does not reuse old advisory',async t=>{
 const s=await setup(t);const r=await runDailyWork({...s,now:NOW});
 const id=r.state.work.tasks.find(x=>x.status==='proposed').id;
 await reviewPersisted(s.store,id,'Demo supervisor','return','Fictional missing evidence',NOW);
 const again=await runDailyWork({...s,now:NOW});assert.equal(again.report.rows.find(x=>x.taskId===id).outcome,'waiting_for_evidence');
 s.setStage(1);const newer=await runDailyWork({...s,now:stageInfo(1).date+'T08:00:00Z'});
 assert.equal(newer.report.revision,revisionFor(1));assert.equal(newer.report.counts.reused,0);assert.ok(newer.report.counts.investigated>0);
});
test('investigation failure halts later work and durable interruption is not called complete',async t=>{
 const s=await setup(t);const original=s.adapter.readRecord;
 s.adapter.readRecord=async id=>{if(s.reads()>=recordsForStage(0).length)throw Error('fictional read error');return original(id)};
 const r=await runDailyWork({...s,now:NOW});assert.equal(r.kind,'workload_partial');assert.equal(r.report.counts.failed,1);assert.equal(r.report.counts.not_processed,8);
 assert.equal(r.state.work.audit.filter(x=>x.event==='advisory_investigation').length,0);
 await s.store.write({...r.state,activeWorkload:{...r.report,status:'running',finishedAt:undefined}});
 s.adapter.readRecord=original;
 const q=await runDailyWork({...s,now:NOW});assert.equal(q.kind,'workload_completed');assert.equal(q.state.workloadRuns.at(-2).status,'interrupted');
});
test('scheduled run is opt-in, runs only when due and stays scoped',async t=>{
 const s=await setup(t);assert.equal((await runDailyWork({...s,now:NOW,force:false})).kind,'not_due');
 const configured=configureSchedule(await s.store.read(),86400000,NOW);configured.schedule={...configured.schedule,mode:'workload',workspace:'Demo Practice B'};await s.store.write(configured);
 const r=await runDailyWork({...s,now:NOW,force:false,workspace:'Demo Practice B'});assert.equal(r.kind,'workload_completed');assert.ok(r.report.rows.every(x=>x.workspace==='Demo Practice B'));
 assert.equal((await runDailyWork({...s,now:NOW,force:false,workspace:'Demo Practice B'})).kind,'not_due');
});
test('HTTP workload ignores configured paid transport and reports activity, blocks invalid scope',async t=>{
 const s=await setup(t);let paid=0;
 const server=makeServer({store:s.store,scenarioMode:true,advisoryMode:'model',advisoryTransport:async()=>{paid++;throw Error('unexpected paid call')}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>server.close(ok)));
 const o='http://127.0.0.1:'+server.address().port,post=(data)=>fetch(o+'/runtime/api/workload',{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body:JSON.stringify(data)});
 assert.equal((await post({workspace:'unknown'})).status,400);assert.equal((await post({mode:'model'})).status,400);
 const r=await (await post({})).json();assert.equal(r.kind,'workload_completed');assert.equal(paid,0);assert.equal(r.workloadRuns.at(-1).counts.investigated,9);
 const report=await (await fetch(o+'/runtime/api/report?date='+stageInfo(0).date)).json();assert.equal(report.activity.advisoryInvestigations,9);assert.equal(report.workloadHandoffs[0].rows.length,9);
 const scoped=await (await fetch(o+'/runtime/api/report?date='+stageInfo(0).date+'&workspace=Demo%20Practice%20A')).json();assert.ok(scoped.workloadHandoffs[0].rows.every(x=>x.workspace==='Demo Practice A'));
});

test('managed shift allocates strictly by priority, preserves handoffs and respects capacity and scope',async t=>{
 const s=await setup(t),r=await runDailyWork({...s,now:NOW,strategy:'portfolio',limit:2});
 assert.equal(r.kind,'workload_completed');const plan=r.report.operationsPlan;
 assert.equal(plan.status,'available');assert.equal(plan.totals.open,9);
 assert.equal(plan.totals.assigned,2);assert.equal(r.report.counts.investigated,2);
 assert.ok(plan.totals.dependency>0);assert.ok(r.report.counts.supervisor_handoff>0);
 assert.ok(plan.totals.deferred>0);assert.equal(r.report.rows.length,9);
 assert.equal(r.state.work.tasks.filter(x=>x.status==='reviewed').length,0);
 assert.equal(r.state.executions,undefined);
 const selected=plan.rows.filter(x=>x.lane==='assigned'),deferred=plan.rows.filter(x=>x.lane==='deferred');
 assert.ok(selected.every(x=>deferred.every(y=>x.priority<=y.priority)));
 const next=await runDailyWork({...s,now:NOW,strategy:'portfolio',limit:1,workspace:'Demo Practice B'});
 assert.ok(next.report.rows.every(x=>x.workspace==='Demo Practice B'));
 assert.ok(next.report.operationsPlan.rows.every(x=>x.workspace==='Demo Practice B'));
 assert.ok(next.report.counts.investigated<=1);
});
test('fair allocation within a tier never jumps a priority tier',async()=>{
 const {fairOrder}=await import('../src/operations-manager.mjs');
 const rows=[['a','A','P0'],['b','A','P0'],['c','B','P0'],['d','B','P1'],['e','A','P1']].map(([taskId,workspace,priority])=>({taskId,workspace,priority}));
 assert.deepEqual(fairOrder(rows).map(r=>r.taskId),['a','c','b','d','e']);
});
test('operations reports stay scoped and unverified evidence fails closed',async t=>{
 const {buildOperationsPlan,scopeOperations}=await import('../src/operations-manager.mjs');
 const {dailyReport}=await import('../src/operations-report.mjs');
 const s=await setup(t),r=await runDailyWork({...s,now:NOW,strategy:'portfolio',limit:1});
 const scoped=dailyReport(r.state,NOW.slice(0,10),NOW,'Demo Practice B');
 assert.ok(scoped.currentOperations.rows.every(x=>x.workspace==='Demo Practice B'));
 assert.ok(scoped.workloadHandoffs[0].operationsPlan.rows.every(x=>x.workspace==='Demo Practice B'));
 assert.equal(scopeOperations(r.report.operationsPlan,'Demo Practice B').totals.open,scoped.currentOperations.totals.open);
 assert.equal(buildOperationsPlan(r.state,NOW.slice(0,10),{sourceStale:true}).status,'unavailable');
 const changed=structuredClone(r.state);changed.work.tasks.pop();
 assert.equal(buildOperationsPlan(changed,NOW.slice(0,10)).status,'unavailable');
});
test('managed schedule respects stored capacity and strategy',async t=>{
 const s=await setup(t);
 const state=configureSchedule(await s.store.read(),60000,NOW);
 state.schedule={...state.schedule,mode:'workload',workspace:'',strategy:'portfolio',limit:1};
 await s.store.write(state);
 const later='2027-01-01T08:02:00Z';
 assert.equal((await runDailyWork({...s,now:later,force:false})).kind,'not_due');
 const r=await runDailyWork({...s,now:later,force:false,strategy:'portfolio',limit:1});
 assert.equal(r.kind,'workload_completed');assert.equal(r.report.counts.investigated,1);
});
