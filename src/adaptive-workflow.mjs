// Bounded offline evidence-seeking rehearsal. No model, browser navigation,
// arbitrary input, mutable billing record, or execution authority.
import {assessWorkflow} from './workflow-assessment.mjs';
import {WORKFLOW_CASES} from './workflow-cases.mjs';

const context=id=>({workspace:'Demo Practice A',recordId:id,serviceDate:'2026-12-15',product:'DEMO-PLAN-A',service:'DEMO-SERVICE-A'});
const claim={diagnosis:true,signature:true,providerIdentifier:true};
const accepted={status:'accepted',reason:'none'};
const paid={status:'paid',nextCheck:null};
const processing={status:'processing',nextCheck:'2027-01-05'};
const remittance={status:'paid',reason:'none',reference:'DEMO-EFT-99',amountCents:36000};
const ledger={reference:'DEMO-EFT-99',amountCents:36000,posted:false};
function scenario(n,title,workflow,rows){
 const id='LAB-'+n,c=context(id);
 return {title,input:{synthetic:true,id,workflow,context:c,asOf:'2027-01-01',sources:rows.map(([kind,facts,overrides],i)=>({id:'EVD-'+n+'-'+String(i+1).padStart(2,'0'),kind,context:{...c,...overrides},observedOn:'2026-12-31',facts:{...facts}}))}};
}
const extra=[
 scenario(101,'Accepted claim → payer paid → exact ledger candidate','rejection',[['clearinghouse',accepted],['claim',claim],['payer_status',paid],['remittance',remittance],['ledger',ledger]]),
 scenario(102,'Payer paid but ledger unavailable','ar_followup',[['payer_status',paid],['remittance',remittance]]),
 scenario(103,'Payer paid with duplicate ledger candidates','ar_followup',[['payer_status',paid],['remittance',remittance],['ledger',ledger],['ledger',{...ledger,posted:true}]]),
 scenario(104,'Accepted claim → payer still processing','rejection',[['clearinghouse',accepted],['claim',claim],['payer_status',processing]]),
 scenario(105,'Payment evidence from the wrong practice','ar_followup',[['payer_status',paid],['remittance',remittance,{workspace:'Demo Practice B'}],['ledger',ledger]]),
 scenario(106,'Unfamiliar workflow without an approved playbook','unclassified',[])
];
const catalog=[...WORKFLOW_CASES,...extra];
const kinds={eligibility:['coverage'],rejection:['clearinghouse','claim'],denial:['remittance','authorization'],ar_followup:['payer_status'],documentation:['claim'],reconciliation:['remittance','ledger']};
const handoff=new Set(['scope_conflict','multiple_sources','date_conflict','duplicate_candidates','documentation_blocked','documentation_unknown','rejection_mismatch','amount_mismatch','reference_unmatched','authorization_unresolved','coverage_risk','benefit_risk']);
const knowledgeGap=new Set(['other_denial','coverage_incomplete','denial_unconfirmed','rejection_unknown','payment_unconfirmed','receipt_unconfirmed']);
export const adaptiveCases=()=>catalog.map(c=>({id:c.input.id,title:c.title,workflow:c.input.workflow}));
export function runAdaptiveCase(id,limit=6){
 if(!Number.isSafeInteger(limit)||limit<1||limit>6)throw Error('Invalid source budget');
 const item=catalog.find(c=>c.input.id===id);
 if(!item)throw Error('Unknown fictional case');
 const {sources,...input}=structuredClone(item.input);
 const visited=new Map(),trace=[];let workflow=input.workflow,assessment=null,requests=0;
 const finish=(status,next,owner)=>({id,title:item.title,status,workflow,requests,limit,trace,assessment,next,owner,requiresReview:true,execution:'disabled',policyStatus:'unverified',qualification:'Offline synthetic evidence selection only. Requests are simulated; no payer contact, clinical or billing changes.'});
 const phases=new Set();
 while(true){
  if(!Object.hasOwn(kinds,workflow))return finish('knowledge_gap','No approved workflow; ask a supervisor to classify the issue and identify an authorized evidence pathway.','Supervisor');
  if(phases.has(workflow))return finish('knowledge_gap','Workflow loop detected; review the evidence and next action.','Supervisor');
  phases.add(workflow);trace.push({type:'workflow',workflow,reason:'Assess available evidence against the current workflow.'});
  while(true){
   const scoped=kinds[workflow].flatMap(k=>visited.get(k)||[]);
   assessment=assessWorkflow({...input,workflow,sources:scoped});
   trace.push({type:'assessment',workflow,code:assessment.code,evidenceIds:assessment.evidenceIds,missing:assessment.missing});
   if(assessment.code!=='missing_evidence')break;
   const next=assessment.missing.find(k=>!visited.has(k));
   if(!next)return finish('missing_evidence',assessment.nextAction,'Evidence owner');
   if(requests>=limit)return finish('budget_exhausted','Evidence request limit reached; preserve the trace and obtain remaining evidence before proceeding.','Next investigation');
   // Request all responses of this kind together. Never choose a preferred
   // response silently or use data from an incompatible scope.
   const received=sources.filter(s=>s.kind===next);
   visited.set(next,received);requests++;
   trace.push({type:'request',workflow,kind:next,result:received.length?'observed':'unavailable',evidenceIds:received.map(s=>s.id)});
   // A missing prerequisite is an explicit hold, not permission to guess.
   if(!received.length)return finish('missing_evidence','Required '+next.replaceAll('_',' ')+' evidence was unavailable. Request it from the authorized evidence owner.','Evidence owner');
  }
  let nextWorkflow=null;
  if(workflow==='rejection'&&assessment.code==='receipt_unconfirmed')nextWorkflow='ar_followup';
  if(workflow==='ar_followup'&&assessment.code==='payment_reconcile')nextWorkflow='reconciliation';
  if(nextWorkflow){trace.push({type:'replan',workflow,to:nextWorkflow,reason:assessment.nextAction});workflow=nextWorkflow;continue;}
  if(handoff.has(assessment.code))return finish('supervisor_handoff',assessment.nextAction,'Supervisor');
  if(knowledgeGap.has(assessment.code))return finish('knowledge_gap',assessment.nextAction,'Supervisor');
  if(assessment.code==='wait_for_response')return finish('wait_for_evidence',assessment.nextAction,'Follow-up coordinator');
  return finish('review_ready',assessment.nextAction,'Supervisor');
 }
}

// Live queue guidance is deliberately separate from the practice exercises.
// Do not turn simulated observations into evidence for the current worklist.
const checks={
 authorization:['Matching authorization, service, provider, dates and units','Applicable renewal or extension pathway'],
 timely_filing:['Exact filing rule for the claim and service date','Clearinghouse acceptance and payer acknowledgement'],
 rejection:['Exact rejection acknowledgement and source field','Mapping/version history if source and rejection disagree'],
 denial:['Remittance with adjustment and remark details','Matching authorization or eligibility evidence and review pathway'],
 missing_documentation:['Missing field verified by authorized owner','Documentation completion and revalidation'],
 systemic_issue:['Comparable rejection records within this practice','Origin of shared mapping or configuration issue'],
 eligibility:['Date-specific coverage, product and network response','Service benefits, cost-sharing and authorization requirements'],
 reconciliation:['Remittance, bank reference and ledger match','Duplicate, adjustment and reversal checks'],
 ar_followup:['Payer acknowledgement and current claim status','Previous action and next response date']
};
export function adaptiveGuidance(task,plan){
 const base={requiresReview:true,execution:'disabled',policyStatus:'unverified',qualification:'Read-only investigative guidance. Missing prerequisites are not established by the demo.'};
 if(!plan||['unavailable','source_hold'].includes(plan.status))return {...base,status:'refresh_required',next:'Refresh the verified source.',evidenceNeeded:[]};
 if(plan.status!=='compare')return {...base,status:'dependency_hold',next:plan.reason,evidenceNeeded:[],preferred:plan.preferred};
 if(!Object.hasOwn(checks,task.type))return {...base,status:'knowledge_gap',next:'No approved workflow; ask a supervisor to classify the issue.',evidenceNeeded:[]};
 const evidenceNeeded=checks[task.type];
 return {...base,status:'investigate',next:plan.preferredLabel,evidenceNeeded,preferred:plan.preferred,ifConflict:'Stop and compare scope, timestamps and authoritative responses. Do not repeat a submission, post a payment, or infer a payer rule.'};
}
