// Original investigative playbooks. These are process guidance, not payer rules.
const playbook=(actions,investigate,prevention)=>Object.freeze({actions:Object.freeze(actions),investigate:Object.freeze(investigate),prevention:Object.freeze(prevention)});
export const PLAYBOOKS=Object.freeze({
 authorization:playbook(['verify_authorization','escalate_continuity_risk'],[
  'Compare the current authorization with the service, provider, dates and remaining units.',
  'Identify an upcoming service at risk; ask the authorized reviewer to coordinate continuity of care.',
  'Verify the payer-specific extension or renewal process before proposing a request.'
 ],['Track authorization end dates and units against scheduled services.']),
 timely_filing:playbook(['verify_filing_deadline','request_submission_evidence'],[
  'Verify the source deadline against the policy applicable to the claim and date of service.',
  'Review acceptance, submission and receipt evidence; distinguish clearinghouse submission from payer receipt.',
  'Escalate if deadline or documentation cannot be verified.'
 ],['Monitor upcoming filing deadlines and preserve submission evidence.']),
 rejection:playbook(['verify_rejection','request_missing_information'],[
  'Identify the rejecting system and exact rejection message.',
  'Compare source fields and documentation; verify the correct correction pathway.',
  'Do not treat a rejection as an adjudicated denial without evidence.'
 ],['Validate required claim fields before submission and monitor recurring rejection messages.']),
 denial:playbook(['verify_denial','review_policy_evidence'],[
  'Review remittance adjustment and remark information and the claim history.',
  'Separate missing evidence from an actual negative eligibility or authorization finding.',
  'Verify the appropriate correction, reconsideration or appeal route and its deadline.'
 ],['Feed validated root causes into upstream billing checks.']),
 missing_documentation:playbook(['request_missing_information'],[
  'Identify which required evidence is absent or incomplete.',
  'Ask the authorized clinician or owner to complete the documentation; never create clinical content.',
  'Keep affected billing work blocked until the required source evidence is available.'
 ],['Check documentation completeness before the billing worklist is released.']),
 systemic_issue:playbook(['investigate_shared_cause','verify_rejection'],[
  'Compare matching rejection reasons across affected records within one workspace.',
  'Trace the shared failure to its origin; distinguish a source-data issue from configuration or workflow errors.',
  'Propose a preventive correction and a small validation sample before broader use.'
 ],['Monitor repeated reason families and validate approved preventive controls.']),
 eligibility:playbook(['verify_coverage','request_missing_information'],[
  'Confirm coverage as of the relevant service date, exact product and provider/network status.',
  'Verify relevant service benefits, cost-sharing and authorization requirements.',
  'Record source, verification time and uncertainty; never guarantee payment.'
 ],['Recheck coverage before services according to approved practice workflow.']),
 reconciliation:playbook(['compare_payment_references'],[
  'Compare remittance, payment reference, amount and date against the authorized ledger records.',
  'Distinguish unmatched, duplicate, reversal and partial payment possibilities.',
  'Escalate unresolved differences; no payment posting, offset, refund or patient balance change without review.'
 ],['Use consistent payment-reference matching and exception review.']),
 ar_followup:playbook(['review_claim_history','verify_submission_readiness'],[
  'Review claim status, prior actions, aging and payer acknowledgement.',
  'Identify missing evidence, payer response or next expected follow-up.',
  'Verify applicable deadlines and avoid repeating a completed action without a changed source.'
 ],['Maintain next-action dates and documented claim history.'])
});
export const ACTIONS=Object.freeze(Object.fromEntries(Object.entries(PLAYBOOKS).map(([type,p])=>[type,p.actions])));
export function policyResearch(task){
 const needs=['payer','product or line of business','jurisdiction','date of service','service/code','provider/network context'];
 const fieldsByType={
 timely_filing:['original vs corrected filing','submission history'],
 denial:['denial and remark details','appeal or correction route'],
 authorization:['authorization type and service dates','units and network status'],
 eligibility:['coverage effective dates','specific service benefits'],
 reconciliation:['remittance and payment reference'],
 };
 // The demo has no payer or service-date identity: never infer applicability.
 return {status:'unverified',missingScope:[...needs,...(fieldsByType[task.type]||[])],references:[],message:'Applicable payer policy cannot be established from this synthetic record. Identify the exact scope and verify with the primary source before a billing decision.'};
}
export function decisionBrief(task){
 const p=PLAYBOOKS[task.type];if(!p)throw Error('Unsupported workflow');
 const facts=[];
 for(const e of task.evidence||[]){
  const r=e.fields||{};
  const fields=[['status',r.status],['rejection reason',r.rejectionReason],['denial reason',r.denialReason],['diagnosis present',r.diagnosisPresent],['signature present',r.signaturePresent],['filing deadline',r.filingDeadline],['appeal deadline',r.appealDeadline],['authorization end',r.authorizationEnd],['appointment date',r.appointmentDate],['age days',r.ageDays],['payment reference',r.paymentReference]].filter(([,v])=>v!==undefined);
  facts.push({recordId:e.recordId,observations:fields.map(([name,value])=>({name,value}))});
 }
 let hypothesis='Cause not established; investigate the source evidence before drawing a conclusion.';
 if(task.type==='systemic_issue')hypothesis='Repeated matching rejection reasons suggest a possible shared workflow or data issue. The underlying cause is not confirmed.';
 else if(facts.some(f=>f.observations.some(o=>o.name==='denial reason'&&o.value==='authorization_unverified')))hypothesis='Authorization evidence is unverified. This does not establish that authorization was absent or that an appeal will succeed.';
 else if(task.type==='missing_documentation')hypothesis='Required documentation appears incomplete in the fictional record. Confirm the dependency with the authorized owner.';
 return {type:task.type,sourceFacts:facts,hypothesis,investigate:p.investigate,prevention:p.prevention,permittedActions:p.actions,policy:policyResearch(task),requiresReview:true,execution:'disabled'};
}
