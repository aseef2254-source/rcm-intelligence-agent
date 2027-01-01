// Only one reversible/non-financial action is available in this prototype.
import {createHash} from 'node:crypto';
export const ACTION='record_investigation_marker';
export const operationIdValid=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
const stable=x=>x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?'['+x.map(stable).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';
export const fingerprint=record=>createHash('sha256').update(stable(record)).digest('hex');
export const canExecute=task=>task?.synthetic===true&&task.status==='proposed'&&!task.blocked&&task.evidence?.length===1&&task.evidence[0].fields?.id===task.evidence[0].recordId;
export const commandOf=j=>({operationId:j.operationId,action:j.action,recordId:j.recordId,workspace:j.workspace,sourceHash:j.sourceHash});
const keys=['action','operationId','recordId','sourceHash','workspace'];
export function validCommand(c){return c&&typeof c==='object'&&Object.keys(c).sort().join(',')===keys.join(',')&&operationIdValid(c.operationId)&&c.action===ACTION&&/^SIM-[0-9]{3,6}$/.test(c.recordId)&&['Demo Practice A','Demo Practice B'].includes(c.workspace)&&typeof c.sourceHash==='string'&&/^[0-9a-f]{64}$/.test(c.sourceHash);}
export function receiptMatches(receipt,command){
 return receipt&&receipt.synthetic===true&&receipt.result==='marker_recorded'&&typeof receipt.recordedAt==='string'&&Number.isFinite(Date.parse(receipt.recordedAt))&&keys.every(k=>receipt[k]===command[k]);
}
export function validJournal(j){
 return validCommand(commandOf(j))&&typeof j.taskId==='string'&&Number.isSafeInteger(j.proposalToken)&&j.proposalToken>0&&['pending','uncertain','verified'].includes(j.status)&&typeof j.note==='string'&&j.note.trim()&&j.note.length<=500&&Number.isFinite(Date.parse(j.approvedAt))&&(j.status!=='verified'||receiptMatches(j.receipt,commandOf(j)));
}
