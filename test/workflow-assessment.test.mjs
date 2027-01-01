import test from 'node:test';
import assert from 'node:assert/strict';
import {assessWorkflow} from '../src/workflow-assessment.mjs';
import {WORKFLOW_CASES,linkedExample,labResults} from '../src/workflow-cases.mjs';
import {discover} from '../src/discovery.mjs';
import {PORTAL_RECORDS} from '../src/portal-data.mjs';
const expected=['coverage_observed','coverage_risk','coverage_incomplete','scope_conflict','missing_field_confirmed','rejection_mismatch','receipt_unconfirmed','missing_evidence','authorization_evidence_found','authorization_unresolved','missing_evidence','multiple_sources','wait_for_response','followup_due','receipt_unconfirmed','payment_reconcile','documentation_blocked','documentation_unknown','fields_present','scope_conflict','match_candidate','amount_mismatch','duplicate_candidates','reference_unmatched'];
for(const [i,c] of WORKFLOW_CASES.entries())test(c.input.id+' '+c.title,()=>{
 const result=assessWorkflow(c.input);assert.equal(result.code,expected[i]);assert.equal(result.requiresReview,true);assert.equal(result.execution,'disabled');assert.equal(result.policyStatus,'unverified');
 assert.ok(result.evidenceIds.every(id=>c.input.sources.some(s=>s.id===id)));assert.ok(result.nextAction);
});
const copy=n=>structuredClone(WORKFLOW_CASES[n-1].input);
test('future observations, different service and different workspace are held',()=>{
 for(const mutate of [c=>c.sources[0].observedOn='2027-01-02',c=>c.sources[0].context.service='DEMO-SERVICE-B',c=>c.sources[0].context.workspace='Demo Practice B']){const c=copy(1);mutate(c);assert.equal(assessWorkflow(c).code,'scope_conflict');}
});
test('schema excludes non-fictional inputs, arbitrary text, duplicate IDs and fractional cents',()=>{
 const cases=[copy(1),copy(1),copy(23),copy(21),copy(1)];cases[0].synthetic=false;cases[1].sources[0].facts.note='unexpected';cases[2].sources[1].id=cases[2].sources[0].id;cases[3].sources[0].facts.amountCents=1.5;cases[4].sources[0].facts.end='2026-02-30';
 for(const c of cases)assert.throws(()=>assessWorkflow(c),/Invalid fictional/);
});
test('coverage evidence changes alter the result; agent does not memorize case IDs',()=>{
 let c=copy(1);c.sources[0].facts.network='out';assert.equal(assessWorkflow(c).code,'benefit_risk');
 c.sources[0].facts.network='in';c.sources[0].facts.effective='2027-01-01';assert.equal(assessWorkflow(c).code,'date_conflict');
});
test('payment candidate comparison uses integer cents and detects already-posted state',()=>{
 const c=copy(21);c.sources[1].facts.posted=true;assert.equal(assessWorkflow(c).code,'already_posted');
 c.sources[1].facts.amountCents--;const a=assessWorkflow(c);assert.equal(a.code,'amount_mismatch');assert.match(a.finding,/1 cents difference/);
});
test('practice examples are linked only to unchanged original fixtures and never become task evidence',()=>{
 const tasks=discover(PORTAL_RECORDS);assert.equal(tasks.filter(t=>linkedExample(t)).length,6);
 const task=tasks.find(t=>t.id==='TASK-SIM-109');assert.equal(linkedExample(task).input.id,'LAB-024');
 assert.equal(task.evidence.length,1);const modified=structuredClone(task);modified.evidence[0].fields.balance++;assert.equal(linkedExample(modified),null);
});
test('lab returns all six workflows and no execution permission',()=>{const results=labResults();assert.equal(results.length,24);assert.equal(new Set(results.map(c=>c.input.workflow)).size,6);assert.ok(results.every(c=>c.assessment.execution==='disabled'));});
