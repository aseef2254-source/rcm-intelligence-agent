// Opt-in advisory model integration. No tool execution or patient data is permitted.
import {discover,validateRecord} from './discovery.mjs';
import {prioritize} from './engine.mjs';
import {PORTAL_RECORDS} from './portal-data.mjs';

const ACTIONS=Object.freeze({
 authorization:['verify_authorization','escalate_continuity_risk'],
 timely_filing:['verify_filing_deadline','request_submission_evidence'],
 rejection:['verify_rejection','request_missing_information'],
 denial:['verify_denial','review_policy_evidence'],
 missing_documentation:['request_missing_information'],
 systemic_issue:['investigate_shared_cause','verify_rejection'],
 eligibility:['verify_coverage','request_missing_information'],
 reconciliation:['compare_payment_references'],
 ar_followup:['review_claim_history','verify_submission_readiness']
});
function canonicalTask(taskId,records,today){
 // This early prototype accepts only the checked-in fictional dataset for model calls.
 // A caller cannot make arbitrary patient data acceptable by setting synthetic=true.
 const known=new Map(PORTAL_RECORDS.map(r=>[r.id,JSON.stringify(r)]));
 for(const record of records){
  validateRecord(record);
  if(known.get(record.id)!==JSON.stringify(record))throw Error('Model calls are restricted to the shipped fictional fixtures');
 }
 const task=discover(records).find(t=>t.id===taskId);
 if(!task)throw Error('Unknown synthetic task');
 return prioritize(task,today);
}
function validatePlan(out,task){
 if(!out||typeof out!=='object'||Object.keys(out).sort().join(',')!=='action,evidenceIds,requiresReview,uncertainty'||!ACTIONS[task.type].includes(out.action)||out.requiresReview!==true||!Array.isArray(out.evidenceIds)||out.evidenceIds.length===0||new Set(out.evidenceIds).size!==out.evidenceIds.length||!out.evidenceIds.every(id=>task.evidence.some(e=>e.recordId===id))||!['payer_rule_unverified','source_incomplete','needs_human_review'].includes(out.uncertainty))throw Error('Model plan violated advisory constraints');
 return {...out,taskId:task.id,priority:task.priority,execution:'disabled'};
}
export async function planSyntheticTask({taskId,records,today,transport}){
 const task=canonicalTask(taskId,records,today);
 if(typeof transport!=='function')throw Error('Opt-in planning transport required');
 const allowed=ACTIONS[task.type];
 const payload={
   model:'gpt-6.2-sol',store:false,max_output_tokens:1000,
   instructions:'You are an advisory reviewer for fictional healthcare RCM records. Select only an allowed investigative action, cite only supplied source IDs, keep uncertainty explicit. Never infer a payer rule or authorize submission, payment, or any external action.',
   input:JSON.stringify({type:task.type,priority:task.priority,blocked:task.blocked,evidence:task.evidence,allowedActions:allowed}),
   text:{format:{type:'json_schema',name:'rcm_advisory_plan',strict:true,schema:{type:'object',additionalProperties:false,properties:{action:{type:'string',enum:allowed},evidenceIds:{type:'array',items:{type:'string',enum:task.evidence.map(e=>e.recordId)}},requiresReview:{type:'boolean'},uncertainty:{type:'string',enum:['payer_rule_unverified','source_incomplete','needs_human_review']}},required:['action','evidenceIds','requiresReview','uncertainty']}}}
 };
 return validatePlan(await transport(payload),task);
}
export function openAITransport({apiKey,enabled=false,fetchImpl=fetch}={}){
 if(!enabled||!apiKey)throw Error('Explicit model opt-in and an API key are required');
 return async payload=>{
  const response=await fetchImpl('https://api.openai.com/v1/responses',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+apiKey},body:JSON.stringify(payload),signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('Model API request failed: '+response.status);
  const data=await response.json();
  if(data.status!=='completed')throw Error('Model response incomplete');
  const content=(data.output||[]).flatMap(item=>item.type==='message'?item.content||[]:[]);
  if(content.some(item=>item.type==='refusal'))throw Error('Model refused the advisory request');
  const text=content.filter(item=>item.type==='output_text').map(item=>item.text);
  if(text.length!==1)throw Error('Unexpected model response');
  return JSON.parse(text[0]);
 };
}
