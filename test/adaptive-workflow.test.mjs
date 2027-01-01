import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptiveCases,runAdaptiveCase,adaptiveGuidance} from '../src/adaptive-workflow.mjs';
import {makeServer} from '../src/server.mjs';

const run=(n,limit)=>runAdaptiveCase('LAB-'+n,limit);
test('adaptive cases include six chained or unfamiliar scenarios and stay read-only',()=>{
 const cases=adaptiveCases();assert.equal(cases.length,30);
 for(const c of cases){const r=runAdaptiveCase(c.id);assert.equal(r.execution,'disabled');assert.equal(r.requiresReview,true);assert.equal(r.policyStatus,'unverified');assert.ok(r.requests<=6);assert.equal(r.requests,r.trace.filter(s=>s.type==='request').length);}
});
test('accepted claim switches to payer status and reconciliation only after observed evidence',()=>{
 const r=run(101);assert.equal(r.status,'review_ready');assert.equal(r.assessment.code,'match_candidate');
 assert.deepEqual(r.trace.filter(s=>s.type==='replan').map(s=>s.to),['ar_followup','reconciliation']);
 assert.deepEqual(r.trace.filter(s=>s.type==='request').map(s=>s.kind),['clearinghouse','claim','payer_status','remittance','ledger']);
 assert.equal(r.requests,5);
});
test('processing status takes alternative branch and does not seek ledger',()=>{
 const r=run(104);assert.equal(r.status,'wait_for_evidence');assert.equal(r.requests,3);
 assert.deepEqual(r.trace.filter(s=>s.type==='replan').map(s=>s.to),['ar_followup']);
});
test('missing prerequisites and budget stop without repeating requests',()=>{
 for(const [id,limit,expected,n] of [[102,6,'missing_evidence',3],[101,1,'budget_exhausted',1],[101,3,'budget_exhausted',3],[101,5,'review_ready',5],[8,6,'missing_evidence',1]]){
  const r=run(String(id).padStart(3,'0'),limit);assert.equal(r.status,expected);assert.equal(r.requests,n);
  const kinds=r.trace.filter(s=>s.type==='request').map(s=>s.kind);assert.equal(new Set(kinds).size,kinds.length);
 }
});
test('duplicate and cross-practice responses route to supervisor; unknown workflow does not read data',()=>{
 const duplicate=run(103);assert.equal(duplicate.assessment.code,'duplicate_candidates');assert.equal(duplicate.status,'supervisor_handoff');
 const conflict=run(105);assert.equal(conflict.assessment.code,'scope_conflict');assert.equal(conflict.requests,2);assert.ok(!conflict.trace.some(s=>s.kind==='ledger'));
 const unknown=run(106);assert.equal(unknown.status,'knowledge_gap');assert.equal(unknown.requests,0);assert.equal(unknown.executions,undefined);
});
test('queue strategy respects verified decision gates and has no execution authority',()=>{
 const task={type:'denial'};
 assert.equal(adaptiveGuidance(task,{status:'source_hold'}).status,'refresh_required');
 assert.equal(adaptiveGuidance(task,{status:'quality_hold',reason:'Quality failed'}).status,'dependency_hold');
 const result=adaptiveGuidance(task,{status:'compare',preferredLabel:'Verify denial',preferred:'verify_denial'});
 assert.equal(result.execution,'disabled');assert.equal(result.status,'investigate');assert.ok(result.evidenceNeeded.length);
 assert.equal(adaptiveGuidance({type:'unknown'},{status:'compare'}).status,'knowledge_gap');
});
test('local API accepts catalog IDs and bounded request limits only',async t=>{
 const server=makeServer();await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>server.close(ok)));
 const url='http://127.0.0.1:'+server.address().port+'/runtime/api/';
 const list=await(await fetch(url+'adaptive-cases')).json();assert.equal(list.cases.length,30);
 const result=await(await fetch(url+'adaptive-case?id=LAB-101&limit=3')).json();assert.equal(result.status,'budget_exhausted');
 for(const query of ['id=unknown','id=LAB-101&limit=7','id=LAB-101&limit=0','id=LAB-101&limit=3&limit=5','id=LAB-101&url=example.com','id=LAB-101&id=LAB-102'])assert.equal((await fetch(url+'adaptive-case?'+query)).status,400);
});
