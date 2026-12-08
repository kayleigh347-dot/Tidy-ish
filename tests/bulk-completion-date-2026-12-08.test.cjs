'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const M=require('../js/model.js'),TD=require('../js/task-data.js'),S=require('../js/sharing-model.js');
const core=()=>import('../addons/tidyish-daily-log/core.mjs');
function fixture(){
 const b=M.board();
 for(const [id,day,person] of [['a','2026-12-08','Me'],['b','2026-12-08','Another member'],['c','2026-12-07','Me']]){
  b.tasks.push(M.task({id:'task-'+id,title:'Task '+id,room:'kitchen',done:true,completedAt:day+'T13:00:00Z'}));
  b.features.wins.push({id:'win-'+id,taskId:'task-'+id,rootId:'task-'+id,title:'Task '+id,room:'kitchen',at:day+'T13:00:00Z',person,points:1,minutes:id==='a'?5:0,_actor:'actor-'+id});
 }
 b.features.questTimings.push({id:'attempt-a',taskId:'task-a',room:'kitchen',at:'2026-12-08T13:00:00Z',kind:'valid',owner:'local|member:Me',durationMs:300000,completionWinIds:['win-a']});
 return b;
}
const state=b=>({schemaVersion:1,records:b.features.dailyLogRecords,rewashes:b.features.dailyLogRewashes});
test('bulk correction moves only selected completion records and points by day; actual timers and immutable events unchanged',async()=>{
 const C=await core(),b=fixture(),before=M.clone(b),ids=['win-a','win-b'];
 const plan=TD.completionDateSelection(b,ids,C);
 assert.equal(TD.bulkCompletionDate(b,ids,'2026-12-07',plan.signature,C),2);
 assert.deepEqual(b.features.wins,before.features.wins);assert.deepEqual(b.tasks,before.tasks);assert.deepEqual(b.features.questTimings,before.features.questTimings);
 const view=C.projectCompletionDates(b,state(b));
 assert.equal(TD.summarizeDay(view,{day:'2026-12-08'}).count,0);
 assert.equal(TD.summarizeDay(view,{day:'2026-12-07'}).points,3);
 assert.equal(TD.dailyTime(view,{day:'2026-12-08',owner:'local|member:Me'}).totalMs,300000);
 assert.equal(TD.dailyTime(view,{day:'2026-12-07',owner:'local|member:Me'}).totalMs,0);
 assert.equal(b.features.dailyLogRecords.length,2);
});
test('no-op and duplicate selected IDs create no duplicate corrections',async()=>{
 const C=await core(),b=fixture(),ids=['win-a','win-a','win-b'];
 let p=TD.completionDateSelection(b,ids,C);assert.equal(TD.bulkCompletionDate(b,ids,'2026-12-08',p.signature,C),0);
 assert.equal(b.features.dailyLogRecords.length,0);
 assert.equal(TD.bulkCompletionDate(b,ids,'2026-12-07',p.signature,C),2);
 p=TD.completionDateSelection(b,ids,C);assert.equal(TD.bulkCompletionDate(b,ids,'2026-12-07',p.signature,C),0);
 assert.equal(b.features.dailyLogRecords.length,2);
});
test('invalid or missing selections, stale corrections and stale win edits make no partial change',async()=>{
 const C=await core(),b=fixture(),ids=['win-a','win-b'],p=TD.completionDateSelection(b,ids,C),before=JSON.stringify(b);
 assert.throws(()=>TD.bulkCompletionDate(b,ids,'2026-02-30',p.signature,C),/valid/);
 assert.throws(()=>TD.bulkCompletionDate(b,['win-a','missing'],'2026-12-07',p.signature,C),/unavailable/);
 assert.equal(JSON.stringify(b),before);
 b.features.wins[1].title='Edited after review';const changed=JSON.stringify(b);
 assert.throws(()=>TD.bulkCompletionDate(b,ids,'2026-12-07',p.signature,C),/changed/);assert.equal(JSON.stringify(b),changed);
 const fresh=TD.completionDateSelection(b,ids,C);
 b.features.dailyLogRecords=C.correctCompletionDate(state(b),b.features.wins[1],'2026-12-06').records;
 const corrected=JSON.stringify(b);
 assert.throws(()=>TD.bulkCompletionDate(b,ids,'2026-12-07',fresh.signature,C),/changed/);assert.equal(JSON.stringify(b),corrected);
});
test('independent shared corrections retain all original awards and round-trip the corrected date',async()=>{
 const C=await core(),b=fixture(),ids=['win-a','win-b'],p=TD.completionDateSelection(b,ids,C);TD.bulkCompletionDate(b,ids,'2026-12-07',p.signature,C);
 const restored=S.importRaw(S.project(b,{},'synthetic')),view=C.projectCompletionDates(restored,state(restored));
 assert.equal(TD.summarizeDay(view,{day:'2026-12-07'}).points,3);
 assert.equal(restored.features.dailyLogRecords.length,2);
 assert.equal(restored.features.wins.length,3);
});
test('Daily and History use the same reviewed bulk action',()=>{
 const s=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
 assert.equal((s.match(/button\('Change multiple dates','data-bulk-date'/g)||[]).length,2);
 assert.match(s,/TD\.bulkCompletionDate\(b,selected,date,plan\.signature,core\)/);
 assert.match(s,/history\.slice\(0,dataVisible\)\.map\(w=>w\.id\)/);
});
