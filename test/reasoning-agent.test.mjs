import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,rm} from 'node:fs/promises';
import {discoverAndScan} from '../src/discovery.mjs';
import {recordsForStage,revisionFor,stageInfo} from '../src/scenario.mjs';
import {investigateSyntheticTask,investigatePersisted,investigationToken,rehearsalTransport,paidInvestigationTransport} from '../src/reasoning-agent.mjs';
import {makeServer} from '../src/server.mjs';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {tick} from '../src/runtime.mjs';
const NOW='2027-01-01T08:00:00Z';
function setup(stage=0,id='TASK-SIM-101'){
 const records=recordsForStage(stage),today=stageInfo(stage).date,task=discoverAndScan(records,today).state.tasks.find(t=>id==='group'?t.type==='systemic_issue':t.id===id);
 const visits=[],adapter={readRevision:async()=>revisionFor(stage),listIds:async()=>records.map(r=>r.id),readRecord:async id=>{visits.push(id);return structuredClone(records.find(r=>r.id===id))},recordMarker:()=>{throw Error('A read-only agent must never call this')}};
 return {records,today,task,adapter,stage,visits};
}
test('model mock chooses a different navigation order, sees only verified records, and recommends within allowed scope',async()=>{
 const s=setup(0,'group'),requests=[];
 const transport=async request=>{assert.equal(request.store,false);assert.equal(request.text.format.strict,true);assert.equal(request.max_output_tokens,1500);assert.equal(request.tools,undefined);
  const input=JSON.parse(request.input);requests.push(input);
  const valid=await rehearsalTransport(request);
  if(input.remainingRecordIds.length)return {...valid,recordId:input.remainingRecordIds.at(-1)};
  return {...valid,action:'verify_rejection'};
 };
 const result=await investigateSyntheticTask({...s,transport,mode:'model'});
 assert.deepEqual(s.visits,['SIM-105','SIM-104','SIM-103']);assert.equal(requests[0].observedRecords.length,0);assert.deepEqual(requests.at(-1).observedRecords.map(r=>r.id),s.visits);
 assert.equal(result.action,'verify_rejection');assert.equal(result.calls,4);assert.equal(result.execution,'disabled');assert.equal(result.requiresReview,true);assert.equal(result.mode,'model');
});
test('offline rehearsal handles blocked tasks as escalation and later stages as exact shipped fixtures',async()=>{
 const s=setup(0,'TASK-SIM-110'),r=await investigateSyntheticTask(s);assert.equal(r.decision,'escalate');assert.equal(r.mode,'rehearsal');assert.equal(r.calls,2);assert.equal(r.action,'none');
 const later=setup(3,'TASK-SIM-115');const out=await investigateSyntheticTask(later);assert.equal(out.revision,'demo-stage-3');assert.equal(out.priority,'P0');
});
test('wrong scope, early recommendation, arbitrary URLs, invented evidence and approval bypass fail closed',async()=>{
 const s=setup(0,'group');const invalid=[{decision:'read_record',recordId:'SIM-112',action:'none',evidenceIds:[],requiresReview:true,uncertainty:'source_incomplete'},{decision:'recommend',recordId:'',action:'verify_rejection',evidenceIds:['SIM-103'],requiresReview:true,uncertainty:'payer_rule_unverified'}];
 for(const step of invalid)await assert.rejects(investigateSyntheticTask({...s,transport:async()=>step,mode:'model'}),/constraints/);
 for(const mutation of [q=>({...q,url:'https://example.com'}),q=>({...q,action:'submit_claim'}),q=>({...q,requiresReview:false}),q=>({...q,evidenceIds:['SIM-112']})])await assert.rejects(investigateSyntheticTask({...s,transport:async r=>mutation(await rehearsalTransport(r)),mode:'model'}),/constraints/);
 assert.equal(s.visits.length,0);
 await assert.rejects(investigateSyntheticTask({...s,mode:'model'}),/transport/);
 assert.throws(()=>makeServer({advisoryMode:'model'}),/explicit/);
});
test('source injection is never forwarded; stale or altered task rejected before any model call',async()=>{
 const s=setup();let calls=0;const transport=async r=>{calls++;return rehearsalTransport(r)};
 await assert.rejects(investigateSyntheticTask({...s,task:{...s.task,evidence:[{...s.task.evidence[0],fields:{...s.task.evidence[0].fields,patientName:'fictional injected text'}}]},mode:'model',transport}),/fixtures/);assert.equal(calls,0);
 await assert.rejects(investigateSyntheticTask({...s,adapter:{...s.adapter,readRevision:async()=>revisionFor(1)},mode:'model',transport}),/Stale/);assert.equal(calls,0);
 await assert.rejects(investigateSyntheticTask({...s,adapter:{...s.adapter,readRecord:async id=>({...s.records.find(r=>r.id===id),balance:5})},mode:'model',transport}),/non-fixture/);assert.equal(calls,1);
});
test('duplicate reads, missing group evidence and blocked task recommendation fail',async()=>{
 const s=setup(0,'group');let seenId;
 await assert.rejects(investigateSyntheticTask({...s,mode:'model',transport:async req=>{const step=await rehearsalTransport(req);if(!seenId){seenId=step.recordId;return step}return {...step,recordId:seenId}}}),/constraints/);
 await assert.rejects(investigateSyntheticTask({...s,mode:'model',transport:async req=>{const step=await rehearsalTransport(req);return step.decision==='recommend'?{...step,evidenceIds:step.evidenceIds.slice(1)}:step}}),/constraints/);
 const blocked=setup(0,'TASK-SIM-110');await assert.rejects(investigateSyntheticTask({...blocked,mode:'model',transport:async req=>{const step=await rehearsalTransport(req);return step.decision==='escalate'?{...step,decision:'recommend',action:'request_missing_information'}:step}}),/constraints/);
});
test('optional paid transport enforces explicit opt-in and counts failed calls against session cap',async()=>{
 assert.throws(()=>paidInvestigationTransport({apiKey:'dummy'}),/opt-in/);
 let requests=0;const fake=async()=>{requests++;return {ok:false,status:429}};
 const transport=paidInvestigationTransport({enabled:true,apiKey:'dummy',maxCalls:2,fetchImpl:fake});
 await assert.rejects(transport({}),/API request failed/);await assert.rejects(transport({}),/API request failed/);await assert.rejects(transport({}),/session limit/);assert.equal(requests,2);
});
test('persisted advisory uses token and revision, caches repeat, never approves or mutates claim, survives restart',async t=>{
 const s=setup(),dir=await mkdtemp(join(tmpdir(),'rcm-reasoning-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'state.json'));const scanned=await tick({store,adapter:s.adapter,force:true,now:NOW});
 const current=scanned.state.work.tasks.find(t=>t.id===s.task.id),token=investigationToken(current,scanned.state.work.audit);let calls=0;
 const input={store,adapter:s.adapter,id:current.id,token,now:NOW,mode:'model',transport:async r=>{calls++;return rehearsalTransport(r)}};
 const baseline=await store.read();const result=await investigatePersisted(input);assert.equal(result.kind,'advisory_investigation');assert.equal(calls,2);assert.deepEqual(result.state.work.tasks,baseline.work.tasks);assert.equal(result.state.executions,undefined);
 const cached=await investigatePersisted({...input,store:new RuntimeStore(store.path)});assert.equal(cached.kind,'advisory_cached');assert.equal(calls,2);
 await assert.rejects(investigatePersisted({...input,token:token+1}),/Stale/);assert.equal(calls,2);
});
test('runtime API shows advisory trace, rejects extra fields, and stale stage hides old advisory after rescan',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'rcm-reasoning-http-'));t.after(()=>rm(dir,{recursive:true,force:true}));const store=new RuntimeStore(join(dir,'state.json'));
 const server=makeServer({store,scenarioMode:true});await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});t.after(()=>new Promise(ok=>server.close(ok)));
 const o='http://127.0.0.1:'+server.address().port,post=(path,data={})=>fetch(o+'/runtime/api/'+path,{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body:JSON.stringify(data)});
 let d=await (await post('scan')).json(),task=d.queue.find(x=>x.id==='TASK-SIM-106'),body={id:task.id,investigationToken:task.investigationToken};
 assert.equal(d.advisoryMode,'rehearsal');assert.equal((await post('investigate',{...body,url:'https://example.com'})).status,400);
 d=await (await post('investigate',body)).json();assert.equal(d.kind,'advisory_investigation');assert.equal(d.queue.find(x=>x.id===task.id).advisory.execution,'disabled');assert.equal(d.stats.pending,8);
 d=await (await post('investigate',body)).json();assert.equal(d.kind,'advisory_cached');
 await post('scenario-advance',{stage:0});assert.equal((await post('investigate',body)).status,409);
 d=await (await post('scan')).json();assert.equal(d.queue.find(x=>x.id===task.id).advisory,null);assert.equal((await post('investigate',body)).status,409);
});
