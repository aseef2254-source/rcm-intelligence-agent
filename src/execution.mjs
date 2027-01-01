import {assertQualityForApproval} from './quality-control.mjs';
// Durable intent -> isolated simulator mutation -> independent receipt read.
// No blind retries. A visible uncertain operation requires manual recovery.
import {randomUUID} from 'node:crypto';
import {ACTION,canExecute,commandOf,fingerprint,receiptMatches} from './execution-contract.mjs';
import {review} from './engine.mjs';
import {validateRecord} from './discovery.mjs';
function currentTask(state,j){
 const t=state.work.tasks.find(t=>t.id===j.taskId);
 const token=state.work.audit.findLast(e=>e.taskId===j.taskId&&e.event==='proposal_created')?.id;
 return canExecute(t)&&token===j.proposalToken&&t.workspace===j.workspace&&t.evidence[0].recordId===j.recordId&&fingerprint(t.evidence[0].fields)===j.sourceHash?t:null;
}
function setJournal(state,j){return {...state,executions:(state.executions||[]).map(x=>x.operationId===j.operationId?j:x)};}
function addEvent(state,j,event,note,now){const audit=state.work.audit;return {...state,work:{...state.work,audit:[...audit,{id:audit.length+1,event,taskId:j.taskId,workspace:j.workspace,actor:'execution-engine',note,at:now,operationId:j.operationId}]}};}
async function checkSource(adapter,j){
 const r=validateRecord(await adapter.readRecord(j.recordId));
 if(r.id!==j.recordId||r.workspace!==j.workspace||fingerprint(r)!==j.sourceHash)throw Error('Stale source evidence');
}
async function finish(store,state,j,receipt,now){
 if(!receiptMatches(receipt,commandOf(j)))throw Error('Receipt mismatch');
 const task=currentTask(state,j);
 if(task)state={...state,work:review(state.work,task.id,'Demo supervisor','approve',j.note,now)};
 state=addEvent(setJournal(state,{...j,status:'verified',receipt,verifiedAt:now,reviewApplied:!!task} ),j,'execution_verified',task?'Simulator marker verified; review recorded.':'Old marker verified; current task not changed.',now);
 await store.write(state);return {kind:'execution_verified',state};
}
async function uncertain(store,state,j,now){
 if(j.status!=='uncertain'){state=addEvent(setJournal(state,{...j,status:'uncertain'}),j,'execution_uncertain','Result not verified; check receipt before any retry.',now);await store.write(state);}
 return {kind:'execution_uncertain',state};
}
async function perform(store,state,j,adapter,now,mode,guard){
 try{
  // Always check receipt first; never trust a mutation response as confirmation.
  let receipt=await adapter.readReceipt(j.operationId);
  if(receipt)return await finish(store,state,j,receipt,now);
  if(mode==='verify')return await uncertain(store,state,j,now);
  if(!currentTask(state,j))return await uncertain(store,state,j,now);
  assertQualityForApproval(state,currentTask(state,j));
  await checkSource(adapter,j);
  await guard?.();
  await adapter.recordMarker(commandOf(j));
  receipt=await adapter.readReceipt(j.operationId);
  if(!receipt)return await uncertain(store,state,j,now);
  return await finish(store,state,j,receipt,now);
 }catch{return await uncertain(store,state,j,now);}
}
export async function executeApproved({store,adapter,id,token,note,now,guard,writeGuard=guard}){
 return store.exclusive(async()=>{
  await guard?.();
  let state=await store.read();
  const task=state.work.tasks.find(t=>t.id===id);
  if(!canExecute(task)||state.work.audit.findLast(e=>e.taskId===id&&e.event==='proposal_created')?.id!==token)throw Error('Stale or unsupported proposal for execution');
  assertQualityForApproval(state,task);
  if(typeof note!=='string'||!note.trim()||note.length>500)throw Error('Invalid execution rationale');
  if((state.executions||[]).some(j=>j.taskId===id&&(j.status!=='verified'||j.proposalToken===token)))throw Error('Existing execution needs receipt review; do not repeat');
  if(typeof adapter.recordMarker!=='function'||typeof adapter.readReceipt!=='function')throw Error('Simulator execution transport unavailable');
  const j={operationId:randomUUID(),action:ACTION,taskId:id,proposalToken:token,recordId:task.evidence[0].recordId,workspace:task.workspace,sourceHash:fingerprint(task.evidence[0].fields),note:note.trim(),approvedAt:now,status:'pending'};
  // A preflight mismatch must not create an approved write intent.
  await checkSource(adapter,j);
  await guard?.();
  state=addEvent({...state,executions:[...(state.executions||[]),j]},j,'execution_approved','Supervisor approved synthetic investigation marker.',now);
  await store.write(state);
  return perform(store,state,j,adapter,now,'execute',writeGuard);
 });
}
export async function recoverExecution({store,adapter,operationId,mode,now,guard}){
 if(!['verify','retry'].includes(mode))throw Error('Invalid recovery mode');
 return store.exclusive(async()=>{
  await guard?.();
  const state=await store.read(),j=(state.executions||[]).find(x=>x.operationId===operationId);
  if(!j)throw Error('Unknown execution');
  if(j.status==='verified')return {kind:'execution_verified',state};
  // Explicit retry reuses the same ID; no scheduler triggers this.
  return perform(store,state,j,adapter,now,mode,guard);
 });
}
