import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
const launcher=fileURLToPath(new URL('../scripts/pilot.mjs',import.meta.url));
test('pilot launcher help and invalid options fail without starting',()=>{
 const help=spawnSync(process.execPath,[launcher,'--help'],{encoding:'utf8'});assert.equal(help.status,0);assert.match(help.stdout,/secure offline guided replay/);
 const bad=spawnSync(process.execPath,[launcher,'--url=https:\/\/example.invalid'],{encoding:'utf8'});assert.equal(bad.status,1);assert.match(bad.stderr,/Unknown pilot option/);
});
test('fresh launcher selects correct client, gives ephemeral role keys, guides a four-day rehearsal and shuts down', {timeout:20000},async t=>{
 const p=spawn(process.execPath,[launcher,'--client=practice-a','--mode=replay','--fresh','--no-open'],{stdio:['ignore','pipe','pipe'],cwd:process.cwd(),env:{...process.env,RCM_CLIENT:'practice-b',RCM_RUNTIME_FILE:'/not-an-authorized-runtime.json',ENABLE_PAID_AI:'yes',OPENAI_API_KEY:'not-a-real-key'}});
 const ended=once(p,'exit');let stdout='',stderr='';
 p.stdout.on('data',d=>stdout+=d.toString());p.stderr.on('data',d=>stderr+=d.toString());
 t.after(async()=>{if(p.exitCode===null){p.kill('SIGTERM');await ended;}});
 const ready=await new Promise((ok,fail)=>{
  const timer=setTimeout(()=>{clearInterval(interval);fail(Error('Pilot launch timed out'));},5000);
  const interval=setInterval(()=>{if(p.exitCode!==null){clearTimeout(timer);clearInterval(interval);fail(Error('Pilot exited: '+stderr));}else if(stdout.includes('Press Ctrl+C')){clearTimeout(timer);clearInterval(interval);ok(stdout);}},25);
 });
 assert.match(ready,/Demo Practice A/);assert.match(ready,/Local simulator API/);assert.doesNotMatch(ready,/not-a-real-key/);
 const origin=ready.match(/Open: (http:\/\/127\.0\.0\.1:\d+)/)[1],key=ready.match(/Supervisor key: ([a-f0-9]{64})/)[1],operator=ready.match(/Operator key: ([a-f0-9]{64})/)[1],viewer=ready.match(/Viewer key: ([a-f0-9]{64})/)[1];
 assert.equal(new Set([key,operator,viewer]).size,3);
 assert.equal((await fetch(origin+'/runtime/api/status')).status,401);
 const login=await fetch(origin+'/security/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({role:'supervisor',key})});
 assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
 const call=async(path,data)=>{const response=await fetch(origin+path,{method:data===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})});const body=await response.json();assert.equal(response.status,200,JSON.stringify(body));return body;};
 const initial=await call('/runtime/api/status');assert.equal(initial.security.stopped,true);assert.equal(initial.clientScope,'Demo Practice A');
 await call('/security/resume',{});
 for(let day=0;day<4;day++){
  const state=await call('/runtime/api/workload',{workspace:'Demo Practice A',strategy:'portfolio',limit:12});
  assert.equal(state.kind,'workload_completed');assert.equal(state.scenario.stage,day);
  assert.ok(state.queue.every(q=>q.workspace==='Demo Practice A'));assert.equal(state.executions.length,0);
  const report=await call('/runtime/api/report?date='+state.scenario.date);
  assert.equal(report.workspace,'Demo Practice A');
  assert.equal(report.currentBacklog.open,state.stats.open);
  if(day<3)await call('/runtime/api/scenario-advance',{stage:day});
 }
 const log=await call('/security/audit');assert.ok(!JSON.stringify(log).includes(key));assert.ok(!JSON.stringify(log).includes(operator));
 const stopped=await call('/security/stop',{});assert.equal(stopped.stopped,true);
 p.kill('SIGTERM');const [code,signal]=await ended;assert.equal(code,0);assert.equal(signal,null);
 await assert.rejects(fetch(origin+'/runtime/api/status'));
});
