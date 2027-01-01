import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {runDailyWork} from '../src/daily-workload.mjs';
import {recordsForStage,revisionFor} from '../src/scenario.mjs';
import {tick,reviewPersisted} from '../src/runtime.mjs';
import {executeApproved} from '../src/execution.mjs';
import {investigatePersisted,investigationToken,rehearsalTransport} from '../src/reasoning-agent.mjs';
import {verifyAdvisory,currentQuality} from '../src/quality-control.mjs';
import {summarize} from '../src/monitor.mjs';
import {dailyReport} from '../src/operations-report.mjs';
const NOW='2027-01-01T08:00:00.000Z';
async function setup(t,id='TASK-SIM-101'){
 const dir=await mkdtemp(join(tmpdir(),'rcm-quality-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'state.json'));let writes=0;
 const adapter={readRevision:async()=>revisionFor(0),listIds:async()=>recordsForStage(0).map(r=>r.id),readRecord:async id=>structuredClone(recordsForStage(0).find(r=>r.id===id)),recordMarker:async()=>{writes++},readReceipt:async()=>null};
 const {state}=await tick({store,adapter,force:true,now:NOW});const task=state.work.tasks.find(t=>id==='group'?t.type==='systemic_issue':t.id===id),token=investigationToken(task,state.work.audit);
 return {store,adapter,id:task.id,task,token,now:NOW,writes:()=>writes};
}
const eventFor=(state,id)=>state.work.audit.findLast(e=>e.taskId===id&&e.event==='advisory_investigation');
async function corrupt(s,mutation){const state=await s.store.read(),event=eventFor(state,s.id);mutation(event.advisory);await s.store.write(state);}
test('independent verifier rejects adversarial trace mutations including missing or duplicate evidence and cross-practice identity',async t=>{
 const s=await setup(t,'group'),r=await investigatePersisted(s),advisory=eventFor(r.state,s.id).advisory;
 const check=a=>verifyAdvisory({task:s.task,advisory:a,revision:revisionFor(0),token:s.token,mode:'rehearsal',at:NOW});
 assert.equal(check(advisory).status,'passed');
 for(const inject of [a=>a.evidenceIds.pop(),a=>a.evidenceIds[0]=a.evidenceIds[1],a=>a.steps[0].recordId='SIM-112',a=>a.workspace='Demo Practice B',a=>a.revision='demo-stage-1',a=>a.token++,a=>a.evidenceHash='0'.repeat(64),a=>a.requiresReview=false,a=>a.execution='enabled',a=>a.action='submit_claim',a=>a.calls++,a=>a.steps.at(-1).action='none',a=>a.priority='P3',a=>a.unexpected='untrusted']){
  const clone=structuredClone(advisory);inject(clone);assert.equal(check(clone).status,'hold',JSON.stringify(clone));
 }
});
test('malformed saved trace is hidden, approvals and marker stopped; offline workload repairs it under budget',async t=>{
 const s=await setup(t);await investigatePersisted(s);await corrupt(s,a=>a.steps[0].recordId='SIM-112');
 let state=await s.store.read();assert.equal(currentQuality(state,s.task).status,'hold');
 let view=summarize(state,NOW);const task=view.queue.find(t=>t.id===s.id);assert.equal(task.advisory,null);assert.equal(task.canExecute,false);assert.equal(view.stats.qualityHolds,1);
 await assert.rejects(reviewPersisted(s.store,s.id,'Demo supervisor','approve','Test',NOW,s.token),/Quality hold/);
 await assert.rejects(executeApproved({...s,note:'Test'}),/Quality hold/);assert.equal(s.writes(),0);
 const run=await runDailyWork({...s,limit:12});const row=run.report.rows.find(r=>r.taskId===s.id);
 assert.equal(row.repaired,true);assert.equal(row.quality,'passed');assert.equal(currentQuality(run.state,s.task).status,'passed');
 assert.equal(dailyReport(run.state,NOW.slice(0,10),NOW).activity.qualityRepairs,1);assert.equal(s.writes(),0);
 const repeated=await runDailyWork(s);assert.equal(repeated.report.counts.reused,9);
});
test('semantic conflict between recommendation and incomplete evidence causes durable hold, no automatic paid retry',async t=>{
 const s=await setup(t);let calls=0;
 const transport=async req=>{calls++;const step=await rehearsalTransport(req);return step.decision==='recommend'?{...step,uncertainty:'source_incomplete'}:step;};
 const r=await investigatePersisted({...s,mode:'model',transport});assert.equal(r.kind,'advisory_quality_hold');assert.equal(calls,2);
 assert.equal(currentQuality(r.state,s.task).status,'hold');assert.equal(eventFor(r.state,s.id),undefined);
 const run=await runDailyWork(s);assert.equal(calls,2);assert.equal(run.report.rows.find(r=>r.taskId===s.id).quality,'hold');
 await assert.rejects(reviewPersisted(s.store,s.id,'Demo supervisor','approve','Test',NOW,s.token),/Quality hold/);
 const fixed=await investigatePersisted({...s,mode:'model',transport:async req=>{calls++;return rehearsalTransport(req)}});
 assert.equal(fixed.kind,'advisory_repaired');assert.equal(currentQuality(fixed.state,s.task).status,'passed');assert.equal(s.writes(),0);
});
test('manual cache reopen detects same-revision source change without further model calls',async t=>{
 const s=await setup(t);let calls=0;const transport=async req=>{calls++;return rehearsalTransport(req)};
 const r=await investigatePersisted({...s,mode:'model',transport});assert.equal(r.kind,'advisory_investigation');
 const original=s.adapter.readRecord;s.adapter.readRecord=async id=>({...await original(id),balance:99999});
 const again=await investigatePersisted({...s,mode:'model',transport});assert.equal(again.kind,'advisory_quality_hold');assert.equal(calls,2);
 assert.equal(currentQuality(again.state,s.task).status,'hold');
 await reviewPersisted(s.store,s.id,'Demo supervisor','return','Wait for current source',NOW,s.token);
 assert.equal((await s.store.read()).work.tasks.find(t=>t.id===s.id).status,'awaiting_followup');
});
test('legacy trace without evidence binding is repaired with no paid model calls',async t=>{
 const s=await setup(t);await investigatePersisted(s);await corrupt(s,a=>delete a.evidenceHash);
 const r=await investigatePersisted(s);assert.equal(r.kind,'advisory_repaired');assert.equal(currentQuality(r.state,s.task).status,'passed');
});
