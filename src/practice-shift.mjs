// Browser-compatible, deterministic training exercise. No HTTP, credentials,
// external computer use, billing mutations, real model calls or human approvals.
import {rank} from './engine.mjs';
import {discover,validateRecord} from './discovery.mjs';
import {decisionBrief} from './knowledge.mjs';
import {recordsForStage,stageInfo} from './scenario.mjs';
const stable=x=>x===undefined?'undefined':x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?'['+x.map(stable).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';
const copy=x=>structuredClone(x);
const evidenceKey=t=>stable([t.id,t.workspace,t.type,t.deadline,t.blocked,t.evidence]);
const eligible=t=>t.status==='proposed'&&!t.blocked&&t.evidence?.length===1;
const demoWorkspaces=['Demo Practice A','Demo Practice B'];
// Independent fictional portal, separate from the agent worklist. Only the
// built-in scenarios are loaded; the sole mutation is an internal marker.
export function createPracticePortal(initialStage=0){
 let stage=initialStage,records=recordsForStage(stage),ledger=[],attempted=new Set();
 const find=id=>records.find(r=>r.id===id);
 const receipt=key=>copy(ledger.find(r=>r.key===key)||null);
 return Object.freeze({
  get stage(){return stage},
  advance(next){if(next!==stage+1||!stageInfo(stage).canAdvance)throw Error('Invalid stage transition');records=recordsForStage(next);stage=next},
  snapshot(){return copy(records)},
  readRecord(id){const r=find(id);if(!r)throw Error('Source record unavailable');return copy(r)},
  readReceipt:receipt,
  attempts(key){return attempted.has(key)},
  writeMarker(task,key){
   const original=discover(records).find(t=>t.id===task.id);
   if(!original||!eligible(task)||original.synthetic!==true||evidenceKey(original)!==key||evidenceKey(task)!==key)throw Error('Unsupported or stale practice marker');
   const existing=receipt(key);if(existing)return existing;
   if(attempted.has(key))throw Error('Prior attempt must be investigated');attempted.add(key);
   const record=find(task.evidence[0].recordId);
   const result={id:'PRACTICE-'+String(ledger.length+1).padStart(4,'0'),key,synthetic:true,action:'internal_investigation_marker',taskId:task.id,recordId:record.id,workspace:record.workspace,stage,recordedOn:stageInfo(stage).date};
   ledger.push(result);return copy(result);
  },
  markers(){return copy(ledger)}
 });
}
function validReceipt(r,t,key){return r?.synthetic===true&&r.action==='internal_investigation_marker'&&r.key===key&&r.taskId===t.id&&r.recordId===t.evidence[0].recordId&&r.workspace===t.workspace&&/^PRACTICE-\d{4,}$/.test(r.id)}
// Bounded queue pass: source recheck, explain, annotate only eligible tasks,
// independently read back, stop on uncertain write, never mark a claim reviewed.
export function runPracticeShift({work,portal,stage,workspace='',limit=12}){
 if(!Number.isInteger(limit)||limit<1||limit>12||workspace&&!demoWorkspaces.includes(workspace)||portal.stage!==stage)throw Error('Invalid practice shift scope');
 const today=stageInfo(stage).date,queue=rank(work.tasks,today,workspace||undefined),items=[];
 let stopped=false;
 for(const task of queue.slice(0,limit)){
  const item={taskId:task.id,title:task.title,workspace:task.workspace,priority:task.priority,score:task.score,reasons:task.reasons,records:[],steps:[],status:'review_required',recommendation:task.recommendation};items.push(item);
  const key=evidenceKey(task);
  try{
   if(portal.stage!==stage)throw Error('Source stage changed');
   if(!task.evidence?.length)throw Error('No source evidence');
   for(const e of task.evidence){const r=validateRecord(portal.readRecord(e.recordId));if(r.id!==e.recordId||r.workspace!==task.workspace||stable(r)!==stable(e.fields))throw Error('Source evidence changed');item.records.push(r.id);}
   item.steps.push('Reopened '+item.records.join(', ')+' and matched source fields.');
   const brief=decisionBrief(task);item.hypothesis=brief.hypothesis;item.nextSteps=brief.investigate;item.prevention=brief.prevention;item.steps.push('Identified investigation steps; payer policy remains unverified.');
  }catch{item.status='source_mismatch';item.steps.push('Stopped before writing: source evidence could not be verified. Rescan the current workday.');stopped=true;break;}
  if(!eligible(task)){item.status=task.blocked?'blocked':task.status==='awaiting_followup'?'followup':'review_required';item.steps.push(task.blocked?'Dependency missing; escalate for supervisor review.':task.status==='awaiting_followup'?'Existing follow-up retained; no duplicate work.':'Grouped or non-reviewable task; supervisor review required.');continue;}
  try{
   let r=portal.readReceipt(key);
   if(r){if(!validReceipt(r,task,key))throw Error('Receipt mismatch');item.status='already_verified';item.receiptId=r.id;item.steps.push('Previously verified marker found; no duplicate write.');continue;}
   if(portal.attempts(key))throw Error('Prior attempt unverified');
   portal.writeMarker(task,key); // ignore mutation response; independently check receipt
   r=portal.readReceipt(key);
   if(!validReceipt(r,task,key))throw Error('Receipt not verified');
   item.status='marker_verified';item.receiptId=r.id;item.steps.push('Recorded and independently verified a fictional internal investigation marker.');
  }catch{item.status='uncertain';item.steps.push('Marker outcome unverified. Stopped this shift; do not blindly repeat.');stopped=true;break;}
 }
 return {synthetic:true,stage,date:today,workspace:workspace||'All demo practices',total:queue.length,processed:items.length,stopped,items};
}
