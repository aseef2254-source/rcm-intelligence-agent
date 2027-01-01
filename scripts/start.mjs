// Dependency-free launcher. Never starts a public server or a paid API call.
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
const args=process.argv.slice(2);
if(args.some(a=>!['--scenario','--open','--help'].includes(a))){
 console.error('Usage: node scripts/start.mjs [--scenario] [--open]');process.exitCode=1;
}else if(args.includes('--help')){
 console.log('Start the fictional RCM console. --scenario: four-day replay; --open: open the default desktop browser. Node.js 20+ required.');
}else if(Number(process.versions.node.split('.')[0])<20){
 console.error('Node.js 20 or newer is required. Install a supported Node.js release from https://nodejs.org/.');process.exitCode=1;
}else{
 const scenarioMode=args.includes('--scenario'),port=Number(process.env.PORT||(scenarioMode?4174:4173));
 if(!Number.isSafeInteger(port)||port<1024||port>65535){console.error('PORT must be an integer between 1024 and 65535.');process.exitCode=1;}
 else{
  const {makeServer}=await import('../src/server.mjs');
  const {RuntimeStore}=await import('../src/runtime-store.mjs');
  const file=resolve(scenarioMode?(process.env.RCM_SCENARIO_FILE||'.runtime/scenario.json'):(process.env.RCM_RUNTIME_FILE||'.runtime/state.json'));
  const server=makeServer({store:new RuntimeStore(file),scenarioMode,enableScheduler:!scenarioMode});
  server.once('error',e=>{console.error(e.code==='EADDRINUSE'?'That local port is in use. Close the other simulator or choose an unused PORT.':'Could not start the local simulator.');process.exitCode=1;});
  server.listen(port,'127.0.0.1',()=>{
   const url='http://127.0.0.1:'+port;
   console.log('RCM Intelligence Agent 1.0 — FICTIONAL DATA ONLY\nOpen '+url+'\nMode: '+(scenarioMode?'Multi-day replay':'Operations console')+'\nNo API key required. Press Ctrl+C to stop.');
   if(args.includes('--open')){
    const platform=process.platform;const cmd=platform==='win32'?'explorer.exe':platform==='darwin'?'open':'xdg-open';
    try{const child=spawn(cmd,[url],{stdio:'ignore',windowsHide:true,detached:true});child.on('error',()=>console.log('Open the URL manually in your browser.'));child.unref();}catch{console.log('Open the URL manually in your browser.');}
   }
  });
  let stopping=false;function stop(){if(stopping)return;stopping=true;server.close(()=>console.log('Local simulator stopped.'));server.closeIdleConnections?.();}
  process.on('SIGINT',stop);process.on('SIGTERM',stop);
 }
}
