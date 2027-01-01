import {assertClientSnapshot,resolveScope} from './client-scope.mjs';
import {validPolicyReviews} from './policy-knowledge.mjs';
import {validObservation} from './experience-memory.mjs';
// Local synthetic runtime persistence. Not a production database or a tenant boundary.
import { mkdir, readFile, open, rename, unlink } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import {validFollowup,needsFollowup} from './followup.mjs';
import {validJournal,commandOf,validCommand,receiptMatches} from './execution-contract.mjs';
import {validStage} from './scenario.mjs';
const FORMAT=1;
export function emptyRuntime(workspace=''){return {format:FORMAT,...(workspace?{clientScope:workspace}:{}),work:{tasks:[],audit:[]},active:null,runs:[],schedule:{intervalMs:null,nextRunAt:null},lastCompletedAt:null};}
function check(state){
 if(!state||state.format!==FORMAT||!Array.isArray(state.work?.tasks)||!Array.isArray(state.work?.audit)||!Array.isArray(state.runs)||!state.schedule||state.work.tasks.some(t=>t.synthetic!==true))throw Error('Invalid synthetic runtime snapshot');
 if(state.work.tasks.some(t=>t.followup!==undefined&&(!validFollowup(t.followup)||!needsFollowup(t)||!state.work.audit.some(e=>e.id===t.followup.token&&e.taskId===t.id&&e.workspace===t.workspace&&['followup_scheduled','followup_rescheduled'].includes(e.event)&&e.due===t.followup.due))))throw Error('Invalid follow-up snapshot');
 if(state.policyReviews!==undefined&&!validPolicyReviews(state.policyReviews))throw Error('Invalid fictional policy review ledger');
 if(state.lastSourceObservation!=null&&(!validObservation(state.lastSourceObservation)||state.lastSourceObservation.revision!==state.lastSourceRevision||state.lastSourceObservation.at!==state.lastCompletedAt))throw Error('Invalid latest fictional source observation');
 if(state.experienceObservations!==undefined&&(!Array.isArray(state.experienceObservations)||state.experienceObservations.length>4||state.experienceObservations.some(o=>!validObservation(o))||new Set(state.experienceObservations.map(o=>o.revision)).size!==state.experienceObservations.length))throw Error('Invalid fictional experience observations');
 if(state.executions!==undefined&&(!Array.isArray(state.executions)||state.executions.some(j=>!validJournal(j))||new Set(state.executions.map(j=>j.operationId)).size!==state.executions.length))throw Error('Invalid execution journal');
 if(state.portalReceipts!==undefined&&(!Array.isArray(state.portalReceipts)||state.portalReceipts.some(r=>!validCommand(commandOf(r))||!receiptMatches(r,commandOf(r)))||new Set(state.portalReceipts.map(r=>r.operationId)).size!==state.portalReceipts.length))throw Error('Invalid portal receipt ledger');
 if(state.scenarioStage!==undefined&&!validStage(state.scenarioStage))throw Error('Invalid scenario stage');
 if(state.lastSourceRevision!==undefined&&state.lastSourceRevision!==null&&!/^demo-stage-[0-3]$/.test(state.lastSourceRevision))throw Error('Invalid source revision');
 if(state.active?.sourceRevision!==undefined&&state.active.sourceRevision!==null&&!/^demo-stage-[0-3]$/.test(state.active.sourceRevision))throw Error('Invalid checkpoint source revision');
 if(state.active&&(!Array.isArray(state.active.ids)||!Array.isArray(state.active.records)))throw Error('Invalid run checkpoint');
 return state;
}
export class RuntimeStore{
 constructor(path,{workspace=''}={}){this.workspace=resolveScope(workspace);this.path=resolve(path);this.lock=this.path+'.lock';}
 async read(){
  try{const state=check(JSON.parse(await readFile(this.path,'utf8')));assertClientSnapshot(state,this.workspace);return state;}
  catch(e){if(e.code==='ENOENT')return emptyRuntime(this.workspace);throw e;}
 }
 async write(state){
  check(state);assertClientSnapshot(state,this.workspace);
  await mkdir(dirname(this.path),{recursive:true,mode:0o700});
  const tmp=this.path+'.tmp-'+randomUUID();
  let fd;
  try{fd=await open(tmp,'wx',0o600);await fd.writeFile(JSON.stringify(state,null,2)+'\n');await fd.sync();await fd.close();fd=undefined;await rename(tmp,this.path);}
  finally{if(fd)await fd.close();await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
 }
 async exclusive(fn){
  await mkdir(dirname(this.path),{recursive:true,mode:0o700});
  let fd;
  try{fd=await open(this.lock,'wx',0o600);}
  catch(e){if(e.code==='EEXIST')throw Error('Runtime is locked; another runner may be active. Use recover-lock only after verifying it has stopped.');throw e;}
  try{await fd.writeFile(JSON.stringify({pid:process.pid,createdAt:new Date().toISOString()}));await fd.sync();return await fn();}
  finally{await fd.close();await unlink(this.lock);}
 }
 async recoverLock(){
  // Deliberately operator-initiated. Never evict a running or unknown process.
  let raw;try{raw=await readFile(this.lock,'utf8');}catch(e){if(e.code==='ENOENT')return false;throw e;}
  const owner=JSON.parse(raw);
  if(!Number.isInteger(owner.pid)||owner.pid<=0)throw Error('Unknown lock owner; manual local inspection required');
  try{process.kill(owner.pid,0);}
  catch(e){
   if(e.code!=='ESRCH')throw Error('Cannot establish that the lock owner stopped');
   if(await readFile(this.lock,'utf8')!==raw)throw Error('Lock changed; refusing to remove');
   await unlink(this.lock);return true;
  }
  throw Error('Lock owner still active; refusing recovery');
 }
}
