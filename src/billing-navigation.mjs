// An original fictional navigation contract, NOT selectors for a real EHR.
import {parseSectionView} from './billing-pagination.mjs';
import {uniqueVisible,visibleRows} from './browser-semantics.mjs';
export const BILLING_SECTIONS=Object.freeze([
 {id:'filing',label:'Filing readiness',headings:['Filing readiness','Claims awaiting filing']},
 {id:'claims',label:'Claim follow-up',headings:['Claim follow-up','Claim status review']},
 {id:'coverage',label:'Coverage and authorization',headings:['Coverage and authorization','Coverage review']},
 {id:'payments',label:'Payment reconciliation',headings:['Payment reconciliation','Payment review']}
].map(s=>Object.freeze({...s,headings:Object.freeze(s.headings)})));
export const sectionPath=id=>'/portal/worklist/'+id;
export const sectionForPath=path=>BILLING_SECTIONS.find(s=>s.id===parseSectionView(path)?.section);
export const isBillingPath=path=>path==='/portal'||!!sectionForPath(path)||/^\/portal\/record\/SIM-[0-9]{3,6}$/.test(path);
export function sectionForRecord(r){
 if(r.kind==='claim')return r.status==='unsubmitted'?'filing':'claims';
 if(r.kind==='appointment'||r.kind==='authorization')return 'coverage';
 if(r.kind==='payment')return 'payments';
 throw Error('Unknown fictional record category');
}
export function classifyBillingScreen(path,headings){
 if(!Array.isArray(headings)||headings.length!==1)throw Error('Missing or ambiguous billing screen heading');
 const heading=headings[0];
 if(path==='/portal'&&['Billing worklist','Account worklist'].includes(heading))return 'home';
 const section=sectionForPath(path);
 if(section?.headings.includes(heading))return section.id;
 if(/^\/portal\/record\/SIM-[0-9]{3,6}$/.test(path)&&heading===path.split('/').at(-1))return 'record';
 throw Error('Unknown billing screen');
}
export function decodeNavigationContext(rows,workspace){
 if(!Array.isArray(rows)||rows.length!==3)throw Error('Incomplete billing screen context');
 const values=new Map();
 for(const [label,value] of rows){
  const key=({'Source revision':'revision','Snapshot version':'revision','Practice':'workspace','Account':'workspace','Visible record count':'count','Record total':'count'})[label];
  if(!key||values.has(key))throw Error('Unknown or duplicate billing screen context');
  values.set(key,value);
 }
 const revision=values.get('revision'),count=values.get('count');
 if(values.get('workspace')!==workspace||!/^demo-stage-[0-3]$/.test(revision)||!/^(0|[1-9]\d{0,3})$/.test(count)||Number(count)>1000)throw Error('Invalid billing scope, revision or count');
 return {revision,count:Number(count)};
}
export async function screenContext(page,path,workspace){
 const headings=await page.getByRole('heading',{level:1}).all();
 const visible=[];
 for(const h of headings){if(!await h.isVisible())throw Error('Hidden billing screen heading');visible.push((await h.innerText()).trim());}
 const screen=classifyBillingScreen(path,visible);
 return {screen,...decodeNavigationContext(await visibleRows(page,'Billing screen context'),workspace)};
}
export async function checkedLink(locator,path){
 const link=await uniqueVisible(locator,'billing navigation link');
 const target=await link.getAttribute('target');
 if(await link.getAttribute('href')!==path||(target&&target!=='_self'))throw Error('Unexpected billing link destination');
 return link;
}
export async function billingLinks(page){
 const nav=await uniqueVisible(page.getByRole('navigation',{name:'Billing sections',exact:true}),'billing section navigation');
 if(await nav.getByRole('link').count()!==BILLING_SECTIONS.length)throw Error('Unexpected billing section count');
 const out=new Map();
 for(const s of BILLING_SECTIONS)out.set(s.id,await checkedLink(nav.getByRole('link',{name:s.label,exact:true}),sectionPath(s.id)));
 return out;
}
export async function sectionRecords(page,context){
 const region=await uniqueVisible(page.getByRole('region',{name:'Section records',exact:true}),'section records');
 const links=await region.getByRole('link').all(),empty=region.getByText('No records in this section',{exact:true});
 if(links.length!==context.count||links.length>1000)throw Error('Visible section count mismatch');
 if(!links.length){await uniqueVisible(empty,'empty section confirmation');return [];}
 if(await empty.count())throw Error('Conflicting empty section evidence');
 const seen=new Set(),results=[];
 for(const link of links){
  if(!await link.isVisible())throw Error('Hidden record');
  const id=(await link.innerText()).trim();
  if(!/^SIM-[0-9]{3,6}$/.test(id)||seen.has(id))throw Error('Invalid or duplicate record reference');
  await checkedLink(link,'/portal/record/'+id);seen.add(id);results.push({id,link});
 }
 return results;
}
export function reconcileSections(home,sections){
 const ids=new Map(),seen=new Set();
 for(const section of sections){
  if(!BILLING_SECTIONS.some(s=>s.id===section.screen)||seen.has(section.screen)||section.revision!==home.revision||section.ids.length!==section.count)throw Error('Inconsistent billing section snapshot');
  seen.add(section.screen);
  for(const id of section.ids){if(!/^SIM-[0-9]{3,6}$/.test(id)||ids.has(id))throw Error('Duplicate or invalid record across billing sections');ids.set(id,section.screen);}
 }
 if(seen.size!==BILLING_SECTIONS.length||ids.size!==home.count)throw Error('Incomplete billing section snapshot');
 return ids;
}
