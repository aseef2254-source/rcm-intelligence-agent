// Local synthetic pilot access controls. Not an identity provider or HIPAA certification.
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {openSync,writeFileSync,closeSync,unlinkSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
const roles=['supervisor','operator','viewer'];
const token=()=>randomBytes(32).toString('hex');
const hash=v=>createHash('sha256').update(v).digest();
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(hash(a),hash(b));
const goodKey=k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k);
const operatorActions=new Set(['scan','workload','investigate','followup','retry','pause']);
const supervisorActions=new Set([...operatorActions,'review','execute','execution-recover','workflow-decision','schedule','scenario-advance','policy-review','browser-attach','browser-detach']);
const authError=(status,message)=>Object.assign(Error(message),{status});
const json=(res,status,body,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(body));};
async function payload(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw authError(415,'JSON required');
 let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>1024)throw authError(413,'Request too large');chunks.push(chunk);}
 try{return JSON.parse(Buffer.concat(chunks).toString());}catch{throw authError(400,'Invalid request');}
}
export class SecurityGate{
 static async open(options){const gate=new SecurityGate(options);try{await gate.initialize();return gate;}catch(e){gate.close();throw e;}}
 constructor({path,workspace,keys,clock=()=>Date.now(),idleMs=15*60000,maxMs=60*60000}){
  if(!['Demo Practice A','Demo Practice B'].includes(workspace)||!roles.every(r=>goodKey(keys?.[r]))||new Set(roles.map(r=>keys[r])).size!==3)throw Error('Secure pilot requires three distinct 64-character random hex access keys and a dedicated client');
  this.path=resolve(path);this.workspace=workspace;this.keys=Object.fromEntries(roles.map(r=>[r,hash(keys[r])]));this.clock=clock;this.idleMs=idleMs;this.maxMs=maxMs;
  this.cookie='rcm_pilot_'+token().slice(0,16);this.internalToken=token();this.sessions=new Map();this.attempts=[];this.stopped=true;this.failed=false;this.epoch=0;this.events=[];this.chain=Promise.resolve();
 }
 async initialize(){
  await mkdir(dirname(this.path),{recursive:true,mode:0o700});
  try{this.lease=openSync(this.path+'.lock','wx',0o600);}catch(e){if(e.code==='EEXIST')throw Error('Secure pilot ledger is locked; confirm the other process stopped before manual lock recovery');throw e;}
  writeFileSync(this.lease,JSON.stringify({pid:process.pid}));
  try{const s=JSON.parse(await readFile(this.path,'utf8'));if(s.version!==1||s.workspace!==this.workspace||!Array.isArray(s.events)||s.events.length>1000||typeof s.stopped!=='boolean')throw Error('Invalid secure pilot ledger');this.events=s.events;}
  catch(e){if(e.code!=='ENOENT')throw e;}
  // Every restart requires deliberate re-arming, even after a previously active session.
  await this.record('system','startup-stopped','allowed');
 }
 close(){if(this.lease!==undefined){this.stopped=true;this.epoch++;this.sessions.clear();closeSync(this.lease);this.lease=undefined;unlinkSync(this.path+'.lock');}}
 async record(actor,action,outcome){
  const run=async()=>{
   if(this.failed)throw Error('Security ledger unavailable');
   const events=[...this.events,{at:new Date(this.clock()).toISOString(),actor,action,outcome}].slice(-1000);
   const temp=this.path+'.'+token()+'.tmp';
   try{await writeFile(temp,JSON.stringify({version:1,workspace:this.workspace,stopped:this.stopped,events})+'\n',{mode:0o600,flag:'wx'});await rename(temp,this.path);this.events=events;}
   catch(e){this.failed=true;this.stopped=true;this.epoch++;throw Error('Security ledger unavailable; agent stopped');}
   finally{await unlink(temp).catch(()=>{});}
  };
  const next=this.chain.then(run);this.chain=next.catch(()=>{});return next;
 }
 identify(req,touch=true){
  const cookies=(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(this.cookie+'='));
  if(cookies.length!==1)return null;
  const id=cookies[0].slice(this.cookie.length+1),s=this.sessions.get(id),now=this.clock();
  if(!s||now>=s.expires||now-s.last>=this.idleMs){this.sessions.delete(id);return null;}
  if(touch)s.last=now;return {id,role:s.role,actor:'pilot-'+s.role};
 }
 check(principal,epoch=this.epoch){
  if(this.failed||this.stopped||epoch!==this.epoch)throw authError(423,'Emergency stop is active or the run authorization changed');
  if(principal){const s=this.sessions.get(principal.id),now=this.clock();if(!s||now>=s.expires||now-s.last>=this.idleMs)throw authError(401,'Session expired; sign in again');}
 }
 publicStatus(p){return {role:p.role,stopped:this.stopped||this.failed,ledgerHealthy:!this.failed};}
 async handle(req,res,path,{store}){
  const origin='http://127.0.0.1:'+req.socket.localPort,method=req.method;
  const same=()=>{if(req.headers.origin!==origin)throw authError(403,'Same-origin request required');};
  const clear=()=>this.cookie+'=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0';
  const principal=this.identify(req,!['/runtime/api/status','/security/status'].includes(path));
  // Restricted internal agent credential may only access the fictional portal,
  // never the management or security APIs.
  const internal=eq(req.headers['x-rcm-agent'],this.internalToken);
  try{
   if(path==='/security/login'&&method==='POST'){
    same();const now=this.clock();this.attempts=this.attempts.filter(t=>now-t<60000);
    if(this.attempts.length>=8)throw authError(429,'Too many login attempts; wait one minute');
    this.attempts.push(now);
    const d=await payload(req);
    if(!d||!roles.includes(d.role)||!goodKey(d.key)||!timingSafeEqual(hash(d.key),this.keys[d.role])){
     await this.record('anonymous','login','denied');throw authError(401,'Invalid access key');
    }
    for(const [id,s] of this.sessions)if(now>=s.expires||now-s.last>=this.idleMs)this.sessions.delete(id);
    if(this.sessions.size>=32)throw authError(429,'Session limit reached');
    if(principal)this.sessions.delete(principal.id);
    await this.record('pilot-'+d.role,'login','allowed');const id=token();this.sessions.set(id,{role:d.role,last:now,expires:now+this.maxMs});
    json(res,200,{role:d.role},{'Set-Cookie':this.cookie+'='+id+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+Math.ceil(this.maxMs/1000)});return {handled:true};
   }
   if(path==='/login'&&method==='GET'||path==='/login.mjs'&&method==='GET'||path==='/style.css'&&method==='GET')return {};
   if(path.startsWith('/portal')&&internal){
    if(method==='POST'){this.check(null);await this.record('agent','portal-marker','allowed');this.check(null);}
    return {internal:true};
   }
   if(!principal){
    if(path==='/'&&method==='GET'){res.writeHead(303,{Location:'/login','Cache-Control':'no-store'});res.end();return {handled:true};}
    throw authError(401,'Sign in required');
   }
   if(path.startsWith('/security/')){
    if(path==='/security/status'&&method==='GET'){json(res,200,this.publicStatus(principal));return {handled:true};}
    if(path==='/security/audit'&&method==='GET'&&principal.role==='supervisor'){json(res,200,{events:this.events});return {handled:true};}
    if(method!=='POST')throw authError(403,'Access denied');
    same();const data=await payload(req);if(!data||Object.keys(data).length)throw authError(400,'No fields expected');
    if(path==='/security/logout'){this.sessions.delete(principal.id);await this.record(principal.actor,'logout','allowed');json(res,200,{signedOut:true},{'Set-Cookie':clear()});return {handled:true};}
    if(path==='/security/stop'&&principal.role!=='viewer'){this.stopped=true;this.epoch++;await this.record(principal.actor,'emergency-stop','allowed');json(res,200,this.publicStatus(principal));return {handled:true};}
    if(path==='/security/resume'&&principal.role==='supervisor'){
     if(this.failed)throw authError(423,'Security ledger unavailable');
     const epoch=this.epoch;
     await store.exclusive(async()=>{const s=await store.read();await store.write({...s,schedule:{intervalMs:null,nextRunAt:null}});if(this.epoch!==epoch)throw authError(409,'Stop changed while re-arming');this.stopped=false;this.epoch++;await this.record(principal.actor,'resume','allowed');});
     json(res,200,this.publicStatus(principal));return {handled:true};
    }
    throw authError(403,'Role cannot perform this action');
   }
   if(path.startsWith('/portal')){
    if(method!=='GET')throw authError(403,'Only the restricted agent may submit a marker');
    await this.record(principal.actor,'portal-read','allowed');return {principal};
   }
   if(path.startsWith('/runtime/api/')){
    const action=path.slice('/runtime/api/'.length);
    if(method==='GET'){if(action==='report')await this.record(principal.actor,'report-read','allowed');return {principal};}
    if(method!=='POST'||!(principal.role==='supervisor'?supervisorActions:principal.role==='operator'?operatorActions:new Set()).has(action))throw authError(403,'Role cannot perform this action');
    same();if(action==='browser-detach'){await this.record(principal.actor,'runtime-browser-detach','allowed');return {principal};}const epoch=this.epoch;this.check(principal,epoch);await this.record(principal.actor,'runtime-'+action,'allowed');this.check(principal,epoch);
    return {principal,guard:()=>this.check(principal,epoch)};
   }
   if(method==='GET'&&['/','/app.mjs'].includes(path))return {principal};
   throw authError(404,'Not found');
  }catch(e){
   const status=e.status||500;
   if(status===403)try{await this.record(principal?.actor??'anonymous','access','denied');}catch{}
   json(res,status,{error:e.status?e.message:'Security control unavailable; agent stopped'});return {handled:true};
  }
 }
}
