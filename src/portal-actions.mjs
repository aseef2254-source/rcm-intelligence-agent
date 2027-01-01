import {scopedRecords} from './client-scope.mjs';
import {revisionFor} from './scenario.mjs';
import {commandOf,validCommand,fingerprint,receiptMatches,canExecute} from './execution-contract.mjs';
// Separate simulator ledger. The approved command is checked against the
// durable runtime intent, not a caller-supplied arbitrary URL or note.
export async function applyMarker({store,portalStore,command,now,scenarioMode=false,guard}){
 if(store.workspace!==portalStore.workspace||store.workspace&&command?.workspace!==store.workspace)throw Error('Client scope mismatch');
 if(!validCommand(command))throw Error('Invalid marker command');
 return portalStore.exclusive(async()=>{
  await guard?.();
  const ledger=await portalStore.read(),receipts=ledger.portalReceipts||[];
  const prior=receipts.find(r=>r.operationId===command.operationId);
  if(prior){if(!receiptMatches(prior,command))throw Error('Operation ID conflict');return prior;}
  const state=await store.read();if(scenarioMode&&state.lastSourceRevision!==revisionFor(ledger.scenarioStage??0))throw Error('Scenario needs fresh scan');
  const intent=(state.executions||[]).find(j=>j.operationId===command.operationId);
  if(!intent||!['pending','uncertain'].includes(intent.status)||Object.keys(command).some(k=>command[k]!==commandOf(intent)[k]))throw Error('No matching approved synthetic intent');
  const task=state.work.tasks.find(t=>t.id===intent.taskId);
  if(!canExecute(task)||task.workspace!==intent.workspace||task.evidence[0].recordId!==intent.recordId||fingerprint(task.evidence[0].fields)!==intent.sourceHash||state.work.audit.findLast(e=>e.taskId===task.id&&e.event==='proposal_created')?.id!==intent.proposalToken)throw Error('Stale approved intent');
  const record=scopedRecords(scenarioMode?ledger.scenarioStage??0:0,store.workspace).find(r=>r.id===command.recordId);
  if(!record||record.workspace!==command.workspace||fingerprint(record)!==command.sourceHash)throw Error('Source mismatch');
  const receipt={...command,synthetic:true,result:'marker_recorded',recordedAt:now};
  await guard?.();
  await portalStore.write({...ledger,portalReceipts:[...receipts,receipt]});
  return receipt;
 });
}
