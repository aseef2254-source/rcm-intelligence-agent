import test from 'node:test';
import assert from 'node:assert/strict';
import {planSyntheticTask,openAITransport} from '../src/ai-planner.mjs';
import {PORTAL_RECORDS} from '../src/portal-data.mjs';
const args={taskId:'TASK-SIM-101',records:PORTAL_RECORDS,today:'2027-01-01'};
const valid={action:'verify_filing_deadline',evidenceIds:['SIM-101'],requiresReview:true,uncertainty:'payer_rule_unverified'};
test('advisory plan stays within explicit actions and source IDs',async()=>{
 const p=await planSyntheticTask({...args,transport:async request=>{assert.equal(request.store,false);assert.equal(request.text.format.strict,true);assert.equal(request.max_output_tokens,1000);return valid}});
 assert.equal(p.execution,'disabled');assert.equal(p.priority,'P0');
});
test('malicious, unsupported, cross-workspace, or approval-free output is rejected',async()=>{
 for(const bad of [{...valid,action:'submit_claim'},{...valid,evidenceIds:['SIM-112']},{...valid,requiresReview:false},{...valid,execute:true}]){
  await assert.rejects(planSyntheticTask({...args,transport:async()=>bad}),/constraints/);
 }
});
test('literal fixture allowlist rejects caller-injected data before the model is called',async()=>{
 let called=false;
 await assert.rejects(planSyntheticTask({...args,records:[{...PORTAL_RECORDS[0],balance:900}],transport:async()=>{called=true;return valid}}),/fictional fixtures/);
 assert.equal(called,false);
});
test('transport never defaults to paid network and validates completed structured output',async()=>{
 assert.throws(()=>openAITransport({apiKey:'test'}),/opt-in/);
 const fake=async(url,options)=>{assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(options.redirect,'error');assert.equal(options.method,'POST');
  return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(valid)}]}]})};};
 const out=await planSyntheticTask({...args,transport:openAITransport({apiKey:'test',enabled:true,fetchImpl:fake})});
 assert.equal(out.action,valid.action);
 await assert.rejects(openAITransport({apiKey:'test',enabled:true,fetchImpl:async()=>({ok:true,json:async()=>({status:'incomplete'})})})({}),/incomplete/);
 await assert.rejects(openAITransport({apiKey:'test',enabled:true,fetchImpl:async()=>({ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]})})})({}),/refused/);
});
