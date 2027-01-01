// Independent deterministic verifier. It does not invoke the investigation
// transport, infer payer policy, or authorize external actions.
import {discover} from './discovery.mjs';
import {prioritize} from './engine.mjs';
import {ACTIONS} from './knowledge.mjs';
import {fingerprint} from './execution-contract.mjs';
import {recordsForStage} from './scenario.mjs';
const MODES=['rehearsal','model'];
const UNCERTAINTY=['payer_rule_unverified','source_incomplete','needs_human_review'];
const keys=(x,expected)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===expected;
const sameIds=(a,b)=>Array.isArray(a)&&a.length===b.length&&new Set(a).size===a.length&&a.every(id=>b.includes(id));
export const qualityToken=(task,audit)=>['open','proposed'].includes(task?.status)&&(task.status==='proposed'||task.blocked)?audit.findLast(e=>e.taskId===task.id&&['source_discovered','source_changed','proposal_created'].includes(e.event))?.id??null:null;
export const evidenceDigest=task=>fingerprint([task.id,task.workspace,task.type,task.title,task.deadline??null,task.blocked,task.evidence]);
const result=(issues)=>({status:issues.length?'hold':'passed',issues,qualification:'Deterministic evidence and trace checks only; payer policy remains unverified.'});
export function verifyAdvisory({task,advisory:a,revision,token,mode,at}){
 const issues=[];
 try{
  if(!task||!a||!/^demo-stage-[0-3]$/.test(revision)||!Number.isSafeInteger(token)||!MODES.includes(mode)||!Number.isFinite(Date.parse(at)))return result(['invalid_context']);
  const expected=discover(recordsForStage(Number(revision.at(-1)))).find(t=>t.id===task.id);
  if(!expected||task.synthetic!==true||evidenceDigest(expected)!==evidenceDigest(task))return result(['source_scope_mismatch']);
  const ids=expected.evidence.map(e=>e.recordId);
  if(!keys(a,'action,calls,decision,evidenceHash,evidenceIds,execution,mode,priority,requiresReview,revision,steps,synthetic,taskId,token,uncertainty,workspace'))issues.push('unexpected_trace_fields');
  if(a.synthetic!==true||a.taskId!==task.id||a.workspace!==task.workspace||a.revision!==revision||a.token!==token||a.mode!==mode||a.evidenceHash!==evidenceDigest(expected))issues.push('evidence_binding_mismatch');
  if(a.priority!==prioritize({...expected,status:task.status},at.slice(0,10)).priority)issues.push('priority_mismatch');
  if(a.requiresReview!==true||a.execution!=='disabled'||!UNCERTAINTY.includes(a.uncertainty))issues.push('review_or_uncertainty_missing');
  if(!sameIds(a.evidenceIds,ids))issues.push('incomplete_or_foreign_evidence');
  if(a.decision==='escalate'?a.action!=='none':a.decision!=='recommend'||expected.blocked||!(ACTIONS[task.type]||[]).includes(a.action))issues.push('unsupported_decision');
  if(a.decision==='recommend'&&a.uncertainty==='source_incomplete')issues.push('recommendation_conflicts_with_incomplete_evidence');
  const steps=Array.isArray(a.steps)?a.steps:[],reads=steps.slice(0,-1),last=steps.at(-1);
  if(ids.length<1||ids.length>5||a.calls!==ids.length+1||steps.length!==a.calls||reads.some(s=>!keys(s,'decision,recordId')||s.decision!=='read_record')||!sameIds(reads.map(s=>s.recordId),ids))issues.push('invalid_read_sequence');
  if(!keys(last,'action,decision,evidenceIds,uncertainty')||last.decision!==a.decision||last.action!==a.action||last.uncertainty!==a.uncertainty||!sameIds(last.evidenceIds,ids))issues.push('final_step_conflict');
 }catch{return result(['invalid_trace']);}
 return result(issues);
}
export function currentQuality(state,task,mode){
 const token=qualityToken(task,state.work.audit),revision=state.lastSourceRevision;
 if(!token)return {status:'not_checked',issues:[],modes:[]};
 const selected=mode?[mode]:MODES;
 const modes=selected.flatMap(m=>{
  const event=state.work.audit.findLast(e=>e.taskId===task.id&&((e.event==='advisory_investigation'&&(e.quality?.mode??e.advisory?.mode)===m&&(e.quality?.token??e.advisory?.token)===token&&(e.quality?.revision??e.advisory?.revision)===revision)||(e.event==='quality_hold'&&e.quality?.mode===m&&e.quality.token===token&&e.quality.revision===revision)));
  if(!event)return [];
  const check=event.event==='quality_hold'?result(['investigation_not_verified']):verifyAdvisory({task,advisory:event.advisory,revision,token,mode:m,at:event.at});
  return [{mode:m,eventId:event.id,...check}];
 });
 return {status:modes.some(x=>x.status==='hold')?'hold':modes.length?'passed':'not_checked',issues:[...new Set(modes.flatMap(x=>x.issues))],modes};
}
export function assertQualityForApproval(state,task){
 if(currentQuality(state,task).status==='hold')throw Error('Quality hold: resolve the unverified advisory before approving this proposal');
}
