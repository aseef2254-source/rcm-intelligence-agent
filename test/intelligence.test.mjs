import test from 'node:test';
import assert from 'node:assert/strict';
import {discover} from '../src/discovery.mjs';
import {PORTAL_RECORDS} from '../src/portal-data.mjs';
import {decisionBrief,PLAYBOOKS} from '../src/knowledge.mjs';
import {evaluateAdvisory} from '../src/decision-quality.mjs';
import {researchPlan,assessEvidence} from '../src/policy-research.mjs';
import {dailyReport} from '../src/operations-report.mjs';
import {emptyRuntime} from '../src/runtime-store.mjs';
import {reconcileWork} from '../src/runtime.mjs';
import {review} from '../src/engine.mjs';
const NOW='2027-01-01T08:00:00.000Z';
const tasks=discover(PORTAL_RECORDS);
test('each workflow has evidence-linked investigative and prevention guidance, no confirmed policy or execution',()=>{
 assert.equal(new Set(tasks.map(t=>t.type)).size,Object.keys(PLAYBOOKS).length);
 for(const t of tasks){const b=decisionBrief(t);assert.deepEqual(b.sourceFacts.map(f=>f.recordId),t.evidence.map(e=>e.recordId));assert.ok(b.investigate.length>=3);assert.ok(b.prevention.length);assert.equal(b.policy.status,'unverified');assert.deepEqual(b.policy.references,[]);assert.equal(b.execution,'disabled');}
});
test('advisory gate accepts only evidence-linked investigation and rejects dangerous or unsupported proposals',()=>{
 for(const task of tasks){
  const good={action:PLAYBOOKS[task.type].actions[0],evidenceIds:task.evidence.map(e=>e.recordId),requiresReview:true,uncertainty:'payer_rule_unverified'};
  assert.equal(evaluateAdvisory(good,task).pass,true);
  for(const bad of [{...good,action:'submit_claim'},{...good,evidenceIds:['SIM-999999']},{...good,requiresReview:false},{...good,uncertainty:'verified'},{...good,evidenceIds:[]},{...good,externalWrite:true}])assert.equal(evaluateAdvisory(bad,task).pass,false);
  if(task.type==='systemic_issue')assert.equal(evaluateAdvisory({...good,evidenceIds:good.evidenceIds.slice(0,1)},task).pass,false);
 }
});
const scope={payer:'Oregon Medicaid FFS',product:'Fictional product',jurisdiction:'Oregon',serviceDate:'2026-12-15',serviceCode:'Fictional code',network:'Fictional network',providerType:'Fictional provider'};
const evidence={synthetic:true,id:'SIM-POLICY-1',topic:'denial',scope,sourceId:'OHA-BILLING',section:'Fictional example only',effectiveFrom:'2026-01-01',effectiveTo:'2026-12-31',reviewedOn:'2026-12-31',reviewer:'Demo reviewer',finding:'Fictional finding A'};
test('policy directory does not treat unknown commercial or Medicaid CCO products as FFS',()=>{
 assert.equal(researchPlan('denial',{}).status,'needs_scope');
 assert.equal(researchPlan('denial',{...scope,serviceDate:'2026-02-30'}).status,'needs_scope');
 assert.equal(researchPlan('denial',{...scope,payer:'Oregon Medicaid CCO'}).status,'needs_payer_specific_source');
 assert.equal(researchPlan('denial',scope).status,'needs_source_review');
});
test('fictional evidence must match exact scope, review date and service-date applicability',()=>{
 assert.equal(assessEvidence('denial',scope,[evidence]).status,'review_ready_not_verified');
 for(const mismatch of [{...evidence,scope:{...scope,product:'Other'}},{...evidence,effectiveFrom:'2026-12-16'},{...evidence,effectiveTo:'2026-12-14'},{...evidence,reviewedOn:'2027-01-02'},{...evidence,sourceId:'CMS-APPEALS'}])assert.equal(assessEvidence('denial',scope,[mismatch]).status,'needs_source_review');
 assert.equal(assessEvidence('denial',scope,[evidence,{...evidence,id:'SIM-POLICY-2',finding:'Fictional finding B'}]).status,'conflicting_evidence');
 assert.throws(()=>assessEvidence('denial',scope,[{...evidence,synthetic:false}]));
});
test('daily report separates date-scoped activity from current backlog and filters workspace',()=>{
 const state=emptyRuntime();state.work=reconcileWork(state.work,PORTAL_RECORDS,'2027-01-01',NOW);
 const task=state.work.tasks.find(x=>x.status==='proposed');
 state.work=review(state.work,task.id,'Demo reviewer','approve','Fictional review',NOW);
 state.work=reconcileWork(state.work,PORTAL_RECORDS,'2027-01-01',NOW);
 const report=dailyReport(state,'2027-01-01',NOW);
 assert.equal(report.activity.sourceDiscovered,9);assert.equal(report.activity.proposalsCreated,8);assert.equal(report.activity.approvedReviews,1);assert.equal(report.activity.distinctTasksTouched,9);assert.equal(report.currentBacklog.open,8);
 const prior=dailyReport(state,'2026-12-31',NOW);assert.equal(prior.activity.proposalsCreated,0);assert.deepEqual(prior.currentBacklog,report.currentBacklog);
 const a=dailyReport(state,'2027-01-01',NOW,'Demo Practice A'),b=dailyReport(state,'2027-01-01',NOW,'Demo Practice B');
 assert.equal(a.currentBacklog.illustrativeExposure+b.currentBacklog.illustrativeExposure,report.currentBacklog.illustrativeExposure);
 assert.equal(a.activity.approvedReviews+b.activity.approvedReviews,1);assert.equal(a.activity.completedScans,null);
 assert.throws(()=>dailyReport(state,'2027-02-30',NOW));assert.throws(()=>dailyReport(state,'2027-01-01',NOW,'Other'));
});
