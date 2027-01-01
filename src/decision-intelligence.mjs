import {experienceForTask} from './experience-memory.mjs';
// Transparent, advisory-only comparison of bounded investigative choices.
// This is a fictional risk rubric, not a probability model or payer policy.
import {discover} from './discovery.mjs';
import {prioritize} from './engine.mjs';
import {ACTIONS,policyResearch} from './knowledge.mjs';
import {currentQuality,evidenceDigest} from './quality-control.mjs';
import {recordsForStage} from './scenario.mjs';
import {reminder} from './followup.mjs';

const choices={
 verify_authorization:['Verify authorization scope','Identify dates, services and remaining units.','Does not resolve imminent continuity risk; scope and payer rules still need verification.'],
 escalate_continuity_risk:['Escalate continuity risk to authorized staff','Protect time for a coordinated review of upcoming services.','Does not establish coverage or authorize care changes.'],
 verify_filing_deadline:['Verify filing deadline','Establish the applicable deadline and claim history before selecting a route.','The source date is only an alert; actual payer filing rules are unknown.'],
 request_submission_evidence:['Locate submission and receipt evidence','Distinguish clearinghouse acceptance from payer receipt.','Receipt alone does not establish timely filing or payment.'],
 verify_rejection:['Verify rejection details','Isolate the exact acknowledgement and current missing fields.','One-record review can miss a recurring shared cause.'],
 request_missing_information:['Request authorized missing-information review','Identify the source owner and required evidence without creating clinical content.','Owner response may take time; keep changes on hold.'],
 verify_denial:['Verify denial and remittance details','Distinguish the actual adjudication reason from an unconfirmed hypothesis.','Does not establish an appeal or correction route.'],
 review_policy_evidence:['Review applicable policy evidence','Identify the appropriate adjudication route and deadline after confirming scope.','Policy scope is unavailable in the simulator; no actual rule can be confirmed.'],
 investigate_shared_cause:['Investigate shared rejection cause','Compare all matching records and propose a small preventive validation sample.','Matching reasons do not prove a common configuration failure.'],
 verify_coverage:['Verify service-date coverage','Identify plan, network and benefit information before financial decisions.','Active coverage alone is not a payment guarantee.'],
 compare_payment_references:['Compare payment and remittance references','Identify candidate matches, duplicates or discrepancies.','A reference match does not authorize posting, refunds or balance changes.'],
 review_claim_history:['Review claim and payer history','Identify receipt, aging, prior actions and a supported next check.','History can be incomplete; avoid duplicate follow-up or submission.'],
 verify_submission_readiness:['Verify submission readiness','Confirm required source fields and outstanding evidence before any release.','Readiness does not establish payer acceptance or permission to submit.'],
 refresh_source:['Refresh and verify source','Avoid basing a decision on stale, incomplete or unsupported source data.','Work is paused until a complete current fictional snapshot is available.'],
 resolve_quality_hold:['Resolve advisory quality hold','Replace or verify the quarantined trace before relying on it.','No approval while the affected mode is held; a paid retry needs explicit user action.'],
 verify_receipt:['Verify pending operation receipt','Prevent duplicate simulator action or mistaken completion.','An uncertain receipt is not permission to repeat an action.'],
 escalate_supervisor:['Escalate to authorized supervisor','Bring an unresolved dependency, expired deadline or risk to human review.','Escalation is a recommendation, not a notification or external action.'],
 check_new_evidence:['Check for new evidence','Reassess a due reminder without repeating unchanged work.','No new action unless evidence or authorized instructions change.'],
 wait_for_evidence:['Wait for the internal reminder','Preserve the task and avoid duplicate follow-up.','Recheck earlier if an urgent deadline or new evidence emerges.'],
 defer_changes:['Hold billing changes','Avoid unsupported claims, postings, appeals, coverage or balance decisions.','The underlying issue remains open.']
};
const support=(id,disposition,reason)=>({id,label:choices[id][0],disposition,benefit:choices[id][1],tradeoff:choices[id][2],reason});
const qualification='Rule-based fictional decision support. Exposure is a source balance, not expected recovery, savings, loss or payment probability. No payer policy verified; no action authorized.';
function unavailable(reason,state,day){
 return {status:'source_hold',revision:state.lastSourceRevision??null,asOf:day,preferred:'refresh_source',preferredLabel:choices.refresh_source[0],reason,options:[support('refresh_source','first',reason),support('defer_changes','hold','Do not use unverified evidence.')],risks:['Source evidence is unavailable or stale.'],financial:null,deadline:null,basis:'source_unverified',experience:experienceForTask(state,null,{sourceStale:true}),policy:'unverified',requiresReview:true,execution:'disabled',qualification};
}
export function decisionPlan(state,task,day,{sourceStale=false}={}){
 try{
  if(sourceStale||state.active||!/^demo-stage-[0-3]$/.test(state.lastSourceRevision??''))return unavailable('Complete a current source scan before comparing actions.',state,day);
  const current=state.work.tasks.find(t=>t.id===task.id);
  const expected=discover(recordsForStage(Number(state.lastSourceRevision.at(-1)))).find(t=>t.id===task.id);
  if(!current||!expected||current.synthetic!==true||!['open','proposed','awaiting_followup','reviewed'].includes(current.status)||task.synthetic!==true||evidenceDigest(expected)!==evidenceDigest(current)||evidenceDigest(expected)!==evidenceDigest(task))return unavailable('Current task evidence does not match the fictional source revision.',state,day);
  const ranked=prioritize({...expected,status:current.status,followup:current.followup},day),days=ranked.days;
  const records=expected.evidence.map(e=>e.fields),types=ACTIONS[expected.type],quality=currentQuality(state,current);
  const followup=reminder(current,day);
  const urgent=days!==null&&days<=2;
  const deadline=expected.deadline?{date:expected.deadline,days,state:days<0?'passed':urgent?'urgent':days<=7?'approaching':'not_imminent',verified:false}:null;
  const risks=[];
  if(deadline)risks.push(days<0?'Source deadline has passed; recovery options and applicable rules are unverified.':urgent?'Source deadline is imminent; delaying review may narrow available options.':'Source deadline recorded; verify the applicable scope before relying on it.');
  else risks.push('No source deadline established; applicable timing remains unknown.');
  if(expected.type==='authorization'||expected.type==='eligibility')risks.push('Potential continuity-of-care or appointment disruption; authorized staff must coordinate options.');
  if(expected.type==='systemic_issue')risks.push('Repeated reason across '+expected.affected+' records in this practice; recurrence is possible, not a proven shared cause.');
  if(records.some(r=>r.signaturePresent===false||r.diagnosisPresent===false))risks.push('A required source field appears absent; authorized correction and validation are needed.');
  if(expected.type==='reconciliation')risks.push('Unmatched reference; duplicate posting or incorrect patient balance is possible if acted on without reconciliation.');
  if(expected.type==='ar_followup'||expected.type==='timely_filing')risks.push('Receipt or previous action may be unconfirmed; avoid repeating submission or follow-up blindly.');
  if(expected.type==='denial')risks.push('Denial reason is not a verified payer finding or evidence that an appeal will succeed.');
  const financial={illustrativeExposure:expected.exposure,affectedRecords:expected.affected,recoveryEstimate:null,meaning:expected.type==='reconciliation'?'Unmatched payment amount, not additional collectible revenue.':'Fictional source balance, not confirmed collectible revenue.'};
  let preferred,reason,status='compare',secondary=types,comparison=[];
  const pending=(state.executions||[]).some(j=>j.taskId===current.id&&j.status!=='verified');
  const escalation=quality.modes.some(m=>m.status==='passed'&&state.work.audit.find(e=>e.id===m.eventId)?.advisory?.decision==='escalate');
  if(pending){preferred='verify_receipt';status='receipt_hold';reason='An operation receipt is unverified; prevent a duplicate action.';}
  else if(quality.status==='hold'){preferred='resolve_quality_hold';status='quality_hold';reason='At least one current advisory failed independent quality checks.';}
  else if(current.status==='reviewed'){preferred='defer_changes';status='reviewed';reason='Task already reviewed; no repeat action without changed evidence.';}
  else if(current.status==='awaiting_followup'){
   status='waiting';preferred=urgent?'escalate_supervisor':followup&&followup.state==='upcoming'?'wait_for_evidence':'check_new_evidence';
   reason=urgent?'Source deadline overrides routine waiting; supervisor must reassess the dependency.':preferred==='wait_for_evidence'?'Internal reminder is not due and no new source evidence has been accepted.':'Internal reminder is due, overdue or missing; check for new evidence first.';
  }else if(current.blocked||escalation||days!==null&&days<0){
   status='escalate';preferred='escalate_supervisor';reason=current.blocked?'Required evidence is blocked; no billing changes should be considered.':escalation?'A verified advisory recommends escalation; preserve the more conservative decision.':'Source deadline passed; recoverability and applicable rules require supervisor review.';
  }else if(expected.type==='authorization'&&urgent){
   preferred='escalate_continuity_risk';reason='Authorization source end date is imminent; coordinate continuity review while verifying scope.';
  }else if(expected.type==='ar_followup'&&records.every(r=>r.status==='unsubmitted')){
   preferred='verify_submission_readiness';reason='Source shows an unsubmitted claim; examine readiness rather than treating it as payer AR.';
  }else{
   preferred=types[0];reason=expected.type==='systemic_issue'?'Multiple records share a rejection reason in the same practice; compare the shared pattern before individual correction.':expected.type==='timely_filing'?'Validate the deadline and receipt pathway before any correction or filing decision.':'Start with the observed workflow evidence before relying on a policy or payment conclusion.';
  }
  const experience=experienceForTask(state,current,{day});
  if(status==='compare'&&experience.feedback.some(f=>f.preferred===preferred&&f.feedback==='wrong_approach')){
   if(urgent){reason+=' A supervisor marked a similar approach unsuitable; escalate immediately while preserving this urgent source check.';}
   else{status='escalate';preferred='escalate_supervisor';reason='A supervisor marked the same investigative approach unsuitable in a matching fictional case. Compare current evidence with that feedback before choosing another approach.';}
  }else if(status==='compare'&&experience.feedback.some(f=>f.preferred===preferred&&f.feedback==='needs_more_evidence')){
   reason+=' Prior matching review needed more evidence; verify the missing prerequisites before relying on this approach.';
  }
  comparison.push(support(preferred,'first',reason));
  const isGate=status!=='compare';
  for(const id of secondary.filter(id=>id!==preferred))comparison.push(support(id,isGate?'blocked':'next',isGate?'Current dependency must be resolved first.':'Complementary investigation; use after the preferred check or in parallel if authorized.'));
  if(preferred!=='escalate_supervisor')comparison.push(support('escalate_supervisor','conditional','Escalate if evidence is missing, conflicting, the deadline is urgent or the issue exceeds authority.'));
  if(preferred!=='defer_changes')comparison.push(support('defer_changes','hold','Billing changes remain disabled regardless of which investigative option is preferred.'));
  const advisories=quality.modes.filter(m=>m.status==='passed').map(m=>{const a=state.work.audit.find(e=>e.id===m.eventId)?.advisory;return {mode:m.mode,decision:a.decision,action:a.action,aligned:a.decision==='escalate'?preferred==='escalate_supervisor':a.action===preferred};});
  return {status,revision:state.lastSourceRevision,asOf:day,preferred,preferredLabel:choices[preferred][0],reason,options:comparison,risks,financial,deadline,followup:followup??null,basis:advisories.length?'source_and_verified_advisory':'source_snapshot_only',experience,policy:policyResearch(expected).status,advisories,requiresReview:true,execution:'disabled',qualification};
 }catch{return unavailable('Decision evidence could not be validated; refresh the fictional source.',state,day);}
}
