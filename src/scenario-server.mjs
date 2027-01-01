// Dedicated isolated replay file. No calendar scheduler in this mode.
import {makeServer} from './server.mjs';
import {RuntimeStore} from './runtime-store.mjs';
const port=Number(process.env.PORT||4174);
makeServer({store:new RuntimeStore(process.env.RCM_SCENARIO_FILE||'.runtime/scenario.json'),scenarioMode:true}).listen(port,'127.0.0.1',()=>console.log('Fictional multi-day replay: http://127.0.0.1:'+port));
