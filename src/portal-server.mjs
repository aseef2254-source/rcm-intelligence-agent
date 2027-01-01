import {applyMarker} from './portal-actions.mjs';
import {operationIdValid} from './execution-contract.mjs';
import {recordsForStage,revisionFor} from './scenario.mjs';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const shell=(title,body)=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><link rel="stylesheet" href="/style.css"></head><body><header><div class="brand"><div class="mark">S</div><div><strong>Synthetic billing portal</strong><small>Fictional account worklists</small></div></div><a class="demo" href="/">Agent console</a></header><main>${body}<p class="foot">Fictional training data only. No real practice, payer, member, patient or claim information.</p></main></body></html>`;
function result(res,status,content,kind){res.writeHead(status,{'Content-Type':kind+'; charset=utf-8','X-RCM-Simulation':'synthetic-v1','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'"});res.end(content);}
export async function servePortal(req,res,path,{store,portalStore,now,scenarioMode=false}){
 if(!path.startsWith('/portal'))return false;
 if(path==='/portal/api/markers'&&req.method==='POST'){
  try{
   const origin='http://127.0.0.1:'+req.socket.localPort;
   if(req.headers.host!==origin.slice(7)||req.headers.origin!==origin){result(res,403,'Local origin required','text/plain');return true;}
   if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')){result(res,415,'JSON required','text/plain');return true;}
   let n=0,chunks=[];for await(const chunk of req){n+=chunk.length;if(n>4096){result(res,413,'Request too large','text/plain');return true;}chunks.push(chunk);}
   const command=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   const receipt=await applyMarker({store,portalStore,command,now:now(),scenarioMode});
   result(res,200,JSON.stringify(receipt),'application/json');
  }catch{result(res,409,'Marker rejected; inspect the approved intent','text/plain');}return true;
 }
 if(path.startsWith('/portal/api/receipts/')&&req.method==='GET'){
  try{const id=path.split('/').at(-1);if(!operationIdValid(id)){result(res,404,'Receipt not found','text/plain');return true;}
   const receipt=(await portalStore.read()).portalReceipts?.find(r=>r.operationId===id);
   if(!receipt){result(res,404,'Receipt not found','text/plain');return true;}
   result(res,200,JSON.stringify(receipt),'application/json');
  }catch{result(res,500,'Receipt ledger unavailable','text/plain');}return true;
 }
 if(req.method!=='GET'){result(res,405,'Read-only simulator','text/plain');return true;}
 let stage=0,records;
 try{if(scenarioMode)stage=(await portalStore.read()).scenarioStage??0;records=recordsForStage(stage);}catch{result(res,500,'Scenario ledger unavailable','text/plain');return true;}
 if(path==='/portal/api/worklist'){result(res,200,JSON.stringify({ids:records.map(r=>r.id),revision:revisionFor(stage)}),'application/json');return true;}
 if(path.startsWith('/portal/api/records/')||path.startsWith('/portal/record/')){
  const id=path.split('/').at(-1),r=records.find(r=>r.id===id);
  if(!r){result(res,404,'Record not found','text/plain');return true;}
  if(path.startsWith('/portal/api/'))result(res,200,JSON.stringify(r),'application/json');
  else {
   let markers;try{markers=((await portalStore.read()).portalReceipts||[]).filter(x=>x.recordId===id&&x.workspace===r.workspace);}catch{result(res,500,'Receipt ledger unavailable','text/plain');return true;}
   result(res,200,shell(id,`<p><a href="/portal">Back to worklist</a></p><h1>${esc(id)}</h1><section class="panel detail-body"><h2>Record evidence</h2><pre data-synthetic-record>${esc(JSON.stringify(r,null,2))}</pre></section><section class="panel detail-body"><h2>Internal investigation markers</h2><div data-marker-count>${markers.length}</div>${markers.map(m=>`<p data-operation-id="${esc(m.operationId)}">Investigation marker recorded · ${esc(m.recordedAt)}</p>`).join('')}</section>`),'text/html');}
  return true;
 }
 if(path==='/portal'){
  const rows=records.map(r=>`<tr><td><a data-record-id href="/portal/record/${esc(r.id)}">${esc(r.id)}</a></td><td>${esc(r.workspace)}</td><td>${esc(r.kind)}</td><td>${esc(r.status.replaceAll('_',' '))}</td><td>$${r.balance}</td></tr>`).join('');
  result(res,200,shell('Synthetic worklist',`<section class="heading"><div><h1>Billing worklist</h1><p>Fictional billing records; only approved internal investigation markers can be added.</p></div></section><section class="panel table-scroll"><table class="portal-table"><thead><tr><th>Record</th><th>Workspace</th><th>Type</th><th>Status</th><th>Balance</th></tr></thead><tbody>${rows}</tbody></table></section>`),'text/html');return true;
 }
 result(res,404,'Not found','text/plain');return true;
}
