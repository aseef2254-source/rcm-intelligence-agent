// Restricted Chromium handoff with the local role-gated pilot.
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {SecurityGate} from '../src/security-gate.mjs';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {makeServer} from '../src/server.mjs';
import {BrowserExecutionAdapter,createRestrictedPage} from '../src/browser-execution-adapter.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const dir=await mkdtemp(join(tmpdir(),'rcm-browser-security-')),workspace='Demo Practice A';
const keys=Object.fromEntries(['supervisor','operator','viewer'].map(r=>[r,randomBytes(32).toString('hex')]));
const store=new RuntimeStore(join(dir,'state.json'),{workspace});
const security=await SecurityGate.open({path:join(dir,'security.json'),workspace,keys});
let adapter,browser;
const server=makeServer({store,security,scenarioMode:true,portalLayout:'adaptive',transport:'browser-ui',adapterFor:()=>adapter});
try{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
 const restricted=await createRestrictedPage(browser,origin,security.internalToken);
 adapter=new BrowserExecutionAdapter(origin,restricted.page);
 const page=await browser.newPage();await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await page.goto(origin);await page.getByRole('heading',{name:'Sign in'}).waitFor();
 async function login(role){await page.locator('#role').selectOption(role);await page.locator('#access-key').fill(keys[role]);await page.getByRole('button',{name:'Sign in'}).click();await page.getByRole('heading',{name:'Secure pilot controls'}).waitFor();}
 await login('supervisor');
 assert.equal(await page.getByRole('button',{name:'Discover & scan'}).isDisabled(),true);
 await page.getByRole('button',{name:'Arm fictional agent'}).click();
 await page.waitForFunction(()=>!document.querySelector('#scan').disabled);
 await page.getByRole('button',{name:'Prepare prioritized work'}).click();
 await page.waitForFunction(()=>document.querySelector('#open').textContent==='5');
 await page.getByRole('button',{name:'Inspect next priority case'}).click();
 await page.locator('#detail').getByRole('heading',{name:'Unsubmitted claim: verify filing deadline'}).waitFor();
 await page.locator('#rationale').fill('Verified fictional source.');
 await page.getByRole('button',{name:'Approve & record marker'}).click();
 await page.waitForFunction(()=>document.querySelector('#executions').textContent.includes('Verified marker'));
 assert.equal((await store.read()).executions[0].status,'verified');
 await page.getByRole('button',{name:'Emergency stop'}).click();
 await page.waitForFunction(()=>document.querySelector('#security-status').textContent.includes('STOPPED'));
 await page.getByRole('button',{name:'Sign out'}).click();await page.getByRole('heading',{name:'Sign in'}).waitFor();
 await login('viewer');assert.equal(await page.getByRole('button',{name:'Discover & scan'}).isDisabled(),true);assert.equal(await page.getByRole('button',{name:'Resume work'}).isVisible(),false);
 console.log('PASS secure browser sign-in, role-gated actions, supervisor marker, emergency stop and logout');
}finally{await browser?.close();await new Promise(ok=>server.close(ok));await rm(dir,{recursive:true,force:true});}
