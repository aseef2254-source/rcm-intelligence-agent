import {allowedRecordIds,scopedRecords} from './client-scope.mjs';
import {recordObservation,verifiedObservation,feedbackContext,validFeedback} from './experience-memory.mjs';
import {decisionPlan} from './decision-intelligence.mjs';
import {assertQualityForApproval} from './quality-control.mjs';
import {randomUUID} from 'node:crypto';
import {discover,validateRecord} from './discovery.mjs';
import {rank,scan,review} from './engine.mjs';
import {ensureFollowups,closeFollowup,rescheduleFollowup} from './followup.mjs';

const ID=/^SIM-[0-9]{3,6}$/;
const intervalMin=60_000;
const maxRecords=1000;
const clock=()=>new Date().toISOString();
const iso=now=>{const d=new Date(now);if(!Number.isFinite(d.valueOf()))throw Error('Invalid clock');return d.toISOString();};
const plus=(now,ms)=>new Date(Date.parse(now)+ms).toISOString();
const stable=x=>x===undefined?'undefined':x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?'['+x.map(stable).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';
export function sameEvidence(a,b){return !!a&&stable([a.type,a.title,a.deadline,a.blocked,a.evidence])===stable([b.type,b.title,b.deadline,b.blocked,b.evidence]);}
const event=(task,name,note,at,id)=>({id,event:name,taskId:task.id,workspace:task.workspace,actor:'source-adapter',note,at});
export function reconcileWork(previous,records,today,now){
 const fresh=discover(records),existing=new Map(previous.tasks.map(t=>[t.id,t]));
 const newIds=new Set(fresh.map(t=>t.id));
 const tasks=fresh.map(t=>sameEvidence(existing.get(t.id),t)?existing.get(t.id):t);
 const audit=[...previous.audit];
 for(const t of fresh)if(!sameEvidence(existing.get(t.id),t))audit.push(event(t,existing.has(t.id)?'source_changed':'source_discovered',t.title,now,audit.length+1));
 for(const t of previous.tasks)if(!newIds.has(t.id))audit.push(event(t,'source_retired','No longer present in the synthetic worklist',now,audit.length+1));
 // A complete snapshot is required before changing the reviewed worklist.
 let work={tasks,audit};
 for(const old of previous.tasks){const current=fresh.find(t=>t.id===old.id);if(!current||!sameEvidence(old,current))work=closeFollowup(work,old,now,current?'source evidence changed':'source retired');}
 return ensureFollowups(scan(work,today,undefined,now),now);
}
export function configureSchedule(state,intervalMs,now=clock()){
 now=iso(now);
 if(!Number.isSafeInteger(intervalMs)||intervalMs<intervalMin||intervalMs>7*86400000)throw Error('Interval must be 1 minute to 7 days');
 return {...state,schedule:{intervalMs,nextRunAt:now}};
}
function start(now){return {id:randomUUID(),status:'running',phase:'list',startedAt:now,scanDate:now.slice(0,10),ids:[],records:[],attempts:0,retryAt:null};}
function outcome(state,kind,extra={}){return {kind,state,...extra};}
const appendRun=(runs,run)=>[...runs,run].slice(-100);

/**
 * Run one resumable synthetic cycle. The store's single-writer lock is held
 * while reading and checkpointing. No EHR writes, model calls, or PHI.
 */
export async function tick(options){return options.store.exclusive(()=>tickLocked(options));}
// Internal composition primitive: caller must hold the runtime lock.
export async function tickLocked({store,adapter,now=clock(),force=false,maxReads=Infinity,maxAttempts=3,retryDelayMs=60_000,guard,workload=false}){
 now=iso(now);
 if(!(maxReads===Infinity||Number.isSafeInteger(maxReads)&&maxReads>=1)||!Number.isSafeInteger(maxAttempts)||maxAttempts<1||maxAttempts>10||!Number.isSafeInteger(retryDelayMs)||retryDelayMs<0)throw Error('Invalid retry or checkpoint limits');
  await guard?.();
  let state=await store.read();
  if(!force&&state.schedule.mode==='workload'&&!workload)return outcome(state,'not_due');
  if(state.active?.status==='failed')return outcome(state,'failed',{message:'Retry limit reached; use retry-failed to authorize another attempt'});
  if(state.active?.retryAt&&state.active.retryAt>now&&!force)return outcome(state,'waiting_retry');
  if(!state.active){
   if(!force&&(!state.schedule.nextRunAt||state.schedule.nextRunAt>now))return outcome(state,'not_due');
   state={...state,active:start(now)};await store.write(state);
  }
  let run={...state.active,status:'running',retryAt:null};
  const checkpoint=async()=>{state={...state,active:run};await store.write(state);};
  try{
   // Revision-aware adapters detect same-ID content changes during collection.
   const revision=typeof adapter.readRevision==='function'?await adapter.readRevision():null;
   if(revision!==null&&!/^demo-stage-[0-3]$/.test(revision))throw Error('Invalid source revision');
   if(run.phase==='records'&&(run.sourceRevision??null)!==revision){run={...run,phase:'list',ids:[],records:[],sourceRevision:revision};await checkpoint();throw Error('Source revision changed before resume');}
   if(run.phase==='list'){
    const ids=await adapter.listIds();
    if(!Array.isArray(ids)||ids.length>maxRecords||ids.some(id=>typeof id!=='string'||!ID.test(id))||new Set(ids).size!==ids.length)throw Error('Invalid or duplicate synthetic worklist IDs');
    if(store.workspace){const allowed=allowedRecordIds(store.workspace);if(ids.some(id=>!allowed.has(id))||revision===null||stable([...ids].sort())!==stable(scopedRecords(Number(revision.at(-1)),store.workspace).map(r=>r.id).sort()))throw Error('Unexpected client worklist');}
    run={...run,phase:'records',ids,records:[],sourceRevision:revision};await checkpoint();
   }
   let reads=0;
   while(run.records.length<run.ids.length){
    await guard?.();
    const id=run.ids[run.records.length];
    const record=validateRecord(await adapter.readRecord(id));
    if(record.id!==id||store.workspace&&(record.workspace!==store.workspace||stable(record)!==stable(scopedRecords(Number(revision.at(-1)),store.workspace).find(r=>r.id===id))))throw Error('Source record identity mismatch');
    run={...run,records:[...run.records,record]};await checkpoint();reads++;
    if(reads>=maxReads&&run.records.length<run.ids.length)return outcome(state,'checkpointed',{runId:run.id,read:run.records.length,total:run.ids.length});
   }
   // One atomic snapshot publishes the worklist, audit, schedule and completed run.
   const currentIds=await adapter.listIds();
   if(!Array.isArray(currentIds)||currentIds.some(id=>typeof id!=='string'||!ID.test(id))||new Set(currentIds).size!==currentIds.length||stable([...currentIds].sort())!==stable([...run.ids].sort())){
    run={...run,phase:'list',ids:[],records:[]};await checkpoint();throw Error('Source worklist changed during the run; fresh scan required');
   }
   if(typeof adapter.readRevision==='function'&&await adapter.readRevision()!==revision){run={...run,phase:'list',ids:[],records:[]};await checkpoint();throw Error('Source revision changed during scan');}
   if(store.workspace&&!verifiedObservation(run.records,revision,now,store.workspace)){run={...run,phase:'list',ids:[],records:[]};await checkpoint();throw Error('Unverified client snapshot');}
   await guard?.();
   const work=reconcileWork(state.work,run.records,now.slice(0,10),now);
   const finished={id:run.id,status:'completed',startedAt:run.startedAt,finishedAt:now,readCount:run.records.length,attempts:run.attempts,taskCount:work.tasks.length};
   state={...state,work,lastSourceObservation:verifiedObservation(run.records,revision,now,store.workspace),experienceObservations:recordObservation(state.experienceObservations,run.records,revision,now,store.workspace),active:null,lastCompletedAt:now,lastSourceRevision:revision,runs:appendRun(state.runs,finished),
    schedule:{...state.schedule,nextRunAt:state.schedule.mode==='workload'&&!workload?state.schedule.nextRunAt:state.schedule.intervalMs?plus(now,state.schedule.intervalMs):null}};
   await store.write(state);
   return outcome(state,'completed',{run:finished,queue:rank(work.tasks,now.slice(0,10))});
  }catch(e){
   // Never disclose exception payloads from portal responses. Preserve partial
   // checkpoint; failed or incomplete snapshots cannot retire existing tasks.
   const attempts=run.attempts+1,failed=attempts>=maxAttempts;
   run={...run,status:failed?'failed':'retry_wait',attempts,retryAt:failed?null:plus(now,retryDelayMs),failure:'Synthetic source read or validation failed'};
   await checkpoint();
   return outcome(state,failed?'failed':'retry_wait',{runId:run.id,read:run.records.length,message:run.failure});
  }
}
export async function retryFailed(store,now=clock()){
 return store.exclusive(async()=>{
  const state=await store.read();
  if(state.active?.status!=='failed')throw Error('No exhausted run to retry');
  // Fresh snapshot rather than trusting indefinitely stale partial evidence.
  const old=state.active;
  const next={...state,active:start(iso(now)),runs:appendRun(state.runs,{id:old.id,status:'abandoned',startedAt:old.startedAt,finishedAt:iso(now),readCount:old.records.length,attempts:old.attempts})};
  await store.write(next);return next;
 });
}
export async function reviewPersisted(store,id,actor,decision,note,now=clock(),expectedProposalId,guard,feedback='not_assessed',expectedPreferred){
 return store.exclusive(async()=>{await guard?.();const state=await store.read();
  if((state.executions||[]).some(j=>j.taskId===id&&j.status!=='verified'))throw Error('Pending execution receipt must be reviewed first');
  if(expectedProposalId!==undefined){const latest=state.work.audit.findLast(e=>e.taskId===id&&e.event==='proposal_created');if(latest?.id!==expectedProposalId)throw Error('Stale proposal: reload before reviewing');}
  const task=state.work.tasks.find(t=>t.id===id);
  if(!validFeedback(feedback,decision))throw Error('Invalid experience feedback for review decision');
  if(decision==='approve')assertQualityForApproval(state,task);
  const at=iso(now),plan=task?decisionPlan(state,task,at.slice(0,10)):null;
  if(feedback!=='not_assessed'&&(!plan||expectedPreferred!==plan.preferred))throw Error('Stale decision preference: reload before providing feedback');
  const context=task?feedbackContext(state,task,plan,decision,feedback):null;
  let work=review(state.work,id,actor,decision,note,at);
  if(context)work={...work,audit:work.audit.map((e,i)=>i===work.audit.length-1?{...e,experience:context}:e)};
  if(decision==='return')work={...work,tasks:work.tasks.map(t=>t.id===id?{...t,status:'awaiting_followup'}:t)};
  const next={...state,work:ensureFollowups(work,iso(now))};await store.write(next);return next;});
}

export async function reschedulePersisted(store,id,due,note,token,now=clock(),guard){
 return store.exclusive(async()=>{await guard?.();const state=await store.read();const work=rescheduleFollowup(state.work,id,due,note,token,iso(now));const next={...state,work};await store.write(next);return next;});
}
