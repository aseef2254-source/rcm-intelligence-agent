import {workflowCycle} from './workflow-cycle.mjs';
import {policyResearchGuidance} from './policy-knowledge.mjs';
import {adaptiveGuidance} from './adaptive-workflow.mjs';
import {buildOperationsPlan} from './operations-manager.mjs';
import {preventiveReport} from './preventive-intelligence.mjs';
import {decisionPlan} from './decision-intelligence.mjs';
import {currentQuality} from './quality-control.mjs';
import {investigationToken} from './reasoning-agent.mjs';
import {linkedExample} from './workflow-cases.mjs';
import {canExecute} from './execution-contract.mjs';
import {rank} from './engine.mjs';
import {decisionBrief} from './knowledge.mjs';
import {taskMemory} from './followup.mjs';
const elapsed=(a,b)=>Date.parse(a)-Date.parse(b);
export function summarize(state,now=new Date().toISOString(),advisoryMode='rehearsal',options={}){
 const today=now.slice(0,10),queue=rank(state.work.tasks,today);
 const proposalIds=new Map();
 for(const e of state.work.audit)if(e.event==='proposal_created')proposalIds.set(e.taskId,e.id);
 const executions=state.executions||[];
 const workQueue=queue.map(t=>{const token=investigationToken(t,state.work.audit);const quality=currentQuality(state,t);const modeQuality=currentQuality(state,t,advisoryMode);const advisory=token&&modeQuality.status==='passed'?state.work.audit.findLast(e=>e.event==='advisory_investigation'&&e.taskId===t.id&&e.advisory?.token===token&&e.advisory.revision===state.lastSourceRevision&&e.advisory.mode===advisoryMode)?.advisory??null:null;const plan=decisionPlan(state,t,today,options);return {...t,adaptiveGuidance:adaptiveGuidance(t,plan),policyResearchGuidance:policyResearchGuidance(t),investigationToken:token,advisory,quality,decisionPlan:plan,canExecute:quality.status!=='hold'&&canExecute(t)&&!executions.some(j=>j.taskId===t.id&&j.status!=='verified'),executionPending:executions.some(j=>j.taskId===t.id&&j.status!=='verified'),brief:decisionBrief(t),practiceExample:state.clientScope?null:linkedExample(t),memory:taskMemory(t,state.work.audit,today),reviewToken:t.status==='proposed'?proposalIds.get(t.id)??null:null}});
 const alerts=[];
 for(const t of workQueue){
  if(t.quality.status==='hold')alerts.push({id:'quality:'+t.id,severity:'critical',title:'Quality hold — approval blocked',taskId:t.id,workspace:t.workspace,message:'Reinvestigate safely or return for follow-up; unverified advisory is hidden.'});
  if(t.priority==='P0')alerts.push({id:'deadline:'+t.id,severity:'critical',title:t.days<0?'Deadline passed — verify recovery options':'Urgent source deadline',taskId:t.id,workspace:t.workspace,message:t.title});
  if(t.memory.followup&&t.memory.followup.state!=='upcoming')alerts.push({id:'followup:'+t.id,severity:t.priority==='P0'?'critical':'attention',title:'Internal follow-up '+t.memory.followup.state,taskId:t.id,workspace:t.workspace,message:'Check for new evidence; reminder date '+t.memory.followup.due});
  if(t.blocked||t.status==='awaiting_followup')alerts.push({id:'dependency:'+t.id,severity:t.priority==='P0'?'critical':'attention',title:t.blocked?'Blocked dependency':'Waiting for new evidence',taskId:t.id,workspace:t.workspace,message:t.title});
 }
 for(const j of executions.filter(j=>j.status!=='verified'))alerts.push({id:'execution:'+j.operationId,severity:'attention',title:'Execution receipt requires verification',workspace:j.workspace,message:j.recordId+' · verify receipt before repeating'});
 if(state.active?.status==='failed')alerts.push({id:'run:failed',severity:'critical',title:'Scan retry limit reached',message:'Review source connection and use retry to start a fresh scan.'});
 else if(state.active?.status==='retry_wait')alerts.push({id:'run:retry',severity:'attention',title:'Scan waiting to retry',message:'Saved progress retained; previous completed queue remains available.'});
 if(state.schedule.nextRunAt&&!state.active&&elapsed(now,state.schedule.nextRunAt)>Math.max(state.schedule.intervalMs||0,60000))alerts.push({id:'schedule:late',severity:'attention',title:'Scheduled scan overdue',message:'Check whether the local watcher is running.'});
 alerts.sort((a,b)=>Number(b.severity==='critical')-Number(a.severity==='critical')||a.id.localeCompare(b.id));
 return {clientScope:state.clientScope??null,asOf:now,workflowCycle:workflowCycle(state,today,options),operations:buildOperationsPlan(state,today,options),prevention:preventiveReport(state,today,options),workloadRuns:state.workloadRuns||[],activeWorkload:state.activeWorkload||null,executions,queue:workQueue,alerts,stats:{qualityHolds:workQueue.filter(t=>t.quality.status==='hold').length,followupsDue:workQueue.filter(t=>t.memory.followup&&t.memory.followup.state!=='upcoming').length,open:queue.length,critical:queue.filter(t=>t.priority==='P0').length,pending:queue.filter(t=>t.status==='proposed').length,blocked:queue.filter(t=>t.blocked||t.status==='awaiting_followup').length,exposure:queue.reduce((sum,t)=>sum+t.exposure,0)},audit:state.work.audit.slice(-200),runs:state.runs.slice(-10),schedule:state.schedule,lastCompletedAt:state.lastCompletedAt,active:state.active?{id:state.active.id,status:state.active.status,read:state.active.records.length,total:state.active.ids.length,retryAt:state.active.retryAt,attempts:state.active.attempts}:null};
}
