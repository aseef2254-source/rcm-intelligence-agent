// Structured fictional evidence only. These evaluators identify investigative
// next steps, not payer coverage, liability, adjudication or financial decisions.
import {isDate} from './followup.mjs';
const oneOf=(...values)=>v=>values.includes(v);
const boolOrUnknown=oneOf(true,false,null);
const cents=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000000;
const ref=v=>typeof v==='string'&&/^DEMO-(EFT|TRACE)-[0-9]{2,6}$/.test(v);
const schemas={
 coverage:{status:oneOf('active','inactive','unknown'),effective:isDate,end:isDate,network:oneOf('in','out','unknown'),benefit:oneOf('listed','not_listed','unknown')},
 clearinghouse:{status:oneOf('accepted','rejected','unknown'),reason:oneOf('missing_diagnosis','missing_provider_id','unknown','none')},
 claim:{diagnosis:boolOrUnknown,signature:boolOrUnknown,providerIdentifier:boolOrUnknown},
 remittance:{status:oneOf('denied','paid','unknown'),reason:oneOf('authorization_unverified','coverage_unverified','other_unknown','none'),reference:ref,amountCents:cents},
 authorization:{status:oneOf('present','absent','unknown'),start:isDate,end:isDate,serviceMatch:boolOrUnknown},
 payer_status:{status:oneOf('received','processing','paid','not_found','unknown'),nextCheck: v=>v===null||isDate(v)},
 ledger:{reference:ref,amountCents:cents,posted:boolOrUnknown}
};
const required={
 eligibility:['coverage'],rejection:['clearinghouse','claim'],denial:['remittance','authorization'],
 ar_followup:['payer_status'],documentation:['claim'],reconciliation:['remittance','ledger']
};
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).sort().join(',')===[...keys].sort().join(',');
const demoContext=c=>exact(c,['workspace','recordId','serviceDate','product','service'])&&['Demo Practice A','Demo Practice B'].includes(c.workspace)&&/^LAB-[0-9]{3}$/.test(c.recordId)&&isDate(c.serviceDate)&&/^DEMO-PLAN-[AB]$/.test(c.product)&&/^DEMO-SERVICE-[AB]$/.test(c.service);
const scopeEqual=(a,b)=>Object.keys(a).every(k=>a[k]===b[k]);
function validate(input){
 if(!exact(input,['synthetic','id','workflow','context','asOf','sources'])||input.synthetic!==true||!/^LAB-[0-9]{3}$/.test(input.id)||!Object.hasOwn(required,input.workflow)||!demoContext(input.context)||input.id!==input.context.recordId||!isDate(input.asOf)||!Array.isArray(input.sources)||input.sources.length>12)throw Error('Invalid fictional case');
 const ids=new Set();
 for(const s of input.sources){
  if(!exact(s,['id','kind','context','observedOn','facts'])||typeof s.id!=='string'||!/^EVD-[0-9]{3}-[0-9]{2}$/.test(s.id)||ids.has(s.id)||!Object.hasOwn(schemas,s.kind)||!required[input.workflow].includes(s.kind)||!demoContext(s.context)||!isDate(s.observedOn)||!exact(s.facts,Object.keys(schemas[s.kind]))||Object.entries(schemas[s.kind]).some(([k,check])=>!check(s.facts[k])))throw Error('Invalid fictional evidence');
  ids.add(s.id);
 }
 return input;
}
export function assessWorkflow(input){
 const c=validate(input);
 const result=(code,finding,nextAction,used=[],missing=[])=>({code,finding,nextAction,evidenceIds:used.map(s=>s.id),missing,requiresReview:true,execution:'disabled',policyStatus:'unverified',qualification:'Fictional source observations only; no guarantee of coverage, payment or claim resolution.'});
 const wrong=c.sources.filter(s=>!scopeEqual(c.context,s.context)||s.observedOn>c.asOf);
 if(wrong.length)return result('scope_conflict','Evidence has a different scope or a future observation date.','Obtain correctly scoped, current evidence.',wrong);
 const grouped=Object.fromEntries(required[c.workflow].map(k=>[k,c.sources.filter(s=>s.kind===k)]));
 const dup=Object.entries(grouped).filter(([_,rows])=>rows.length>1);
 // Reconciliation deliberately handles duplicate ledger candidates separately.
 for(const [kind,rows] of dup)if(kind!=='ledger')return result('multiple_sources','More than one response for the same evidence type; no authoritative version established.','Resolve source conflict before using the response.',rows);
 const missing=Object.entries(grouped).filter(([_,rows])=>!rows.length).map(([k])=>k);
 if(missing.length)return result('missing_evidence','Required source evidence is incomplete.','Obtain the missing evidence; do not infer a result.',c.sources,missing);
 const f=kind=>grouped[kind][0].facts;const all=c.sources;
 switch(c.workflow){
 case 'eligibility':{
  const a=f('coverage');
  if(a.effective>a.end)return result('date_conflict','Coverage dates are internally inconsistent.','Request a corrected eligibility response.',all);
  if(c.context.serviceDate<a.effective||c.context.serviceDate>a.end||a.status==='inactive')return result('coverage_risk','The fictional response does not support active coverage on the service date.','Verify date-specific coverage and coordinate options with authorized staff.',all);
  if(a.status!=='active'||a.network==='unknown'||a.benefit==='unknown')return result('coverage_incomplete','Coverage or benefit information remains incomplete.','Verify exact product, provider network and service benefits.',all);
  if(a.network==='out'||a.benefit==='not_listed')return result('benefit_risk','The fictional response flags a network or service-benefit issue.','Review the specific plan and any applicable options; do not assign liability.',all);
  return result('coverage_observed','The fictional response reports active coverage, in-network status and a listed service.','Review authorization and cost-sharing separately; no payment guarantee.',all);
 }
 case 'rejection':{
  const a=f('clearinghouse'),b=f('claim');
  if(a.status==='accepted')return result('receipt_unconfirmed','Clearinghouse acceptance is not proof of payer receipt.','Obtain payer acknowledgement before deciding to resubmit.',all);
  if(a.status==='unknown')return result('rejection_unknown','No clear rejection status.','Get the exact acknowledgement.',all);
  if((a.reason==='missing_diagnosis'&&b.diagnosis===false)||(a.reason==='missing_provider_id'&&b.providerIdentifier===false))return result('missing_field_confirmed','The fictional rejection matches a missing source field.','Request authorized correction; validate before any submission.',all);
  return result('rejection_mismatch','The rejection is not corroborated by current source fields.','Investigate mapping, version or acknowledgement mismatch.',all);
 }
 case 'denial':{
  const a=f('remittance'),b=f('authorization');
  if(a.status!=='denied')return result('denial_unconfirmed','The remittance does not establish a denial.','Reconcile adjudication history.',all);
  if(a.reason!=='authorization_unverified')return result('other_denial','The remittance does not identify the authorization issue.','Review the actual reason and applicable policy.',all);
  if(b.status==='present'&&b.start<=c.context.serviceDate&&b.end>=c.context.serviceDate&&b.serviceMatch===true)return result('authorization_evidence_found','Fictional authorization evidence matches date and service despite the denial.','Verify scope and the correct payer review route; prepare evidence for review.',all);
  if(b.status==='present'&&b.start>b.end)return result('date_conflict','Authorization dates are inconsistent.','Obtain corrected authorization evidence.',all);
  return result('authorization_unresolved','Matching authorization evidence is not established.','Confirm authorization details and applicable review options; no appeal guarantee.',all);
 }
 case 'ar_followup':{
  const a=f('payer_status');
  if(a.status==='paid')return result('payment_reconcile','Payer status reports payment, not ledger posting.','Locate the remittance and reconcile the ledger.',all);
  if(a.status==='not_found'||a.status==='unknown')return result('receipt_unconfirmed','Payer receipt has not been established.','Locate acceptance and receipt evidence before repeating submission.',all);
  if(!a.nextCheck)return result('followup_unscheduled','No next-check date is recorded.','Set an internal follow-up target after supervisor review.',all);
  return a.nextCheck>c.asOf?result('wait_for_response','Next internal check is not due.','Preserve the date and avoid duplicate follow-up.',all):result('followup_due','Internal next-check date is due or overdue.','Check for a new response and document evidence.',all);
 }
 case 'documentation':{
  const a=f('claim'),absent=Object.keys(a).filter(k=>a[k]===false),unknown=Object.keys(a).filter(k=>a[k]===null);
  if(absent.length)return result('documentation_blocked','Required demo fields absent: '+absent.join(', ')+'.','Request completion by the authorized owner; do not create clinical content.',all,absent);
  if(unknown.length)return result('documentation_unknown','Required field state is unknown.','Verify completeness; keep billing readiness unconfirmed.',all,unknown);
  return result('fields_present','All three fictional fields are reported present.','Validate remaining billing requirements; not a release-to-bill decision.',all);
 }
 case 'reconciliation':{
  const a=f('remittance');
  if(a.status!=='paid')return result('payment_unconfirmed','Remittance does not report payment.','Confirm adjudication before reconciling.',all);
  const candidates=grouped.ledger.filter(s=>s.facts.reference===a.reference);
  if(candidates.length>1)return result('duplicate_candidates','Multiple ledger candidates share the fictional reference.','Investigate duplicates; do not select one automatically.',[grouped.remittance[0],...candidates]);
  if(!candidates.length)return result('reference_unmatched','No exact ledger reference matches.','Locate the payment by verified reference.',all);
  const b=candidates[0].facts;
  if(b.amountCents!==a.amountCents)return result('amount_mismatch','Exact reference but different amounts: '+(a.amountCents-b.amountCents)+' cents difference.','Review partial payments, adjustments or reversals; no posting.',[grouped.remittance[0],candidates[0]]);
  return result(b.posted===true?'already_posted':'match_candidate',b.posted===true?'Exact reference and amount; ledger reports posted.':'Exact reference and amount form a fictional match candidate.','Verify bank/ledger context and duplicate risk; no posting.',[grouped.remittance[0],candidates[0]]);
 }
 }
}
