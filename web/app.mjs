const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;if(cls)n.className=cls;return n};
const money=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
const stamp=value=>value?new Date(value).toLocaleString():'—';
let snapshot=null,selected=null,mutating=false,fetching=false,generation=0;
const drafts=new Map();
function notify(message){$('notice').textContent=message;setTimeout(()=>{if($('notice').textContent===message)$('notice').textContent=''},3500)}
function button(label,cls,fn){const b=el('button',label,cls);b.addEventListener('click',fn);return b}
async function request(path,payload){const r=await fetch('/runtime/api/'+path,payload===undefined?{method:'GET',cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.error||'Runtime request failed');return data}
function setButtons(){for(const id of ['scan','schedule','pause','retry','refresh'])$(id).disabled=mutating||!snapshot||(id==='schedule'&&!snapshot.schedulerEnabled)||(id==='pause'&&!snapshot.schedule.intervalMs);}
async function mutate(path,payload){
 if(mutating)return;mutating=true;generation++;setButtons();try{snapshot=await request(path,payload);render();notify(({completed:'Synthetic scan completed.',review_recorded:'Review recorded. No external action.',schedule_enabled:'Local schedule enabled.',schedule_paused:'Schedule paused.',retry_reset:'Retry reset. Use Discover & scan to resume.',retry_wait:'Partial progress saved; retry pending.',failed:'Review the failed run in Agent status.'})[snapshot.kind]||snapshot.kind);}
 catch(e){notify(e.message);}finally{mutating=false;setButtons()}
}
async function refresh(silent=false){
 if(fetching||mutating)return;fetching=true;const started=generation;try{const data=await request('status');if(!mutating&&started===generation){const changed=JSON.stringify([data.queue,data.alerts,data.audit,data.schedule,data.active,data.lastCompletedAt])!==JSON.stringify([snapshot?.queue,snapshot?.alerts,snapshot?.audit,snapshot?.schedule,snapshot?.active,snapshot?.lastCompletedAt]);snapshot=data;if(changed)render();else setButtons();}}
 catch(e){if(!silent||!snapshot)notify(e.message);}finally{fetching=false}
}
function render(){
 if(!snapshot)return;
 const scope=$('workspace').value;
 const queue=snapshot.queue.filter(t=>!scope||t.workspace===scope);
 if(!queue.some(t=>t.id===selected))selected=queue[0]?.id||null;
 $('open').textContent=queue.length;$('critical').textContent=queue.filter(t=>t.priority==='P0').length;$('pending').textContent=queue.filter(t=>t.status==='proposed').length;$('exposure').textContent=money(queue.reduce((s,t)=>s+t.exposure,0));$('count').textContent=queue.length+' open';
 const a=snapshot.active,label=a?a.status.replaceAll('_',' '):snapshot.schedule.intervalMs?'Scheduled':'Ready';
 $('run-status').textContent=label;$('run-status').className='priority '+(a?.status==='failed'?'P0':a?'P1':'P3');
 $('last-run').textContent=stamp(snapshot.lastCompletedAt);$('next-run').textContent=snapshot.schedule.nextRunAt?stamp(snapshot.schedule.nextRunAt):'Not scheduled';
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
  const meta=el('div',null,'meta');meta.append(el('span',t.workspace+' · '+t.id),el('span',t.blocked?'Blocked':t.status==='proposed'?'Awaiting review':t.status==='awaiting_followup'?'Waiting for evidence':t.exposure?money(t.exposure):'Open'));
  b.append(top,meta);$('queue').append(b);
 }
 // Preserve in-progress text while polling. Never overwrite the supervisor's draft.
 const focused=document.activeElement?.id==='rationale';
 $('detail').replaceChildren();const t=queue.find(t=>t.id===selected);
 if(!t)$('detail').append(el('p','Select a task to inspect its recommendation.','empty'));
 else{
  const b=el('div',null,'detail-body');b.append(el('span',t.priority+' · score '+t.score,'priority '+t.priority),el('h3',t.title),el('div',t.workspace+' · '+t.id,'meta'),el('h4','Why this was prioritized'));
  const list=el('ul');for(const reason of t.reasons)list.append(el('li',reason));b.append(list);
  if(t.evidence?.length){b.append(el('h4','Source records'));const links=el('div',null,'source-links');for(const e of t.evidence){const a=el('a',e.recordId);a.href='/portal/record/'+encodeURIComponent(e.recordId);links.append(a);}b.append(links);}
  b.append(el('h4','Proposed next action'),el('div',t.recommendation,'callout'),el('p','Evidence: '+t.evidenceStatus,'meta'));
  if(t.blocked||t.status==='awaiting_followup')b.append(el('p','Waiting for new source evidence. No external follow-up is performed.','callout'));
  else if(t.status==='proposed'){
   const key=t.id+':'+t.reviewToken;const l=el('label','Review rationale (synthetic only)');l.htmlFor='rationale';const note=el('textarea');note.id='rationale';note.maxLength=500;note.rows=3;note.placeholder='Record why you approved or returned this proposal.';note.value=drafts.get(key)||'';note.addEventListener('input',()=>drafts.set(key,note.value));b.append(l,note);
   const actions=el('div',null,'actions');const decide=decision=>{if(!note.value.trim()){notify('A review rationale is required.');note.focus();return;}mutate('review',{id:t.id,decision,note:note.value,reviewToken:t.reviewToken})};
   actions.append(button('Mark reviewed','primary',()=>decide('approve')),button('Return for follow-up','secondary',()=>decide('return')));b.append(actions);
  }else b.append(el('p','Run the synthetic scan to prepare a proposal.','meta'));
  $('detail').append(b);if(focused)$('rationale')?.focus();
 }
 $('audit').replaceChildren();const logs=snapshot.audit.filter(a=>!scope||a.workspace===scope).slice().reverse();
 if(!logs.length)$('audit').append(el('p','Run a scan to create the first audit entries.','empty'));
 for(const a of logs){const row=el('div',null,'audit-row');const first=el('div',a.event.replaceAll('_',' '));first.append(el('small',a.at));const second=el('div',a.taskId);second.append(el('small',a.workspace+' · '+a.actor));row.append(first,second,el('div',a.note));$('audit').append(row)}
}
$('workspace').addEventListener('change',()=>{selected=null;render()});
$('scan').addEventListener('click',()=>mutate('scan',{}));$('refresh').addEventListener('click',()=>refresh());
$('schedule').addEventListener('click',()=>mutate('schedule',{minutes:Number($('interval').value)}));$('pause').addEventListener('click',()=>mutate('pause',{}));$('retry').addEventListener('click',()=>mutate('retry',{}));
$('export').addEventListener('click',()=>{if(!snapshot)return;const data=snapshot.audit.filter(a=>!$('workspace').value||a.workspace===$('workspace').value);const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=el('a');a.href=u;a.download='synthetic-rcm-recent-audit.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)});
setButtons();refresh();setInterval(()=>refresh(true),2500);
