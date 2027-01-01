// Original preventive RCM workday handoff. Fictional records only.
// No messages, clinical documentation, claim submissions or payment actions.
import {rank} from './engine.mjs';
import {decisionPlan} from './decision-intelligence.mjs';
import {decisionBrief} from './knowledge.mjs';
import {preventiveReport} from './preventive-intelligence.mjs';
const channels={
 timely_filing:['Billing reviewer','Confirm the applicable filing deadline and locate submission/receipt evidence before deciding on the next filing action.'],
 authorization:['Authorization coordinator','Please verify the authorization scope, dates, service and units, and coordinate upcoming service continuity with authorized staff.'],
 eligibility:['Intake / insurance reviewer','Please verify the service-date coverage, plan and network, benefits and any authorization requirements. No patient responsibility is confirmed.'],
 rejection:['Billing reviewer','Please review the exact rejection acknowledgement and compare the reported issue against current source fields before choosing a correction pathway.'],
 systemic_issue:['Billing reviewer','Please compare the matching rejection reasons across these records and trace the possible upstream issue. Validate an authorized correction on a small sample before wider changes.'],
 denial:['AR / denial reviewer','Please review the remittance and claim history, verify the actual denial reason and applicable review deadline, then determine the appropriate payer review route.'],
 missing_documentation:['Authorized documentation owner','Please review the missing required documentation fields and complete them through the authorized clinical workflow where appropriate. Keep billing on hold until verified.'],
 reconciliation:['Payment reconciliation reviewer','Please compare the remittance, amount and exact payment reference against authorized ledger evidence. Check for duplicates, reversals or differences before any posting.'],
 ar_followup:['AR reviewer','Please review claim receipt, payer response and prior follow-up before deciding the next check. Avoid repeating submission or follow-up without new evidence.']
};
const show=v=>typeof v==='boolean'?v?'yes':'no':String(v).replaceAll('_',' ');
function draft(task,plan,row,day){
 const facts=decisionBrief(task).sourceFacts.map(f=>f.recordId+': '+f.observations.map(o=>o.name+' = '+show(o.value)).join('; '));
 const blocked=['receipt_hold','quality_hold','source_hold','reviewed','waiting'].includes(plan.status)||row.outcome==='deferred_limit';
 let [owner,request]=channels[task.type];
 if(plan.status==='escalate'&&task.type!=='missing_documentation'){owner='Supervisor';request=plan.preferredLabel+'. '+request;}
 if(plan.preferred==='verify_submission_readiness'){owner='Billing reviewer';request='Please verify submission readiness, required source fields and remaining billing requirements before claim release. This is not payer AR.';}
 if(plan.status==='waiting'){owner=plan.preferred==='escalate_supervisor'?'Supervisor':'Evidence follow-up coordinator';request=plan.preferredLabel+'. No repeat outreach without new evidence or authorized instructions.';}
 if(plan.status==='quality_hold'||plan.status==='receipt_hold'){owner='Supervisor';request=plan.preferredLabel+'. No further action until resolved.';}
 if(row.outcome==='deferred_limit'){owner='Next shift';request='Retain in the backlog; the investigation limit was reached.';}
 const priorityReason=task.days!==null?task.days<0?'Recorded source date passed; verify options immediately.':task.days<=2?'Recorded source date is imminent; review today.':'Recorded source date: '+task.deadline+'; verify applicability.':task.type==='systemic_issue'?'Repeated matching reasons; investigate shared cause before individual corrections.':plan.reason;
 const draftText=blocked?null:'Hi team,\n\nCould you please review the following fictional '+task.title.toLowerCase()+'?\n'+facts.join('\n')+'\n\n'+request+'\n\n'+(task.priority==='P0'?'Please prioritize this for review today. ':'')+'Please share the verified findings and next steps so we can avoid repeat issues. Thank you.';
 return {taskId:task.id,priority:task.priority,workflow:task.type,title:task.title,recordIds:task.evidence.map(e=>e.recordId),owner,priorityReason,sourceFacts:facts,workPerformed:row.outcome,nextAction:request,
  note:'Fictional review '+day+'. '+facts.join(' | ')+'. '+plan.reason+' Next: '+request+' No external action taken.',
  messageDraft:draftText,hold:blocked,followup:plan.followup?.due??null,sourceDeadline:task.deadline??null};
}
export function replicaShift(state,day,{sourceStale=false,workspace,transport,armed=false}={}){
 const unavailable=reason=>({status:'unavailable',reason,items:[],externalActions:0});
 if(transport!=='attached-readonly'||!armed||sourceStale||state.active||state.activeWorkload||!['Demo Practice A','Demo Practice B'].includes(workspace)||state.clientScope!==workspace)return unavailable('Connect and arm the dedicated fictional browser, then run a complete managed shift.');
 const latest=state.workloadRuns?.at(-1),scan=state.runs?.at(-1);
 if(!latest||latest.status!=='completed'||latest.sourceStale||latest.revision!==state.lastSourceRevision||latest.scope!==workspace||latest.scanId!==scan?.id||scan.status!=='completed'||latest.startedAt.slice(0,10)!==day)return unavailable('Run the current fictional workday through the browser before preparing the handoff.');
 if(preventiveReport(state,day,{workspace}).status!=='available')return unavailable('Current source evidence could not be verified.');
 const rows=new Map(latest.rows.map(r=>[r.taskId,r]));
 if(rows.size!==latest.rows.length||latest.rows.some(r=>r.workspace!==workspace||['failed','not_processed'].includes(r.outcome)))return unavailable('Workload history is incomplete or inconsistent.');
 const items=[];
 for(const task of rank(state.work.tasks,day,workspace)){
  const row=rows.get(task.id),plan=decisionPlan(state,task,day);
  if(!row||plan.status==='source_hold'||!channels[task.type])return unavailable('A current task is missing verified workload evidence.');
  items.push(draft(task,plan,row,day));
 }
 return {status:'ready',asOf:day,workspace,revision:latest.revision,items,externalActions:0,urgent:items.filter(i=>i.priority==='P0').length,prepared:items.filter(i=>['investigated','reused'].includes(i.workPerformed)).length,
  summary:items.length+' open work items · '+items.filter(i=>i.priority==='P0').length+' urgent · '+items.filter(i=>i.messageDraft).length+' unsent review drafts',
  qualification:'Fictional browser workday only. Source facts are observed; suggestions and message drafts are not sent, and no claim is corrected, submitted, paid or posted.'};
}
