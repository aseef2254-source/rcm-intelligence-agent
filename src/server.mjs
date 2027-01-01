import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {servePortal} from './portal-server.mjs';
import {RuntimeStore} from './runtime-store.mjs';
import {HttpPortalAdapter} from './portal-adapter.mjs';
import {serveRuntime} from './runtime-api.mjs';
import {stageInfo} from './scenario.mjs';
import {runDailyWork} from './daily-workload.mjs';
import {tick} from './runtime.mjs';
const routes = { '/login':['../web/login.html','text/html'], '/login.mjs':['../web/login.mjs','text/javascript'], '/': ['../web/index.html','text/html'], '/app.mjs':['../web/app.mjs','text/javascript'], '/style.css':['../web/style.css','text/css'], '/src/engine.mjs':['./engine.mjs','text/javascript'], '/src/fixtures.mjs':['./fixtures.mjs','text/javascript'], '/src/discovery.mjs':['./discovery.mjs','text/javascript'] };
const port=Number(process.env.PORT||4173);
export function makeServer({store=new RuntimeStore(process.env.RCM_RUNTIME_FILE||'.runtime/state.json'),portalStore=new RuntimeStore(store.path+'.portal.json',{workspace:store.workspace}),enableScheduler=false,scenarioMode=false,portalLayout='classic',adapterFor,security=null,attachment=null,transport='local-api',advisoryMode='rehearsal',advisoryTransport,now=()=>new Date().toISOString()}={}){
 if(attachment&&(!security||enableScheduler||transport!=='attached-readonly'||!adapterFor))throw Error('Attached read-only mode requires secure manual pilot');
 if(security&&(security.workspace!==store.workspace||!store.workspace||advisoryMode!=='rehearsal'))throw Error('Secure pilot requires dedicated offline client stores');
 adapterFor??=(origin=>new HttpPortalAdapter(origin,fetch,security?.internalToken));
 if(store.workspace!==portalStore.workspace||store.path===portalStore.path)throw Error('Runtime and portal client stores must agree and remain separate');
 if(!['classic','revised','adaptive'].includes(portalLayout))throw Error('Unknown fictional portal layout');
 if(store.workspace&&advisoryMode!=='rehearsal')throw Error('Dedicated client simulation supports offline rehearsal only');
 if(!['rehearsal','model'].includes(advisoryMode)||advisoryMode==='model'&&typeof advisoryTransport!=='function')throw Error('Model mode requires explicit advisory transport');
 if(scenarioMode&&enableScheduler)throw Error('Scenario replay uses manual scans; scheduler disabled');
 const server=createServer(async (req,res)=>{
  // All surfaces, not merely mutations, are intentionally loopback-only.
  if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!=='127.0.0.1:'+req.socket.localPort){
   res.writeHead(403,{'Content-Type':'text/plain','Cache-Control':'no-store'});res.end('Local simulator only');return;
  }
  let path;try{path=new URL(req.url,'http://127.0.0.1').pathname;}catch{res.writeHead(400);res.end('Invalid request');return;}
  let access={};if(security){access=await security.handle(req,res,path,{store});if(access.handled)return;}else if(path.startsWith('/security')||path.startsWith('/login')){res.writeHead(404);res.end('Not found');return;}
  let effectiveNow=now,scenario=null;
  if(scenarioMode&&(path.startsWith('/runtime/api/')||path.startsWith('/portal'))){
   try{scenario=stageInfo((await portalStore.read()).scenarioStage??0,store.workspace);effectiveNow=()=>scenario.date+'T08:00:00.000Z';}
   catch{res.writeHead(500);res.end('Scenario ledger unavailable');return;}
  }
  if(await serveRuntime(req,res,path,{store,adapterFor,now:effectiveNow,schedulerEnabled:enableScheduler,scenario,portalStore,transport,advisoryMode,advisoryTransport,attachment,accessGuard:access.guard,securityStatus:security&&access.principal?()=>security.publicStatus(access.principal):null,actor:access.principal?.actor}))return;
  if(await servePortal(req,res,path,{store,portalStore,now:effectiveNow,scenarioMode,portalLayout,readOnly:!!attachment,markerGuard:security?()=>security.check(null):undefined}))return;
  const entry=store.workspace&&path.startsWith('/src/')?undefined:routes[path];
  if(req.method!=='GET'||!entry){res.writeHead(404);res.end('Not found');return;}
  try {let bytes=await readFile(new URL(entry[0],import.meta.url));if(path==='/'&&store.workspace)bytes=bytes.toString('utf8').replace('<option value="">All demo practices</option><option>Demo Practice A</option><option>Demo Practice B</option>','<option>'+store.workspace+'</option>').replace(/id="(practice-lab|adaptive-lab|policy-lab)"/g,'id="$1" hidden');res.writeHead(200,{'Content-Type':entry[1]+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'"});res.end(bytes);}
  catch {res.writeHead(500);res.end('Failed to serve demo');}
 });
 let timer,busy=false;
 if(enableScheduler)server.on('listening',()=>{
  const origin='http://127.0.0.1:'+server.address().port;
  timer=setInterval(async()=>{
   if(busy)return;busy=true;
   try{
    const state=await store.read();
    // Server timer acts only if the operator enabled a schedule.
    if(security&&(security.stopped||security.failed))return;
    const epoch=security?.epoch,guard=security?()=>security.check(null,epoch):undefined;
    if(state.schedule.intervalMs&&state.active?.status!=='failed'){
     if(state.schedule.mode==='workload')await runDailyWork({store,adapter:adapterFor(origin),now:now(),force:false,workspace:state.schedule.workspace,strategy:state.schedule.strategy??'priority',limit:state.schedule.limit??12,guard});
     else await tick({store,adapter:adapterFor(origin),now:now(),guard});
    }
   }catch(e){if(!/locked/.test(e.message))console.error('Synthetic scheduler could not advance; inspect local state.');}
   finally{busy=false;}
  },2000);timer.unref();
 });
 server.on('close',()=>{clearInterval(timer);security?.close();});
 return server;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1]))makeServer({enableScheduler:true}).listen(port,'127.0.0.1',()=>console.log('Synthetic demo: http://127.0.0.1:'+port));
