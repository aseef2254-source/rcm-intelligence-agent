import {resolveScope} from './client-scope.mjs';
import {adaptiveGuidance} from './adaptive-workflow.mjs';
import {buildOperationsPlan,validStrategy,validCapacity} from './operations-manager.mjs';
import {preventiveReport} from './preventive-intelligence.mjs';
import {decisionPlan} from './decision-intelligence.mjs';
import {currentQuality} from './quality-control.mjs';
import {randomUUID} from 'node:crypto';
import {tickLocked} from './runtime.mjs';
import {investigateLocked,investigationToken} from './reasoning-agent.mjs';
import {reminder} from './followup.mjs';

export const validWorkspace=workspace=>['','Demo Practice A','Demo Practice B'].includes(workspace);
const history=(state,report)=>[...(state.workloadRuns||[]),report].slice(-30);
const cached=(state,id,token)=>currentQuality(state,state.work.tasks.find(t=>t.id===id),'rehearsal').status==='passed'?state.work.audit.findLast(e=>e.event==='advisory_investigation'&&e.taskId===id&&e.advisory?.token===token&&e.advisory.revision===state.lastSourceRevision&&e.advisory.mode==='rehearsal'):null;
const base=t=>({taskId:t.id,workspace:t.workspace,priority:t.priority,title:t.title});
const counts=rows=>Object.fromEntries(['investigated','reused','waiting_for_evidence','receipt_review','not_eligible','supervisor_handoff','deferred_limit','failed','not_processed'].map(k=>[k,rows.filter(r=>r.outcome===k).length]));

/** One bounded, read-only shift. No paid model transport or external action. */
export async function runDailyWork({store,adapter,now=new Date().toISOString(),force=true,workspace='',limit=12,strategy='priority',guard}){
 workspace=resolveScope(store.workspace,workspace);
 if(!validWorkspace(workspace)||!validCapacity(limit)||!validStrategy(strategy)||!Number.isFinite(Date.parse(now)))throw Error('Invalid workload scope, clock or limit');
 now=new Date(now).toISOString();
 return store.exclusive(async()=>{
  await guard?.();
  let state=await store.read();
  if(!force&&(state.schedule.mode!=='workload'||state.schedule.workspace!==workspace||!state.schedule.intervalMs||(state.schedule.strategy??'priority')!==strategy||(state.schedule.limit??12)!==limit))return {kind:'not_due',state};
  // An interrupted shift is not a completed report; retain its last checkpoint.
  if(state.activeWorkload){
   const old={...state.activeWorkload,status:'interrupted',finishedAt:now};
   state={...state,activeWorkload:null,workloadRuns:history(state,old)};await store.write(state);
  }
  const scan=await tickLocked({store,adapter,now,force,guard,workload:true});
  if(scan.kind!=='completed')return scan;
  state=scan.state;
  const operationsPlan=strategy==='portfolio'?buildOperationsPlan(state,now.slice(0,10),{workspace,limit}):null;
  let report={id:randomUUID(),scope:workspace||'All demo practices',revision:state.lastSourceRevision,startedAt:now,status:'running',scanId:scan.run.id,limit,strategy,operationsPlan,mode:'rehearsal',rows:[],counts:counts([])};
  const persist=async()=>{state={...state,activeWorkload:report};await store.write(state);};
  await persist();
  const scoped=scan.queue.filter(t=>!workspace||t.workspace===workspace);
  const allocation=new Map(operationsPlan?.rows.map(r=>[r.taskId,r])||[]);
  const queue=operationsPlan?.status==='available'?operationsPlan.rows.map(r=>scoped.find(t=>t.id===r.taskId)):scoped;
  let used=0,stopped=operationsPlan?.status==='unavailable';
  for(const task of queue){
   let row=base(task);
   if(stopped)row={...row,outcome:'not_processed',next:'Refresh source and restart workload.'};
   else try{
    await guard?.();
    if(await adapter.readRevision()!==report.revision)throw Error('Source revision changed');
    const token=investigationToken(task,state.work.audit),existing=cached(state,task.id,token);
    const followup=reminder(task,now.slice(0,10)),assignment=allocation.get(task.id);
    if(assignment&&assignment.lane==='deferred')row={...row,outcome:'deferred_limit',next:assignment.reason};
    else if(assignment&&['dependency','quality_hold','escalation'].includes(assignment.lane))row={...row,outcome:'supervisor_handoff',next:assignment.reason,followup};
    else if((state.executions||[]).some(j=>j.taskId===task.id&&j.status!=='verified'))row={...row,outcome:'receipt_review',next:'Supervisor: verify pending receipt before further work.'};
    else if(task.status==='awaiting_followup')row={...row,outcome:'waiting_for_evidence',next:'Check for new evidence before reopening.',followup};
    else if(!Number.isSafeInteger(token))row={...row,outcome:'not_eligible',next:'Supervisor: inspect current task state.'};
    else if(!existing&&used>=limit)row={...row,outcome:'deferred_limit',next:'Retained for next workload run.'};
    else{
     const result=await investigateLocked({store,adapter,id:task.id,token,now,guard,freshScan:true});
     state=result.state;
     const evidence=cached(state,task.id,token)?.advisory;
     if(result.kind==='advisory_quality_hold'){row={...row,outcome:'failed',quality:'hold',next:'Quality hold: investigation could not be verified. Supervisor must review.'};throw Error('Quality hold');}
     if(!evidence)throw Error('Missing advisory result');
     const reused=result.kind==='advisory_cached';if(!reused)used++;const quality=currentQuality(state,task).status;
     row={...row,outcome:reused?'reused':'investigated',decision:evidence.decision,action:evidence.action,quality,repaired:result.kind==='advisory_repaired',next:quality==='hold'?'Supervisor: quality hold; resolve the affected mode before approval.':evidence.decision==='escalate'?'Supervisor: resolve missing dependency or evidence.':'Supervisor: review recommendation and evidence.',followup};
    }
   }catch{stopped=true;row={...row,outcome:'failed',quality:currentQuality(state,task).status,next:'Source or investigation could not be verified; refresh before continuing.'};}
   row={...row,...(allocation.has(task.id)?{assignment:allocation.get(task.id)}:{}),decisionPlan:decisionPlan(state,task,now.slice(0,10),{sourceStale:['failed','not_processed'].includes(row.outcome)})};
   row={...row,adaptiveGuidance:adaptiveGuidance(task,row.decisionPlan)};
   report={...report,rows:[...report.rows,row],counts:counts([...report.rows,row])};
   await persist();
  }
  let sourceStale=false;try{await guard?.();if(await adapter.readRevision()!==report.revision)throw Error('Source revision changed');}catch{stopped=true;sourceStale=true;}
  report={...report,status:stopped?'partial':'completed',sourceStale,prevention:preventiveReport(state,now.slice(0,10),{workspace,sourceStale}),finishedAt:now};
  state={...state,activeWorkload:null,workloadRuns:history(state,report)};await store.write(state);
  return {kind:stopped?'workload_partial':'workload_completed',state,report};
 });
}
