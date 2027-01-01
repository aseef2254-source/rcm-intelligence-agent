import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {recordsForStage,revisionFor,stageInfo} from '../src/scenario.mjs';
import {tick,reviewPersisted} from '../src/runtime.mjs';
import {decisionPlan} from '../src/decision-intelligence.mjs';
import {runDailyWork} from '../src/daily-workload.mjs';
import {investigatePersisted,investigationToken,rehearsalTransport} from '../src/reasoning-agent.mjs';
import {dailyReport} from '../src/operations-report.mjs';
import {makeServer} from '../src/server.mjs';
const NOW='2027-01-01T08:00:00.000Z';
async function setup(t,stage=0){
 const dir=await mkdtemp(join(tmpdir(),'rcm-decisions-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'state.json'));
 const adapter={readRevision:async()=>revisionFor(stage),listIds:async()=>recordsForStage(stage).map(r=>r.id),readRecord:async id=>structuredClone(recordsForStage(stage).find(r=>r.id===id)),recordMarker:async()=>assert.fail('unexpected write')};
 const now=stageInfo(stage).date+'T08:00:00.000Z',r=await tick({store,adapter,now,force:true});return {store,adapter,state:r.state,now,day:now.slice(0,10)};
}
const task=(state,id)=>state.work.tasks.find(x=>id==='group'?x.type==='systemic_issue':x.id==='TASK-'+id);
const plan=(s,id,day=s.day,options)=>decisionPlan(s.state,task(s.state,id),day,options);
test('compare options for each workflow with real source balance, unique options and no permission or recovery estimate',async t=>{
 const s=await setup(t);
 const expected={'SIM-101':'verify_filing_deadline','SIM-102':'escalate_continuity_risk',group:'investigate_shared_cause','SIM-106':'verify_denial','SIM-107':'review_claim_history','SIM-108':'verify_coverage','SIM-109':'compare_payment_references','SIM-110':'escalate_supervisor','SIM-112':'verify_rejection'};
 for(const [id,action] of Object.entries(expected)){
  const p=plan(s,id);assert.equal(p.preferred,action,id);assert.equal(p.options[0].id,action);assert.equal(new Set(p.options.map(o=>o.id)).size,p.options.length);assert.ok(p.options.every(o=>o.benefit&&o.tradeoff));assert.equal(p.requiresReview,true);assert.equal(p.execution,'disabled');assert.equal(p.policy,'unverified');assert.equal(p.financial.recoveryEstimate,null);
 }
 const group=plan(s,'group');assert.equal(group.financial.illustrativeExposure,950);assert.equal(group.financial.affectedRecords,3);assert.ok(group.risks.some(r=>r.includes('recurrence')));
 const payment=plan(s,'SIM-109');assert.equal(payment.financial.illustrativeExposure,360);assert.match(payment.financial.meaning,/not additional collectible/);
 assert.equal(plan(s,'SIM-102').financial.illustrativeExposure,0,'continuity urgency does not require financial balance');
});
test('date-sensitive decisions and new source evidence change the recommended route without pretending payer rules are verified',async t=>{
 const s=await setup(t);
 assert.equal(plan(s,'SIM-102','2026-12-28').preferred,'verify_authorization');
 assert.equal(plan(s,'SIM-102','2027-01-01').preferred,'escalate_continuity_risk');
 const expired=plan(s,'SIM-101','2027-01-04');assert.equal(expired.preferred,'escalate_supervisor');assert.equal(expired.deadline.state,'passed');assert.equal(expired.deadline.verified,false);
 const next=await setup(t,1);assert.equal(plan(next,'SIM-110').preferred,'verify_submission_readiness');assert.equal(plan(next,'SIM-106').financial.illustrativeExposure,620);
});
test('holds outrank investigative alternatives, stale or changed source does not yield a workflow choice',async t=>{
 const s=await setup(t),id=task(s.state,'SIM-101').id,token=investigationToken(task(s.state,'SIM-101'),s.state.work.audit);
 const p=plan(s,'SIM-101',s.day,{sourceStale:true});assert.equal(p.status,'source_hold');assert.equal(p.financial,null);
 const changed=structuredClone(s.state);task(changed,'SIM-101').evidence[0].fields.balance=99;assert.equal(decisionPlan(changed,task(changed,'SIM-101'),s.day).preferred,'refresh_source');
 const pending={...s.state,executions:[{taskId:id,status:'uncertain'}]};const receipt=decisionPlan(pending,task(pending,'SIM-101'),s.day);assert.equal(receipt.preferred,'verify_receipt');assert.ok(receipt.options.filter(x=>x.id.startsWith('verify_filing')).every(x=>x.disposition==='blocked'));
 const invalid=await investigatePersisted({...s,id,token,mode:'model',transport:async()=>({decision:'submit_claim'})});assert.equal(invalid.kind,'advisory_quality_hold');
 assert.equal(decisionPlan(invalid.state,task(invalid.state,'SIM-101'),s.day).preferred,'resolve_quality_hold');
});
test('verified model escalation overrides the lower-risk recommendation; no paid retry or action',async t=>{
 const s=await setup(t),id=task(s.state,'SIM-106').id,token=investigationToken(task(s.state,'SIM-106'),s.state.work.audit);
 const result=await investigatePersisted({...s,id,token,mode:'model',transport:async req=>{const step=await rehearsalTransport(req);return step.decision==='recommend'?{...step,decision:'escalate',action:'none',uncertainty:'needs_human_review'}:step}});
 assert.equal(result.kind,'advisory_investigation');const p=decisionPlan(result.state,task(result.state,'SIM-106'),s.day);assert.equal(p.preferred,'escalate_supervisor');assert.equal(p.advisories[0].aligned,true);
 const ordinary=await investigatePersisted({...s,id,token});const coexist=decisionPlan(ordinary.state,task(ordinary.state,'SIM-106'),s.day);assert.equal(coexist.preferred,'escalate_supervisor');assert.ok(coexist.advisories.some(a=>!a.aligned));
});
test('awaiting follow-up uses due date and urgent source deadline rather than blindly repeating work',async t=>{
 const s=await setup(t),t1=task(s.state,'SIM-107'),token=investigationToken(t1,s.state.work.audit);
 await reviewPersisted(s.store,t1.id,'Demo supervisor','return','Await evidence',s.now,token);
 s.state=await s.store.read();const future=plan(s,'SIM-107');assert.equal(future.preferred,'wait_for_evidence');
 const due=task(s.state,'SIM-107').followup.due;assert.equal(plan(s,'SIM-107',due).preferred,'check_new_evidence');
 const urgent=task(s.state,'SIM-101');await reviewPersisted(s.store,urgent.id,'Demo supervisor','return','Await evidence',s.now,investigationToken(urgent,s.state.work.audit));
 s.state=await s.store.read();assert.equal(plan(s,'SIM-101').preferred,'escalate_supervisor');
});
test('daily handoff stores decision snapshots, report scopes plans and keeps original rank and approvals',async t=>{
 const s=await setup(t),r=await runDailyWork({...s,workspace:'Demo Practice A'});
 assert.equal(r.kind,'workload_completed');assert.ok(r.report.rows.every(x=>x.decisionPlan?.execution==='disabled'&&x.workspace==='Demo Practice A'));assert.deepEqual(r.report.rows.map(r=>r.priority),r.report.rows.map(r=>r.priority).sort());
 assert.equal(r.state.executions,undefined);assert.equal(r.state.work.tasks.some(t=>t.status==='reviewed'),false);
 const report=dailyReport(r.state,s.day,s.now,'Demo Practice A');assert.ok(report.currentDecisionPlans.every(x=>x.workspace==='Demo Practice A'));assert.ok(report.workloadHandoffs[0].rows.every(x=>x.decisionPlan));
 const stale=dailyReport(r.state,s.day,s.now,'Demo Practice A',{sourceRevision:'demo-stage-1'});assert.ok(stale.currentDecisionPlans.every(x=>x.plan.status==='source_hold'));
});
test('scenario HTTP status suppresses current recommendations after source change',async t=>{
 const s=await setup(t),server=makeServer({store:s.store,scenarioMode:true});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>server.close(ok)));
 const o='http://127.0.0.1:'+server.address().port,post=(path,body)=>fetch(o+'/runtime/api/'+path,{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const advanced=await (await post('scenario-advance',{stage:0})).json();assert.equal(advanced.scenario.stale,true);assert.ok(advanced.queue.every(t=>t.decisionPlan.status==='source_hold'));
 const fresh=await (await post('scan',{})).json();assert.equal(fresh.scenario.stale,false);assert.ok(fresh.queue.every(t=>t.decisionPlan.status!=='source_hold'));
});
