import {HttpPortalAdapter,BrowserPortalAdapter,readWorklist} from './portal-adapter.mjs';
import {discoverAndScan} from './discovery.mjs';
import {TODAY} from './fixtures.mjs';
const url=process.env.SIMULATOR_URL||'http://127.0.0.1:4173';
let browser;
try{
 let adapter;
 if(process.argv.includes('--browser')){
  // Optional dependency: npm install --no-save playwright ; npx playwright install chromium.
  const {chromium}=await import('playwright');
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage();
  // Restrict all browser network requests to the validated loopback origin.
  const {simulatorOrigin}=await import('./portal-adapter.mjs');
  const origin=simulatorOrigin(url);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  adapter=new BrowserPortalAdapter(origin,page);
 }else adapter=new HttpPortalAdapter(url);
 const records=await readWorklist(adapter);
 const {state,queue}=discoverAndScan(records,TODAY);
 console.log('Read',records.length,'synthetic records; proposals',state.audit.length);
 console.table(queue.map(t=>({id:t.id,priority:t.priority,workspace:t.workspace,affected:t.affected,status:t.status,exposure:t.exposure})));
}finally{await browser?.close();}
