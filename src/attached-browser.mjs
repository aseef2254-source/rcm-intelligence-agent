// Read-only attachment to a launcher-owned, separately profiled Chromium.
// Never discover or attach to an ordinary browser, arbitrary endpoint or EHR.
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {simulatorOrigin} from './portal-adapter.mjs';
import {decodeVisibleRecord,uniqueVisible,visibleRows} from './browser-semantics.mjs';
import {BILLING_SECTIONS,isBillingPath,sectionPath,sectionForRecord,screenContext,checkedLink,billingLinks,sectionRecords,reconcileSections} from './billing-navigation.mjs';
import {readPageContext,viewControls,verifyPageSequence,reconcilePageIds} from './billing-pagination.mjs';
const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
const validRecord=id=>typeof id==='string'&&/^SIM-[0-9]{3,6}$/.test(id);
export function parseDevToolsPort(text){
 const lines=text.trim().split(/\r?\n/);
 if(lines.length!==2||!/^\d{1,5}$/.test(lines[0])||!/^\/devtools\/browser\/[a-f0-9-]{36}$/i.test(lines[1]))throw Error('Invalid dedicated browser handshake');
 const port=Number(lines[0]);if(port<1024||port>65535)throw Error('Invalid dedicated browser port');
 return 'http://127.0.0.1:'+port;
}
export function allowedAttachedRequest(origin,url,method,expected,isMain){
 if(method!=='GET')return false;
 if(url===origin+'/style.css'&&!isMain)return true;
 if(!isMain||url!==expected)return false;
 try{const u=new URL(url);return u.origin===origin&&!u.search&&!u.hash&&!u.username&&!u.password&&isBillingPath(u.pathname);}catch{return false;}
}
export class AttachedReadOnlyPage{
 constructor(origin,page,workspace,authority){
  if(typeof authority!=='function')throw Error('Supervisor attachment authorization required');
  this.authority=authority;this.operationGuard=null;
  this.origin=simulatorOrigin(origin);this.page=page;this.workspace=workspace;
  this.current=this.origin+'/portal';this.expected=null;this.reason=null;this.active=false;this.catalog=null;
  this.onClose=()=>this.fail('Browser tab closed or crashed');
  this.onNavigation=frame=>{if(frame===page.mainFrame()&&frame.url()!==this.expected)this.fail('Unexpected tab navigation');};
  this.onPage=p=>{if(p!==page)this.fail('Additional tab opened; detach and explicitly reconnect');};
  this.route=async route=>{
   try{this.checkAuthority();}catch{return route.abort();}
   const r=route.request();let main=false;try{main=r.isNavigationRequest()&&r.frame()===page.mainFrame();}catch{}
   if(this.reason||!allowedAttachedRequest(this.origin,r.url(),r.method(),this.expected,main)){this.fail('Unexpected browser request blocked');return route.abort();}
   return route.continue();
  };
 }
 fail(reason){this.reason??=reason;this.active=false;}
 checkAuthority(){
  if(this.reason)throw Error(this.reason);
  try{this.authority();this.operationGuard?.();}catch{this.fail('Browser authorization expired or revoked; detach and reconnect');throw Error(this.reason);}
 }
 async withOperation(guard,action){
  if(typeof guard!=='function'||this.operationGuard)throw Error('Browser operation authorization unavailable or busy');
  this.operationGuard=guard;
  try{this.checkAuthority();return await action();}finally{this.operationGuard=null;}
 }
 check(){
  this.checkAuthority();
  if(this.reason||!this.active||this.page.isClosed()||this.page.url()!==this.current){this.fail('Attached browser tab unavailable or changed');throw Error(this.reason);}
 }
 async start(){
  this.checkAuthority();
  if(this.page.url()!==this.current||this.page.isClosed())throw Error('Open the authenticated fictional billing worklist first');
  this.page.setDefaultTimeout(6000);this.page.setDefaultNavigationTimeout(6000);
  await this.page.route('**/*',this.route);
  this.page.on('framenavigated',this.onNavigation);this.page.on('close',this.onClose);this.page.on('crash',this.onClose);this.page.context().on('page',this.onPage);
  this.active=true;
  await this.navigate('/portal',()=>this.page.reload({waitUntil:'domcontentloaded'}));
  await this.catalogOnHome();this.check();
 }
 async navigate(path,action){
  this.check();const dest=this.origin+path;
  if(!isBillingPath(path))throw Error('Unsupported fictional browser destination');
  if(this.expected)throw Error('Attached browser navigation already active');
  this.expected=dest;
  try{
   const response=await action();
   if(this.reason||!response||!response.ok()||response.url()!==dest||await response.headerValue('x-rcm-simulation')!=='synthetic-v1'||this.page.url()!==dest)throw Error('Session expired or fictional browser identity not verified');
   const brand=await uniqueVisible(this.page.getByText('Synthetic billing portal',{exact:true}),'fictional portal');
   if(!await brand.isVisible())throw Error('Fictional portal unavailable');
   this.current=dest;this.check();
  }catch(e){this.fail('Session expired, navigation failed or unexpected screen');throw Error(this.reason);}
  finally{this.expected=null;}
 }
 async click(path,link){
  await this.navigate(path,async()=>{await link.scrollIntoViewIfNeeded();this.checkAuthority();const [response]=await Promise.all([this.page.waitForResponse(r=>r.url()===this.origin+path&&r.request().isNavigationRequest()),link.click()]);return response;});
 }
 async contextOnPage(){this.checkAuthority();return screenContext(this.page,new URL(this.current).pathname,this.workspace);}
 async onWorklist(){
  this.check();
  if(this.current!==this.origin+'/portal'){
   await this.contextOnPage();
   await this.click('/portal',await checkedLink(this.page.getByRole('link',{name:'Back to worklist',exact:true}),'/portal'));
  }else await this.navigate('/portal',()=>this.page.reload({waitUntil:'domcontentloaded'}));
  const context=await this.contextOnPage();
  if(context.screen!=='home')throw Error('Expected billing home');
  if(this.catalog?.revision!==context.revision)this.catalog=null;
  else if(this.catalog.count!==context.count)throw Error('Home record count changed without revision');
  return context;
 }
 async openSection(section){
  const links=await billingLinks(this.page);
  await this.click(sectionPath(section),links.get(section));
  const context=await this.contextOnPage();
  if(context.screen!==section)throw Error('Unexpected billing section');
  return context;
 }
 async sectionPage(section,home){
  const context=await this.contextOnPage();
  if(context.screen!==section||context.revision!==home.revision)throw Error('Section source revision changed');
  const view=await readPageContext(this.page,new URL(this.current).pathname,context.count);
  const controls=await viewControls(this.page,section,view,checkedLink);
  const records=await sectionRecords(this.page,{count:view.shown});
  return {context,view,controls,records};
 }
 async firstUnfiltered(section,home){
  await this.openSection(section);
  let page=await this.sectionPage(section,home);
  if(page.view.filter==='Open records only'){
   const total=page.context.count;
   await this.click(page.controls.reset.path,page.controls.reset.link);
   page=await this.sectionPage(section,home);
   if(page.context.count!==total||page.view.filter!=='All records')throw Error('Filter reset failed');
  }
  if(page.view.page!==1||page.view.filter!=='All records')throw Error('Missing first unfiltered page');
  return page;
 }
 async walkSection(section,home,expectedPages=null,target=null){
  let page=await this.firstUnfiltered(section,home);
  const first=page.view,count=page.context.count,groups=[];
  if(expectedPages&&(expectedPages.length!==first.pages||expectedPages.reduce((n,p)=>n+p.length,0)!==count))throw Error('Section page count changed');
  for(let n=1;n<=first.pages;n++){
   verifyPageSequence(first,page.view,n);
   if(page.context.count!==count)throw Error('Section record total changed');
   const ids=page.records.map(r=>r.id).sort();groups.push(ids);
   if(expectedPages&&JSON.stringify(ids)!==JSON.stringify(expectedPages[n-1]))throw Error('Page membership changed');
   if(target&&ids.includes(target))return {choice:page.records.find(r=>r.id===target),count};
   if(n<first.pages){
    const next=page.controls.next;
    if(!next)throw Error('Missing next page');
    await this.click(next.path,next.link);
    page=await this.sectionPage(section,home);
   }
  }
  if(target)throw Error('Record not in verified pages');
  return {screen:section,revision:home.revision,count,ids:reconcilePageIds(groups,count),groups};
 }
 async catalogOnHome(){
  const home=await this.contextOnPage();
  if(home.screen!=='home')throw Error('Expected billing home');
  const sections=[];
  for(const s of BILLING_SECTIONS){
   sections.push(await this.walkSection(s.id,home));
   const returned=await this.onWorklist();
   if(returned.revision!==home.revision||returned.count!==home.count)throw Error('Billing snapshot changed during navigation');
  }
  this.catalog={revision:home.revision,count:home.count,ids:reconcileSections(home,sections),pages:new Map(sections.map(s=>[s.screen,s.groups]))};
  return this.catalog;
 }
 async safe(fn){try{this.check();const result=await fn();this.check();return result;}catch(e){this.fail('Browser evidence or session could not be verified');throw Error(this.reason);}}
 async readRevision(){return this.safe(async()=>{const home=await this.onWorklist();await billingLinks(this.page);return home.revision;});}
 async listIds(){return this.safe(async()=>{await this.onWorklist();return [...(await this.catalogOnHome()).ids.keys()].sort();});}
 async readRecord(id){
  if(!validRecord(id))throw Error('Invalid fictional record reference');
  return this.safe(async()=>{
   const home=await this.onWorklist(),catalog=this.catalog??await this.catalogOnHome();
   const section=catalog.ids.get(id);
   if(!section)throw Error('Record not in verified billing sections');
   const {choice}=await this.walkSection(section,home,catalog.pages.get(section),id);
   await this.click('/portal/record/'+id,choice.link);
   const detail=await this.contextOnPage();
   if(detail.screen!=='record'||detail.revision!==home.revision||detail.count!==1)throw Error('Unexpected record screen context');
   const record=decodeVisibleRecord(await visibleRows(this.page,/^(Record evidence|Visible record details)$/));
   if(record.id!==id||record.workspace!==this.workspace||sectionForRecord(record)!==section)throw Error('Source scope or category mismatch');
   return record;
  });
 }
 async stop(){
  this.fail('Detached by supervisor');
  this.page.off('framenavigated',this.onNavigation);this.page.off('close',this.onClose);this.page.off('crash',this.onClose);this.page.context().off('page',this.onPage);
  if(!this.page.isClosed())await this.page.unroute('**/*',this.route).catch(()=>{});
 }
}
// The only endpoint accepted is created by this private launcher. There is
// no user-supplied hostname, port, executable, profile or existing Chrome attach.
export async function launchAttachBrowser({chromium,origin,workspace,headlessTest=false}){
 origin=simulatorOrigin(origin);
 const profile=await mkdtemp(join(tmpdir(),'rcm-chrome-fictional-'));
 let child,connection,reader,busy=false,closed=false;
 const cleanup=async()=>{if(closed)return;closed=true;await reader?.stop();await connection?.close().catch(()=>{});if(child&&child.exitCode===null&&child.signalCode===null){child.kill();for(let i=0;i<40&&child.exitCode===null&&child.signalCode===null;i++)await sleep(50);if(child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');for(let i=0;i<40&&child.exitCode===null&&child.signalCode===null;i++)await sleep(50);}}await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:100});};
 try{
  const args=['--user-data-dir='+profile,'--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions','--disable-sync','--disable-component-update',...(headlessTest?['--headless=new','--no-sandbox']:[]),origin+'/'];
  child=spawn(chromium.executablePath(),args,{stdio:'ignore',windowsHide:true});
  let failed=false;child.on('error',()=>{failed=true;});let endpoint;
  for(let i=0;i<100;i++){if(failed||child.exitCode!==null)throw Error('Dedicated Chromium could not start');try{endpoint=parseDevToolsPort(await readFile(join(profile,'DevToolsActivePort'),'utf8'));break;}catch(e){if(e.code!=='ENOENT')throw e;}await sleep(100);}
  if(!endpoint)throw Error('Dedicated Chromium handshake unavailable');
  const reset=async()=>{await reader?.stop();reader=null;await connection?.close().catch(()=>{});connection=null;};
  const status=()=>{if(reader?.active)try{reader.checkAuthority();}catch{}return {state:closed?'closed':busy?'connecting':reader?.active?'attached':reader?'blocked':'waiting',reason:reader?.reason??null,readOnly:true,authorization:reader?.active?'supervisor-session-bound':'not-active'};};
  return {
   status,
   adapter(guard){
    if(!reader||status().state!=='attached')throw Object.assign(Error('Attach the authenticated fictional browser tab first'),{status:409});
    if(typeof guard!=='function'){if(headlessTest)return reader;throw Error('Browser operation authorization required');}
    const bound=reader;
    return {check:()=>bound.check(),readRevision:()=>bound.withOperation(guard,()=>bound.readRevision()),listIds:()=>bound.withOperation(guard,()=>bound.listIds()),readRecord:id=>bound.withOperation(guard,()=>bound.readRecord(id))};
   },
   async attach(authority){
    if(typeof authority!=='function')throw Error('Supervisor attachment authorization required');authority();
    if(busy||closed||reader)throw Error('Browser attachment unavailable; detach any previous connection first');
    busy=true;
    try{
     await reset();connection=await chromium.connectOverCDP(endpoint,{timeout:6000});
     const contexts=connection.contexts(),pages=contexts.flatMap(c=>c.pages());
     if(contexts.length!==1||pages.length!==1||pages[0].url()!==origin+'/portal')throw Error('Open the fictional billing worklist in the dedicated browser; keep exactly one tab');
     reader=new AttachedReadOnlyPage(origin,pages[0],workspace,authority);connection.on('disconnected',()=>reader?.fail('Dedicated browser disconnected'));await reader.start();
     return status();
    }catch(e){await reset();throw Error('Attach refused: sign in to the dedicated fictional browser and open its billing worklist in one tab');}
    finally{busy=false;}
   },
   async detach(){if(busy)throw Error('Attachment change already in progress');busy=true;try{await reset();}finally{busy=false;}return status();},
   close:cleanup,
   // Test harness only: no endpoint exposed to the console or normal launcher.
   ...(headlessTest?{testEndpoint:endpoint}:{})
  };
 }catch(e){await cleanup();throw e;}
}
