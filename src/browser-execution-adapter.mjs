// Actual browser-driven transport for the original loopback simulator only.
// Use a fresh, network-restricted browser context; no client browser/session.
import {BrowserPortalAdapter,simulatorOrigin} from './portal-adapter.mjs';
import {operationIdValid,validCommand,fingerprint,receiptMatches} from './execution-contract.mjs';
import {validateRecord} from './discovery.mjs';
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
export async function createRestrictedPage(browser,origin){
 origin=simulatorOrigin(origin);
 const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false});
 await context.route('**/*',route=>allowedBrowserRequest(origin,route.request().url(),route.request().method())?route.continue():route.abort());
 const page=await context.newPage();page.setDefaultTimeout(8000);page.setDefaultNavigationTimeout(8000);
 // Do not retain or interact with any additional windows.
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
  await this.visit('/portal');const revision=await this.page.locator('[data-source-revision]').textContent();if(!/^demo-stage-[0-3]$/.test(revision))throw Error('Invalid source revision');return revision;
 }
 async readRecord(id){
  const path=recordPath(id);await this.visit('/portal');
  const link=this.page.locator('a[data-record-id]').filter({hasText:new RegExp('^'+id+'$')});
  if(await link.count()!==1||await link.getAttribute('href')!==path)throw Error('Unexpected source record link');
  const responsePromise=this.page.waitForResponse(r=>r.url()===this.origin+path&&r.request().isNavigationRequest());
  const [response]=await Promise.all([responsePromise,link.click()]);await this.checkedResponse(response,path);
  const r=validateRecord(JSON.parse(await this.page.locator('pre[data-synthetic-record]').textContent()));
  if(r.id!==id)throw Error('Source record identity mismatch');return r;
 }
 async readReceipt(id){
  const path=receiptPath(id);await this.visit(path);
  const state=await this.page.locator('[data-receipt-state]').textContent(),panel=this.page.locator('pre[data-synthetic-receipt]');
  if(state==='not_found'&&await panel.count()===0)return null;
  if(state!=='recorded'||await panel.count()!==1)throw Error('Unexpected receipt page');
  const receipt=JSON.parse(await panel.textContent());
  if(receipt.operationId!==id||!validCommand({operationId:id,action:receipt.action,recordId:receipt.recordId,workspace:receipt.workspace,sourceHash:receipt.sourceHash})||receipt.synthetic!==true||receipt.result!=='marker_recorded')throw Error('Invalid visible receipt');
  return receipt;
 }
 async recordMarker(command){
  if(!validCommand(command))throw Error('Invalid marker command');
  const record=await this.readRecord(command.recordId);
  if(record.workspace!==command.workspace||fingerprint(record)!==command.sourceHash)throw Error('Stale source evidence');
  const form=this.page.locator('form[data-practice-marker]'),path=recordPath(command.recordId)+'/marker';
  if(await form.count()!==1||await form.getAttribute('action')!==path||await form.getAttribute('method')!=='post')throw Error('Unexpected marker form');
  const input=form.getByLabel('Approved operation reference',{exact:true}),submit=form.getByRole('button',{name:'Record investigation marker',exact:true});
  await input.fill(command.operationId);
  const expected=receiptPath(command.operationId);
  const responsePromise=this.page.waitForResponse(r=>r.url()===this.origin+expected&&r.request().isNavigationRequest());
  const [response]=await Promise.all([responsePromise,submit.click()]);await this.checkedResponse(response,expected);
  const shown=JSON.parse(await this.page.locator('pre[data-synthetic-receipt]').textContent());
  if(!receiptMatches(shown,command))throw Error('Mutation response mismatch');
  return shown; // execution engine separately reopens readReceipt; never trusts this alone.
 }
}
