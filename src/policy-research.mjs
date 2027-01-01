// Public primary-source directory; no policy text, fee, filing period, or coverage
// decision is encoded. Links were checked during development on 2027-01-01.
export const PRIMARY_SOURCES=Object.freeze([
 {id:'CMS-CLAIMS',publisher:'CMS',title:'Medicare Billing: CMS-1500 & 837P',url:'https://www.cms.gov/files/document/mln006976-medicare-billing-cms-1500-837p.pdf',scope:'Medicare FFS',topics:['timely_filing','rejection','ar_followup','missing_documentation']},
 {id:'CMS-APPEALS',publisher:'CMS',title:'Medicare Claims Processing Manual, Chapter 29',url:'https://www.cms.gov/regulations-and-guidance/guidance/manuals/downloads/clm104c29.pdf',scope:'Medicare FFS',topics:['denial']},
 {id:'CMS-ELIGIBILITY',publisher:'CMS',title:'HIPAA Eligibility Transaction System (HETS)',url:'https://www.cms.gov/data-research/cms-information-technology/hipaa-eligibility-transaction-system',scope:'Medicare FFS',topics:['eligibility']},
 {id:'OHA-BILLING',publisher:'Oregon Health Authority',title:'Billing for Oregon Health Plan services',url:'https://www.oregon.gov/oha/HSD/OHP/pages/billing.aspx',scope:'Oregon Medicaid FFS',topics:['timely_filing','denial','rejection','ar_followup','missing_documentation','authorization']},
 {id:'OHA-FEES',publisher:'Oregon Health Authority',title:'OHP fee-for-service fee schedule',url:'https://www.oregon.gov/oha/hsd/ohp/pages/fee-schedule.aspx',scope:'Oregon Medicaid FFS',topics:['reconciliation','eligibility','authorization']}
].map(x=>Object.freeze({...x,topics:Object.freeze(x.topics),catalogChecked:'2027-01-01'})));
const scopeFields=['payer','product','jurisdiction','serviceDate','serviceCode','network','providerType'];
const knownPayers=new Set(['Medicare FFS','Oregon Medicaid FFS']);
const isDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const nonempty=x=>typeof x==='string'&&x.trim().length>0&&x.length<=150;
export function researchPlan(topic,context={}){
 const missing=scopeFields.filter(k=>!nonempty(context[k])||(k==='serviceDate'&&!isDate(context[k])));
 const links=knownPayers.has(context.payer)?PRIMARY_SOURCES.filter(s=>s.scope===context.payer&&s.topics.includes(topic)):[];
 return {status:missing.length?'needs_scope':links.length?'needs_source_review':'needs_payer_specific_source',missingScope:missing,sources:links,verificationSteps:['Confirm payer/product and service-date scope.','Locate applicable official policy, contract or provider manual and effective version.','Compare against the source claim facts and identify any exceptions.','Capture source section, effective dates and reviewer validation.','Escalate conflicts or unresolved applicability; do not infer a deadline, coverage or patient liability.']};
}
// Evidence review is intentionally not equivalent to policy verification.
// Only synthetic evidence objects are accepted; no actual payer rules are stored.
const evidenceFields=new Set(['synthetic','id','topic','scope','sourceId','section','effectiveFrom','effectiveTo','reviewedOn','reviewer','finding']);
const scopeSet=new Set(scopeFields);
export function assessEvidence(topic,context,evidence=[],asOf='2027-01-01'){
 if(!isDate(asOf))throw Error('Invalid assessment date');
 const plan=researchPlan(topic,context);
 if(plan.missingScope.length)return {...plan,reason:'Incomplete applicability scope'};
 if(!plan.sources.length)return {...plan,reason:'No matching primary source in the directory'};
 if(!Array.isArray(evidence)||evidence.length>100)throw Error('Invalid evidence list');
 const eligible=[];
 for(const e of evidence){
  if(!e||e.synthetic!==true||Object.keys(e).some(k=>!evidenceFields.has(k))||!e.scope||Object.keys(e.scope).some(k=>!scopeSet.has(k))||!nonempty(e.id)||!nonempty(e.section)||!nonempty(e.reviewer)||!nonempty(e.finding)||!isDate(e.effectiveFrom)||!isDate(e.effectiveTo)||!isDate(e.reviewedOn))throw Error('Only structured fictional policy evidence is supported');
  if(e.topic!==topic||!plan.sources.some(s=>s.id===e.sourceId)||scopeFields.some(k=>e.scope[k]!==context[k])||e.effectiveFrom>context.serviceDate||e.effectiveTo<context.serviceDate||e.effectiveFrom>e.effectiveTo||e.reviewedOn>asOf)continue;
  eligible.push(e);
 }
 if(eligible.length===0)return {...plan,status:'needs_source_review',reason:'No applicable evidence supplied'};
 if(new Set(eligible.map(e=>e.finding)).size>1)return {...plan,status:'conflicting_evidence',evidenceIds:eligible.map(e=>e.id),reason:'Conflicting fictional findings; supervisor must resolve'};
 return {...plan,status:'review_ready_not_verified',evidenceIds:eligible.map(e=>e.id),reason:'Fictional evidence passes scope/date checks; no actual payer rule is established'};
}
