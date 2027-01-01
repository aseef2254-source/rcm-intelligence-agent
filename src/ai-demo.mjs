import {PORTAL_RECORDS} from './portal-data.mjs';
import {TODAY} from './fixtures.mjs';
import {planSyntheticTask,openAITransport} from './ai-planner.mjs';
if(process.env.ENABLE_PAID_AI!=='yes')throw Error('Paid API execution disabled. Explicitly set ENABLE_PAID_AI=yes to make one model call on fictional fixtures.');
const transport=openAITransport({apiKey:process.env.OPENAI_API_KEY,enabled:true});
const plan=await planSyntheticTask({taskId:process.argv[2]||'TASK-SIM-101',records:PORTAL_RECORDS,today:TODAY,transport});
console.log(JSON.stringify(plan,null,2));
