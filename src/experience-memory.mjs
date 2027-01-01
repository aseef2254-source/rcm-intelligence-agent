// Bounded, workspace-scoped fictional experience. Historical observations and
// feedback are never current evidence, payer policy, or proof of causation.
import {discover} from './discovery.mjs';
import {fingerprint} from './execution-contract.mjs';
import {evidenceDigest} from './quality-control.mjs';
import {recordsForStage} from './scenario.mjs';
import {scopedRecords,CLIENTS} from './client-scope.mjs';
import {ACTIONS} from './knowledge.mjs';
const stage=revision=>typeof revision==='string'&&/^demo-stage-[0-3]$/.test(revision)?Number(revision.at(-1)):-1;
const exactSnapshot=(records)=>fingerprint([...records].sort((a,b)=>a.id.localeCompare(b.id)));
const validDate=at=>typeof at==='string'&&Number.isFinite(Date.parse(at));
const qualification='Historical fictional observations and supervisor feedback only. A reviewed task, changed source status or absent record does not prove payment, resolution or that a prior action caused the change. No model training or payer policy verification.';
export const FEEDBACK=['not_assessed','useful','needs_more_evidence','wrong_approach'];
export const validFeedback=(value,decision)=>value==='not_assessed'||decision==='approve'&&value==='useful'||decision==='return'&&['needs_more_evidence','wrong_approach'].includes(value);
const ids=t=>t.evidence.map(e=>e.recordId).sort();
function family(t){
 const records=t.evidence.map(e=>e.fields);
 if(['rejection','systemic_issue'].includes(t.type))return 'rejection:'+(records[0].rejectionReason||'unknown');
 if(t.type==='denial')return 'denial:'+(records[0].denialReason||'unknown');
 if(t.type==='ar_followup')return 'ar_followup:'+records[0].status;
 if(t.type==='missing_documentation')return 'missing_documentation:'+[records.some(r=>r.diagnosisPresent===false)?'diagnosis':'',records.some(r=>r.signaturePresent===false)?'signature':''].filter(Boolean).join('+');
 return t.type;
}
const canonical=(revision,id)=>stage(revision)>=0?discover(recordsForStage(stage(revision))).find(t=>t.id===id):null;
export function validObservation(o){
 try{return o&&Object.keys(o).sort().join(',')===(o.workspace?'at,evidenceHash,revision,workspace':'at,evidenceHash,revision')&&(!o.workspace||Object.values(CLIENTS).includes(o.workspace))&&stage(o.revision)>=0&&validDate(o.at)&&o.evidenceHash===exactSnapshot(scopedRecords(stage(o.revision),o.workspace));}catch{return false;}
}
export function verifiedObservation(records,revision,at,workspace=''){
 if(stage(revision)<0||!validDate(at))return null;
 const evidenceHash=exactSnapshot(records);
 return evidenceHash===exactSnapshot(scopedRecords(stage(revision),workspace))?{revision,at,evidenceHash,...(workspace?{workspace}:{})}:null;
}
export function recordObservation(previous,records,revision,at,workspace=''){
 const history=Array.isArray(previous)?previous.filter(o=>validObservation(o)&&(o.workspace??'')===workspace):[];
 const observation=verifiedObservation(records,revision,at,workspace);
 if(!observation||history.some(o=>o.revision===revision))return history;
 return [...history,observation].slice(-4);
}
const blank=(status)=>({status,priorRevisions:[],priorDistinctRecords:0,otherRecords:0,priorRecordIds:[],sourceChanges:[],feedback:[],guidance:'No verified matching history available; rely on the current source.',qualification});
function checkedTask(state,task){
 const c=canonical(state.lastSourceRevision,task?.id);
 const current=state.work.tasks.find(t=>t.id===task?.id);
 return c&&current?.synthetic===true&&task?.synthetic===true&&evidenceDigest(c)===evidenceDigest(current)&&evidenceDigest(c)===evidenceDigest(task)?c:null;
}
const allowedPreferred=(t,preferred)=>ACTIONS[t.type]?.includes(preferred)||['escalate_supervisor','escalate_continuity_risk','resolve_quality_hold','verify_receipt','check_new_evidence','wait_for_evidence','defer_changes'].includes(preferred);
export function feedbackContext(state,task,plan,decision,feedback){
 if(!validFeedback(feedback,decision))throw Error('Invalid experience feedback for review decision');
 const c=checkedTask(state,task);
 if(!c||state.active||plan.revision!==state.lastSourceRevision||plan.status==='source_hold'||!allowedPreferred(c,plan.preferred)||!(state.experienceObservations||[]).some(o=>validObservation(o)&&o.revision===state.lastSourceRevision)){
  if(feedback!=='not_assessed')throw Error('Current verified decision context required for experience feedback');
  return null;
 }
 return {revision:state.lastSourceRevision,family:family(c),evidenceHash:evidenceDigest(c),preferred:plan.preferred,feedback,decision};
}
function historicalFeedback(state,c,revision,observations,day){
 const matched=[];
 for(const e of state.work.audit){
  const x=e.experience;
  if(!x||!['review_approve','review_return'].includes(e.event)||e.workspace!==c.workspace||x.family!==family(c)||!validDate(e.at)||day&&e.at.slice(0,10)>day||stage(x.revision)<0||stage(x.revision)>stage(revision))continue;
  const observed=observations.find(o=>o.revision===x.revision);
  if(!observed||Date.parse(e.at)<Date.parse(observed.at)||!validFeedback(x.feedback,x.decision)||e.event!=='review_'+x.decision)continue;
  const prior=canonical(x.revision,e.taskId);
  if(!prior||prior.workspace!==c.workspace||family(prior)!==x.family||evidenceDigest(prior)!==x.evidenceHash||!allowedPreferred(prior,x.preferred))continue;
  if(x.revision===revision&&e.taskId===c.id)continue;
  matched.push({eventId:e.id,taskId:e.taskId,revision:x.revision,at:e.at,recordIds:ids(prior),preferred:x.preferred,feedback:x.feedback,decision:x.decision});
 }
 // Keep only latest feedback for the same case/evidence context, not repeated reviews.
 const unique=new Map();
 for(const e of matched)unique.set(e.taskId+'|'+e.revision,e);
 return [...unique.values()].reverse().slice(0,12);
}
export function experienceForTask(state,task,{sourceStale=false,day}={}){
 try{
  if(sourceStale||state.active)return blank('source_hold');
  const c=checkedTask(state,task),revision=state.lastSourceRevision;
  if(!c)return blank('source_hold');
  const observations=(state.experienceObservations||[]).filter(o=>validObservation(o)&&(!day||o.at.slice(0,10)<=day));
  if(!observations.some(o=>o.revision===revision))return blank('not_observed');
  const previous=observations.filter(o=>stage(o.revision)<stage(revision)).sort((a,b)=>stage(a.revision)-stage(b.revision));
  const prior=new Map(),revisions=[];
  for(const o of previous){
   const records=scopedRecords(stage(o.revision),state.clientScope);
   const cases=discover(records).filter(t=>t.workspace===c.workspace&&family(t)===family(c));
   if(cases.length)revisions.push(o.revision);
   for(const item of cases)for(const e of item.evidence)prior.set(e.recordId,{recordId:e.recordId,revision:o.revision,status:e.fields.status});
  }
  const currentRecords=new Map(recordsForStage(stage(revision)).filter(r=>r.workspace===c.workspace).map(r=>[r.id,r]));
  const sourceChanges=[...prior.values()].flatMap(p=>{const r=currentRecords.get(p.recordId);return !r||r.status!==p.status?[{...p,currentStatus:r?.status??'not_present',interpretation:r?'source_status_changed':'absent_from_current_source'}]:[];});
  const currentIds=new Set(ids(c)),otherRecords=[...prior.keys()].filter(id=>!currentIds.has(id)).length;
  const feedback=historicalFeedback(state,c,revision,observations,day);
  let guidance='No matching prior case; use current evidence and the decision checklist.';
  if(feedback.some(f=>f.feedback==='wrong_approach'))guidance='A supervisor returned a similar approach as unsuitable; compare the evidence and escalate if the same approach is proposed.';
  else if(feedback.some(f=>f.feedback==='needs_more_evidence'))guidance='A similar review needed more evidence; explicitly check the new source and missing prerequisites.';
  else if(feedback.some(f=>f.feedback==='useful'))guidance='A supervisor found a similar decision useful; reuse the investigative checklist only after checking current evidence.';
  else if(prior.size)guidance='Similar source records were observed before; compare recurring causes, changed status and current prerequisites before action.';
  return {status:'available',family:family(c),priorRevisions:revisions,priorDistinctRecords:prior.size,otherRecords,priorRecordIds:[...prior.keys()].sort(),sourceChanges,feedback,guidance,qualification};
 }catch{return blank('source_hold');}
}
