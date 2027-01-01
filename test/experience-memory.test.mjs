import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {recordsForStage,stageInfo,revisionFor} from '../src/scenario.mjs';
import {tick,reviewPersisted} from '../src/runtime.mjs';
import {decisionPlan} from '../src/decision-intelligence.mjs';
import {experienceForTask,recordObservation} from '../src/experience-memory.mjs';
import {investigationToken} from '../src/reasoning-agent.mjs';
import {runDailyWork} from '../src/daily-workload.mjs';
import {dailyReport} from '../src/operations-report.mjs';
import {makeServer} from '../src/server.mjs';
const at=n=>stageInfo(n).date+'T08:00:00.000Z';
async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'rcm-memory-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'state.json'));let stage=0;
 const adapter={readRevision:async()=>revisionFor(stage),listIds:async()=>recordsForStage(stage).map(r=>r.id),readRecord:async id=>structuredClone(recordsForStage(stage).find(r=>r.id===id)),recordMarker:async()=>assert.fail('unexpected write')};
 const scan=async n=>{stage=n;return (await tick({store,adapter,now:at(n),force:true})).state;};
 return {store,adapter,scan};
}
const task=(state,id)=>state.work.tasks.find(t=>id==='group'?t.type==='systemic_issue':t.id==='TASK-'+id);
const plan=(state,id,n)=>decisionPlan(state,task(state,id),stageInfo(n).date);
async function feedback(s,state,id,n,decision,value,preferred=plan(state,id,n).preferred){
 const t=task(state,id);return reviewPersisted(s.store,t.id,'Demo supervisor',decision,'Synthetic rationale, never a policy instruction',at(n),investigationToken(t,state.work.audit),undefined,value,preferred);
}
test('observed revisions are durable, deduplicate repeats, and never fabricate skipped stages or cross-practice history',async t=>{
 const s=await setup(t);let state=await s.scan(0);assert.equal(state.experienceObservations.length,1);
 state=await s.scan(0);assert.equal(state.experienceObservations.length,1);
 state=await s.scan(2);assert.deepEqual(state.experienceObservations.map(o=>o.revision),['demo-stage-0','demo-stage-2']);
 const mem=plan(state,'group',2).experience;assert.equal(mem.priorDistinctRecords,3);assert.deepEqual(mem.priorRecordIds,['SIM-103','SIM-104','SIM-105']);assert.equal(mem.otherRecords,1);
 assert.deepEqual(mem.sourceChanges.map(x=>[x.recordId,x.currentStatus]),[['SIM-103','outstanding']]);assert.match(mem.qualification,/does not prove payment/);
 assert.deepEqual((await new RuntimeStore(s.store.path).read()).experienceObservations,state.experienceObservations);
 state=await s.scan(3);assert.deepEqual(plan(state,'SIM-110',3).experience.priorRevisions,['demo-stage-2'],'only the observed matching stage counts');
 const skipped=await setup(t);await skipped.scan(0);const final=await skipped.scan(3);assert.deepEqual(plan(final,'SIM-110',3).experience.priorRecordIds,[],'unobserved matching stages must not fabricate history');
});
test('unsuitable approach in a similar case changes the later preference conservatively, even for a different record',async t=>{
 const s=await setup(t);await s.scan(0);const first=await s.scan(1);
 assert.equal(plan(first,'SIM-113',1).preferred,'verify_rejection');
 await feedback(s,first,'SIM-113',1,'return','wrong_approach');
 const later=await s.scan(3),p=plan(later,'SIM-110',3);
 assert.equal(p.preferred,'escalate_supervisor');assert.equal(p.status,'escalate');assert.equal(p.execution,'disabled');assert.equal(p.experience.feedback[0].feedback,'wrong_approach');
 assert.equal(p.experience.feedback[0].taskId,'TASK-SIM-113');assert.equal(p.experience.sourceChanges[0].currentStatus,'not_present');assert.ok(!JSON.stringify(p.experience).includes('Synthetic rationale'));
 assert.equal(plan(later,'group',3).experience.feedback.length,0,'different practice/reason cannot inherit feedback');
});
test('useful feedback supports checklist reuse only; new evidence still determines financial and action facts',async t=>{
 const s=await setup(t),first=await s.scan(0);await feedback(s,first,'SIM-106',0,'approve','useful');
 const next=await s.scan(1),p=plan(next,'SIM-106',1);
 assert.equal(p.preferred,'verify_denial');assert.equal(p.financial.illustrativeExposure,620);assert.equal(p.financial.recoveryEstimate,null);assert.equal(p.experience.feedback[0].feedback,'useful');assert.match(p.experience.guidance,/checklist only/);
 assert.equal(p.policy,'unverified');assert.equal(p.requiresReview,true);
 const before=decisionPlan(next,task(next,'SIM-106'),'2026-12-31');assert.equal(before.experience.feedback.length,0);
});
test('missing-evidence feedback adds a prerequisite check but does not override evidence, approvals or source holds',async t=>{
 const s=await setup(t),first=await s.scan(0);await feedback(s,first,'SIM-106',0,'return','needs_more_evidence');
 const next=await s.scan(1),p=plan(next,'SIM-106',1);assert.equal(p.preferred,'verify_denial');assert.match(p.reason,/Prior matching review needed more evidence/);
 assert.equal(decisionPlan(next,task(next,'SIM-106'),stageInfo(1).date,{sourceStale:true}).experience.status,'source_hold');
 const pending={...next,executions:[{taskId:task(next,'SIM-106').id,status:'uncertain'}]};
 assert.equal(plan(pending,'SIM-106',1).preferred,'verify_receipt');
});
test('feedback has decision/preference binding; missing or malformed observations cannot create historical evidence',async t=>{
 const s=await setup(t),state=await s.scan(0);
 await assert.rejects(feedback(s,state,'SIM-106',0,'approve','wrong_approach'),/Invalid experience feedback/);
 await assert.rejects(feedback(s,state,'SIM-106',0,'approve','useful','verify_filing_deadline'),/Stale decision preference/);
 assert.equal((await s.store.read()).work.tasks.find(t=>t.id==='TASK-SIM-106').status,'proposed');
 const legacy={...state,experienceObservations:[]};assert.equal(experienceForTask(legacy,task(legacy,'SIM-106')).status,'not_observed');
 const records=recordsForStage(1);records[0].balance=999;
 assert.deepEqual(recordObservation(state.experienceObservations,records,revisionFor(1),at(1)),state.experienceObservations);
 const fake={...state,experienceObservations:[{revision:'demo-stage-0',at:at(0),evidenceHash:'0'.repeat(64)}]};
 await assert.rejects(s.store.write(fake),/Invalid fictional experience/);
});
test('feedback HTTP rejects invalid or stale values, persists correct review and exports scoped historical context',async t=>{
 const s=await setup(t);await s.scan(0);const server=makeServer({store:s.store,scenarioMode:true});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>server.close(ok)));
 const o='http://127.0.0.1:'+server.address().port,post=(path,data)=>fetch(o+'/runtime/api/'+path,{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body:JSON.stringify(data)});
 const initial=await s.store.read(),t1=task(initial,'SIM-106'),body={id:t1.id,reviewToken:investigationToken(t1,initial.work.audit),decision:'approve',note:'Fictional review',feedback:'useful',feedbackPreferred:'verify_denial'};
 assert.equal((await post('review',{...body,feedback:'wrong_approach'})).status,400);
 assert.equal((await post('review',{...body,feedbackPreferred:'verify_coverage'})).status,409);
 assert.equal((await post('review',body)).status,200);
 assert.equal(dailyReport(await s.store.read(),stageInfo(0).date,at(0),'Demo Practice A').activity.experienceFeedback,1);
 await post('scenario-advance',{stage:0});const resp=await (await post('workload',{workspace:'Demo Practice A'})).json();assert.equal(resp.kind,'workload_completed');
 const row=resp.workloadRuns.at(-1).rows.find(r=>r.taskId==='TASK-SIM-106');assert.equal(row.decisionPlan.experience.feedback[0].feedback,'useful');
 const scoped=dailyReport(await s.store.read(),stageInfo(1).date,at(1),'Demo Practice B');assert.ok(scoped.currentDecisionPlans.every(x=>x.workspace==='Demo Practice B'&&!x.plan.experience.feedback.length));assert.equal(scoped.workloadHandoffs.length,0);
});

test('negative memory cannot replace an imminent deadline check or override a passed deadline escalation',async t=>{
 const s=await setup(t),first=await s.scan(0);await feedback(s,first,'SIM-106',0,'return','wrong_approach');
 const next=await s.scan(1);assert.equal(plan(next,'SIM-106',1).preferred,'escalate_supervisor');
 const urgent=decisionPlan(next,task(next,'SIM-106'),'2027-01-07');assert.equal(urgent.preferred,'verify_denial');assert.match(urgent.reason,/escalate immediately/);
 assert.equal(decisionPlan(next,task(next,'SIM-106'),'2027-01-09').preferred,'escalate_supervisor');
});
