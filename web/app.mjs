import {TASKS,TODAY} from '/src/fixtures.mjs';
import {createState,rank,scan,propose,review,prioritize} from '/src/engine.mjs';
const $ = id=>document.getElementById(id);
const money=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
const key='rcm-intelligence-demo-v1';
let state=createState(TASKS);
try {const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved?.tasks?.every(t=>t.synthetic===true)&&Array.isArray(saved.audit))state=saved;} catch {}
let selected=null;
function notify(message){$('notice').textContent=message;setTimeout(()=>{if($('notice').textContent===message)$('notice').textContent=''},3500)}
function persist(){try {localStorage.setItem(key,JSON.stringify(state))}catch{}}
function scope(){return $('workspace').value}
function date(){return $('date').value||TODAY}
function button(label,cls,fn){const b=el('button',label,cls);b.addEventListener('click',fn);return b}
function render(){
  let queue=rank(state.tasks,date(),scope());
  if(!queue.some(t=>t.id===selected))selected=queue[0]?.id||null;
  $('open').textContent=queue.length;$('critical').textContent=queue.filter(t=>t.priority==='P0').length;$('pending').textContent=queue.filter(t=>t.status==='proposed').length;$('exposure').textContent=money(queue.reduce((s,t)=>s+t.exposure,0));$('count').textContent=queue.length+' open';
  $('queue').replaceChildren();
  if(!queue.length)$('queue').append(el('p','No open tasks in this workspace.','empty'));
  for(const t of queue){
    const b=button('', 'task',()=>{selected=t.id;render()});b.setAttribute('aria-pressed',String(selected===t.id));
    const top=el('div',null,'task-top');top.append(el('span',t.title,'task-title'),el('span',t.priority,'priority '+t.priority));
    const meta=el('div',null,'meta');meta.append(el('span',t.workspace+' · '+t.id),el('span',t.blocked?'Blocked':t.status==='proposed'?'Awaiting review':t.exposure?money(t.exposure):'Open'));
    b.append(top,meta);$('queue').append(b);
  }
  $('detail').replaceChildren();
  const t=queue.find(t=>t.id===selected);
  if(!t)$('detail').append(el('p','Select a task to inspect its recommendation.','empty'));
  else {
    const body=el('div',null,'detail-body');
    body.append(el('span',t.priority+' · score '+t.score,'priority '+t.priority),el('h3',t.title),el('div',t.workspace+' · '+t.id,'meta'),el('h4','Why this was prioritized'));
    const list=el('ul');for(const reason of t.reasons)list.append(el('li',reason));body.append(list,el('h4','Proposed next action'),el('div',t.recommendation,'callout'),el('p','Evidence: '+t.evidenceStatus,'meta'));
    const actions=el('div',null,'actions');
    if(t.blocked)body.append(el('p','Blocked: resolve the dependency before proposing an action.','callout'));
    else if(t.status==='proposed'){
      const label=el('label','Review rationale (synthetic only)');label.htmlFor='rationale';
      const note=el('textarea');note.id='rationale';note.rows=3;note.placeholder='Record why you approved or returned this proposal.';
      body.append(label,note);
      const decide=decision=>{try{state=review(state,t.id,'Demo supervisor',decision,note.value);persist();render();notify(decision==='approve'?'Prototype review recorded. No external action.':'Proposal returned to worklist.')}catch(e){notify(e.message);note.focus()}};
      actions.append(button('Mark reviewed','primary',()=>decide('approve')),button('Return for follow-up','secondary',()=>decide('return')));
    }else actions.append(button('Prepare proposal','primary',()=>{state=propose(state,t.id,date());persist();render();notify('Proposal created. Review required.')}));
    body.append(actions);$('detail').append(body);
  }
  $('audit').replaceChildren();
  let logs=state.audit.filter(a=>!scope()||a.workspace===scope()).slice().reverse();
  if(!logs.length)$('audit').append(el('p','Run a scan to create the first audit entries.','empty'));
  for(const a of logs){const row=el('div',null,'audit-row');const first=el('div',a.event.replaceAll('_',' '));first.append(el('small',a.at));const second=el('div',a.taskId);second.append(el('small',a.workspace+' · '+a.actor));row.append(first,second,el('div',a.note));$('audit').append(row)}
}
$('workspace').addEventListener('change',()=>{selected=null;render()});$('date').addEventListener('change',render);
$('scan').addEventListener('click',()=>{const before=state.audit.length;state=scan(state,date(),scope());persist();render();notify((state.audit.length-before)+' proposals created; external actions disabled.')});
$('reset').addEventListener('click',()=>{state=createState(TASKS);$('date').value=TODAY;selected=null;persist();render();notify('Demo reset.')});
$('export').addEventListener('click',()=>{const data=state.audit.filter(a=>!scope()||a.workspace===scope());const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=el('a');a.href=u;a.download='synthetic-rcm-audit.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)});
render();
