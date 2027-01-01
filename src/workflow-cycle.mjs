import {resolveScope} from './client-scope.mjs';
// Connected lifecycle over the existing durable work/audit/receipt/reminder state.
// The only permitted write is the existing fictional investigation marker.
import {preventiveReport} from './preventive-intelligence.mjs';
import {decisionPlan} from './decision-intelligence.mjs';
import {currentQuality,evidenceDigest} from './quality-control.mjs';
import {canExecute,fingerprint} from './execution-contract.mjs';
import {prioritize} from './engine.mjs';
import {reminder,followupWindow} from './followup.mjs';
import {validateRecord} from './discovery.mjs';
import {executeApproved} from './execution.mjs';
import {reviewPersisted} from './runtime.mjs';

const spaces=['Demo Practice A','Demo Practice B'];
const sourceEvents=['source_discovered','source_changed','source_retired'];
const lanes=['refresh_required','receipt_review','wait_for_evidence','supervisor_handoff','investigation_pending','review_ready','marker_verified','reviewed_only','source_retired'];
const isHash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const qualification='Fictional investigation lifecycle only. Review, marker verification, and source retirement do not prove claim resolution, reimbursement, policy applicability, or delivery of a message.';
const actionNames=['approve_marker','approve_review','return'];
function monitoring(review,task,day,lastCompletedAt){
 if(!review)return null;
 const firstDue=followupWindow(task,review.at.slice(0,10)).defaultDate;
 const lastObserved=lastCompletedAt?.slice(0,10)??review.at.slice(0,10);
 const due=lastObserved>=firstDue?followupWindow(task,lastObserved).defaultDate:firstDue;
 return {due,lastObserved,state:due<day?'overdue':due===day?'due':'upcoming',reason:'Monitor source for a changed outcome; no repeated billing action.',internalOnly:true};
}
function oneCase(state,task,day,verified){
 const history=state.work.audit.filter(e=>e.taskId===task.id&&e.workspace===task.workspace);
 const source=history.findLast(e=>sourceEvents.includes(e.event));
 const events=source?history.filter(e=>e.id>=source.id):[];
 const proposal=events.findLast(e=>e.event==='proposal_created');
 const review=events.findLast(e=>e.event==='review_approve'||e.event==='review_return');
 const pending=(state.executions||[]).find(j=>j.taskId===task.id&&j.workspace===task.workspace&&j.status!=='verified');
 const receipt=(state.executions||[]).findLast(j=>j.taskId===task.id&&j.workspace===task.workspace&&j.proposalToken===proposal?.id&&j.status==='verified'&&j.reviewApplied===true);
 const plan=decisionPlan(state,task,day,{sourceStale:!verified});
 const quality=currentQuality(state,task);
 const rehearsal=quality.modes.find(m=>m.mode==='rehearsal'&&m.status==='passed');
 const advisory=rehearsal?events.find(e=>e.id===rehearsal.eventId)?.advisory:null;
 const followup=reminder(task,day);
 const p=prioritize(task,day);
 let lane,reason,actions=[],watch=null;
 if(!verified||!source||source.event==='source_retired'||plan.status==='source_hold'){
  lane='refresh_required';reason='Complete a verified current source scan before taking action.';
 }else if(pending){lane='receipt_review';reason='An approved marker has an unverified receipt. Check the same operation before any retry.';}
 else if(task.status==='reviewed'){
  lane=receipt?'marker_verified':'reviewed_only';reason=receipt?'The internal marker was independently verified; remain alert to changed source evidence.':'The investigation review was recorded; billing outcome remains unverified.';watch=monitoring(review,task,day,state.lastCompletedAt);
 }else if(task.status==='awaiting_followup'){
  lane='wait_for_evidence';reason=plan.reason;
 }else if(task.blocked||plan.status!=='compare'||quality.status==='hold'||plan.advisories?.some(a=>!a.aligned)){
  lane='supervisor_handoff';reason=plan.advisories?.some(a=>!a.aligned)&&plan.status==='compare'?'Investigative recommendations differ from the current risk-based plan. Supervisor must resolve before guided approval.':plan.reason;
 }else if(task.status!=='proposed'||!proposal||!advisory||advisory.decision!=='recommend'||quality.status!=='passed'){
  lane='investigation_pending';reason='Run a managed shift or read-only investigation to obtain current, verified evidence.';
 }else{
  lane='review_ready';reason='Current evidence and rehearsal recommendation passed quality checks. Only an explicitly approved internal review or marker is available.';
  actions.push('approve_review');if(canExecute(task))actions.push('approve_marker');
 }
 if(verified&&source&&plan.status!=='source_hold'&&task.status==='proposed'&&proposal&&!pending)actions.push('return');
 const token=actions.length?fingerprint({id:task.id,workspace:task.workspace,day,revision:state.lastSourceRevision,source:source.id,proposal:proposal.id,evidence:evidenceDigest(task),lane,actions,preferred:plan.preferred,quality:quality.modes,advisory:advisory??null,review:review?.id??null}):null;
 return {taskId:task.id,workspace:task.workspace,title:task.title,type:task.type,priority:p.priority,revision:state.lastSourceRevision,generation:source?.id??null,reopened:source?.event==='source_changed',lane,reason,actions,token,proposalToken:proposal?.id??null,policyStatus:'unverified',preferred:plan.preferred,sourceEvidenceIds:task.evidence.map(e=>e.recordId),advisoryVerified:!!advisory,followup,monitoring:watch,operationId:pending?.operationId??receipt?.operationId??null,history:events.filter(e=>sourceEvents.includes(e.event)||['proposal_created','advisory_investigation','quality_hold','quality_repaired','review_approve','review_return','execution_approved','execution_verified','execution_uncertain','followup_scheduled','followup_rescheduled','followup_closed'].includes(e.event)).map(e=>({id:e.id,event:e.event,at:e.at})),qualification};
}
export function workflowCycle(state,day,{workspace='',sourceStale=false}={}){
 workspace=resolveScope(state.clientScope,workspace);
 if(workspace&&!spaces.includes(workspace))throw Error('Invalid workflow scope');
 const verified=preventiveReport(state,day,{workspace,sourceStale}).status==='available';
 const rows=state.work.tasks.filter(t=>!workspace||t.workspace===workspace).map(t=>oneCase(state,t,day,verified));
 // Retired cases stay visible as history, never as recovered revenue.
 const latest=new Map();
 for(const e of state.work.audit)if(sourceEvents.includes(e.event)&&(!workspace||e.workspace===workspace))latest.set(e.workspace+'|'+e.taskId,e);
 for(const e of latest.values())if(e.event==='source_retired'&&!rows.some(r=>r.taskId===e.taskId&&r.workspace===e.workspace)){
  const past=state.work.audit.filter(x=>x.taskId===e.taskId&&x.workspace===e.workspace&&x.id<e.id);
  rows.push({taskId:e.taskId,workspace:e.workspace,title:past.findLast(x=>['source_discovered','source_changed'].includes(x.event))?.note??'Retired fictional source item',lane:'source_retired',reason:'No longer in the last verified worklist. This does not establish why or whether revenue was collected.',generation:e.id,retiredAt:e.at,actions:[],token:null,policyStatus:'unverified',history:[{id:e.id,event:e.event,at:e.at}],qualification});
 }
 rows.sort((a,b)=>Number(a.lane==='source_retired')-Number(b.lane==='source_retired')||(a.priority??'P3').localeCompare(b.priority??'P3')||a.taskId.localeCompare(b.taskId));
 const totals=Object.fromEntries(lanes.map(k=>[k,rows.filter(r=>r.lane===k).length]));
 return {status:verified?'available':'refresh_required',revision:state.lastSourceRevision??null,scope:workspace||'All demo practices',asOf:day,rows,totals,monitoringDue:rows.filter(r=>r.monitoring&&r.monitoring.state!=='upcoming').length,qualification};
}
export function scopeWorkflowCycle(cycle,workspace=''){
 if(!workspace)return cycle;
 if(!spaces.includes(workspace))throw Error('Invalid workflow scope');
 const rows=cycle.rows.filter(r=>r.workspace===workspace);
 return {...cycle,scope:workspace,rows,totals:Object.fromEntries(lanes.map(k=>[k,rows.filter(r=>r.lane===k).length])),monitoringDue:rows.filter(r=>r.monitoring&&r.monitoring.state!=='upcoming').length};
}
export async function applyWorkflowDecision({store,adapter,id,token,decision,note,now,guard,writeGuard=()=>{},actor='Demo supervisor'}){
 if(typeof id!=='string'||!isHash(token)||!actionNames.includes(decision)||typeof note!=='string'||!note.trim()||note.length>500||!Number.isFinite(Date.parse(now)))throw Error('Invalid workflow decision');
 now=new Date(now).toISOString();
 const day=now.slice(0,10),initial=await store.read(),first=workflowCycle(initial,day).rows.find(r=>r.taskId===id);
 if(!first||first.token!==token||!first.actions.includes(decision))throw Error('Stale or ineligible workflow decision');
 // The execution/review primitive holds the runtime lock when this guard runs.
 // Check the same evidence and decision again, not the earlier unlocked read.
 const checked=async()=>{
  await guard?.();
  const state=await store.read(),packet=workflowCycle(state,day).rows.find(r=>r.taskId===id);
  if(!packet||packet.token!==token||!packet.actions.includes(decision)||packet.proposalToken!==first.proposalToken)throw Error('Stale or ineligible workflow decision');
  if(await adapter.readRevision()!==packet.revision)throw Error('Stale workflow source revision');
  const task=state.work.tasks.find(t=>t.id===id);
  for(const evidence of task.evidence){
   const read=validateRecord(await adapter.readRecord(evidence.recordId));
   if(read.id!==evidence.recordId||read.workspace!==task.workspace||fingerprint(read)!==fingerprint(evidence.fields))throw Error('Stale workflow source evidence');
  }
  if(await adapter.readRevision()!==packet.revision)throw Error('Stale workflow source revision');
  await guard?.();
 };
 if(decision==='approve_marker')return executeApproved({store,adapter,id,token:first.proposalToken,note,now,guard:checked,writeGuard});
 const state=await reviewPersisted(store,id,actor,decision==='return'?'return':'approve',note,now,first.proposalToken,checked);
 return {kind:'review_recorded',state};
}
