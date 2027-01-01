import test from 'node:test';
import assert from 'node:assert/strict';
import {integrationReadiness} from '../src/integration-readiness.mjs';
import {AttachedReadOnlyPage} from '../src/attached-browser.mjs';
const baseline={workspace:'Demo Practice A',security:{ledgerHealthy:true,role:'supervisor',stopped:false},attachment:{state:'attached',authorization:'supervisor-session-bound'},transport:'attached-readonly',schedulerEnabled:false,advisoryMode:'rehearsal',sourceVerified:true};
test('even a fully verified local rehearsal never grants vendor access or compliance',()=>{
 const result=integrationReadiness({...baseline,externalAccessAllowed:true,productionReady:true,externalRequirements:[]});
 assert.equal(result.localPilot,'verified-read-only-rehearsal');
 assert.equal(result.externalAccessAllowed,false);assert.equal(result.productionReady,false);
 assert.ok(result.externalRequirements.every(x=>x.status==='not-verified'));assert.equal(result.externalRequirements.length,6);
 for(const changed of [{workspace:'Actual client'},{security:{...baseline.security,stopped:true}},{attachment:{state:'attached'}},{transport:'browser-ui'},{schedulerEnabled:true},{advisoryMode:'model'},{sourceVerified:false}]){
  const r=integrationReadiness({...baseline,...changed});assert.equal(r.localPilot,'not-yet-verified');assert.equal(r.externalAccessAllowed,false);
 }
});
test('attachment authority is mandatory and revocation latches before further browser activity',()=>{
 const origin='http://127.0.0.1:5544',page={url:()=>origin+'/portal',isClosed:()=>false};
 assert.throws(()=>new AttachedReadOnlyPage(origin,page,'Demo Practice A'),/authorization/);
 let permitted=true;const reader=new AttachedReadOnlyPage(origin,page,'Demo Practice A',()=>{if(!permitted)throw Error('private details')});
 reader.active=true;reader.check();permitted=false;
 assert.throws(()=>reader.check(),/expired or revoked/);permitted=true;
 assert.throws(()=>reader.check(),/expired or revoked/);assert.equal(reader.active,false);
});
test('run-request revocation blocks a network request even during navigation, without leaking reason',async()=>{
 const origin='http://127.0.0.1:5544',frame={},page={url:()=>origin+'/portal',isClosed:()=>false,mainFrame:()=>frame};
 const reader=new AttachedReadOnlyPage(origin,page,'Demo Practice A',()=>{});reader.active=true;
 let permitted=true,continued=0,aborted=0;
 reader.expected=origin+'/portal/worklist/claims';
 const route={request:()=>({isNavigationRequest:()=>true,frame:()=>frame,url:()=>reader.expected,method:()=>'GET'}),continue:()=>{continued++},abort:()=>{aborted++}};
 await assert.rejects(reader.withOperation(()=>{if(!permitted)throw Error('sensitive secret');},async()=>{
  await reader.route(route);permitted=false;await reader.route(route);reader.checkAuthority();
 }),/expired or revoked/);
 assert.equal(continued,1);assert.equal(aborted,1);assert.equal(reader.active,false);assert.equal(reader.operationGuard,null);
});
