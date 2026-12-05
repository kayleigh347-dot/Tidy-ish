const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../js/model.js');
const Time=require('../js/quest-time-core.js');
const Data=require('../js/task-data.js');
const Share=require('../js/sharing-model.js');
const fs=require('node:fs');
const date=n=>`2025-01-${String(n).padStart(2,'0')}T10:00:00Z`;
function taskBoard(){const b=M.board(),t=M.task({id:'quest-a',title:'Wipe surfaces',room:'kitchen'});M.add(b,t);return {b,t};}

test('Focus timer records retain the task title and old records resolve names by ID',()=>{
 const {b,t}=taskBoard();t.children.push({id:'child-a',title:'Clean sink'});
 assert.equal(Data.attemptTitle(b,{taskId:t.id}),'Wipe surfaces');
 assert.equal(Data.attemptTitle(b,{taskId:'child-a'}),'Clean sink');
 t.title='Renamed later';assert.equal(Data.attemptTitle(b,{taskId:t.id,taskTitle:'Wipe surfaces'}),'Wipe surfaces');
 b.features.wins.push({id:'win-old',taskId:'deleted-task',title:'Archived task name'});
 assert.equal(Data.attemptTitle(b,{taskId:'deleted-task',completionWinIds:['win-old']}),'Archived task name');
 assert.equal(Data.attemptTitle(b,{taskId:'unknown'}),'Unknown task');
 const app=fs.readFileSync(require('node:path').join(__dirname,'../js/app.js'),'utf8');
 assert.match(app,/taskTitle:target\.title/);assert.match(app,/function taskDataOrphanAttempts\(historyBoard,owner\)/);assert.match(app,/TD\.attemptTitle\(historyBoard,row\)/);assert.match(app,/TD\.sameOwner\(row\.owner,owner\)/);
});

test('Task Data reports unknown instead of fabricated zero values',()=>{
 const {b,t}=taskBoard(),d=Data.perQuest(b,t.id,Time.ownerOf(b));
 assert.equal(d.count,0);assert.equal(d.lastDone,null);assert.equal(d.fastestMs,null);assert.equal(d.slowestMs,null);assert.equal(d.averageMs,null);assert.equal(d.validCount,0);assert.deepEqual(b.features.wins,[]);
});

test('per-Quest history keeps personal timing separate and retains note/exclusion records',()=>{
 const {b,t}=taskBoard(),owner=Time.ownerOf(b);
 b.features.wins.push({id:'win-a',taskId:t.id,rootId:t.id,title:t.title,room:t.room,at:date(10),person:'Kayleigh',points:1});
 b.features.questTimings.push(
  {id:'valid-fast',taskId:t.id,owner,kind:'valid',durationMs:60000,at:date(1)},
  {id:'valid-excluded',taskId:t.id,owner,kind:'valid',durationMs:180000,excludedFromLearning:true,at:date(2),note:'Interrupted'},
  {id:'distracted',taskId:t.id,owner,kind:'distracted',durationMs:240000,note:'Doorbell',at:date(3)},
  {id:'other-member',taskId:t.id,owner:'another-member',kind:'valid',durationMs:300000,at:date(4)});
 b.features.taskDataArchives.push({id:'excluded-archive',kind:'attempt',taskId:t.id,owner,period:'2025-01',attemptKind:'valid',excludedFromLearning:true,count:4,validCount:0});
 const before=JSON.stringify(b),d=Data.perQuest(b,t.id,owner);
 assert.equal(d.count,1);assert.equal(d.lastDone,date(10));assert.equal(d.fastestMs,60000);assert.equal(d.slowestMs,60000);assert.equal(d.averageMs,60000);assert.equal(d.validCount,1);
 assert.ok(d.visibleAttempts.some(r=>r.id==='valid-excluded'));assert.ok(d.visibleAttempts.some(r=>r.id==='distracted'&&r.note==='Doorbell'));
 assert.equal(JSON.stringify(b),before);
});

test('confirmed archive plan is read-only and preserves completion totals and the estimate basis',()=>{
 const {b,t}=taskBoard(),owner=Time.ownerOf(b);
 for(let i=1;i<=15;i++)b.features.wins.push({id:`win-${i}`,taskId:t.id,rootId:t.id,title:t.title,room:t.room,at:date(i),person:'Kayleigh',points:1});
 for(let i=1;i<=10;i++)b.features.questTimings.push({id:`valid-${i}`,taskId:t.id,owner,kind:'valid',durationMs:i*60000,at:date(i)});
 b.features.questTimings.push({id:'note',taskId:t.id,owner,kind:'distracted',durationMs:90000,note:'Keep note',at:date(2)});
 b.features.questTimings.push({id:'no-time',taskId:t.id,owner,kind:'no-time',durationMs:0,at:date(2)});
 const before=JSON.stringify(b),beforeData=Data.perQuest(b,t.id,owner),beforeAverage=Time.average(b.features.questTimings,t.id,owner),plan=Data.planArchive(b,t.id,'2026-01-01');
 assert.equal(JSON.stringify(b),before);assert.equal(plan.removedWins.length,14);assert.equal(plan.removedAttempts.length,2);
 const result=Data.applyArchive(b,plan),after=Data.perQuest(b,t.id,owner);
 assert.deepEqual(result,{winsRemoved:14,attemptsRemoved:2,pointsPreserved:14});
 assert.equal(after.count,beforeData.count);assert.equal(after.points,beforeData.points);assert.equal(after.lastDone,beforeData.lastDone);
 assert.equal(after.fastestMs,beforeData.fastestMs);assert.equal(after.slowestMs,beforeData.slowestMs);assert.equal(after.averageMs,beforeData.averageMs);assert.equal(Time.average(b.features.questTimings,t.id,owner),beforeAverage);
 assert.equal(after.validCount,10);assert.equal(after.attemptCount,12);assert.equal(b.features.wins.length,1);
 assert.ok(b.features.questTimings.some(r=>r.id==='note'));assert.ok(b.features.questTimings.some(r=>r.id==='valid-1'));
 assert.equal(after.olderWinPeriods.reduce((n,r)=>n+r.count,0),14);assert.equal(after.olderAttemptPeriods.reduce((n,r)=>n+r.count,0),2);
 assert.ok(after.visibleAttempts.some(r=>r.id==='note'));assert.equal(Data.summarize(b,{period:'all',now:new Date('2026-11-01T12:00:00Z')}).count,15);
 assert.equal(Data.summarize(b,{period:'all',now:new Date('2026-11-01T12:00:00Z')}).points,15);
 const normalized=M.normalize(b);assert.equal(normalized.features.taskDataArchives.length,b.features.taskDataArchives.length);
});

test('timed completion Undo removes its linked attempt and estimate exactly once',()=>{
 const {b,t}=taskBoard(),owner=Time.ownerOf(b);M.finish(b,t.id,true);
 const completionWinIds=t._completionIds.slice();b.features.questTimings.push({id:'timed-win',taskId:t.id,owner,kind:'valid',durationMs:120000,at:date(4),completionWinIds});
 assert.equal(Data.perQuest(b,t.id,owner).count,1);assert.equal(Time.average(b.features.questTimings,t.id,owner),2);
 M.finish(b,t.id,false);
 assert.equal(Data.perQuest(b,t.id,owner).count,0);assert.equal(Time.average(b.features.questTimings,t.id,owner),null);assert.equal(b.features.questTimings.length,0);
});

test('Task Data Undo removes one latest completion but keeps its saved timer unlinked',()=>{
 const {b,t}=taskBoard(),owner=Time.ownerOf(b);M.finish(b,t.id,true);
 const win=b.features.wins[0];b.features.questTimings.push({id:'kept-time',taskId:t.id,owner,kind:'valid',durationMs:180000,at:date(7),completionWinIds:[win.id]});
 const result=M.undoCompletion(b,win.id,owner);
 assert.deepEqual(result,{removed:true,taskUpdated:true});assert.equal(t.done,false);assert.equal(b.features.wins.length,0);
 assert.deepEqual(b.features.questTimings[0].completionWinIds,[]);
 assert.equal(Data.selectTimeCredits(b,{owner}).some(row=>row.id==='timing:kept-time'),true);
});

test('local Task Data keeps the current member’s standalone completion time credit',()=>{
 const b=M.board();b.features.displayName='Kayleigh';const owner=Time.ownerOf(b);
 b.features.wins.push({id:'mine',taskId:'old-task',at:date(8),person:'Kayleigh',minutes:12,measured:true},{id:'other',taskId:'old-task',at:date(9),person:'Bea',minutes:20,measured:true});
 assert.deepEqual(Data.selectTimeCredits(b,{owner}).map(row=>row.id),['completion:mine']);
});

test('household sharing omits new private Task Time rows while preserving shared Task Data archives',()=>{
 const {b,t}=taskBoard();b.features.taskDataArchives.push({id:'archive-1',kind:'completion',taskId:t.id,rootId:t.id,title:t.title,room:t.room,period:'2025-01',count:4,points:4,minutes:0});b.features.questTimings.push({id:'timer-title',taskId:t.id,taskTitle:t.title,owner:Time.ownerOf(b),kind:'valid',durationMs:60000,at:date(5)});
 const blank={tasks:[],side:[],rooms:[],wins:[],settings:[],homeless:[],sideTabs:[]};
 const shared=Share.project(b,blank,'household'),back=Share.importRaw(shared);
 assert.deepEqual(back.features.taskDataArchives,b.features.taskDataArchives);
 assert.deepEqual(back.features.questTimings,[]);
 assert.deepEqual(M.merge(M.board(),b).features.taskDataArchives,b.features.taskDataArchives);
 assert.deepEqual(M.normalize(b).features.questTimings,b.features.questTimings);
});

test('slowest valid attempt stays visible and survives old-detail archiving',()=>{
 const {b,t}=taskBoard(),owner=Time.ownerOf(b);
 for(let i=1;i<=15;i++)b.features.questTimings.push({id:`attempt-${i}`,taskId:t.id,owner,kind:'valid',durationMs:i===1?900000:i===2?60000:120000+i,at:date(i)});
 const before=Data.perQuest(b,t.id,owner);assert.equal(before.slowestMs,900000);assert.ok(before.visibleAttempts.some(r=>r.id==='attempt-1'));
 const plan=Data.planArchive(b,t.id,'2026-01-01');assert.ok(plan.removedAttempts.some(r=>r.id==='attempt-1')===false);
 Data.applyArchive(b,plan);const after=Data.perQuest(b,t.id,owner);assert.equal(after.slowestMs,900000);assert.ok(after.visibleAttempts.some(r=>r.id==='attempt-1'));
});

test('Day view counts individual records by UK calendar date and keeps archive totals out',()=>{
 const {b,t}=taskBoard();
 b.features.wins.push(
  {id:'a',taskId:t.id,room:'kitchen',at:'2026-10-24T23:30:00Z',points:1,minutes:4},
  {id:'b',taskId:t.id,room:'kitchen',at:'2026-10-25T00:30:00Z',points:2,minutes:5},
  {id:'c',taskId:t.id,room:'kitchen',at:'2026-10-25T01:30:00Z',points:1,minutes:6},
  {id:'other',taskId:t.id,room:'bathroom',at:'2026-10-25T13:00:00Z',points:1,minutes:3}
 );
 b.features.taskDataArchives.push({id:'summary',kind:'completion',period:'2026-10',count:15,points:15,minutes:50});
 const before=JSON.stringify(b),day=Data.summarizeDay(b,{day:'2026-10-25',roomId:'kitchen'});
 assert.deepEqual(day.wins.map(w=>w.id),['c','b','a']);
 assert.deepEqual([day.count,day.points,day.minutes],[3,4,null]);
 assert.equal(Data.summarizeDay(b,{day:'2026-10-25'}).count,4);
 assert.equal(JSON.stringify(b),before);
});

test('archive planning rejects impossible cutoff dates without mutating records',()=>{
 const {b,t}=taskBoard();
 b.features.wins.push({id:'archive-date-check',taskId:t.id,rootId:t.id,room:t.room,at:'2026-01-10T10:00:00Z',points:1});
 const original=JSON.stringify(b);
 for(const cutoff of ['2026-02-30','2026-04-31','2025-02-29','2026-13-01','2026-00-10']){
  assert.throws(()=>Data.planArchive(b,t.id,cutoff),/Choose a valid date/);
  assert.equal(JSON.stringify(b),original,'invalid cutoff must leave the board unchanged');
 }
 assert.doesNotThrow(()=>Data.planArchive(b,t.id,'2024-02-29'));
 assert.equal(JSON.stringify(b),original,'valid archive planning must also be read-only');
});

test('Day filtering rejects invalid dates without changing stored completions',()=>{
 const {b}=taskBoard(),before=JSON.stringify(b);
 assert.equal(Data.validDay('2026-02-30'),false);
 assert.throws(()=>Data.summarizeDay(b,{day:'2026-02-30'}),/valid Task Data date/);
 assert.equal(JSON.stringify(b),before);
});

test('completion selection uses the corrected UK day while timer credits keep their recorded day',()=>{
 const {b,t}=taskBoard(),owner='account-1|member:Kayleigh';
 b.tasks[0].children.push(M.child({id:'sink',title:'Clean sink'}),M.child({id:'bath',title:'Clean bath'}));
 b.features.wins.push(
  {id:'sink-win',taskId:'sink',rootId:t.id,title:'Clean sink',room:'kitchen',at:'2026-11-30T23:30:00Z',_dailyLogCorrectedDate:'2026-12-02',person:'Kayleigh',_actor:'account-1',minutes:10,measured:true,points:2},
  {id:'bath-win',taskId:'bath',rootId:t.id,title:'Clean bath',room:'kitchen',at:'2026-11-30T23:40:00Z',_dailyLogCorrectedDate:'2026-12-02',person:'Kayleigh',_actor:'account-1',points:1}
 );
 b.features.questTimings.push({id:'stable-timer',taskId:'sink',owner:'account-1|member:Old name',kind:'valid',durationMs:600000,at:'2026-12-01T00:30:00Z',completionWinIds:['sink-win']});
 const corrected=Data.selectCompletionRows(b,{fromDay:'2026-12-02',toDayExclusive:'2026-12-03',taskId:'sink'});
 assert.deepEqual(corrected.map(row=>row.id),['sink-win']);
 const originalTime=Data.selectTimeCredits(b,{fromDay:'2026-12-01',toDayExclusive:'2026-12-02',taskId:'sink',owner});
 assert.deepEqual(originalTime.map(row=>row.id),['timing:stable-timer']);
 assert.equal(Data.selectTimeCredits(b,{fromDay:'2026-12-02',toDayExclusive:'2026-12-03',taskId:'sink',owner}).length,0);
});

test('sharing omits new private timings and keeps legacy rows unchanged until owner migration is safe',()=>{
 const {b,t}=taskBoard();
 b.features.wins.push({id:'private-win',taskId:t.id,rootId:t.id,title:t.title,room:t.room,at:date(2),_actor:'member-a',person:'Alex',minutes:12,measured:true,points:1});
 b.features.questTimings.push(
  {id:'a-time',taskId:t.id,owner:'member-a|member:Alex',kind:'valid',durationMs:720000,at:date(1),note:'Private Alex note'},
  {id:'b-time',taskId:t.id,owner:'member-b|member:Bea',kind:'valid',durationMs:900000,at:date(2),note:'Private Bea note'},
  {id:'ownerless-time',taskId:t.id,kind:'valid',durationMs:300000,at:date(3),note:'Unattributed private note'});
 b.features.taskDataArchives.push(
  {id:'private-attempt-archive',kind:'attempt',taskId:t.id,owner:'member-a|member:Alex',period:'2025-01',count:2,minutes:30},
  {id:'ownerless-attempt-archive',kind:'attempt',taskId:t.id,period:'2025-01',count:1},
  {id:'shared-completion-archive',kind:'completion',taskId:t.id,period:'2025-01',count:4,points:4,minutes:30});
 const raw={tasks:[],side:[],rooms:[],wins:[],settings:[],homeless:[],sideTabs:[]};
 const projected=Share.project(b,raw,'member-a');
 assert.equal(projected.settings.some(row=>row.id==='tidy-timing:a-time'||row.id==='tidy-timing:b-time'),false);
 assert.equal(projected.settings.some(row=>row.id==='tidy-taskdata-archive:private-attempt-archive'),false);
 assert.equal(projected.settings.some(row=>row.id==='tidy-timing:ownerless-time'||row.id==='tidy-taskdata-archive:ownerless-attempt-archive'),false);
 assert.equal(projected.wins.find(row=>row.id==='private-win').measuredMinutes,12);
 assert.equal(projected.settings.find(row=>row.id==='tidy-taskdata-archive:shared-completion-archive').archive.minutes,30);
 const legacy={...raw,...projected,wins:projected.wins.map(row=>row.id==='private-win'?{...row,measuredMinutes:12,completedBy:'member-a'}:row),settings:[...projected.settings,
  {id:'tidy-timing:a-time',timing:b.features.questTimings[0]},
  {id:'tidy-timing:b-time',timing:b.features.questTimings[1]},
  {id:'tidy-taskdata-archive:private-attempt-archive',archive:b.features.taskDataArchives[0]},
  {id:'tidy-taskdata-archive:other-attempt-archive',archive:{...b.features.taskDataArchives[0],id:'other-attempt-archive',owner:'member-b|member:Bea'}},
  {id:'tidy-timing:ownerless-time',timing:b.features.questTimings[2]},
  {id:'tidy-taskdata-archive:ownerless-attempt-archive',archive:b.features.taskDataArchives[1]}]};
 const imported=Share.importRaw(legacy,'member-a');
 assert.deepEqual(imported.features.questTimings.map(row=>row.id),['a-time']);
 assert.deepEqual(imported.features.taskDataArchives.map(row=>row.id),['shared-completion-archive','private-attempt-archive']);
 assert.equal(imported.features.wins.find(row=>row.id==='private-win').minutes,12);
 imported.features.questTimings.push({id:'new-local-time',taskId:t.id,owner:'member-a|member:Alex',kind:'valid',durationMs:60000,at:date(3)});
 imported.features.questTimings.push({id:'old-foreign-local-time',taskId:t.id,owner:'member-b|member:Bea',kind:'valid',durationMs:60000,at:date(3)},{id:'old-ownerless-local-time',taskId:t.id,kind:'valid',durationMs:60000,at:date(3)});
 imported.features.taskDataArchives.push({id:'new-local-attempt-archive',kind:'attempt',taskId:t.id,owner:'member-a|member:Alex',period:'2025-02',count:1});
 imported.features.taskDataArchives.push({id:'old-foreign-local-archive',kind:'attempt',taskId:t.id,owner:'member-b|member:Bea',period:'2025-02',count:1});
 const state={account:'member-a',house:'house-a',base:legacy,native:Share.snapshot(imported),initial:false};
 const outgoing=Share.outgoing(imported,state);
 assert.deepEqual(outgoing.settings.filter(row=>row.id.startsWith('tidy-timing:')||row.id.startsWith('tidy-taskdata-archive:')),legacy.settings.filter(row=>row.id.startsWith('tidy-timing:')||row.id.startsWith('tidy-taskdata-archive:')));
 assert.equal(outgoing.wins.find(row=>row.id==='private-win').measuredMinutes,12);
 const accepted=Share.accept(imported,outgoing,state);
 assert.deepEqual(accepted.features.questTimings.map(row=>row.id),['a-time','new-local-time']);
 assert.equal(accepted.features.taskDataArchives.some(row=>row.id==='new-local-attempt-archive'),true);
 assert.equal(accepted.features.taskDataArchives.some(row=>row.id==='old-foreign-local-archive'),false);
 assert.equal(accepted.features.wins.find(row=>row.id==='private-win').minutes,12);
});

test('pending completion Undo cannot delete a legacy private timing setting',async()=>{
 const win={id:'undo-win',taskId:'task-x',rootTaskId:'task-x',text:'Test Task',at:date(2),points:1,completedBy:'member-a',completedByName:'Alex',kind:'task'};
 const timing={id:'legacy-time',taskId:'task-x',owner:'member-a|member:Alex',kind:'valid',durationMs:120000,at:date(1),completionWinIds:['undo-win']};
 const row={id:'tidy-timing:legacy-time',timing};
 const raw={tasks:[],side:[],rooms:[],wins:[win],settings:[row],homeless:[],sideTabs:[]};
 const imported=Share.importRaw(raw,'member-a');
 imported.features.browserSync={account:'member-a',house:'house-a',base:raw,native:Share.snapshot(imported),initial:false,choices:{},hidden:[],retired:[],pendingUndos:[{winIds:['undo-win'],taskIds:['task-x'],rows:[],settingIds:[row.id]}]};
 let saved;
 const result=await Share.synchronize(imported,async()=>({account:'member-a',house:'house-a',payload:raw}),async(_remote,payload)=>{saved=payload;return true;});
 assert.deepEqual(result.conflicts,[]);
 assert.deepEqual(saved.settings.find(item=>item.id===row.id),row);
});

test('event Undo removes one child completion and preserves its unlinked time credit and sibling history',()=>{
 const b=M.board(),parent=M.task({id:'parent',title:'Clean bathroom',room:'bathroom',children:[M.child({id:'sink',title:'Clean sink'}),M.child({id:'bath',title:'Clean bath'})]});
 M.add(b,parent);M.finish(b,parent.id,true);
 const sinkWin=b.features.wins.find(row=>row.taskId==='sink'),bathWin=b.features.wins.find(row=>row.taskId==='bath');
 b.features.questTimings.push({id:'sink-time',taskId:'sink',owner:'account-1|member:Kayleigh',kind:'valid',durationMs:300000,at:date(3),completionWinIds:[sinkWin.id]},{id:'foreign-time',taskId:'sink',owner:'account-2|member:Bea',kind:'valid',durationMs:600000,at:date(4),completionWinIds:[sinkWin.id]});
 const result=M.undoCompletion(b,sinkWin.id,'account-1|member:Kayleigh');
 assert.equal(result.removed,true);
 assert.deepEqual(b.features.wins.map(row=>row.id),[bathWin.id]);
 assert.equal(parent.done,false);assert.equal(parent.children.find(row=>row.id==='sink').done,false);assert.equal(parent.children.find(row=>row.id==='bath').done,true);
 assert.deepEqual(b.features.questTimings.find(row=>row.id==='sink-time').completionWinIds,[]);
 assert.deepEqual(b.features.questTimings.find(row=>row.id==='foreign-time').completionWinIds,[sinkWin.id]);
 assert.deepEqual(parent._completionIds,[bathWin.id]);
});
