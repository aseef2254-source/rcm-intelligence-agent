import {replicaShift} from './replica-shift.mjs';
import {integrationReadiness} from './integration-readiness.mjs';
import {applyWorkflowDecision} from './workflow-cycle.mjs';
import {policyCases,investigatePolicy,acknowledgePolicyReview} from './policy-knowledge.mjs';
import {adaptiveCases,runAdaptiveCase} from './adaptive-workflow.mjs';
import {validStrategy,validCapacity} from './operations-manager.mjs';
import {validFeedback} from './experience-memory.mjs';
import {runDailyWork,validWorkspace} from './daily-workload.mjs';
import {investigatePersisted,rehearsalTransport} from './reasoning-agent.mjs';
import {advanceScenario,revisionFor} from './scenario.mjs';
import {labResults} from './workflow-cases.mjs';
import {configureSchedule,tick,retryFailed,reviewPersisted,reschedulePersisted} from './runtime.mjs';
import {executeApproved,recoverExecution} from './execution.mjs';
import {operationIdValid} from './execution-contract.mjs';
import {summarize} from './monitor.mjs';
import {dailyReport} from './operations-report.mjs';
import {PRIMARY_SOURCES} from './policy-research.mjs';
const MAX_BODY=4096;
const json=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
const error=(status,message)=>Object.assign(Error(message),{status});
async function body(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw error(415,'Expected JSON');
 let n=0,chunks=[];
 for await(const chunk of req){n+=chunk.length;if(n>MAX_BODY)throw error(413,'Request too large');chunks.push(chunk);}
 try{const obj=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error();return obj;}catch{throw error(400,'Invalid JSON');}
}
function fields(obj,keys){if(Object.keys(obj).some(k=>!keys.includes(k)))throw error(400,'Unexpected field');}
function localOrigin(req){
 const port=req.socket.localPort;
 const origin='http://127.0.0.1:'+port;
 if(req.headers.host!=='127.0.0.1:'+port)throw error(403,'Only the local simulator origin is supported');
 return origin;
}
export async function serveRuntime(req,res,path,{store,adapterFor,now=()=>new Date().toISOString(),schedulerEnabled=false,scenario=null,portalStore,transport='local-api',advisoryMode='rehearsal',advisoryTransport=rehearsalTransport,accessGuard,attachment=null,securityStatus=null,actor='Demo supervisor'}){
 if(!path.startsWith('/runtime/api/'))return false;
 try{
  const origin=localOrigin(req);
  if(store.workspace&&/\/(lab|adaptive-cases?|policy-cases?|policy-review)$/.test(path))throw error(404,'Shared training lab is disabled in a client instance');
  const scoped=w=>{if(store.workspace&&w&&w!==store.workspace)throw error(403,'Client scope mismatch');return store.workspace||w||'';};
  const status=async()=>{const state=await store.read(),summary=summarize(state,now(),advisoryMode,{sourceStale:!!scenario&&state.lastSourceRevision!==scenario.revision||!!attachment&&attachment.status().state!=='attached'});if(attachment){summary.queue=summary.queue.map(t=>({...t,canExecute:false}));summary.workflowCycle={...summary.workflowCycle,rows:summary.workflowCycle.rows.map(r=>({...r,actions:r.actions.filter(a=>a!=='approve_marker')}))};}const browser=attachment?.status()??null,security=typeof securityStatus==='function'?securityStatus():securityStatus;return {...summary,attachment:browser,schedulerEnabled,transport,advisoryMode,security,replica:attachment?replicaShift(state,now().slice(0,10),{workspace:store.workspace,transport,armed:!!security&&!security.stopped&&security.ledgerHealthy,sourceStale:browser?.state!=='attached'||!!scenario&&state.lastSourceRevision!==scenario.revision}):null,readiness:security?integrationReadiness({workspace:store.workspace,security,attachment:browser,transport,schedulerEnabled,advisoryMode,sourceVerified:!!state.lastCompletedAt&&!state.active&&(!scenario||state.lastSourceRevision===scenario.revision)&&browser?.state==='attached'}):null,scenario:scenario?{...scenario,stale:state.lastSourceRevision!==scenario.revision}:null};};
  const runAdapter=()=>attachment?attachment.adapter(accessGuard):adapterFor(origin);
  const guard=async()=>{await accessGuard?.();if(attachment)runAdapter().check();if(!scenario)return;const actual=(await portalStore.read()).scenarioStage??0;if(actual!==scenario.stage)throw error(409,'Stale scenario stage; refresh and scan again');};
  const reviewGuard=async()=>{await guard();if(scenario&&(await store.read()).lastSourceRevision!==revisionFor(scenario.stage))throw error(409,'Scan the current scenario stage before reviewing or executing');};
  if(req.method==='GET'&&path==='/runtime/api/status'){json(res,200,await status());return true;}
  if(req.method==='GET'&&path==='/runtime/api/lab'){json(res,200,{qualification:'Fictional practice cases only. No live data, payer-rule verification or execution.',cases:labResults()});return true;}
  if(req.method==='GET'&&path==='/runtime/api/adaptive-cases'){json(res,200,{cases:adaptiveCases()});return true;}
  if(req.method==='GET'&&path==='/runtime/api/adaptive-case'){
   const params=new URL(req.url,origin).searchParams;
   if([...params.keys()].some(k=>!['id','limit'].includes(k))||params.getAll('id').length!==1||params.getAll('limit').length>1)throw error(400,'Invalid fictional case parameters');
   try{json(res,200,runAdaptiveCase(params.get('id'),params.has('limit')?Number(params.get('limit')):6));}catch(e){if(/Invalid source budget|Unknown fictional case/.test(e.message))throw error(400,e.message);throw e;}return true;
  }
  if(req.method==='GET'&&path==='/runtime/api/policy-cases'){json(res,200,{cases:policyCases()});return true;}
  if(req.method==='GET'&&path==='/runtime/api/policy-case'){
   const params=new URL(req.url,origin).searchParams;
   if([...params.keys()].some(k=>k!=='id')||params.getAll('id').length!==1)throw error(400,'Invalid fictional policy case parameters');
   try{json(res,200,investigatePolicy(params.get('id'),(await store.read()).policyReviews||[]));}catch(e){if(/Unknown fictional policy case/.test(e.message))throw error(400,e.message);throw e;}return true;
  }
  if(req.method==='GET'&&path==='/runtime/api/sources'){json(res,200,{scope:'Directory only — not a policy decision',sources:PRIMARY_SOURCES});return true;}
  if(req.method==='GET'&&path==='/runtime/api/report'){
   const params=new URL(req.url,origin).searchParams,date=params.get('date')||now().slice(0,10),workspace=params.get('workspace')||'';
   if([...params.keys()].some(k=>!['date','workspace'].includes(k)))throw error(400,'Unexpected report parameter');
   try{json(res,200,dailyReport(await store.read(),date,now(),scoped(workspace),{sourceRevision:scenario?.revision}));}catch(e){if(/Invalid report|Invalid simulated workspace/.test(e.message))throw error(400,e.message);throw e;}return true;
  }
  if(req.method!=='POST')throw error(405,'Unsupported method');
  // Loopback is not authentication; reject cross-origin writes and non-JSON forms.
  if(req.headers.origin!==origin)throw error(403,'Same-origin request required');
  const data=await body(req);let kind;
  if(attachment){
   if(['/runtime/api/execute','/runtime/api/execution-recover','/runtime/api/schedule'].includes(path)||path==='/runtime/api/workflow-decision'&&data.decision==='approve_marker')throw error(403,'Attached browser rehearsal is read-only; no marker actions or scheduling');
   if(['/runtime/api/browser-attach','/runtime/api/browser-detach'].includes(path)){fields(data,[]);try{await store.exclusive(async()=>{await accessGuard?.();if(path==='/runtime/api/browser-attach')await attachment.attach(accessGuard);else await attachment.detach();});}catch(e){throw error(409,e.message);}json(res,200,{kind:path==='/runtime/api/browser-attach'?'browser_attached':'browser_detached',...await status()});return true;}
   if(['/runtime/api/scan','/runtime/api/workload','/runtime/api/investigate','/runtime/api/review','/runtime/api/workflow-decision','/runtime/api/followup','/runtime/api/scenario-advance'].includes(path)&&attachment.status().state!=='attached')throw error(409,'Attach the authenticated fictional browser tab first');
  }
  if(store.workspace&&typeof data.id==='string'&&['review','execute','followup','investigate','workflow-decision'].some(action=>path==='/runtime/api/'+action)&&!(await store.read()).work.tasks.some(t=>t.id===data.id))throw error(404,'Task not found in this client instance');
  if(path==='/runtime/api/policy-review'){
   fields(data,['id','token']);
   if(typeof data.id!=='string'||typeof data.token!=='string')throw error(400,'Fictional case and review token required');
   try{json(res,200,await acknowledgePolicyReview(store,data.id,data.token,now()));}catch(e){if(/Unknown fictional policy case|Invalid policy review token/.test(e.message))throw error(400,e.message);if(/Stale or ineligible policy review|Policy review capacity reached/.test(e.message))throw error(409,e.message);throw e;}return true;
  }else if(path==='/runtime/api/scenario-advance'){
   fields(data,['stage']);if(!scenario)throw error(409,'Scenario replay mode is not enabled');
   if(!Number.isSafeInteger(data.stage))throw error(400,'Current stage required');
   try{scenario=await advanceScenario({store,portalStore,expectedStage:data.stage});}catch(e){throw error(409,e.message);}
   now=()=>scenario.date+'T08:00:00.000Z';kind='scenario_advanced';
  }else if(scenario&&['/runtime/api/review','/runtime/api/execute','/runtime/api/followup','/runtime/api/investigate','/runtime/api/workflow-decision'].includes(path)&&(await store.read()).lastSourceRevision!==scenario.revision){throw error(409,'Scan the current scenario stage before reviewing or executing');
  }else if(path==='/runtime/api/scan'){
   fields(data,[]);const result=await tick({store,adapter:runAdapter(),now:now(),force:true,guard});kind=result.kind;
  }else if(path==='/runtime/api/workload'){
   fields(data,['workspace','limit','strategy']);if(!validWorkspace(data.workspace??'')||!validCapacity(data.limit??12)||!validStrategy(data.strategy??'priority'))throw error(400,'Invalid simulated workload scope or limit');
   const result=await runDailyWork({store,adapter:runAdapter(),now:now(),workspace:scoped(data.workspace),limit:data.limit??12,strategy:data.strategy??'priority',guard});kind=result.kind;
  }else if(path==='/runtime/api/workflow-decision'){
   fields(data,['id','token','decision','note']);
   try{const result=await applyWorkflowDecision({store,adapter:runAdapter(),id:data.id,token:data.token,decision:data.decision,note:data.note,now:now(),guard:reviewGuard,writeGuard:accessGuard??(()=>{}),actor});kind=result.kind;}catch(e){if(/Invalid workflow decision/.test(e.message))throw error(400,e.message);if(/Stale|ineligible|quality hold/i.test(e.message))throw error(409,'Workflow evidence or approval is no longer current; refresh before proceeding.');throw e;}
  }else if(path==='/runtime/api/investigate'){
   fields(data,['id','investigationToken']);
   if(typeof data.id!=='string'||!Number.isSafeInteger(data.investigationToken))throw error(400,'Task and current investigation token required');
   try{const result=await investigatePersisted({store,adapter:runAdapter(),id:data.id,token:data.investigationToken,now:now(),transport:advisoryTransport,mode:advisoryMode,guard:reviewGuard});kind=result.kind;}
   catch(e){throw error(409,/stale|active scan|receipt/i.test(e.message)?'Investigation source or task is no longer current; refresh and check evidence.':'Investigation did not produce a verified advisory result; no action was executed.');}
  }else if(path==='/runtime/api/review'){
   fields(data,['id','decision','note','reviewToken','feedback','feedbackPreferred']);
   if(typeof data.id!=='string'||!['approve','return'].includes(data.decision)||typeof data.note!=='string'||!data.note.trim()||data.note.length>500||!Number.isSafeInteger(data.reviewToken))throw error(400,'Task, review token, decision and synthetic rationale required');
   if(!validFeedback(data.feedback===undefined?'not_assessed':data.feedback,data.decision)||data.feedback!==undefined&&data.feedback!=='not_assessed'&&typeof data.feedbackPreferred!=='string')throw error(400,'Choose feedback appropriate to the review decision');
   await reviewPersisted(store,data.id,actor,data.decision,data.note,now(),data.reviewToken,reviewGuard,data.feedback??'not_assessed',data.feedbackPreferred);kind='review_recorded';
  }else if(path==='/runtime/api/execute'){
   fields(data,['id','note','reviewToken']);
   if(typeof data.id!=='string'||!Number.isSafeInteger(data.reviewToken)||typeof data.note!=='string'||!data.note.trim()||data.note.length>500)throw error(400,'Task, current proposal token and rationale required');
   const result=await executeApproved({store,adapter:runAdapter(),id:data.id,token:data.reviewToken,note:data.note,now:now(),guard:reviewGuard});kind=result.kind;
  }else if(path==='/runtime/api/execution-recover'){
   fields(data,['operationId','mode']);
   if(!operationIdValid(data.operationId)||!['verify','retry'].includes(data.mode))throw error(400,'Operation ID and recovery mode required');
   if(scenario&&data.mode==='retry'&&(await store.read()).lastSourceRevision!==scenario.revision)throw error(409,'Scan the current scenario stage before retrying');
   const result=await recoverExecution({store,adapter:runAdapter(),operationId:data.operationId,mode:data.mode,now:now(),guard:reviewGuard});kind=result.kind;
  }else if(path==='/runtime/api/followup'){
   fields(data,['id','due','note','token']);
   if(typeof data.id!=='string'||!Number.isSafeInteger(data.token)||typeof data.due!=='string'||typeof data.note!=='string')throw error(400,'Task, date, rationale and follow-up token required');
   try{await reschedulePersisted(store,data.id,data.due,data.note,data.token,now(),reviewGuard);}catch(e){if(/Invalid follow-up/.test(e.message))throw error(400,e.message);throw e;}
   kind='followup_rescheduled';
  }else if(path==='/runtime/api/schedule'){
   fields(data,['minutes','mode','workspace','strategy','limit']);
   if(!['scan','workload'].includes(data.mode??'scan')||!validWorkspace(data.workspace??'')||(data.mode!=='workload'&&[data.workspace,data.strategy,data.limit].some(v=>v!==undefined))||!validStrategy(data.strategy??'priority')||!validCapacity(data.limit??12))throw error(400,'Invalid schedule mode or scope');
   if(!Number.isSafeInteger(data.minutes)||data.minutes<1||data.minutes>10080)throw error(400,'Choose an interval from 1 to 10080 minutes');
   if(!schedulerEnabled)throw error(409,'Local server scheduler is not running');
   await store.exclusive(async()=>{await accessGuard?.();const scheduled=configureSchedule(await store.read(),data.minutes*60000,now());if(data.mode==='workload')scheduled.schedule={...scheduled.schedule,mode:'workload',workspace:scoped(data.workspace),...(data.strategy!==undefined?{strategy:data.strategy}:{}),...(data.limit!==undefined?{limit:data.limit}:{})};await store.write(scheduled);});kind='schedule_enabled';
  }else if(path==='/runtime/api/pause'){
   fields(data,[]);await store.exclusive(async()=>{await accessGuard?.();const state=await store.read();await store.write({...state,schedule:{intervalMs:null,nextRunAt:null}});});kind='schedule_paused';
  }else if(path==='/runtime/api/retry'){
   fields(data,[]);await retryFailed(store,now());kind='retry_reset';
  }else throw error(404,'Unknown runtime action');
  json(res,200,{kind,...await status()});
 }catch(e){
  const message=e.message||'Request failed';
  const safe=e.status?message:/locked|proposal|retry|stale|execution|quality hold/i.test(message)?message:'Runtime action failed; retained saved state';
  json(res,e.status||(/locked|proposal|retry|stale|execution|quality hold/i.test(message)?409:500),{error:safe});
 }
 return true;
}
