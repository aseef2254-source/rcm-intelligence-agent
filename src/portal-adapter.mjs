import {operationIdValid,validCommand} from './execution-contract.mjs';
import {validateRecord} from './discovery.mjs';
const ID=/^SIM-[0-9]{3,6}$/;
// Only the original loopback simulator is supported. Never accept a live EHR URL.
export function simulatorOrigin(raw){
 const u=new URL(raw);
 if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||!u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Only the local synthetic simulator is allowed');
 return u.origin;
}
function exactRecordId(id){if(!ID.test(id))throw Error('Invalid synthetic record ID');return id;}
// This transport provides a reproducible no-browser path for local integration tests.
export class HttpPortalAdapter{
 constructor(origin,fetchImpl=fetch,agentToken){this.origin=simulatorOrigin(origin);this.fetch=fetchImpl;this.agentHeaders=agentToken?{'X-RCM-Agent':agentToken}:{};}
 async get(path){
  const r=await this.fetch(this.origin+path,{method:'GET',headers:this.agentHeaders,redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!r.ok)throw Error('Synthetic portal returned '+r.status);
  if(r.headers.get('x-rcm-simulation')!=='synthetic-v1')throw Error('Simulator identity not verified');
  return r.json();
 }
 async readReceipt(operationId){
  if(!operationIdValid(operationId))throw Error('Invalid operation ID');
  const r=await this.fetch(this.origin+'/portal/api/receipts/'+operationId,{method:'GET',headers:this.agentHeaders,redirect:'error',signal:AbortSignal.timeout(5000)});
  if(r.headers.get('x-rcm-simulation')!=='synthetic-v1')throw Error('Simulator identity not verified');
  if(r.status===404)return null;if(!r.ok)throw Error('Receipt lookup failed');return r.json();
 }
 async recordMarker(command){
  if(!validCommand(command))throw Error('Invalid marker command');
  const r=await this.fetch(this.origin+'/portal/api/markers',{method:'POST',headers:{'Content-Type':'application/json',Origin:this.origin,...this.agentHeaders},body:JSON.stringify(command),redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!r.ok||r.headers.get('x-rcm-simulation')!=='synthetic-v1')throw Error('Marker response not verified');
  return r.json();
 }
 async readRevision(){const data=await this.get('/portal/api/worklist');if(typeof data.revision!=='string'||!/^demo-stage-[0-3]$/.test(data.revision))throw Error('Invalid source revision');return data.revision;}
 async listIds(){const data=await this.get('/portal/api/worklist');if(!Array.isArray(data.ids)||data.ids.length>1000)throw Error('Invalid worklist');return data.ids.map(exactRecordId);}
 async readRecord(id){const r=await this.get('/portal/api/records/'+exactRecordId(id));return validateRecord(r);}
}
// Optional browser adapter using a Playwright-compatible page.
// It navigates rendered pages and reads visible table/definition-list content.
// It does not visit external sites, execute page-provided instructions, or write.
export class BrowserPortalAdapter{
 constructor(origin,page){this.origin=simulatorOrigin(origin);this.page=page;}
 async visit(path){
  await this.page.goto(this.origin+path,{waitUntil:'domcontentloaded'});
  if(new URL(this.page.url()).origin!==this.origin)throw Error('Unexpected navigation');
  if(await this.page.getByText('Synthetic billing portal',{exact:true}).count()!==1)throw Error('Simulator identity not verified');
 }
 async listIds(){
  await this.visit('/portal');
  const links=await this.page.locator('a[data-record-id]').allTextContents();
  if(links.length>1000)throw Error('Worklist exceeds prototype limit');
  return links.map(x=>exactRecordId(x.trim()));
 }
 async readRecord(id){
  await this.visit('/portal/record/'+exactRecordId(id));
  // Only the simulator's structured, visible record panel is read.
  const value=await this.page.locator('pre[data-synthetic-record]').textContent();
  return validateRecord(JSON.parse(value));
 }
}
export async function readWorklist(adapter){
 const ids=await adapter.listIds();
 if(new Set(ids).size!==ids.length)throw Error('Duplicate source IDs');
 const records=[];
 for(const id of ids){const r=validateRecord(await adapter.readRecord(id));if(r.id!==id)throw Error('Record identity mismatch');records.push(r);}
 return records;
}
