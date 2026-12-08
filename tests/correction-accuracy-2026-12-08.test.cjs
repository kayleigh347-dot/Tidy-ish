'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../js/model.js'),TD=require('../js/task-data.js'),A=require('../js/activity-calendar-data.js'),T=require('../js/quest-time-core.js');
const original='2026-12-06',dest='2026-12-07',ms=(day,time)=>Date.parse(day+'T'+time+'Z');
function fixture(){
 const b=M.board();b.features.displayName='Example';
 const add=(id,time,extra={})=>b.features.wins.push({id,taskId:id,rootId:id,title:id,person:'Example',room:'kitchen',points:1,minutes:0,measured:false,at:original+'T'+time+'Z',...extra});
 const session=(day)=>b.features.cleaningSessions.push({id:day,state:'finished',startedAt:ms(day,'11:00:00'),finishedAt:ms(day,'13:00:00'),finishKind:'normal',intervals:[{start:ms(day,'11:00:00'),end:ms(day,'13:00:00')}]});
 session(original);session(dest);return {b,add,owner:T.ownerOf(b)};
}
async function move(b,ids,day){
 const C=await import('../addons/tidyish-daily-log/core.mjs'),p=TD.completionDateSelection(b,ids,C);
 TD.bulkCompletionDate(b,ids,day,p.signature,C);
 return C.projectCompletionDates(b,{schemaVersion:1,records:b.features.dailyLogRecords,rewashes:b.features.dailyLogRewashes});
}
test('moving a completion never invents noon clock credit on destination day, and original check-off remains a boundary',async()=>{
 const {b,add,owner}=fixture();add('move','11:20:00');add('remain','11:40:00');add('dest','12:20:00',{at:dest+'T12:20:00Z'});
 const before=TD.dailyTime(b,{day:original,owner}),expected=before.rows.find(r=>r.winId==='remain').durationMs;
 const view=await move(b,['move'],dest),source=TD.dailyTime(view,{day:original,owner}),target=TD.dailyTime(view,{day:dest,owner});
 assert.equal(target.rows.find(r=>r.winId==='move').durationMs,null);
 assert.equal(source.rows.find(r=>r.winId==='remain').durationMs,expected);
 assert.equal(target.rows.find(r=>r.winId==='dest').durationMs,80*60000);
 assert.equal(b.features.wins.find(w=>w.id==='move').at,original+'T11:20:00Z');
});
test('moving one of a close group preserves the other original estimated share',async()=>{
 const {b,add,owner}=fixture();add('move','11:20:00');add('remain','11:20:30');add('later','11:30:30');
 const before=TD.dailyTime(b,{day:original,owner}),view=await move(b,['move'],dest),after=TD.dailyTime(view,{day:original,owner});
 for(const id of ['remain','later'])assert.equal(after.rows.find(r=>r.winId===id).durationMs,before.rows.find(r=>r.winId===id).durationMs);
});
test('moved measured legacy completion uses original time for clock gap exclusion',async()=>{
 const {b,add,owner}=fixture();add('measure','11:30:00',{measured:true,minutes:10});add('nearby','11:29:00');add('dest','12:10:00',{at:dest+'T12:10:00Z'});
 const view=await move(b,['measure'],dest);
 assert.equal(TD.dailyTime(view,{day:original,owner}).rows.find(r=>r.winId==='nearby').durationMs,20*60000);
 assert.equal(TD.dailyTime(view,{day:dest,owner}).rows.find(r=>r.winId==='dest').durationMs,70*60000);
});
test('corrected name and date agree in Task Data history and Activity Calendar with unchanged points and originals',async()=>{
 const {b,add}=fixture();add('move','11:20:00',{points:3});add('remain','11:40:00');
 const p=TD.completionTitleSnapshot(b,'move');TD.editCompletionTitle(b,'move','Clean the bath',p.signature);
 const view=await move(b,['move'],dest),a=A.analyze(view,{today:dest}),one=TD.summarizeDay(view,{day:dest}),two=TD.summarizeDay(view,{day:original});
 assert.equal(A.dayInfo(a,dest).points,one.points);assert.equal(A.dayInfo(a,original).points,two.points);
 assert.equal(A.dayInfo(a,dest).wins[0].title,'Clean the bath');assert.equal(one.wins[0].title,'Clean the bath');
 assert.equal(A.monthInfo(a,'2026-12').points,4);
 assert.equal(b.features.wins.reduce((n,w)=>n+w.points,0),4);
});
