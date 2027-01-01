// Actual browser-driven transport for the original loopback simulator only.
// Use a fresh, network-restricted browser context; no client browser/session.
import {BrowserPortalAdapter,simulatorOrigin} from './portal-adapter.mjs';
import {operationIdValid,validCommand,fingerprint,receiptMatches} from './execution-contract.mjs';
import {decodeVisibleRecord,decodeVisibleReceipt,uniqueVisible,visibleRows,visibleWorklist} from './browser-semantics.mjs';
const permits=new WeakMap();
const ID=/^SIM-[0-9]{3,6}$/;
const RECEIPT=/^\/portal\/receipt\/[0-9a-f-]{36}$/;
const recordPath=id=>{if(typeof id!=='string'||!ID.test(id))throw Error('Invalid synthetic record ID');return '/portal/record/'+id;};
const receiptPath=id=>{if(!operationIdValid(id))throw Error('Invalid operation reference');return '/portal/receipt/'+id;};
export function allowedBrowserRequest(origin,url,method){
 try{const u=new URL(url);if(u.origin!==simulatorOrigin(origin)||u.username||u.password||u.search||u.hash)return false;
  if(method==='GET')return u.pathname==='/portal'||u.pathname==='/style.css'||/^\/portal\/record\/SIM-[0-9]{3,6}$/.test(u.pathname)||RECEIPT.test(u.pathname)&&operationIdValid(u.pathname.split('/').at(-1));
  return method==='POST'&&/^\/portal\/record\/SIM-[0-9]{3,6}\/marker$/.test(u.pathname);
 }catch{return false;}
}
// Network allowlist is necessary but not sufficient: a one-use permit must
// also bind a native form POST to the exact approved record and operation.
export function matchesBrowserPermit(origin,url,body,permit){
 if(!permit||permit.used||typeof permit.recordId!=='string'||!ID.test(permit.recordId)||!allowedBrowserRequest(origin,url,'POST')||url!==origin+recordPath(permit.recordId)+'/marker'||typeof body!=='string'||body.length>512)return false;
 const fields=new URLSearchParams(body);
 return [...fields.keys()].length===1&&fields.get('operationId')===permit.operationId&&operationIdValid(permit.operationId);
}
export async function createRestrictedPage(browser,origin,agentToken){
 origin=simulatorOrigin(origin);
 const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false});
 let page;
 await context.route('**/*',route=>{
  const req=route.request(),method=req.method();
  if(!allowedBrowserRequest(origin,req.url(),method))return route.abort();
  if(method==='POST'){
   const permit=page&&permits.get(page)?.current;
   let mainFrame=false;try{mainFrame=req.isNavigationRequest()&&req.frame()===page.mainFrame();}catch{}
   if(!mainFrame||!matchesBrowserPermit(origin,req.url(),req.postData(),permit))return route.abort();
   permit.used=true;
  }
  return route.continue(agentToken?{headers:{...req.headers(),'x-rcm-agent':agentToken}}:undefined);
 });
 page=await context.newPage();permits.set(page,{current:null});page.setDefaultTimeout(8000);page.setDefaultNavigationTimeout(8000);
 context.on('page',p=>{if(p!==page)p.close().catch(()=>{});});
 return {context,page};
}
export class BrowserExecutionAdapter extends BrowserPortalAdapter{
 constructor(origin,page){super(origin,page);}
 async identity(path){
  if(this.page.url()!==this.origin+path)throw Error('Unexpected simulator navigation');
  if(await this.page.getByText('Synthetic billing portal',{exact:true}).count()!==1)throw Error('Simulator identity not verified');
 }
 async checkedResponse(response,path){
  if(!response||!response.ok()||response.url()!==this.origin+path||await response.headerValue('x-rcm-simulation')!=='synthetic-v1')throw Error('Simulator response not verified');
  await this.identity(path);
 }
 async visit(path){
  if(!allowedBrowserRequest(this.origin,this.origin+path,'GET'))throw Error('Unexpected simulator path');
  const response=await this.page.goto(this.origin+path,{waitUntil:'domcontentloaded'});await this.checkedResponse(response,path);
 }
 async readRevision(){
  await this.visit('/portal');
  const rows=await visibleRows(this.page,'Worklist context');
  if(rows.length!==1||!['Source revision','Snapshot version'].includes(rows[0][0])||!/^demo-stage-[0-3]$/.test(rows[0][1]))throw Error('Invalid source revision');
  return rows[0][1];
 }
 async listIds(){
  await this.visit('/portal');return (await visibleWorklist(this.page,this.origin)).map(x=>x.id).sort();
 }
 async readRecord(id){
  const path=recordPath(id);await this.visit('/portal');
  const links=await visibleWorklist(this.page,this.origin),chosen=links.find(x=>x.id===id);
  if(!chosen)throw Error('Source record unavailable in visible worklist');
  const responsePromise=this.page.waitForResponse(r=>r.url()===this.origin+path&&r.request().isNavigationRequest());
  const [response]=await Promise.all([responsePromise,chosen.link.click()]);await this.checkedResponse(response,path);
  await uniqueVisible(this.page.getByRole('heading',{level:1,name:id,exact:true}),'record heading');
  const r=decodeVisibleRecord(await visibleRows(this.page,/^(Record evidence|Visible record details)$/));
  if(r.id!==id)throw Error('Source record identity mismatch');return r;
 }
 async readReceipt(id){
  const path=receiptPath(id);await this.visit(path);
  const table=this.page.getByRole('table',{name:'Receipt evidence',exact:true});
  const missing=this.page.getByRole('heading',{name:'Receipt not found',exact:true,level:1});
  if(await missing.count()===1&&await missing.isVisible()&&await table.count()===0)return null;
  await uniqueVisible(this.page.getByRole('heading',{name:'Investigation marker receipt',exact:true,level:1}),'receipt heading');
  const receipt=decodeVisibleReceipt(await visibleRows(this.page,'Receipt evidence'));
  if(receipt.operationId!==id||!validCommand({operationId:id,action:receipt.action,recordId:receipt.recordId,workspace:receipt.workspace,sourceHash:receipt.sourceHash})||receipt.synthetic!==true||receipt.result!=='marker_recorded'||!Number.isFinite(Date.parse(receipt.recordedAt)))throw Error('Invalid visible receipt');
  return receipt;
 }
 async recordMarker(command){
  if(!validCommand(command))throw Error('Invalid marker command');
  const gate=permits.get(this.page);
  if(!gate||gate.current)throw Error('Restricted browser write permit unavailable');
  const record=await this.readRecord(command.recordId);
  if(record.workspace!==command.workspace||fingerprint(record)!==command.sourceHash)throw Error('Stale source evidence');
  const form=await uniqueVisible(this.page.getByRole('form',{name:/^(Investigation marker form|Approved investigation)$/}),'marker form'),path=recordPath(command.recordId)+'/marker';
  if(await form.getAttribute('action')!==path||await form.getAttribute('method')!=='post'||await form.getAttribute('target'))throw Error('Unexpected marker form');
  const input=await uniqueVisible(form.getByRole('textbox',{name:/^(Approved operation reference|Operation reference)$/}),'operation reference');
  const submit=await uniqueVisible(form.getByRole('button',{name:/^(Record investigation marker|Save investigation marker)$/}),'marker submit');
  if(await input.getAttribute('name')!=='operationId'||await input.getAttribute('type')!=='text'||!await input.isEditable()||!await submit.isEnabled()||await submit.getAttribute('type')!=='submit')throw Error('Unexpected marker controls');
  for(const key of ['formaction','formmethod','formtarget','formenctype','form'])if(await submit.getAttribute(key)!==null)throw Error('Unexpected form override');
  await input.fill(command.operationId);
  if(await input.inputValue()!==command.operationId)throw Error('Operation input verification failed');
  await this.identity(recordPath(command.recordId));
  const expected=receiptPath(command.operationId),permit={recordId:command.recordId,operationId:command.operationId,used:false};
  gate.current=permit;
  try{
   const responsePromise=this.page.waitForResponse(r=>r.url()===this.origin+expected&&r.request().isNavigationRequest());
   const [response]=await Promise.all([responsePromise,submit.click()]);await this.checkedResponse(response,expected);
   if(!permit.used)throw Error('Approved write was not observed');
   const shown=decodeVisibleReceipt(await visibleRows(this.page,'Receipt evidence'));
   if(!receiptMatches(shown,command))throw Error('Mutation response mismatch');
   return shown;
  }finally{gate.current=null;}
 }
}
