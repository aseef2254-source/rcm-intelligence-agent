// Dependency-free launcher. Never starts a public server or a paid API call.
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
const args=process.argv.slice(2);
if(args.some(a=>!['--scenario','--open','--help','--browser','--visible','--ai','--secure'].includes(a))||args.includes('--visible')&&!args.includes('--browser')){
 console.error('Usage: node scripts/start.mjs [--scenario] [--open] [--browser] [--visible] [--ai] [--secure]');process.exitCode=1;
}else if(args.includes('--help')){
 console.log('Start the fictional RCM console. --scenario: four-day replay; --open: open the default desktop browser. --browser: use isolated Chromium UI transport (optional Playwright); --visible: show automation window; --ai: explicit paid model mode, requires ENABLE_PAID_AI=yes and API key. --secure: local role-gated pilot with three random environment access keys; starts stopped. Node.js 20+ required. Set RCM_CLIENT=practice-a or practice-b for a dedicated local client instance (offline only).');
}else if(Number(process.versions.node.split('.')[0])<20){
 console.error('Node.js 20 or newer is required. Install a supported Node.js release from https://nodejs.org/.');process.exitCode=1;
}else{
 const profile=process.env.RCM_CLIENT,secure=args.includes('--secure');
 if(secure&&(!profile||args.includes('--ai'))){console.error('Secure pilot requires RCM_CLIENT and offline rehearsal.');process.exit(1);}
 if(profile&&!['practice-a','practice-b'].includes(profile)){console.error('RCM_CLIENT must be practice-a or practice-b.');process.exit(1);}
 const scenarioMode=args.includes('--scenario'),browserMode=args.includes('--browser'),aiMode=args.includes('--ai'),port=Number(process.env.PORT||(scenarioMode?4174:4173));
 if(profile&&aiMode){console.error('Dedicated client simulation supports offline rehearsal only.');process.exit(1);}
 if(!Number.isSafeInteger(port)||port<1024||port>65535){console.error('PORT must be an integer between 1024 and 65535.');process.exitCode=1;}
 else if(aiMode&&(process.env.ENABLE_PAID_AI!=='yes'||!process.env.OPENAI_API_KEY)){
  console.error('Paid model mode requires explicit ENABLE_PAID_AI=yes and a securely configured OPENAI_API_KEY. No API calls made.');process.exitCode=1;
 }else{
  const {makeServer}=await import('../src/server.mjs');
  const {RuntimeStore}=await import('../src/runtime-store.mjs');
  const workspace=profile?(await import('../src/client-scope.mjs')).clientWorkspace(profile):'';
  const file=profile?resolve('.runtime/clients',profile,(secure?'secure-':'')+(browserMode?'browser-':'')+(scenarioMode?'scenario':'state')+'.json'):resolve(scenarioMode?(process.env.RCM_SCENARIO_FILE||(browserMode?'.runtime/browser-scenario.json':'.runtime/scenario.json')):(process.env.RCM_RUNTIME_FILE||(browserMode?'.runtime/browser.json':'.runtime/state.json')));
  let security=null;
  if(secure){try{const {SecurityGate}=await import('../src/security-gate.mjs');security=await SecurityGate.open({path:file+'.security.json',workspace,keys:{supervisor:process.env.RCM_SUPERVISOR_KEY,operator:process.env.RCM_OPERATOR_KEY,viewer:process.env.RCM_VIEWER_KEY}});}catch(e){console.error('Secure pilot startup refused: '+e.message);process.exit(1);}}
  let browser,context,adapter;
  if(browserMode){
   try{
    const {chromium}=createRequire(import.meta.url)('playwright');
    const {createRestrictedPage,BrowserExecutionAdapter}=await import('../src/browser-execution-adapter.mjs');
    const origin='http://127.0.0.1:'+port;
    browser=await chromium.launch({headless:!args.includes('--visible'),...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
    const restricted=await createRestrictedPage(browser,origin,security?.internalToken);context=restricted.context;adapter=new BrowserExecutionAdapter(origin,restricted.page);
   }catch{await browser?.close();security?.close();console.error('Browser mode requires Playwright and Chromium. Install with npm install --no-save --package-lock=false playwright@1.62.1 and npx playwright install chromium; no browser was started.');process.exitCode=1;}
  }
  if(!browserMode||adapter){
  const advisoryTransport=aiMode?(await import('../src/reasoning-agent.mjs')).paidInvestigationTransport({apiKey:process.env.OPENAI_API_KEY,enabled:true}):undefined;
  const server=makeServer({security,advisoryMode:aiMode?'model':'rehearsal',advisoryTransport,store:new RuntimeStore(file,{workspace}),scenarioMode,portalLayout:browserMode?'adaptive':'classic',enableScheduler:!scenarioMode,...(browserMode?{adapterFor:()=>adapter,transport:'browser-ui'}:{})});
  server.once('error',async e=>{security?.close();await context?.close();await browser?.close();console.error(e.code==='EADDRINUSE'?'That local port is in use. Close the other simulator or choose an unused PORT.':'Could not start the local simulator.');process.exitCode=1;});
  server.listen(port,'127.0.0.1',()=>{
   const url='http://127.0.0.1:'+port;
   console.log('RCM Intelligence Agent 2.9 — FICTIONAL DATA ONLY\nOpen '+url+'\nClient: '+(workspace||'Shared fictional training sandbox')+'\nAccess: '+(secure?'Local secure pilot, starts stopped':'Unprotected fictional training sandbox')+'\nMode: '+(scenarioMode?'Multi-day replay':'Operations console')+'\nTransport: '+(browserMode?'Restricted Chromium browser UI':'Local simulator API')+'\nAdvisory: '+(aiMode?'Paid model mode (max 12 calls per server session; only explicit investigation requests)':'Offline rehearsal; no API key required')+'\nPress Ctrl+C to stop.');
   if(args.includes('--open')){
    const platform=process.platform;const cmd=platform==='win32'?'explorer.exe':platform==='darwin'?'open':'xdg-open';
    try{const child=spawn(cmd,[url],{stdio:'ignore',windowsHide:true,detached:true});child.on('error',()=>console.log('Open the URL manually in your browser.'));child.unref();}catch{console.log('Open the URL manually in your browser.');}
   }
  });
  let stopping=false;function stop(){if(stopping)return;stopping=true;server.close(async()=>{await context?.close();await browser?.close();console.log('Local simulator stopped.');});server.closeIdleConnections?.();}
  process.on('SIGINT',stop);process.on('SIGTERM',stop);
  }
 }
}
