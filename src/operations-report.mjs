import {rank} from './engine.mjs';
import {reminder} from './followup.mjs';
import {summarize} from './monitor.mjs';
const uniq=(items)=>new Set(items).size;
export function dailyReport(state,date,now=new Date().toISOString(),workspace=''){
 const parsed=new Date(date+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed.valueOf())||parsed.toISOString().slice(0,10)!==date)throw Error('Invalid report date');
 if(workspace&&!['Demo Practice A','Demo Practice B'].includes(workspace))throw Error('Invalid simulated workspace');
 const events=state.work.audit.filter(a=>a.at.slice(0,10)===date&&(!workspace||a.workspace===workspace));
 const count=event=>events.filter(e=>e.event===event).length;
 const q=rank(state.work.tasks,now.slice(0,10),workspace||undefined);
 const escalation=summarize(state,now).alerts.filter(a=>!workspace||a.workspace===workspace);
 const workloadHandoffs=(state.workloadRuns||[]).filter(r=>r.startedAt.slice(0,10)===date&&(!workspace||r.scope===workspace||r.scope==='All demo practices')).map(r=>{const rows=r.rows.filter(x=>!workspace||x.workspace===workspace);return {id:r.id,scope:workspace||r.scope,status:r.status,revision:r.revision,startedAt:r.startedAt,finishedAt:r.finishedAt,rows};});
 const types=Object.entries(q.reduce((acc,t)=>{acc[t.type]??={open:0,exposure:0,affected:0};acc[t.type].open++;acc[t.type].exposure+=t.exposure;acc[t.type].affected+=t.affected;return acc},{})).map(([type,values])=>({type,...values})).sort((a,b)=>b.exposure-a.exposure||a.type.localeCompare(b.type));
 return {date,workloadHandoffs,timezone:'UTC',workspace:workspace||'All demo practices',generatedAt:now,activity:{advisoryInvestigations:count('advisory_investigation'),sourceDiscovered:count('source_discovered'),sourceChanged:count('source_changed'),sourceRetired:count('source_retired'),proposalsCreated:count('proposal_created'),approvedReviews:count('review_approve'),returnedReviews:count('review_return'),executionApproved:count('execution_approved'),executionVerified:count('execution_verified'),executionUncertain:count('execution_uncertain'),followupsScheduled:count('followup_scheduled'),followupsRescheduled:count('followup_rescheduled'),followupsClosed:count('followup_closed'),distinctTasksTouched:uniq(events.map(e=>e.taskId)),completedScans:workspace?null:state.runs.filter(r=>r.status==='completed'&&r.finishedAt.slice(0,10)===date).length},currentBacklog:{followupsDue:q.filter(t=>{const f=reminder(t,now.slice(0,10));return f&&f.state!=='upcoming'}).length,open:q.length,critical:q.filter(t=>t.priority==='P0').length,awaitingReview:q.filter(t=>t.status==='proposed').length,blocked:q.filter(t=>t.blocked||t.status==='awaiting_followup').length,illustrativeExposure:q.reduce((sum,t)=>sum+t.exposure,0),byWorkflow:types},escalations:escalation,qualification:'Activity is for the selected UTC date. Backlog and exposure are a current snapshot, not historical balances or collected revenue. All records are fictional. Approved review is not claim resolution or financial recovery. Scan counts use the most recent 100 retained run records. Workload handoffs use the most recent 30 retained shifts.'};
}
