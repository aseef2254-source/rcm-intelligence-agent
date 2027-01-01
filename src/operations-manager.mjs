import {resolveScope} from './client-scope.mjs';
// Read-only allocation across fictional practices; never grants execution authority.
import {rank} from './engine.mjs';
import {decisionPlan} from './decision-intelligence.mjs';
import {currentQuality} from './quality-control.mjs';
import {investigationToken} from './reasoning-agent.mjs';
import {preventiveReport} from './preventive-intelligence.mjs';

export const validStrategy=s=>['priority','portfolio'].includes(s);
export const validCapacity=n=>Number.isSafeInteger(n)&&n>=1&&n<=12;
const spaces=['Demo Practice A','Demo Practice B'];
const lanes=['assigned','deferred','supervisor_review','dependency','receipt_hold','quality_hold','waiting','escalation'];
const totals=rows=>({open:rows.length,critical:rows.filter(r=>r.priority==='P0').length,...Object.fromEntries(lanes.map(k=>[k,rows.filter(r=>r.lane===k).length]))});

// Strict priority tiers; within each tier prefer the least-served practice.
// The input is already ranked by priority, score, and stable ID.
export function fairOrder(rows){
 const output=[];
 for(const priority of ['P0','P1','P2','P3']){
  const remaining=rows.filter(r=>r.priority===priority),allocated=new Map();
  while(remaining.length){
   let i=0;
   for(let j=1;j<remaining.length;j++)if((allocated.get(remaining[j].workspace)||0)<(allocated.get(remaining[i].workspace)||0))i=j;
   const [row]=remaining.splice(i,1);
   output.push(row);allocated.set(row.workspace,(allocated.get(row.workspace)||0)+1);
  }
 }
 return output;
}
export function scopeOperations(plan,workspace=''){
 if(!workspace)return plan;
 if(!spaces.includes(workspace))throw Error('Invalid operations scope');
 const rows=plan.rows.filter(r=>r.workspace===workspace);
 return {...plan,scope:workspace,rows,byWorkspace:plan.byWorkspace.filter(r=>r.workspace===workspace),totals:plan.totals?totals(rows):null};
}
export function buildOperationsPlan(state,day,{workspace='',limit=12,sourceStale=false}={}){
 workspace=resolveScope(state.clientScope,workspace);
 if(!validCapacity(limit)||workspace&&!spaces.includes(workspace))throw Error('Invalid operations scope or capacity');
 const verified=preventiveReport(state,day,{workspace,sourceStale});
 const base={scope:workspace||'All demo practices',revision:state.lastSourceRevision??null,asOf:day,limit,rows:[],byWorkspace:[],totals:null,qualification:'Fictional planning only. Capacity counts new offline investigations, not staff hours. Handoffs are role suggestions; no assignment delivery, billing action or revenue recovery.'};
 if(verified.status!=='available')return {...base,status:'unavailable',reason:'Complete a current verified fictional scan before allocating work.'};
 const candidates=[],handoffs=[];
 for(const t of rank(state.work.tasks,day,workspace||undefined)){
  const p=decisionPlan(state,t,day);
  let lane,owner='Supervisor',reason=p.reason;
  if(['unavailable','source_hold'].includes(p.status))return {...base,status:'unavailable',reason:'Task evidence could not be verified.'};
  if(p.status==='receipt_hold')lane='receipt_hold';
  else if(p.status==='quality_hold')lane='quality_hold';
  else if(p.status==='waiting'){lane=p.preferred==='escalate_supervisor'?'escalation':'waiting';owner=lane==='waiting'?'Evidence follow-up coordinator':'Supervisor';}
  else if(p.status==='escalate'){lane=t.blocked?'dependency':'escalation';}
  else if(!Number.isSafeInteger(investigationToken(t,state.work.audit))){lane='dependency';reason='Current investigation authorization is unavailable.';}
  else if(currentQuality(state,t,'rehearsal').status==='passed'){lane='supervisor_review';reason='Current offline recommendation passed quality checks; review instead of repeating.';}
  else{lane='candidate';owner='Offline investigation agent';}
  const row={taskId:t.id,title:t.title,workspace:t.workspace,priority:t.priority,lane,owner,reason,followup:p.followup??null,preferred:p.preferred};
  (lane==='candidate'?candidates:handoffs).push(row);
 }
 const ordered=fairOrder(candidates).map((r,i)=>({...r,lane:i<limit?'assigned':'deferred',...(i<limit?{}:{owner:'Next managed shift',reason:'New-investigation capacity exhausted; retain in open backlog.'})}));
 const rows=[...ordered.filter(r=>r.lane==='assigned'),...handoffs,...ordered.filter(r=>r.lane==='deferred')];
 return {...base,status:'available',rows,totals:totals(rows),byWorkspace:spaces.filter(s=>!workspace||s===workspace).map(s=>({workspace:s,...totals(rows.filter(r=>r.workspace===s))}))};
}
