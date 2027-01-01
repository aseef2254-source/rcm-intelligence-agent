import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {request} from 'node:http';
import {makeServer} from '../src/server.mjs';
test('launcher help works without opening browser or starting server',()=>{
 const r=spawnSync(process.execPath,['scripts/start.mjs','--help'],{encoding:'utf8'});
 assert.equal(r.status,0);assert.match(r.stdout,/fictional RCM console/);
});
test('launcher rejects invalid options and ports instead of starting',()=>{
 for(const [args,env] of [[['--unknown'],process.env],[[],{...process.env,PORT:'0'}]]){
  const r=spawnSync(process.execPath,['scripts/start.mjs',...args],{env,encoding:'utf8'});
  assert.equal(r.status,1);assert.ok(r.stderr.length>0);
 }
});
test('all UI and portal surfaces reject a non-loopback Host header',async t=>{
 const server=makeServer();await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});t.after(()=>new Promise(ok=>server.close(ok)));
 for(const path of ['/','/app.mjs','/portal','/portal/api/worklist','/runtime/api/status']){
  const status=await new Promise((ok,fail)=>{const req=request({hostname:'127.0.0.1',port:server.address().port,path,headers:{Host:'untrusted.example'}},res=>{res.resume();ok(res.statusCode)});req.on('error',fail);req.end();});
  assert.equal(status,403);
 }
});
