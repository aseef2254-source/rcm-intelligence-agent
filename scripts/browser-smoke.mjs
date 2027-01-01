// Optional real browser test. Requires Playwright and a Chromium installation.
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeServer} from '../src/server.mjs';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {BrowserPortalAdapter,readWorklist} from '../src/portal-adapter.mjs';
const dir=await mkdtemp(join(tmpdir(),'rcm-e2e-'));
const server=makeServer({store:new RuntimeStore(join(dir,'state.json')),enableScheduler:true,now:()=> '2027-01-01T08:00:00.000Z'});
let browser;
try{
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 const records=await readWorklist(new BrowserPortalAdapter(origin,page));assert.equal(records.length,12);
 await page.goto(origin);await page.getByRole('button',{name:'Discover & scan'}).click();
 await page.waitForFunction(()=>document.querySelector('#pending').textContent==='8');
 await page.getByRole('heading',{name:'Root-cause hypothesis'}).waitFor();
 await page.getByRole('heading',{name:'Payer policy — unverified'}).waitFor();
 await page.locator('#rationale').fill('Reviewed fictional evidence.');await page.getByRole('button',{name:'Mark reviewed'}).click();
 await page.waitForFunction(()=>document.querySelector('#pending').textContent==='7');
 await page.reload();await page.waitForFunction(()=>document.querySelector('#pending').textContent==='7');
 await page.locator('#report-date').fill('2027-01-01');await page.getByRole('button',{name:'Generate report'}).click();
 await page.waitForFunction(()=>[...document.querySelectorAll('#report-content .report-grid > div')].some(x=>x.textContent==='Approved reviews1'));
 await page.waitForFunction(()=>document.querySelectorAll('#sources a').length===5);
 await page.locator('#workspace').selectOption('Demo Practice B');assert.equal(await page.locator('#open').textContent(),'4');
 await page.locator('#workspace').selectOption('');await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);console.log('Real browser scan, review, persistence, workspace filter and mobile overflow passed.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true});}
