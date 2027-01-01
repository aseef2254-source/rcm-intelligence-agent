import {parseSectionView,allPath,pagePath} from './billing-pagination.mjs';
import {BILLING_SECTIONS,sectionForPath,sectionForRecord,sectionPath} from './billing-navigation.mjs';
import {surfaceRows} from './browser-semantics.mjs';
import {applyMarker} from './portal-actions.mjs';
import {operationIdValid,commandOf} from './execution-contract.mjs';
import {scopedRecords} from './client-scope.mjs';
import {revisionFor} from './scenario.mjs';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const shell=(title,body)=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><link rel="stylesheet" href="/style.css"></head><body><header><div class="brand"><div class="mark">S</div><div><strong>Synthetic billing portal</strong><small>Fictional account worklists</small></div></div><a class="demo" href="/">Agent console</a></header><main>${body}<p class="foot">Fictional training data only. No real practice, payer, member, patient or claim information.</p></main></body></html>`;
const evidenceTable=(label,rows)=>`<div class="table-scroll"><table class="portal-table" aria-label="${esc(label)}"><tbody>${rows.map(([k,v])=>`<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>`;
function result(res,status,content,kind){res.writeHead(status,{'Content-Type':kind+'; charset=utf-8','X-RCM-Simulation':'synthetic-v1','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"});res.end(content);}
export async function servePortal(req,res,path,{store,portalStore,now,scenarioMode=false,portalLayout='classic',markerGuard,readOnly=false}){
 if(!path.startsWith('/portal'))return false;
 if(readOnly&&req.method!=='GET'){result(res,403,'Attached browser rehearsal is read-only','text/plain');return true;}
 // Native HTML form submission, limited to a matching durable approved intent.
 const formRoute=/^\/portal\/record\/(SIM-[0-9]{3,6})\/marker$/.exec(path);
 if(formRoute&&req.method==='POST'){
  try{
   const origin='http://127.0.0.1:'+req.socket.localPort;
   if(req.headers.host!==origin.slice(7)||req.headers.origin!==origin){result(res,403,'Local origin required','text/plain');return true;}
   if(!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers['content-type']||'')){result(res,415,'HTML form required','text/plain');return true;}
   let n=0,chunks=[];for await(const chunk of req){n+=chunk.length;if(n>512){result(res,413,'Request too large','text/plain');return true;}chunks.push(chunk);}
   const fields=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
   const id=fields.get('operationId');
   if([...fields.keys()].length!==1||!operationIdValid(id))throw Error('Invalid operation reference');
   const state=await store.read(),intent=(state.executions||[]).find(j=>j.operationId===id);
   if(!intent||intent.recordId!==formRoute[1])throw Error('No approved intent for this record');
   await applyMarker({store,portalStore,command:commandOf(intent),now:now(),scenarioMode,guard:markerGuard});
   res.writeHead(303,{'Location':'/portal/receipt/'+id,'Cache-Control':'no-store','X-RCM-Simulation':'synthetic-v1'});res.end();
  }catch{result(res,409,'Marker rejected; inspect the approved intent','text/plain');}return true;
 }
 if(path.startsWith('/portal/receipt/')&&req.method==='GET'){
  const id=path.split('/').at(-1);
  if(!operationIdValid(id)){result(res,404,'Invalid operation reference','text/plain');return true;}
  try{
   const receipt=(await portalStore.read()).portalReceipts?.find(r=>r.operationId===id);
   const body=receipt?`<h1>Investigation marker receipt</h1><p data-receipt-state>recorded</p>${evidenceTable('Receipt evidence',surfaceRows(receipt,{receipt:true}))}<pre data-synthetic-receipt>${esc(JSON.stringify(receipt,null,2))}</pre>`:'<h1>Receipt not found</h1><p data-receipt-state>not_found</p>';
   result(res,200,shell('Marker receipt',body+'<p><a href="/portal">Back to worklist</a></p>'),'text/html');
  }catch{result(res,500,'Receipt ledger unavailable','text/plain');}return true;
 }
 if(path==='/portal/api/markers'&&req.method==='POST'){
  try{
   const origin='http://127.0.0.1:'+req.socket.localPort;
   if(req.headers.host!==origin.slice(7)||req.headers.origin!==origin){result(res,403,'Local origin required','text/plain');return true;}
   if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')){result(res,415,'JSON required','text/plain');return true;}
   let n=0,chunks=[];for await(const chunk of req){n+=chunk.length;if(n>4096){result(res,413,'Request too large','text/plain');return true;}chunks.push(chunk);}
   const command=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   const receipt=await applyMarker({store,portalStore,command,now:now(),scenarioMode,guard:markerGuard});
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
 try{if(scenarioMode)stage=(await portalStore.read()).scenarioStage??0;records=scopedRecords(stage,store.workspace);}catch{result(res,500,'Scenario ledger unavailable','text/plain');return true;}
 const revised=portalLayout==='revised'||portalLayout==='adaptive'&&stage%2===1;
 const context=count=>evidenceTable('Billing screen context',[[revised?'Snapshot version':'Source revision',revisionFor(stage)],[revised?'Account':'Practice',store.workspace],[revised?'Record total':'Visible record count',count]]);
 const billingNav=()=>`<nav aria-label="Billing sections" class="panel detail-body"><ul>${BILLING_SECTIONS.map(s=>`<li><a href="${sectionPath(s.id)}">${esc(s.label)}</a></li>`).join('')}</ul></nav>`;
 if(readOnly&&(path==='/portal'||sectionForPath(path))){
  const section=sectionForPath(path);
  const entries=section?records.filter(r=>sectionForRecord(r)===section.id):records;
  const heading=section?section.headings[revised?1:0]:revised?'Account worklist':'Billing worklist';
  let body;
  if(section){
   const view=parseSectionView(path),filtered=revised&&section.id==='claims'&&!view.explicitAll;
   const matching=(revised?[...entries].reverse():entries).filter(r=>!filtered||r.status!=='paid');
   const size=revised?2:3,pages=Math.max(1,Math.ceil(matching.length/size));
   if(view.page>pages){result(res,404,'Worklist page not found','text/plain');return true;}
   const shown=matching.slice((view.page-1)*size,view.page*size);
   const links=shown.map(r=>`<li><a href="/portal/record/${esc(r.id)}">${esc(r.id)}</a> · ${esc(r.status.replaceAll('_',' '))} · $${r.balance}</li>`).join('');
   const viewRows=[[revised?'Record filter':'View filter',filtered?'Open records only':'All records'],[revised?'Page number':'Current page',view.page],[revised?'Total pages':'Page count',pages],[revised?'Rows per page':'Page size',size],[revised?'Filtered total':'Matching records',matching.length],[revised?'Displayed records':'Records on page',shown.length]];
   const controls=filtered?`<a href="${allPath(section.id)}">Show all records</a>`:view.page<pages?`<a href="${pagePath(section.id,view.page+1)}">Next page</a>`:'<span>End of worklist</span>';
   body=`<p><a href="/portal">Back to worklist</a></p><h1>${esc(heading)}</h1>${context(entries.length)}${evidenceTable('Worklist view context',viewRows)}<section aria-label="Section records" class="panel detail-body">${links?`<ul>${links}</ul>`:'<p>No records in this section</p>'}</section><nav aria-label="Worklist view controls" class="panel detail-body">${controls}</nav>`;
  }else body=`<h1>${esc(heading)}</h1><p>Select a fictional billing section to investigate.</p>${context(entries.length)}${billingNav()}`;
  result(res,200,shell(heading,body),'text/html');return true;
 }
 if(path==='/portal/api/worklist'){result(res,200,JSON.stringify({ids:records.map(r=>r.id),revision:revisionFor(stage)}),'application/json');return true;}
 if(path.startsWith('/portal/api/records/')||path.startsWith('/portal/record/')){
  const id=path.split('/').at(-1),r=records.find(r=>r.id===id);
  if(!r){result(res,404,'Record not found','text/plain');return true;}
  if(path.startsWith('/portal/api/'))result(res,200,JSON.stringify(r),'application/json');
  else {
   let markers;try{markers=((await portalStore.read()).portalReceipts||[]).filter(x=>x.recordId===id&&x.workspace===r.workspace);}catch{result(res,500,'Receipt ledger unavailable','text/plain');return true;}
   result(res,200,shell(id,`<p><a href="/portal">Back to worklist</a></p><h1>${esc(id)}</h1>${readOnly?context(1):''}<section class="panel detail-body"><h2>Record evidence</h2>${evidenceTable(revised?'Visible record details':'Record evidence',surfaceRows(r,{revised}))}${revised?'':`<pre data-synthetic-record>${esc(JSON.stringify(r,null,2))}</pre>`}</section><section class="panel detail-body"><h2>Internal investigation markers</h2><div data-marker-count>${markers.length}</div>${markers.map(m=>`<p data-operation-id="${esc(m.operationId)}">Investigation marker recorded · ${esc(m.recordedAt)}</p>`).join('')}</section>${readOnly?'':`<section class="panel detail-body"><h2>Record approved investigation marker</h2><p>Only a previously approved fictional operation reference for this record is accepted. No clinical or financial fields change.</p><form ${revised?'':'data-practice-marker'} aria-label="${revised?'Approved investigation':'Investigation marker form'}" method="post" action="/portal/record/${esc(id)}/marker"><label for="operation-id">${revised?'Operation reference':'Approved operation reference'}</label><input id="operation-id" name="operationId" type="text" required maxlength="36" autocomplete="off"><button class="secondary" type="submit">${revised?'Save investigation marker':'Record investigation marker'}</button></form></section>`}`),'text/html');}
  return true;
 }
 if(path==='/portal'){
  const rows=records.map(r=>`<tr><td><a data-record-id href="/portal/record/${esc(r.id)}">${esc(r.id)}</a></td><td>${esc(r.workspace)}</td><td>${esc(r.kind)}</td><td>${esc(r.status.replaceAll('_',' '))}</td><td>$${r.balance}</td></tr>`).join('');
  result(res,200,shell('Synthetic worklist',`<section class="heading"><div><h1>${revised?'Account worklist':'Billing worklist'}</h1><p>Fictional billing records; only approved internal investigation markers can be added.</p>${evidenceTable('Worklist context',[[revised?'Snapshot version':'Source revision',revisionFor(stage)]])}</div></section><section class="panel table-scroll" aria-label="${revised?'Account worklist':'Billing records'}">${revised?`<ul>${records.slice().reverse().map(r=>`<li><a href="/portal/record/${esc(r.id)}">${esc(r.id)}</a> · ${esc(r.workspace)} · ${esc(r.status.replaceAll('_',' '))}</li>`).join('')}</ul>`:`<table class="portal-table"><thead><tr><th>Record</th><th>Workspace</th><th>Type</th><th>Status</th><th>Balance</th></tr></thead><tbody>${rows}</tbody></table>`}</section>`),'text/html');return true;
 }
 result(res,404,'Not found','text/plain');return true;
}
