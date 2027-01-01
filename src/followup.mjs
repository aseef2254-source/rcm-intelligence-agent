// Internal reminder dates are demo operational targets, NOT payer deadlines.
export const isDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const addDays=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export const needsFollowup=t=>t.status==='awaiting_followup'||(t.blocked&&t.status!=='reviewed');
export function followupWindow(task,today){
 if(!isDate(today))throw Error('Invalid follow-up reference date');
 const limit=addDays(today,30);
 const last=task.deadline&&isDate(task.deadline)?(task.deadline<today?today:task.deadline):limit;
 const max=last<limit?last:limit;
 return {min:today,max,defaultDate:addDays(today,2)<max?addDays(today,2):max};
}
function append(work,task,event,note,at,actor,extra={}){
 const id=work.audit.length+1;
 return {...work,audit:[...work.audit,{id,event,taskId:task.id,workspace:task.workspace,actor,note,at,...extra}]};
}
function replace(work,task){return {...work,tasks:work.tasks.map(t=>t.id===task.id?task:t)};}
export function ensureFollowups(work,now){
 const today=now.slice(0,10);
 for(const t of work.tasks){
  if(!needsFollowup(t)||t.followup)continue;
  const due=followupWindow(t,today).defaultDate;
  const reason=t.blocked?'blocked_source':'review_returned';
  const f={due,reason,createdAt:now,updatedAt:now,token:work.audit.length+1,deferrals:0};
  work=append(replace(work,{...t,followup:f}),t,'followup_scheduled','Internal reminder for '+due,now,'followup-engine',{due,reason});
 }
 return work;
}
// A changed or retired source invalidates the old reminder; it does not
// establish that someone resolved a claim, sent a message or collected money.
export function closeFollowup(work,task,now,reason){
 if(!task.followup)return work;
 return append(work,task,'followup_closed','Reminder closed: '+reason,now,'followup-engine',{due:task.followup.due,reason});
}
export function rescheduleFollowup(work,id,due,note,token,now){
 const task=work.tasks.find(t=>t.id===id);
 if(!task||!needsFollowup(task)||!task.followup||task.followup.token!==token)throw Error('Stale follow-up: reload the current reminder');
 const {min,max}=followupWindow(task,now.slice(0,10));
 if(!isDate(due)||due<min||due>max||due===task.followup.due)throw Error('Invalid follow-up date; choose a different date within the allowed window');
 if(typeof note!=='string'||!note.trim()||note.length>500)throw Error('Invalid follow-up rationale');
 const f={...task.followup,due,updatedAt:now,token:work.audit.length+1,deferrals:task.followup.deferrals+Number(due>task.followup.due)};
 return append(replace(work,{...task,followup:f}),task,'followup_rescheduled',note.trim(),now,'Demo supervisor',{previousDue:task.followup.due,due});
}
export function reminder(task,today){
 if(!task.followup||!needsFollowup(task))return null;
 const state=task.followup.due<today?'overdue':task.followup.due===today?'due':'upcoming';
 return {...task.followup,state,window:followupWindow(task,today)};
}
export function taskMemory(task,audit,today){
 const history=audit.filter(e=>e.taskId===task.id&&e.workspace===task.workspace);
 const review=history.findLast(e=>e.event==='review_return'||e.event==='review_approve');
 const source=history.findLast(e=>e.event==='source_discovered'||e.event==='source_changed');
 return {historyCount:history.length,proposalCount:history.filter(e=>e.event==='proposal_created').length,lastReview:review?{event:review.event,at:review.at,note:review.note,priorEvidence:!!source&&review.id<source.id}:null,followup:reminder(task,today),recentHistory:history.slice(-12).reverse(),qualification:'Prior notes are historical context, not proof of current claim status.'};
}
export function validFollowup(f){
 return f&&typeof f==='object'&&isDate(f.due)&&['blocked_source','review_returned'].includes(f.reason)&&Number.isSafeInteger(f.token)&&f.token>0&&Number.isSafeInteger(f.deferrals)&&f.deferrals>=0&&typeof f.createdAt==='string'&&typeof f.updatedAt==='string'&&Number.isFinite(Date.parse(f.createdAt))&&Number.isFinite(Date.parse(f.updatedAt));
}
