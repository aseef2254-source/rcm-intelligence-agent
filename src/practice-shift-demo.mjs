import {createPracticePortal,runPracticeShift} from './practice-shift.mjs';
import {discoverAndScan} from './discovery.mjs';
import {stageInfo} from './scenario.mjs';
const portal=createPracticePortal();
for(let stage=0;stage<4;stage++){
 if(stage)portal.advance(stage);
 const date=stageInfo(stage).date,work=discoverAndScan(portal.snapshot(),date).state;
 const result=runPracticeShift({work,portal,stage});
 console.log('\nSynthetic workday',date);console.table(result.items.map(({taskId,priority,status,receiptId})=>({taskId,priority,status,receiptId:receiptId||'—'})));
 if(result.stopped)break;
}
console.log('\nVerified fictional portal markers:',portal.markers().length,'; no claims or payments changed.');
