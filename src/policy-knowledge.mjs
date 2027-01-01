// Fictional policy research exercises. No real policy text or claim decision.
// The public directory is independent; no demo document is attributed to it.
import {fingerprint} from './execution-contract.mjs';
import {researchPlan} from './policy-research.mjs';

const dayMs=86400000,fields=['payer','product','jurisdiction','serviceCode','network','providerType'];
const scope={payer:'Demo Payer',product:'DEMO-FFS',jurisdiction:'Demo State',serviceCode:'DEMO-SERVICE-A',network:'in',providerType:'Demo Provider A'};
const topic='timely_filing';
const doc=(id,version,overrides={})=>({id,version,synthetic:true,topic,scope:{...scope},authority:'primary',section:'Fictional manual § 1',publishedOn:'2026-11-01',effectiveFrom:'2026-11-01',effectiveTo:'2027-12-31',retrievedOn:'2026-12-20',finding:'Inspect the fictional submission evidence before review.',supersedes:null,...overrides});
// The corpus deliberately includes historical, secondary, stale and conflicting
// versions. No numerical payer deadlines, benefits, or payments are encoded.
const documents=[
 doc('DEMO-DOC-01','1',{publishedOn:'2026-01-01',effectiveFrom:'2026-01-01',finding:'Review the fictional initial transmission record.'}),
 doc('DEMO-DOC-02','2',{supersedes:'DEMO-DOC-01'}),
 doc('DEMO-DOC-03','1',{scope:{...scope,product:'DEMO-CCO'},finding:'Confirm the fictional managed-plan pathway.'}),
 doc('DEMO-DOC-04','1',{scope:{...scope,product:'DEMO-OTHER'},authority:'secondary',finding:'Unreviewed secondary summary.'}),
 doc('DEMO-DOC-05','1',{scope:{...scope,product:'DEMO-CONFLICT'},finding:'Use fictional pathway A.'}),
 doc('DEMO-DOC-06','1',{scope:{...scope,product:'DEMO-CONFLICT'},finding:'Use fictional pathway B.'}),
 doc('DEMO-DOC-07','1',{scope:{...scope,product:'DEMO-STALE'},publishedOn:'2026-01-01',effectiveFrom:'2026-01-01',retrievedOn:'2026-06-01'}),
 doc('DEMO-DOC-08','1',{scope:{...scope,product:'DEMO-FUTURE'},publishedOn:'2027-01-02',effectiveFrom:'2027-01-02',retrievedOn:'2027-01-02'}),
 doc('DEMO-DOC-09','1',{scope:{...scope,product:'DEMO-EXPIRED'},publishedOn:'2026-01-01',effectiveFrom:'2026-01-01',effectiveTo:'2026-06-30'}),
 doc('DEMO-DOC-10','1',{topic:'denial',finding:'Review fictional remittance and review-route evidence.'}),
 doc('DEMO-DOC-11','1',{scope:{...scope,product:'DEMO-STALE-REPLACEMENT'},publishedOn:'2026-01-01',effectiveFrom:'2026-01-01'}),
 doc('DEMO-DOC-12','2',{scope:{...scope,product:'DEMO-STALE-REPLACEMENT'},publishedOn:'2026-05-01',effectiveFrom:'2026-05-01',retrievedOn:'2026-06-01',supersedes:'DEMO-DOC-11'}),
 doc('DEMO-DOC-13','1',{scope:{...scope,product:'DEMO-STALE-PEER'},publishedOn:'2026-01-01',effectiveFrom:'2026-01-01'}),
 doc('DEMO-DOC-14','1',{scope:{...scope,product:'DEMO-STALE-PEER'},publishedOn:'2026-01-01',effectiveFrom:'2026-01-01',retrievedOn:'2026-06-01',finding:'Fictional alternative pathway.'})
];
const exercise=(id,title,product,extra={})=>({id,title,topic,scope:{...scope,product},serviceDate:'2026-12-15',asOf:'2027-01-01',...extra});
const cases=[
 exercise('POL-001','Current version supersedes older guidance','DEMO-FFS'),
 exercise('POL-002','Historical service uses earlier effective version','DEMO-FFS',{serviceDate:'2026-10-15'}),
 exercise('POL-003','Managed-care product differs from fee-for-service','DEMO-CCO'),
 exercise('POL-004','No primary source for the exact product','DEMO-OTHER'),
 exercise('POL-005','Two current primary sources disagree','DEMO-CONFLICT'),
 exercise('POL-006','Source copy needs fresh retrieval','DEMO-STALE'),
 exercise('POL-007','Future publication is not yet available','DEMO-FUTURE'),
 exercise('POL-008','Service date outside effective period','DEMO-EXPIRED'),
 exercise('POL-009','Missing provider applicability context','DEMO-FFS',{scope:{...scope,providerType:''}}),
 exercise('POL-010','Denial topic differs from filing topic','DEMO-FFS',{topic:'denial'}),
 exercise('POL-011','Unknown managed-care contract','DEMO-UNKNOWN'),
 exercise('POL-012','Known superseding version needs fresh retrieval','DEMO-STALE-REPLACEMENT'),
 exercise('POL-013','Stale potentially conflicting peer must be refreshed','DEMO-STALE-PEER')
];
const maxAge=90; // Demo review policy, not a legal or payer rule.
export const policyCases=()=>cases.map(({id,title})=>({id,title}));
const matchScope=(a,b)=>fields.every(k=>a[k]===b[k]);
const contentHash=d=>fingerprint(d);
const validHash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
export function validPolicyReviews(rows){
 return Array.isArray(rows)&&rows.length<=100&&rows.every(r=>r&&Object.keys(r).sort().join(',')==='at,caseId,decision,synthetic,token'&&r.synthetic===true&&/^POL-\d{3}$/.test(r.caseId)&&validHash(r.token)&&r.decision==='acknowledged'&&typeof r.at==='string'&&Number.isFinite(Date.parse(r.at)))&&new Set(rows.map(r=>r.caseId+':'+r.token)).size===rows.length;
}
export function investigatePolicy(id,reviews=[]){
 const c=cases.find(x=>x.id===id);
 if(!c)throw Error('Unknown fictional policy case');
 if(!validPolicyReviews(reviews))throw Error('Invalid fictional policy reviews');
 const base={id,title:c.title,topic:c.topic,scope:{...c.scope},serviceDate:c.serviceDate,asOf:c.asOf,freshnessDays:maxAge,synthetic:true,execution:'disabled',policyStatus:'unverified',qualification:'Fictional documents and dates for research rehearsal. No finding establishes any actual payer policy or authorizes billing.'};
 const missingScope=fields.filter(k=>!c.scope[k]);
 const finish=(status,reason,sourceTrace=[],candidates=[])=>({...base,status,reason,missingScope,sourceTrace,candidates,reviewToken:null,review:null});
 if(missingScope.length)return finish('needs_scope','Identify all applicability fields before searching.');
 const found=documents.filter(d=>d.topic===c.topic&&d.scope.payer===c.scope.payer);
 const trace=found.map(d=>{
  let disposition='candidate';
  if(!matchScope(d.scope,c.scope))disposition='scope_mismatch';
  else if(d.authority!=='primary')disposition='secondary_only';
  else if(d.publishedOn>c.asOf||d.retrievedOn>c.asOf)disposition='not_available_as_of';
  else if(c.serviceDate<d.effectiveFrom||c.serviceDate>d.effectiveTo)disposition='outside_effective_dates';
  else if((Date.parse(c.asOf)-Date.parse(d.retrievedOn))/dayMs>maxAge)disposition='stale_copy';
  return {id:d.id,version:d.version,section:d.section,authority:d.authority,scope:{...d.scope},publishedOn:d.publishedOn,effectiveFrom:d.effectiveFrom,effectiveTo:d.effectiveTo,retrievedOn:d.retrievedOn,supersedes:d.supersedes,hash:contentHash(d),disposition};
 });
 // Suppress the previous version only if an explicitly linked replacement is
 // applicable to the same topic/scope and service date, not merely newer.
 const available=trace.filter(t=>['candidate','stale_copy'].includes(t.disposition));
 for(const newer of available){
  const previous=available.find(t=>t.id===newer.supersedes);
  if(previous&&newer.publishedOn>previous.publishedOn&&matchScope(newer.scope,previous.scope))previous.disposition='superseded';
 }
 const candidates=trace.filter(t=>t.disposition==='candidate').map(t=>({...t,finding:documents.find(d=>d.id===t.id).finding}));
 if(trace.some(t=>t.disposition==='stale_copy'))return finish('refresh_required','Retrieve all potentially applicable stale copies; do not fall back to an older or incomplete version set.',trace,candidates);
 if(!candidates.length)return finish('needs_primary_source','No primary document meets the exact product, topic, date and source requirements.',trace);
 if(new Set(candidates.map(d=>d.finding)).size>1)return finish('conflicting_evidence','Applicable primary documents disagree. Escalate; do not choose a rule by recency alone.',trace,candidates);
 const reviewToken=fingerprint({case:c,sourceTrace:trace,candidates,freshnessDays:maxAge});
 const review=reviews.find(r=>r.caseId===id&&r.token===reviewToken)||null;
 return {...finish(review?'review_acknowledged':'review_ready_not_verified',review?'Fictional evidence review acknowledged; actual payer policy remains unverified.':'Exact-scope evidence is ready for human review; no real policy is verified.',trace,candidates),reviewToken,review};
}
export async function acknowledgePolicyReview(store,id,token,now){
 if(!validHash(token)||!Number.isFinite(Date.parse(now)))throw Error('Invalid policy review token');
 return store.exclusive(async()=>{
  const state=await store.read(),reviews=state.policyReviews||[],result=investigatePolicy(id,reviews);
  if(result.reviewToken!==token||!['review_ready_not_verified','review_acknowledged'].includes(result.status))throw Error('Stale or ineligible policy review');
  if(result.review)return result;
  if(reviews.length>=100)throw Error('Policy review capacity reached');
  const event={synthetic:true,caseId:id,token,decision:'acknowledged',at:new Date(now).toISOString()};
  await store.write({...state,policyReviews:[...reviews,event]});
  return investigatePolicy(id,[...reviews,event]);
 });
}
// Actual worklist tasks have no exact payer/product/date identity. The directory
// is a starting point only; fictional research may never clear that gate.
export function policyResearchGuidance(task){
 const plan=researchPlan(task.type,{});
 return {...plan,topic:task.type,policyStatus:'unverified',execution:'disabled',reason:'Obtain exact payer, product, date of service and provider scope from an authorized source. Fictional reviews do not apply to this record.'};
}
