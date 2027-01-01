const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;if(cls)n.className=cls;return n};
const money=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
const stamp=value=>value?new Date(value).toLocaleString():'—';
let snapshot=null,selected=null,mutating=false,fetching=false,generation=0;
const drafts=new Map();
let report=null,reportGeneration=0,reportScenarioDate=null;
function notify(message){$('notice').textContent=message;setTimeout(()=>{if($('notice').textContent===message)$('notice').textContent=''},3500)}
function button(label,cls,fn){const b=el('button',label,cls);b.addEventListener('click',fn);return b}
async function request(path,payload){const r=await fetch('/runtime/api/'+path,payload===undefined?{method:'GET',cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(r.status===401){location.replace('/login');throw Error('Session expired');}if(!r.ok)throw Error(data.error||'Runtime request failed');return data}
function setButtons(){const s=snapshot?.scenario;$('scenario-advance').disabled=mutating||!s||s.stale||!s.canAdvance||!!snapshot.active;for(const id of ['scan','schedule','workload-schedule','managed-run','managed-schedule','workload','pause','retry','refresh'])$(id).disabled=mutating||!snapshot||(['schedule','workload-schedule','managed-schedule'].includes(id)&&!snapshot.schedulerEnabled)||(id==='pause'&&!snapshot.schedule.intervalMs)||!!(snapshot?.security&&id!=='refresh'&&(snapshot.security.stopped||snapshot.security.role==='viewer'||snapshot.security.role==='operator'&&id.includes('schedule')));if(snapshot?.security&&(snapshot.security.stopped||snapshot.security.role!=='supervisor'))$('scenario-advance').disabled=true;if(snapshot?.attachment&&snapshot.attachment.state!=='attached')for(const id of ['scan','workload','managed-run','scenario-advance'])$(id).disabled=true;}
async function mutate(path,payload){
 if(mutating)return;if(snapshot?.security&&(snapshot.security.stopped&&path!=='browser-detach'||snapshot.security.role==='viewer'||snapshot.security.role==='operator'&&!['scan','workload','investigate','followup','retry','pause'].includes(path))){notify('Your role or emergency stop prevents this action.');return;}mutating=true;generation++;setButtons();try{snapshot=await request(path,payload);render();loadReport();notify(({completed:'Synthetic scan completed.',workload_completed:'Workload handoff ready; no external action.',workload_partial:'Workload stopped safely; inspect partial handoff.',advisory_investigation:'Read-only investigation completed; supervisor review required.',advisory_cached:'Existing verified advisory trace retained; no additional model call.',advisory_repaired:'Fresh investigation passed quality checks; prior hold cleared for this mode.',advisory_quality_hold:'Investigation did not pass quality checks. Approval held.',scenario_advanced:'New fictional workday loaded. Scan to refresh the queue.',review_recorded:'Review recorded. No external action.',schedule_enabled:'Local schedule enabled.',schedule_paused:'Schedule paused.',execution_verified:'Simulator marker verified.',execution_uncertain:'Result uncertain. Inspect the execution receipt.',followup_rescheduled:'Internal reminder updated; no external action.',retry_reset:'Retry reset. Use Discover & scan to resume.',retry_wait:'Partial progress saved; retry pending.',failed:'Review the failed run in Agent status.'})[snapshot.kind]||snapshot.kind);}
 catch(e){notify(e.message);}finally{mutating=false;setButtons();if(snapshot){renderAttachment();renderPilotGuide();}}
}
async function refresh(silent=false){
 if(fetching||mutating)return;fetching=true;const started=generation;try{const data=await request('status');if(!mutating&&started===generation){const changed=JSON.stringify([data.attachment,data.security,data.replica,data.readiness,data.scenario,data.queue,data.executions,data.alerts,data.audit,data.schedule,data.active,data.lastCompletedAt,data.prevention,data.operations,data.workflowCycle,data.workloadRuns,data.activeWorkload])!==JSON.stringify([snapshot?.attachment,snapshot?.security,snapshot?.replica,snapshot?.readiness,snapshot?.scenario,snapshot?.queue,snapshot?.executions,snapshot?.alerts,snapshot?.audit,snapshot?.schedule,snapshot?.active,snapshot?.lastCompletedAt,snapshot?.prevention,snapshot?.operations,snapshot?.workflowCycle,snapshot?.workloadRuns,snapshot?.activeWorkload]);snapshot=data;if(changed){render();if(data.clientScope)loadReport();}else setButtons();}}
 catch(e){if(!silent||!snapshot)notify(e.message);}finally{fetching=false}
}
function render(){
 if(!snapshot)return;
 renderSecurity();
 renderAttachment();
 renderPilotGuide();
 if(snapshot.clientScope){const s=$('workspace');if(!s.disabled){const option=el('option',snapshot.clientScope);option.value=snapshot.clientScope;s.replaceChildren(option);s.disabled=true;}for(const id of ['practice-lab','adaptive-lab','policy-lab'])$(id).hidden=true;}
 $('transport-mode').textContent=snapshot.transport==='attached-readonly'?'Transport: dedicated manually authenticated Chromium tab — read-only, no portal writes.':snapshot.transport==='browser-ui'?'Transport: restricted Chromium browser UI — semantic navigation; opens source records, fills approved marker forms and reopens receipts.':'Transport: local simulator API. Browser-operated mode is available with npm run start:browser.';
 const scenario=snapshot.scenario;$('scenario-panel').hidden=!scenario;
 if(scenario){const detail=$('scenario-detail');detail.replaceChildren(el('h3',scenario.date+' · '+scenario.title),el('p','Stage '+(scenario.stage+1)+' of '+scenario.total+' · fictional clock (UTC)','meta'));const events=el('ul');for(const e of scenario.events)events.append(el('li',e));detail.append(events,el('div',scenario.stale?'Previous worklist is stale. Scan this stage before reviewing tasks.':'Current stage scanned. Review tasks or advance to the next workday.','callout'));if(reportScenarioDate!==scenario.date){reportScenarioDate=scenario.date;$('report-date').value=scenario.date;loadReport();}}
 const scope=$('workspace').value;
 renderOperations(scope);
 renderWorkflowCycle(scope);
 renderWorkload(scope);
 renderPrevention(scope);
 const queue=snapshot.queue.filter(t=>!scope||t.workspace===scope);
 if(!queue.some(t=>t.id===selected))selected=queue[0]?.id||null;
 $('open').textContent=queue.length;$('critical').textContent=queue.filter(t=>t.priority==='P0').length;$('pending').textContent=queue.filter(t=>t.status==='proposed').length;$('exposure').textContent=money(queue.reduce((s,t)=>s+t.exposure,0));$('count').textContent=queue.length+' open';
 const a=snapshot.active,label=a?a.status.replaceAll('_',' '):snapshot.schedule.intervalMs?'Scheduled':'Ready';
 $('run-status').textContent=label;$('run-status').className='priority '+(a?.status==='failed'?'P0':a?'P1':'P3');
 $('last-run').textContent=stamp(snapshot.lastCompletedAt);$('next-run').textContent=snapshot.schedule.nextRunAt?stamp(snapshot.schedule.nextRunAt)+(snapshot.schedule.mode==='workload'?' · '+(snapshot.schedule.strategy==='portfolio'?'managed shift ('+snapshot.schedule.limit+')':'workload')+' · '+(snapshot.schedule.workspace||'all practices'):' · scan'):'Not scheduled';
 $('retry').hidden=a?.status!=='failed';$('run-progress').textContent=a?('Checkpoint: '+a.read+' of '+a.total+' records · retries '+a.attempts+(a.retryAt?' · next retry '+stamp(a.retryAt):'')):(snapshot.schedulerEnabled?'Local scheduler available. Work is saved on this computer.':'Use the local server runner to enable scheduling.');
 setButtons();
 const alerts=snapshot.alerts.filter(a=>!scope||!a.workspace||a.workspace===scope);$('alert-count').textContent=alerts.length+' active';$('alerts').replaceChildren();
 if(!alerts.length)$('alerts').append(el('div','No escalations in this worklist.','empty'));
 for(const alert of alerts){
  const item=el('div',null,'alert-row');const text=el('div');text.append(el('strong',alert.title),el('div',alert.message,'meta'));
  item.append(el('span',alert.severity==='critical'?'Critical':'Attention','priority '+(alert.severity==='critical'?'P0':'P1')),text);
  if(alert.taskId)item.append(button('Inspect','secondary',()=>{selected=alert.taskId;render();$('detail').scrollIntoView({block:'nearest'})}));
  $('alerts').append(item);
 }
 $('queue').replaceChildren();
 if(!queue.length)$('queue').append(el('p','No open tasks. Discover records from the billing portal.','empty'));
 for(const t of queue){
  const b=button('','task',()=>{selected=t.id;render()});b.setAttribute('aria-pressed',String(selected===t.id));
  const top=el('div',null,'task-top');top.append(el('span',t.title,'task-title'),el('span',t.priority,'priority '+t.priority));
  const meta=el('div',null,'meta');meta.append(el('span',t.workspace+' · '+t.id),el('span',t.memory?.followup?('Follow-up '+t.memory.followup.state+' · '+t.memory.followup.due):t.blocked?'Blocked':t.status==='proposed'?'Awaiting review':t.status==='awaiting_followup'?'Waiting for evidence':t.exposure?money(t.exposure):'Open'));
  b.append(top,meta);$('queue').append(b);
 }
 // Preserve in-progress text while polling. Never overwrite the supervisor's draft.
 const focused=['rationale','followup-date','followup-note','experience-feedback'].includes(document.activeElement?.id)?document.activeElement.id:null;
 $('detail').replaceChildren();const t=queue.find(t=>t.id===selected);
 if(!t)$('detail').append(el('p','Select a task to inspect its recommendation.','empty'));
 else{
  const b=el('div',null,'detail-body');b.append(el('span',t.priority+' · score '+t.score,'priority '+t.priority),el('h3',t.title),el('div',t.workspace+' · '+t.id,'meta'),el('h4','Why this was prioritized'));
  const list=el('ul');for(const reason of t.reasons)list.append(el('li',reason));b.append(list);
  if(t.evidence?.length){b.append(el('h4','Source records'));const links=el('div',null,'source-links');for(const e of t.evidence){const a=el('a',e.recordId);a.href='/portal/record/'+encodeURIComponent(e.recordId);links.append(a);}b.append(links);}
  b.append(el('h4','Proposed next action'),el('div',t.recommendation,'callout'),el('p','Evidence: '+t.evidenceStatus,'meta'));
  if(t.brief){b.append(el('h4','Root-cause hypothesis'),el('p',t.brief.hypothesis));const findings=el('div',null,'brief-facts');for(const fact of t.brief.sourceFacts){const row=el('div',null,'brief-fact');row.append(el('strong',fact.recordId));const ul=el('ul');for(const obs of fact.observations)ul.append(el('li',obs.name+': '+String(obs.value).replaceAll('_',' ')));row.append(ul);findings.append(row);}b.append(el('h4','Observed source facts'),findings,el('h4','Investigation checklist'));const steps=el('ol');for(const step of t.brief.investigate)steps.append(el('li',step));b.append(steps,el('h4','Prevent recurrence'),el('div',t.brief.prevention.join(' '),'callout'),el('h4','Payer policy — unverified'),el('p',t.brief.policy.message),el('p','Missing scope: '+t.brief.policy.missingScope.join(', '),'meta'));}
  if(t.decisionPlan)renderDecisionPlan(b,t.decisionPlan);
  if(t.policyResearchGuidance){const p=t.policyResearchGuidance,d=el('details');d.append(el('summary','Policy research prerequisites'),el('p',p.reason),el('p','Missing scope: '+p.missingScope.join(', '),'meta'));b.append(d);}
  if(t.adaptiveGuidance){const a=t.adaptiveGuidance,d=el('details');d.append(el('summary','Adaptive evidence strategy'),el('p',a.next),el('p',a.status.replaceAll('_',' '),'meta'));if(a.evidenceNeeded.length){const list=el('ul');for(const e of a.evidenceNeeded)list.append(el('li',e));d.append(list);}if(a.ifConflict)d.append(el('p',a.ifConflict,'callout'));d.append(el('p',a.qualification,'meta'));b.append(d);}
  if(t.practiceExample){const x=t.practiceExample;b.append(el('h4','Related practice example'),el('p',x.title+' — '+x.assessment.finding,'callout'),el('p',x.qualification,'meta'),button('Open practice case','secondary',()=>{ $('lab-workflow').value=x.input.workflow;renderLabOptions(x.input.id);$('lab-result').scrollIntoView({block:'center'});}));}
  if(t.memory){
   const m=t.memory;b.append(el('h4','Task memory'),el('p',m.proposalCount+' proposal(s) · '+m.historyCount+' recorded events','meta'));
   if(m.lastReview)b.append(el('p',(m.lastReview.priorEvidence?'Historical review — earlier evidence: ':'Last review: ')+m.lastReview.note,'callout'));
   if(m.followup){
    const f=m.followup;b.append(el('h4','Internal follow-up'),el('p',f.state.toUpperCase()+' · '+f.due+' (UTC) · '+f.deferrals+' postponement(s)','callout'),el('p','Internal reminder only, not a verified payer deadline. No message is sent.','meta'));
    if(!scenario?.stale&&(f.window.min!==f.window.max||f.due!==f.window.min)){
     const key=t.id+':followup:'+f.token;
     const dateLabel=el('label','New internal reminder date');dateLabel.htmlFor='followup-date';
     const date=el('input');date.type='date';date.id='followup-date';date.min=f.window.min;date.max=f.window.max;date.value=drafts.get(key+':date')||(f.due<f.window.min?f.window.min:f.due);date.addEventListener('input',()=>drafts.set(key+':date',date.value));
     const noteLabel=el('label','Reason for changing reminder (synthetic only)');noteLabel.htmlFor='followup-note';const note=el('textarea');note.id='followup-note';note.maxLength=500;note.rows=2;note.value=drafts.get(key+':note')||'';note.addEventListener('input',()=>drafts.set(key+':note',note.value));
     b.append(dateLabel,date,noteLabel,note,button('Update reminder','secondary',()=>{if(!note.value.trim()||!date.value||!date.validity.valid||date.value===f.due){notify('Choose a different allowed date and enter a reason.');return;}mutate('followup',{id:t.id,due:date.value,note:note.value,token:f.token});}));
    }else b.append(el('p','Reminder cannot be postponed beyond the source deadline; escalate for review.','meta'));
   }
   const history=el('details');history.append(el('summary','Recent task history'));const list=el('ul');for(const e of m.recentHistory)list.append(el('li',e.at.slice(0,10)+' · '+e.event.replaceAll('_',' ')+' — '+e.note));history.append(list,el('p',m.qualification,'meta'));b.append(history);
  }
  if(t.quality){b.append(el('h4','Quality control'),el('div',t.quality.status==='hold'?'Quality hold — approval blocked. Reinvestigate or return for follow-up.':t.quality.status==='passed'?'Evidence and trace checks passed — supervisor review and payer verification still required.':'No advisory quality check yet. Manual proposal review remains available.','callout'));if(t.quality.issues.length)b.append(el('p',t.quality.issues.map(x=>x.replaceAll('_',' ')).join(' · '),'meta'));}
  if(t.investigationToken&&!scenario?.stale&&!t.executionPending){
   const mode=snapshot.advisoryMode==='model'?'model':'rehearsal';
   b.append(el('h4','Advisory investigation'),el('p',mode==='model'?'Optional paid model chooses the next fictional record and advisory action; max 6 calls for this investigation, subject to the session cap. No external action.':'Offline rehearsal selects and reads each fictional record. No AI model or paid API is used.','meta'));
   const advisory=t.advisory;
   if(advisory){const steps=el('ol');for(const step of advisory.steps)steps.append(el('li',step.decision==='read_record'?'Reopened and verified '+step.recordId:step.decision==='escalate'?'Escalate to supervisor':step.action.replaceAll('_',' ')));
    b.append(el('div',(advisory.mode==='model'?'Model advisory':'Offline rehearsal')+' · '+advisory.decision.replaceAll('_',' ')+(advisory.action==='none'?'':' · '+advisory.action.replaceAll('_',' ')),'callout'),steps,el('p','Evidence: '+advisory.evidenceIds.join(', ')+' · '+advisory.uncertainty.replaceAll('_',' ')+' · execution disabled','meta'));
   }
   b.append(button(mode==='model'?'Run model investigation (billable)':'Run investigation rehearsal','secondary',()=>mutate('investigate',{id:t.id,investigationToken:t.investigationToken})));
  }
  if(scenario?.stale)b.append(el('p','Scan this workday before taking action.','callout'));
  else if(t.blocked||t.status==='awaiting_followup')b.append(el('p','Waiting for new source evidence. No external follow-up is performed.','callout'));
  else if(t.executionPending)b.append(el('p','Execution awaiting verification. Inspect Controlled execution before reviewing.','callout'));
  else if(t.status==='proposed'){
   const key=t.id+':'+t.reviewToken;const l=el('label','Review rationale (synthetic only)');l.htmlFor='rationale';const note=el('textarea');note.id='rationale';note.maxLength=500;note.rows=3;note.placeholder='Record why you approved or returned this proposal.';note.value=drafts.get(key)||'';note.addEventListener('input',()=>drafts.set(key,note.value));b.append(l,note);
   const feedbackLabel=el('label','Optional experience feedback on the recommended first step');feedbackLabel.htmlFor='experience-feedback';
   const feedback=el('select');feedback.id='experience-feedback';
   for(const [value,label] of [['not_assessed','Not assessed'],['useful','Useful approach (approve)'],['needs_more_evidence','Needs more evidence (return)'],['wrong_approach','Unsuitable approach (return)']]){const o=el('option',label);o.value=value;feedback.append(o);}
   feedback.value=t.decisionPlan?.experience?.status==='available'?(drafts.get(key+':feedback:'+t.decisionPlan?.preferred)||'not_assessed'):'not_assessed';feedback.addEventListener('change',()=>drafts.set(key+':feedback:'+t.decisionPlan?.preferred,feedback.value));
   if(t.decisionPlan?.experience?.status==='available')b.append(feedbackLabel,feedback,el('p','Feedback informs similar fictional cases; it does not confirm claim resolution. Marker execution does not submit this optional feedback.','meta'));
   const packet=snapshot.workflowCycle?.rows.find(r=>r.taskId===t.id);
   if(packet){const guided=el('div',null,'brief-fact');guided.append(el('strong','Guided workflow · '+packet.lane.replaceAll('_',' ')),el('p',packet.reason,'meta'));
    const labels={approve_marker:'Guided marker approval',approve_review:'Guided record internal review',return:'Guided return for evidence'};
    for(const decision of packet.actions){guided.append(button(labels[decision],'secondary',()=>{if(!note.value.trim()){notify('Enter a review rationale first.');note.focus();return;}mutate('workflow-decision',{id:t.id,token:packet.token,decision,note:note.value});}));}
    b.append(guided,el('p','Manual proposal controls below remain available for independent operator review. Guided approvals require a verified investigation.','meta'));}
   const actions=el('div',null,'actions');const decide=decision=>{if(!note.value.trim()){notify('A review rationale is required.');note.focus();return;}if(feedback.value!=='not_assessed'&&(decision==='approve'?feedback.value!=='useful':feedback.value==='useful')){notify('Choose feedback that matches the review decision.');return;}mutate('review',{id:t.id,decision,note:note.value,reviewToken:t.reviewToken,feedback:feedback.value,feedbackPreferred:t.decisionPlan?.preferred})};
   const approve=button('Mark reviewed','primary',()=>decide('approve'));approve.disabled=t.quality?.status==='hold';actions.append(approve,button('Return for follow-up','secondary',()=>decide('return')));b.append(actions);
   if(t.canExecute){b.append(el('h4','Controlled simulator action'),el('p','Record an internal investigation marker for '+t.evidence[0].recordId+'. No claim status, payment, diagnosis or coverage changes.','meta'),button('Approve & record marker','secondary',()=>{if(!note.value.trim()){notify('Enter a review rationale first.');return;}mutate('execute',{id:t.id,note:note.value,reviewToken:t.reviewToken});}));}
  }else b.append(el('p','Run the synthetic scan to prepare a proposal.','meta'));
  $('detail').append(b);if(focused)$(focused)?.focus();
 }
 const actionsLog=$('executions');actionsLog.replaceChildren();const executions=(snapshot.executions||[]).filter(j=>!scope||j.workspace===scope).slice().reverse();
 if(!executions.length)actionsLog.append(el('p','No simulator actions recorded. Approve a single-record proposal to record an investigation marker.','empty'));
 for(const j of executions){const row=el('div',null,'callout');const a=el('a',j.recordId);a.href='/portal/record/'+encodeURIComponent(j.recordId);row.append(el('strong',j.status==='verified'?'Verified marker':'Receipt verification required'),el('p',j.workspace+' · '+j.operationId,'meta'),a);
 if(j.status!=='verified'&&!scenario?.stale){const controls=el('div',null,'actions');controls.append(button('Check receipt','secondary',()=>mutate('execution-recover',{operationId:j.operationId,mode:'verify'})),button('Retry same approved marker','secondary',()=>mutate('execution-recover',{operationId:j.operationId,mode:'retry'})));row.append(controls);}else if(!j.reviewApplied)row.append(el('p','Historical receipt verified; current proposal left unchanged.','meta'));actionsLog.append(row);}
 $('audit').replaceChildren();const logs=snapshot.audit.filter(a=>!scope||a.workspace===scope).slice().reverse();
 if(!logs.length)$('audit').append(el('p','Run a scan to create the first audit entries.','empty'));
 for(const a of logs){const row=el('div',null,'audit-row');const first=el('div',a.event.replaceAll('_',' '));first.append(el('small',a.at));const second=el('div',a.taskId);second.append(el('small',a.workspace+' · '+a.actor));row.append(first,second,el('div',a.note));$('audit').append(row)}
}
$('scenario-advance').addEventListener('click',()=>{if(snapshot?.scenario)mutate('scenario-advance',{stage:snapshot.scenario.stage});});
$('workspace').addEventListener('change',()=>{selected=null;render();loadReport()});
function renderDecisionPlan(container,plan){
 container.append(el('h4','Decision intelligence'));
 const card=el('div',null,'callout');card.append(el('strong','Recommended first: '+plan.preferredLabel),el('p',plan.reason));container.append(card,el('p','Basis: '+plan.basis.replaceAll('_',' '),'meta'));
 if(plan.financial){container.append(el('p',money(plan.financial.illustrativeExposure)+' · '+plan.financial.affectedRecords+' source record(s). '+plan.financial.meaning,'meta'));}
 if(plan.deadline)container.append(el('p','Source deadline '+plan.deadline.date+' · '+plan.deadline.state.replaceAll('_',' ')+' · policy unverified','meta'));
 const risks=el('ul');for(const risk of plan.risks)risks.append(el('li',risk));container.append(el('h4','Risks to consider'),risks);
 const details=el('details');details.append(el('summary','Compare '+plan.options.length+' options'));
 for(const choice of plan.options){const item=el('div',null,'brief-fact');item.append(el('strong',choice.label+' · '+choice.disposition),el('p',choice.reason,'meta'),el('p','Benefit: '+choice.benefit),el('p','Trade-off: '+choice.tradeoff,'meta'));details.append(item);}
 container.append(details);
 if(plan.advisories?.some(a=>!a.aligned))container.append(el('p','An advisory suggested a different action. Compare it with the risk-based preference; supervisor judgment is required.','callout'));
 if(plan.experience){const memory=plan.experience;const m=el('details');m.append(el('summary','Experience memory'),el('p',memory.guidance),el('p',memory.priorDistinctRecords+' distinct prior matching records · '+memory.otherRecords+' not in this task · '+memory.feedback.length+' prior reviews','meta'));
 for(const f of memory.feedback){m.append(el('p',f.at.slice(0,10)+' · '+f.taskId+' · '+f.feedback.replaceAll('_',' ')+' · '+f.preferred.replaceAll('_',' '),'meta'));}
 for(const c of memory.sourceChanges){m.append(el('p',c.recordId+' · '+c.status.replaceAll('_',' ')+' → '+c.currentStatus.replaceAll('_',' '),'meta'));}
 m.append(el('p',memory.qualification,'meta'));container.append(m);}
 container.append(el('p',plan.qualification,'meta'));
}
function renderPrevention(scope){
 const box=$('prevention'),p=snapshot.prevention;box.replaceChildren();
 if(!p||p.status!=='available'){box.append(el('p',p?.reason||'Complete a verified scan to see preventive signals.','callout'));return;}
 const by=p.byWorkspace.filter(x=>!scope||x.workspace===scope),sum=key=>by.reduce((n,x)=>n+x[key],0);
 const signals=p.signals.filter(x=>!scope||x.workspace===scope);
 const stats=el('div',null,'report-grid');
 for(const [label,value] of [['Distinct flagged records',sum('flaggedRecords')],['Flagged claim balances',money(sum('claimBalance'))],['Unmatched payments (separate)',money(sum('unmatchedPaymentAmount'))]]){const cell=el('div');cell.append(el('small',label),el('strong',String(value)));stats.append(cell);}
 box.append(stats,el('p',(p.baselineRevision?'Compared with '+p.baselineRevision:'First observed snapshot; no historical baseline')+' · '+sum('critical')+' critical signals','meta'));
 for(const s of signals){
  const row=el('div',null,'alert-row');const details=el('div');details.append(el('strong',s.title),el('p',s.workspace+' · '+s.currentCount+' current record(s)'+(s.priorCount===null?'':' · '+s.priorCount+' previously flagged')+' · '+s.pattern.replaceAll('_',' '),'meta'),el('p',s.control),el('p','Owner: '+s.owner,'meta'));
  if(s.newToObservedHistory.length)details.append(el('p','New to observed history: '+s.newToObservedHistory.join(', '),'meta'));
  const more=el('details');more.append(el('summary','Evidence and verification'),el('p',s.verify),el('p','Source records: '+s.recordIds.join(', '),'meta'));for(const d of s.deadlines)more.append(el('p',d.recordId+' · source date '+d.date+' · '+d.days+' days (payer rule unverified)','meta'));details.append(more);
  row.append(el('span',s.severity,'priority '+(s.severity==='critical'?'P0':s.severity==='attention'?'P1':'P3')),details);box.append(row);
 }
 if(!signals.length)box.append(el('p','No signals in this fictional rule set. This does not establish absence of revenue risk.','meta'));
 const retired=(p.noLongerFlagged||[]).filter(x=>!scope||x.workspace===scope);
 if(retired.length){const d=el('details');d.append(el('summary','No longer flagged ('+retired.length+')'));for(const r of retired)d.append(el('p',r.workspace+' · '+r.title+' · '+r.currentSource.map(x=>x.recordId+': '+x.status.replaceAll('_',' ')).join(', ')+' — '+r.interpretation,'meta'));box.append(d);}
 box.append(el('p',p.qualification,'meta'));
}
function renderWorkflowCycle(scope){
 const box=$('workflow-cycle'),cycle=snapshot.workflowCycle;box.replaceChildren();
 if(!cycle){box.append(el('p','Run a managed shift to prepare guided case reviews.','meta'));return;}
 if(cycle.status!=='available')box.append(el('p','Refresh the verified source before guided actions.','callout'));
 const rows=cycle.rows.filter(r=>!scope||r.workspace===scope);
 const n=k=>rows.filter(r=>r.lane===k).length;
 box.append(el('p',n('review_ready')+' ready for guided review · '+n('investigation_pending')+' investigations pending · '+(n('supervisor_handoff')+n('wait_for_evidence')+n('receipt_review'))+' held or waiting · '+(n('marker_verified')+n('reviewed_only'))+' reviewed, not resolved','meta'));
 const detail=el('details');detail.append(el('summary','Case lifecycle and monitoring ('+rows.length+')'));
 for(const r of rows){const line=el('div',null,'alert-row'),body=el('div');body.append(el('strong',r.title),el('p',r.workspace+' · '+r.lane.replaceAll('_',' ')+(r.reopened?' · changed source, reopened':'')+' · '+r.reason,'meta'));
 if(r.followup)body.append(el('p','Internal follow-up '+r.followup.due+' · '+r.followup.state,'meta'));
 if(r.monitoring)body.append(el('p','Next source check '+r.monitoring.due+' · '+r.monitoring.state,'meta'));
 if(snapshot.queue.some(t=>t.id===r.taskId))body.append(button('Open '+r.taskId,'secondary',()=>{selected=r.taskId;render();$('detail').scrollIntoView({block:'start'});}));
 line.append(body);detail.append(line);}
 box.append(detail,el('p',cycle.qualification,'meta'));
}
function renderOperations(scope){
 const box=$('operations-manager'),plan=snapshot.operations;box.replaceChildren();
 box.append(el('p','Priority first, balanced within each priority tier. The selected capacity applies when running or scheduling a shift. No external assignments or billing actions.','meta'));
 if(plan?.status!=='available'){box.append(el('p',plan?.reason||'Complete a current verified fictional scan.','callout'));return;}
 const rows=plan.rows.filter(r=>!scope||r.workspace===scope),n=(items,lane)=>items.filter(r=>r.lane===lane).length;
 box.append(el('strong','Current readiness · '+rows.length+' open · '+rows.filter(r=>r.priority==='P0').length+' critical'));
 for(const w of plan.byWorkspace.filter(r=>!scope||r.workspace===scope)){
  box.append(el('p',w.workspace+' — '+(w.assigned+w.deferred)+' ready for investigation · '+w.supervisor_review+' ready for review · '+(w.dependency+w.receipt_hold+w.quality_hold+w.waiting+w.escalation)+' dependencies or escalations','meta'));
 }
 const last=[...(snapshot.workloadRuns||[])].reverse().find(r=>r.strategy==='portfolio'&&(!scope||r.scope===scope||r.scope==='All demo practices'));
 if(last?.operationsPlan?.status==='available'){
  const assigned=last.operationsPlan.rows.filter(r=>!scope||r.workspace===scope);
  box.append(el('p','Last managed plan · '+last.status+' · capacity '+last.limit+' across '+last.scope+' · '+n(assigned,'assigned')+' planned · '+n(assigned,'deferred')+' deferred (historical)','meta'));
  const detail=el('details');detail.append(el('summary','View planned allocations and handoffs'));
  for(const r of assigned){const item=el('div',null,'alert-row');const body=el('div');body.append(el('strong',r.title),el('p',r.workspace+' · '+r.lane.replaceAll('_',' ')+' · '+r.owner+' — '+r.reason,'meta'));item.append(el('span',r.priority,'priority '+r.priority),body);detail.append(item);}
  box.append(detail);
 }
}
function renderWorkload(scope){
 const box=$('workload-summary');
 const runs=snapshot.workloadRuns||[];
 const report=snapshot.activeWorkload||runs.at(-1);
 box.replaceChildren(el('p','Offline rehearsal only. No paid AI calls or external actions. Supervisor review required.','meta'));
 if(!report){box.append(el('p','Run workload to scan and investigate the selected practice in priority order.','empty'));return;}
 box.append(el('strong',report.scope+' · '+(report.strategy==='portfolio'?'managed shift':'priority shift')+' · '+report.status+' · '+stamp(report.startedAt)));
 if(report.sourceStale||snapshot.scenario?.revision&&snapshot.scenario.revision!==report.revision)box.append(el('p','Previous workday handoff — run workload for current source evidence.','callout'));
 if(scope&&report.scope!==scope&&report.scope!=='All demo practices'){box.append(el('p','Latest workload is for a different practice; run the selected practice to see its handoff.','meta'));return;}
 const rows=report.rows.filter(r=>!scope||r.workspace===scope);
 if(report.prevention?.status==='available'){const signals=report.prevention.signals.filter(s=>!scope||s.workspace===scope);box.append(el('p','Preventive signals at run time: '+signals.length+' · '+signals.filter(s=>s.severity==='critical').length+' critical','meta'));}
 const n=key=>rows.filter(r=>r.outcome===key).length;
 box.append(el('p',n('investigated')+' new investigations · '+n('reused')+' reused · '+rows.filter(r=>r.decision==='escalate').length+' escalations · '+n('waiting_for_evidence')+' waiting · '+n('supervisor_handoff')+' supervisor handoffs · '+n('deferred_limit')+' deferred','meta'));
 for(const r of rows){const line=el('div',null,'alert-row');const detail=el('div');detail.append(el('strong',r.title),el('div',r.workspace+' · '+r.outcome.replaceAll('_',' ')+(r.quality?' · quality '+r.quality:'')+(r.repaired?' · repaired':'')+(r.decision?' · '+r.decision:'')+(r.action&&r.action!=='none'?' · '+r.action.replaceAll('_',' '):'')+' · '+r.next+(r.followup?' · Reminder '+r.followup.due:'') ,'meta'));if(r.decisionPlan)detail.append(el('p','Decision at run time: '+r.decisionPlan.preferredLabel+' — '+r.decisionPlan.reason,'meta'));line.append(el('span',r.priority,'priority '+r.priority),detail);box.append(line);}
}
$('managed-run').addEventListener('click',()=>mutate('workload',{workspace:$('workspace').value,limit:Number($('operations-capacity').value),strategy:'portfolio'}));
$('managed-schedule').addEventListener('click',()=>mutate('schedule',{minutes:Number($('interval').value),mode:'workload',workspace:$('workspace').value,limit:Number($('operations-capacity').value),strategy:'portfolio'}));
$('workload').addEventListener('click',()=>mutate('workload',{workspace:$('workspace').value}));
$('workload-schedule').addEventListener('click',()=>mutate('schedule',{minutes:Number($('interval').value),mode:'workload',workspace:$('workspace').value}));
$('scan').addEventListener('click',()=>mutate('scan',{}));$('refresh').addEventListener('click',()=>refresh());
$('schedule').addEventListener('click',()=>mutate('schedule',{minutes:Number($('interval').value)}));$('pause').addEventListener('click',()=>mutate('pause',{}));$('retry').addEventListener('click',()=>mutate('retry',{}));
$('export').addEventListener('click',()=>{if(!snapshot)return;const data=snapshot.audit.filter(a=>!$('workspace').value||a.workspace===$('workspace').value);const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=el('a');a.href=u;a.download='synthetic-rcm-recent-audit.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)});
async function loadReport(){
 const seq=++reportGeneration;report=null;$('report-export').disabled=true;$('report-content').textContent='Generating report…';const date=$('report-date').value;const workspace=$('workspace').value;
 try{const result=await request('report?'+new URLSearchParams({date,workspace}).toString());if(seq!==reportGeneration)return;report=result;
 const content=$('report-content');content.className='report-content';content.replaceChildren();
 const rows=[['New tasks',report.activity.sourceDiscovered],['Proposals',report.activity.proposalsCreated],['Advisory investigations',report.activity.advisoryInvestigations],['Quality holds',report.activity.qualityHolds],['Quality repairs',report.activity.qualityRepairs],['Experience feedback',report.activity.experienceFeedback],['Approved reviews',report.activity.approvedReviews],['Returned reviews',report.activity.returnedReviews],['Follow-ups due / overdue',report.currentBacklog.followupsDue],['Current backlog',report.currentBacklog.open],['Current illustrative exposure',money(report.currentBacklog.illustrativeExposure)]];
 const metrics=el('div',null,'report-grid');for(const [label,value] of rows){const cell=el('div');cell.append(el('small',label),el('strong',String(value)));metrics.append(cell);}content.append(metrics);if(report.currentWorkflowCycle){const c=report.currentWorkflowCycle;content.append(el('p','Current case lifecycle: '+c.totals.review_ready+' ready for guided review · '+(c.totals.marker_verified+c.totals.reviewed_only)+' reviewed (not resolved) · '+c.monitoringDue+' monitoring due · '+c.totals.source_retired+' retired source items','meta'));}if(report.currentOperations?.status==='available'){const t=report.currentOperations.totals;content.append(el('p','Current managed readiness: '+(t.assigned+t.deferred)+' ready for investigation · '+t.supervisor_review+' awaiting review · '+(t.dependency+t.quality_hold+t.receipt_hold+t.waiting+t.escalation)+' dependencies or escalations','meta'));}if(report.currentPrevention?.status==='available')content.append(el('p','Current preventive signals: '+report.currentPrevention.totals.signals+' · '+report.currentPrevention.totals.critical+' critical · flagged claim balances '+money(report.currentPrevention.totals.claimBalance)+' · unmatched payments (separate) '+money(report.currentPrevention.totals.unmatchedPaymentAmount),'meta'));if(report.currentDecisionPlans?.length){const d=el('details');d.append(el('summary','Current decision recommendations'));for(const item of report.currentDecisionPlans){d.append(el('p',item.priority+' · '+item.taskId+' · '+item.plan.preferredLabel+' — '+item.plan.reason,'meta'));}content.append(d);}content.append(el('p',report.qualification,'meta'));$('report-export').disabled=false;
 }catch(e){if(seq===reportGeneration){report=null;$('report-export').disabled=true;$('report-content').textContent='Report unavailable.';notify(e.message)}}
}
async function loadSources(){try{const result=await request('sources');$('sources').replaceChildren();for(const source of result.sources){const item=el('div');const a=el('a',source.title);a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';item.append(a,el('small',source.publisher+' · '+source.scope));$('sources').append(item);}}catch(e){notify('Research directory unavailable.');}}
$('report-date').value=new Date().toISOString().slice(0,10);
$('report-refresh').addEventListener('click',loadReport);$('report-date').addEventListener('change',loadReport);
$('report-export').addEventListener('click',()=>{if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='synthetic-rcm-operations-'+report.date+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
let labCases=[];
function renderLabOptions(preferred){
 const workflow=$('lab-workflow').value,options=labCases.filter(c=>!workflow||c.input.workflow===workflow);$('lab-case').replaceChildren();
 for(const c of options){const o=el('option',c.input.id+' · '+c.title);o.value=c.input.id;$('lab-case').append(o)}
 if(preferred&&options.some(c=>c.input.id===preferred))$('lab-case').value=preferred;renderLab();
}
function renderLab(){
 const c=labCases.find(x=>x.input.id===$('lab-case').value),out=$('lab-result');out.replaceChildren();out.className='detail-body';
 if(!c){out.append(el('p','No practice case selected.','empty'));return;}
 const a=c.assessment;out.append(el('h3',c.title),el('p',c.input.context.workspace+' · service date '+c.input.context.serviceDate+' · observed as of '+c.input.asOf,'meta'),el('h4','Assessment'),el('div',a.finding,'callout'),el('h4','Recommended next step'),el('p',a.nextAction),el('p','Policy unverified · human review required · execution disabled','meta'));
 if(a.missing.length)out.append(el('p','Missing: '+a.missing.join(', ')));
 const details=el('details');details.append(el('summary','Inspect fictional evidence ('+c.input.sources.length+' records)'));
 for(const s of c.input.sources){const used=a.evidenceIds.includes(s.id);const d=el('div',null,'brief-fact');d.append(el('strong',s.id+' · '+s.kind.replaceAll('_',' ')+(used?' · cited':'')),el('p',s.context.workspace+' · '+s.context.product+' · '+s.context.serviceDate+' · observed '+s.observedOn,'meta'));const facts=el('ul');for(const [key,value] of Object.entries(s.facts))facts.append(el('li',key+': '+(value===null?'unknown':String(value))));d.append(facts);details.append(d);}
 out.append(details,el('p',a.qualification,'meta'));
}
async function loadLab(){try{const data=await request('lab');labCases=data.cases;renderLabOptions();}catch{$('lab-result').textContent='Practice lab unavailable.'}}
$('lab-workflow').addEventListener('change',()=>renderLabOptions());$('lab-case').addEventListener('change',renderLab);
let adaptiveGeneration=0;
async function loadAdaptiveCases(){
 try{const data=await request('adaptive-cases'),select=$('adaptive-case');select.replaceChildren();
 for(const c of data.cases){const option=el('option',c.id+' · '+c.title);option.value=c.id;select.append(option);}
 select.value='LAB-101';$('adaptive-run').disabled=false;
 }catch{$('adaptive-result').textContent='Adaptive cases unavailable.';}
}
function clearAdaptive(){adaptiveGeneration++;$('adaptive-result').replaceChildren();$('adaptive-run').disabled=false;}
$('adaptive-case').addEventListener('change',clearAdaptive);$('adaptive-limit').addEventListener('change',clearAdaptive);
$('adaptive-run').addEventListener('click',async()=>{
 const seq=++adaptiveGeneration,box=$('adaptive-result');$('adaptive-run').disabled=true;box.replaceChildren(el('p','Investigating fictional source evidence…','meta'));
 try{const result=await request('adaptive-case?'+new URLSearchParams({id:$('adaptive-case').value,limit:$('adaptive-limit').value}));if(seq!==adaptiveGeneration)return;
 box.replaceChildren(el('h3',result.title),el('p',result.status.replaceAll('_',' ')+' · '+result.requests+' of '+result.limit+' simulated requests','callout'));
 if(result.assessment)box.append(el('p',result.assessment.finding));
 box.append(el('h4','Next step'),el('p',result.next),el('p','Owner: '+result.owner,'meta'));
 const trace=el('ol');
 for(const step of result.trace){let label;if(step.type==='request')label='Request '+step.kind.replaceAll('_',' ')+' — '+step.result+(step.evidenceIds.length?' ('+step.evidenceIds.join(', ')+')':'');else if(step.type==='workflow')label='Assess '+step.workflow.replaceAll('_',' ');else if(step.type==='replan')label='Switch to '+step.to.replaceAll('_',' ')+' — '+step.reason;else label='Assessment: '+step.code.replaceAll('_',' ')+(step.missing.length?' · missing '+step.missing.join(', '):'');trace.append(el('li',label));}
 box.append(el('h4','Investigation trace'),trace,el('p',result.qualification,'meta'));
 }catch(e){if(seq===adaptiveGeneration)box.textContent=e.message;}
 finally{if(seq===adaptiveGeneration)$('adaptive-run').disabled=false;}
});
let policyGeneration=0;
async function loadPolicyCases(){
 try{const data=await request('policy-cases');const select=$('policy-case');select.replaceChildren();
 for(const c of data.cases){const option=el('option',c.id+' · '+c.title);option.value=c.id;select.append(option);}
 $('policy-run').disabled=false;
 }catch{$('policy-result').textContent='Policy research cases unavailable.';}
}
function showPolicy(result,seq){
 const box=$('policy-result');box.replaceChildren(el('h3',result.title),el('p',result.status.replaceAll('_',' ')+' — '+result.reason,'callout'),el('p','Service date '+result.serviceDate+' · research as of '+result.asOf+' · '+result.topic.replaceAll('_',' '),'meta'));
 const scope=el('details');scope.append(el('summary','Applicability scope'));for(const [k,v] of Object.entries(result.scope))scope.append(el('p',k+': '+(v||'missing'),'meta'));box.append(scope);
 if(result.candidates.length){box.append(el('h4','Candidate fictional documents'));for(const c of result.candidates){const d=el('div',null,'brief-fact');d.append(el('strong',c.id+' · version '+c.version),el('p',c.finding),el('p',c.section+' · effective '+c.effectiveFrom+' to '+c.effectiveTo+' · retrieved '+c.retrievedOn,'meta'));box.append(d);}}
 if(result.sourceTrace.length){const d=el('details');d.append(el('summary','Source screening and provenance'));for(const r of result.sourceTrace){const line=el('div',null,'brief-fact');line.append(el('strong',r.id+' · '+r.disposition.replaceAll('_',' ')),el('p',r.scope.product+' · '+r.authority+' · version '+r.version+' · published '+r.publishedOn+' · retrieved '+r.retrievedOn,'meta'),el('p','SHA-256 '+r.hash,'meta'));d.append(line);}box.append(d);}
 if(result.status==='review_ready_not_verified'){
  const b=button('Acknowledge fictional review','secondary',async()=>{b.disabled=true;try{const next=await request('policy-review',{id:result.id,token:result.reviewToken});if(seq===policyGeneration)showPolicy(next,seq);}catch(e){if(seq===policyGeneration){box.append(el('p',e.message,'callout'));b.disabled=false;}}});box.append(b);
 }
 if(result.review)box.append(el('p','Review acknowledgment saved '+stamp(result.review.at)+'. No real policy verified.','meta'));
 box.append(el('p',result.qualification,'meta'));
}
$('policy-case').addEventListener('change',()=>{policyGeneration++;$('policy-result').replaceChildren();$('policy-run').disabled=false;});
$('policy-run').addEventListener('click',async()=>{
 const seq=++policyGeneration;$('policy-run').disabled=true;$('policy-result').textContent='Screening fictional documents…';
 try{const result=await request('policy-case?'+new URLSearchParams({id:$('policy-case').value}));if(seq===policyGeneration)showPolicy(result,seq);}catch(e){if(seq===policyGeneration)$('policy-result').textContent=e.message;}finally{if(seq===policyGeneration)$('policy-run').disabled=false;}
});
function renderReadiness(){
 const r=snapshot?.readiness;$('integration-readiness').hidden=!r;if(!r)return;
 $('readiness-summary').textContent=r.localPilot==='verified-read-only-rehearsal'?'Local read-only rehearsal verified. No external connection is authorized.':'Local read-only rehearsal not yet verified. Real practice connections remain disabled.';
 $('readiness-checks').replaceChildren(...r.tests.map(x=>el('p',(x.pass?'Passed · ':'Pending · ')+x.label,'meta')));
 $('readiness-requirements').replaceChildren(...r.externalRequirements.map(x=>el('p','Not verified · '+x.label+' — '+x.evidence,'meta')));
}
function renderReplica(){
 const r=snapshot?.replica;$('replica-workday').hidden=!r;if(!r)return;
 $('replica-run').disabled=mutating||snapshot.attachment?.state!=='attached'||snapshot.security?.stopped||snapshot.security?.role==='viewer';
 $('replica-summary').textContent=r.status==='ready'?r.summary+' · '+r.qualification:r.reason;
 const box=$('replica-items');box.replaceChildren();
 for(const item of r.items){
  const details=el('details');details.append(el('summary',item.priority+' · '+item.title+' · '+item.owner),el('p',item.priorityReason,'meta'),el('p','Work performed: '+item.workPerformed.replaceAll('_',' ')+' · '+item.nextAction));
  const note=el('p',item.note,'callout');details.append(el('h4','Draft work note'),note);
  if(item.messageDraft){const textarea=el('textarea');textarea.readOnly=true;textarea.rows=6;textarea.value=item.messageDraft;textarea.setAttribute('aria-label','Unsent review draft for '+item.taskId);details.append(el('h4','Unsent message draft'),textarea);}
  const b=button('Inspect evidence','secondary',()=>{selected=item.taskId;render();$('detail').scrollIntoView({block:'start'});});details.append(b);box.append(details);
 }
}
$('replica-run').addEventListener('click',()=>mutate('workload',{workspace:snapshot.clientScope,limit:12,strategy:'portfolio'}));
function renderAttachment(){renderReplica();renderReadiness();const a=snapshot?.attachment;$('attachment-panel').hidden=!a;if(!a)return;$('attachment-state').textContent='Connection: '+a.state+(a.reason?' · '+a.reason:'')+' · Read-only';const supervisor=snapshot.security?.role==='supervisor';$('attach-browser').disabled=!supervisor||snapshot.security.stopped||a.state!=='waiting'||mutating;$('detach-browser').disabled=!supervisor||!['attached','blocked'].includes(a.state)||mutating;}
$('attach-browser').addEventListener('click',()=>mutate('browser-attach',{}));
$('detach-browser').addEventListener('click',()=>mutate('browser-detach',{}));
function renderPilotGuide(){
 const s=snapshot.security,guide=$('pilot-guide');guide.hidden=!s;if(!s)return;
 const scenario=snapshot.scenario,rows=snapshot.workflowCycle?.rows||[],ready=rows.filter(r=>r.lane==='review_ready'),pending=rows.filter(r=>r.lane==='investigation_pending'),receipts=rows.filter(r=>r.lane==='receipt_review');
 const current=!scenario?.stale&&!!snapshot.lastCompletedAt&&snapshot.workflowCycle?.status==='available';
 const latest=snapshot.workloadRuns?.at(-1),prepared=current&&latest?.status==='completed'&&latest.revision===snapshot.workflowCycle?.revision;
 $('pilot-day').textContent=scenario?'Workday '+(scenario.stage+1)+' of '+scenario.total:'Daily operations';
 $('pilot-progress').replaceChildren(el('p',current?'Current source verified · '+ready.length+' ready for review · '+pending.length+' awaiting investigation · '+receipts.length+' uncertain receipt(s)':'Source needs a fresh verified scan.','meta'));
 const actions=$('pilot-actions');actions.replaceChildren();
 const add=(label,fn,cls='secondary')=>{const b=button(label,cls,fn);b.disabled=mutating;actions.append(b);};
 const pick=row=>{selected=row.taskId;render();$('detail').scrollIntoView({block:'start'});};
 const report=()=>{$('report-content').scrollIntoView({block:'start'});loadReport();};
 if(s.role==='viewer'){
  $('pilot-next').textContent='Viewer mode: inspect the fictional worklist and reports. An operator or supervisor must run investigations.';
  if(current)add('View daily report',report);return;
 }
 if(s.stopped){
  $('pilot-next').textContent=s.role==='supervisor'?'Start here: deliberately resume the stopped fictional agent. You can stop at any time.':'Waiting for a supervisor to resume fictional work.';
  if(s.role==='supervisor'&&s.ledgerHealthy)add('Arm fictional agent',()=>securityAction('resume'),'primary');return;
 }
 if(snapshot.attachment&&snapshot.attachment.state!=='attached'){$('pilot-next').textContent='Open the fictional worklist in the dedicated Chromium window, then connect it using the browser connection panel.';return;}
 if(snapshot.active?.status==='failed'){
  $('pilot-next').textContent='An incomplete scan reached its retry limit. Reset the retry checkpoint before continuing.';
  add('Reset scan retry',()=>mutate('retry',{}),'primary');return;
 }
 if(receipts.length){
  $('pilot-next').textContent='An approved marker has an uncertain receipt. Inspect it before doing further work on that case.';
  add('Inspect execution receipt',()=>$('executions').scrollIntoView({block:'start'}),'primary');return;
 }
 if(!prepared||pending.length){
  $('pilot-next').textContent='Run the managed shift. The agent will discover, prioritize and investigate fictional records, then prepare recommendations for review.';
  add('Prepare prioritized work',()=>mutate('workload',{workspace:snapshot.clientScope,limit:12,strategy:'portfolio'}),'primary');
  if(current&&ready.length)add('Inspect next priority case',()=>pick(ready[0]));
 }else if(ready.length){
  $('pilot-next').textContent=s.role==='supervisor'?'Review the highest-priority prepared case. Check the evidence and recommended action before deciding whether to approve or return it.':'Prepared recommendations are waiting for a supervisor. Review their evidence without approving.';
  add('Inspect next priority case',()=>pick(ready[0]),'primary');
 }else{
  $('pilot-next').textContent=scenario?.canAdvance?'No prepared cases awaiting review. Inspect the report and advance the fictional workday when ready.':'Review the report and any dependencies. This is a practice summary, not proof of payment recovery.';
 }
 if(current){
  add('View daily report',report);
  if(s.role==='supervisor'&&scenario?.canAdvance&&!snapshot.active)add('Next fictional workday',()=>mutate('scenario-advance',{stage:scenario.stage}));
 }
}
async function securityAction(action){
 try{const r=await fetch('/security/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});const d=await r.json();if(!r.ok)throw Error(d.error);if(action==='logout'){location.replace('/login');return;}if(snapshot){snapshot.security=d;render();}await refresh();}catch(e){notify(e.message);}
}
function renderSecurity(){const s=snapshot?.security;$('security-panel').hidden=!s;if(!s)return;$('security-status').textContent='Role: '+s.role+' · '+(s.stopped?'STOPPED — no new work or markers':'Armed for fictional work')+(s.ledgerHealthy?'':' · ledger unavailable');$('security-stop').hidden=s.role==='viewer';$('security-stop').disabled=s.stopped;$('security-resume').hidden=s.role!=='supervisor';$('security-resume').disabled=!s.stopped||!s.ledgerHealthy;$('security-audit').hidden=s.role!=='supervisor';}
$('security-logout').addEventListener('click',()=>securityAction('logout'));
$('security-stop').addEventListener('click',()=>securityAction('stop'));
$('security-resume').addEventListener('click',()=>securityAction('resume'));
$('security-audit').addEventListener('click',async()=>{try{const r=await fetch('/security/audit');const d=await r.json();if(!r.ok)throw Error(d.error);$('security-events').replaceChildren(...d.events.slice(-20).reverse().map(x=>el('p',x.at+' · '+x.actor+' · '+x.action+' · '+x.outcome,'meta')));}catch(e){notify(e.message);}});
setButtons();refresh();loadSources();loadReport();loadLab();loadAdaptiveCases();loadPolicyCases();setInterval(()=>refresh(true),2500);
