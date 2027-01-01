// Local fictional pilot launcher. No dependency installation, cloud exposure,
// existing credentials, model API key, or production-system URL accepted.
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createInterface} from 'node:readline/promises';
import {makeServer} from '../src/server.mjs';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {SecurityGate} from '../src/security-gate.mjs';
import {clientWorkspace} from '../src/client-scope.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const usage='Usage: node scripts/pilot.mjs [--client=practice-a|practice-b] [--mode=replay|operations] [--browser|--attach] [--fresh] [--no-open]\nDefault: secure offline guided replay, Practice A, automatic free loopback port. --fresh uses temporary fictional state that is deleted on normal exit. --browser requires optional Playwright and Chromium. --attach launches a separate visible Chromium window for manual fictional sign-in and read-only attachment.';
function parse(args){
 const out={browser:false,attach:false,fresh:false,open:true};
 for(const a of args){
  if(a==='--help')return {help:true};
  if(a==='--browser')out.browser=true;
  else if(a==='--attach')out.attach=true;
  else if(a==='--fresh')out.fresh=true;
  else if(a==='--no-open')out.open=false;
  else if(/^--client=practice-[ab]$/.test(a))out.client=a.slice(9);
  else if(/^--mode=(replay|operations)$/.test(a))out.mode=a.slice(7);
  else throw Error('Unknown pilot option. '+usage);
 }
 if(out.browser&&out.attach)throw Error('Choose only one browser transport');
 return out;
}
async function choose(options){
 if(process.stdin.isTTY&&!options.client&&!options.mode){
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try{
   console.log('\nRCM Intelligence Agent — fictional practice only\n1. Demo Practice A (recommended first)\n2. Demo Practice B');
   const client=(await rl.question('Choose practice [1]: ')).trim();
   if(client&&!['1','2'].includes(client))throw Error('Please choose 1 or 2');
   options.client=client==='2'?'practice-b':'practice-a';
   console.log('\n1. Guided four-workday replay (recommended)\n2. Daily operations console');
   const mode=(await rl.question('Choose mode [1]: ')).trim();
   if(mode&&!['1','2'].includes(mode))throw Error('Please choose 1 or 2');
   options.mode=mode==='2'?'operations':'replay';
  }finally{rl.close();}
 }
 return {...options,client:options.client||'practice-a',mode:options.mode||'replay'};
}
function openBrowser(url){
 const cmd=process.platform==='win32'?'rundll32.exe':process.platform==='darwin'?'open':'xdg-open';
 const args=process.platform==='win32'?['url.dll,FileProtocolHandler',url]:[url];
 try{const p=spawn(cmd,args,{stdio:'ignore',windowsHide:true,detached:true});p.on('error',()=>console.log('Automatic browser opening unavailable; open the local address manually.'));p.unref();}catch{console.log('Open the local address manually.');}
}
let server,security,browser,attachment,temp,closing=false;
async function close(){
 if(closing)return;closing=true;
 // Stop new work first. Existing local atomic writes may complete.
 if(security){security.stopped=true;security.epoch++;}
 try{if(server?.listening){const done=new Promise(ok=>server.close(ok));server.closeIdleConnections?.();await attachment?.close();await browser?.close();await done;}else{await attachment?.close();await browser?.close();security?.close();}}
 finally{if(temp)await rm(temp,{recursive:true,force:true});}
}
try{
 const parsed=parse(process.argv.slice(2));
 if(parsed.help){console.log(usage);}
 else{
  if(Number(process.versions.node.split('.')[0])<20)throw Error('Install Node.js 20 or newer from https://nodejs.org/ before starting.');
  const options=await choose(parsed),workspace=clientWorkspace(options.client),scenarioMode=options.mode==='replay';
  if(options.fresh)temp=await mkdtemp(join(tmpdir(),'rcm-fictional-pilot-'));
  const directory=temp||join(root,'.runtime','pilot',options.client);
  const file=join(directory,(options.attach?'attached-':options.browser?'browser-':'')+options.mode+'.json');
  const keys=Object.fromEntries(['supervisor','operator','viewer'].map(role=>[role,randomBytes(32).toString('hex')]));
  const store=new RuntimeStore(file,{workspace});
  // Refuse corrupt or foreign persisted state before opening a sign-in page.
  await store.read();await new RuntimeStore(file+'.portal.json',{workspace}).read();
  security=await SecurityGate.open({path:file+'.security.json',workspace,keys});
  if(options.browser){
   try{const {chromium}=createRequire(import.meta.url)('playwright');browser=await chromium.launch({headless:true});}
   catch{throw Error('Optional browser transport needs Playwright and Chromium installed. Use the default offline launcher instead, or follow the setup guide.');}
  }
  let adapter;
  const attachedControl=options.attach?{status:()=>attachment?.status()??{state:'waiting',readOnly:true},adapter:guard=>{if(!attachment)throw Error('Dedicated browser not ready');return attachment.adapter(guard);},attach:authority=>attachment.attach(authority),detach:()=>attachment.detach()}:null;
  server=makeServer({store,security,attachment:attachedControl,scenarioMode,enableScheduler:!scenarioMode&&!options.attach,portalLayout:options.browser||options.attach?'adaptive':'classic',transport:options.attach?'attached-readonly':options.browser?'browser-ui':'local-api',...(options.attach?{adapterFor:()=>attachedControl.adapter()}:options.browser?{adapterFor:()=>{if(!adapter)throw Error('Browser transport not ready');return adapter;}}:{})});
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  const url='http://127.0.0.1:'+server.address().port;
  if(options.attach){const {chromium}=createRequire(import.meta.url)('playwright');const {launchAttachBrowser}=await import('../src/attached-browser.mjs');attachment=await launchAttachBrowser({chromium,origin:url,workspace});}
  if(browser){
   const {createRestrictedPage,BrowserExecutionAdapter}=await import('../src/browser-execution-adapter.mjs');
   const restricted=await createRestrictedPage(browser,url,security.internalToken);adapter=new BrowserExecutionAdapter(url,restricted.page);
  }
  // Fresh random role keys are displayed only in the local terminal; they are
  // not saved in any file, URL, browser history, package, or status response.
  console.log('\nREADY — RCM Intelligence Agent 3.0 (FICTIONAL DATA ONLY)');
  console.log('Open: '+url+'\nPractice: '+workspace+'\nMode: '+options.mode+'\nTransport: '+(options.attach?'Dedicated manually authenticated Chromium (read-only attach)':browser?'Restricted Chromium browser':'Local simulator API')+'\nState: stopped until supervisor resumes.');
  console.log('\nChoose Supervisor on the sign-in screen and paste this temporary fictional key:\nSupervisor key: '+keys.supervisor);
  console.log('Operator key: '+keys.operator+'\nViewer key: '+keys.viewer+'\nKeep these only in this local terminal. Do not share or use client passwords. New keys on every launch.');
  console.log('Keep this terminal open. Press Ctrl+C to stop the local pilot.');
  if(options.attach)console.log('In the dedicated Chromium window sign in as Viewer with the Viewer key, then open the billing portal. In your ordinary browser sign in as Supervisor, arm the agent, and click Attach fictional browser. Keep the dedicated window on the fictional portal only.');
  if(options.open)openBrowser(url);
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{close().catch(()=>{console.error('Local shutdown incomplete; inspect the saved runtime before restarting.');process.exitCode=1;});});
 }
}catch(e){console.error('Pilot could not start: '+e.message);await close().catch(()=>{});process.exitCode=1;}
