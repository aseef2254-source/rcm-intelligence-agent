import {PORTAL_RECORDS} from './portal-data.mjs';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const shell=(title,body)=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><link rel="stylesheet" href="/style.css"></head><body><header><div class="brand"><div class="mark">S</div><div><strong>Synthetic billing portal</strong><small>Fictional account worklists</small></div></div><a class="demo" href="/">Agent console</a></header><main>${body}<p class="foot">Fictional training data only. No real practice, payer, member, patient or claim information.</p></main></body></html>`;
function result(res,status,content,kind){res.writeHead(status,{'Content-Type':kind+'; charset=utf-8','X-RCM-Simulation':'synthetic-v1','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'"});res.end(content);}
export function servePortal(req,res,path){
 if(!path.startsWith('/portal'))return false;
 if(req.method!=='GET'){result(res,405,'Read-only simulator','text/plain');return true;}
 if(path==='/portal/api/worklist'){result(res,200,JSON.stringify({ids:PORTAL_RECORDS.map(r=>r.id)}),'application/json');return true;}
 if(path.startsWith('/portal/api/records/')||path.startsWith('/portal/record/')){
  const id=path.split('/').at(-1),r=PORTAL_RECORDS.find(r=>r.id===id);
  if(!r){result(res,404,'Record not found','text/plain');return true;}
  if(path.startsWith('/portal/api/'))result(res,200,JSON.stringify(r),'application/json');
  else result(res,200,shell(id,`<p><a href="/portal">Back to worklist</a></p><h1>${esc(id)}</h1><section class="panel detail-body"><h2>Record evidence</h2><pre data-synthetic-record>${esc(JSON.stringify(r,null,2))}</pre></section>`),'text/html');
  return true;
 }
 if(path==='/portal'){
  const rows=PORTAL_RECORDS.map(r=>`<tr><td><a data-record-id href="/portal/record/${esc(r.id)}">${esc(r.id)}</a></td><td>${esc(r.workspace)}</td><td>${esc(r.kind)}</td><td>${esc(r.status.replaceAll('_',' '))}</td><td>$${r.balance}</td></tr>`).join('');
  result(res,200,shell('Synthetic worklist',`<section class="heading"><div><h1>Billing worklist</h1><p>Read-only synthetic records.</p></div></section><section class="panel table-scroll"><table class="portal-table"><thead><tr><th>Record</th><th>Workspace</th><th>Type</th><th>Status</th><th>Balance</th></tr></thead><tbody>${rows}</tbody></table></section>`),'text/html');return true;
 }
 result(res,404,'Not found','text/plain');return true;
}
