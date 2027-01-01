import {RuntimeStore} from './runtime-store.mjs';
import {configureSchedule,tick,retryFailed,reviewPersisted} from './runtime.mjs';
import {HttpPortalAdapter} from './portal-adapter.mjs';
import {rank} from './engine.mjs';
const args=process.argv.slice(2);
const command=args[0]||'status';
const store=new RuntimeStore(process.env.RCM_RUNTIME_FILE||'.runtime/state.json');
const origin=process.env.SIMULATOR_URL||'http://127.0.0.1:4173';
const adapter=new HttpPortalAdapter(origin);
const now=()=>new Date().toISOString();
function print(result){
 console.log(JSON.stringify({result:result.kind,active:result.state.active&&{id:result.state.active.id,status:result.state.active.status,read:result.state.active.records.length,total:result.state.active.ids.length,retryAt:result.state.active.retryAt},lastCompletedAt:result.state.lastCompletedAt,schedule:result.state.schedule,runs:result.state.runs.slice(-3),tasks:result.state.work.tasks.length,audit:result.state.work.audit.length},null,2));
 if(result.queue)console.table(result.queue.map(t=>({id:t.id,priority:t.priority,status:t.status,affected:t.affected,exposure:t.exposure})));
}
try{
 if(command==='status'){const state=await store.read();print({kind:'status',state,queue:rank(state.work.tasks,now().slice(0,10))});}
 else if(command==='run')print(await tick({store,adapter,force:true}));
 else if(command==='schedule'){
  const minutes=Number(args[1]);const state=await store.exclusive(async()=>{const next=configureSchedule(await store.read(),minutes*60000);await store.write(next);return next;});
  print({kind:'configured',state});
 }else if(command==='watch'){
  let stopping=false;process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
  if(!(await store.read()).schedule.intervalMs)throw Error('Configure a schedule first');
  console.log('Synthetic scheduler active. Stop with Ctrl+C.');
  while(!stopping){const r=await tick({store,adapter});if(r.kind!=='not_due'&&r.kind!=='waiting_retry')print(r);if(r.kind==='failed')break;if(!stopping)await new Promise(resolve=>setTimeout(resolve,2000));}
 }else if(command==='retry-failed'){print({kind:'retry_reset',state:await retryFailed(store)});}
 else if(command==='recover-lock'){console.log((await store.recoverLock())?'Stopped-process lock removed':'No lock found');}
 else if(command==='review'){
  const [,id,decision,...reason]=args;
  if(!['approve','return'].includes(decision)||!reason.length)throw Error('Usage: review TASK-ID approve|return synthetic-rationale');
  print({kind:'review_recorded',state:await reviewPersisted(store,id,'Demo supervisor',decision,reason.join(' '))});
 }else throw Error('Unknown command. Use status, run, schedule MINUTES, watch, retry-failed, recover-lock or review.');
}catch(e){console.error(e.message);process.exitCode=1;}
