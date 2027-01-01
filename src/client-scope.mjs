// Fixed local simulator profiles; not authentication or a production tenant boundary.
import {recordsForStage} from './scenario.mjs';
import {discover} from './discovery.mjs';
export const CLIENTS=Object.freeze({'practice-a':'Demo Practice A','practice-b':'Demo Practice B'});
export function clientWorkspace(profile){if(!Object.hasOwn(CLIENTS,profile))throw Error('Unknown fictional client profile');return CLIENTS[profile];}
export function resolveScope(bound='',requested=''){
 if(bound&&!Object.values(CLIENTS).includes(bound))throw Error('Invalid client binding');
 if(bound&&requested&&bound!==requested)throw Error('Client scope mismatch');
 return bound||requested;
}
export const scopedRecords=(stage,workspace='')=>recordsForStage(stage).filter(r=>!workspace||r.workspace===workspace);
export function allowedRecordIds(workspace){
 return new Set([0,1,2,3].flatMap(s=>scopedRecords(s,workspace).map(r=>r.id)));
}
function allowedTaskIds(workspace){
 return new Set([0,1,2,3].flatMap(s=>discover(scopedRecords(s,workspace)).map(t=>t.id)));
}
export function assertClientSnapshot(state,workspace){
 if((state.clientScope??'')!==workspace)throw Error('Client snapshot binding mismatch');
 if(!workspace)return;
 const records=allowedRecordIds(workspace),tasks=allowedTaskIds(workspace);
 const check=(value,key='')=>{
  if(value===null||value===undefined)return;
  if(Array.isArray(value)){for(const item of value)check(item,key);return;}
  if(typeof value==='object'){for(const [k,v] of Object.entries(value))check(v,k);return;}
  if(typeof value!=='string')return;
  if(['workspace','clientScope','scope'].includes(key)&&value!==workspace)throw Error('Foreign workspace in client snapshot');
  if((['recordId','recordIds','priorRecordIds','sourceEvidenceIds','previousRecordIds','evidenceIds','ids','observedBefore','newToObservedHistory','id'].includes(key))&&/^SIM-/.test(value)&&!records.has(value))throw Error('Foreign record in client snapshot');
  if(['taskId','id'].includes(key)&&/^(TASK-|GROUP-)/.test(value)&&!tasks.has(value))throw Error('Foreign task in client snapshot');
 };
 for(const row of [...state.work.tasks,...state.work.audit,...(state.executions||[]),...(state.portalReceipts||[]),...(state.active?.records||[])])if(row.workspace!==workspace)throw Error('Missing or foreign workspace in client snapshot');
 for(const task of state.work.tasks)for(const e of task.evidence||[])if(e.fields?.workspace!==workspace||!records.has(e.recordId))throw Error('Foreign task evidence in client snapshot');
 check(state);
 for(const o of [state.lastSourceObservation,...(state.experienceObservations||[])])if(o&&o.workspace!==workspace)throw Error('Foreign observation in client snapshot');
}
