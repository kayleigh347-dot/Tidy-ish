const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../js/model.js');
const Shared=require('../js/sharing-model.js');
const TIME=require('../js/quest-time-core.js');
const TD=require('../js/task-data.js');
const t=s=>Date.parse(s);
const min=n=>n*60000;
const day='2026-12-01',start=t(day+'T14:00:00Z'),deadline=t('2026-12-02T03:00:00Z');
const act=(b,a,now,options)=>M.cleaningAction(b,a,now,options);
test('normal clock-out excludes paused time and preserves task records across reload',()=>{
 let b=M.board();const before=M.clone(b);act(b,'start',start);act(b,'pause',start+min(10));
 b=M.normalize(JSON.parse(JSON.stringify(b)));assert.equal(M.cleaningActive(b).state,'paused');
 act(b,'resume',start+min(30));b=M.normalize(JSON.parse(JSON.stringify(b)));
 assert.equal(M.cleaningElapsed(M.cleaningActive(b),start+min(40)),min(20));
 act(b,'finish',start+min(50));assert.equal(M.cleaningDailyMs(b,day),min(30));
 assert.equal(M.cleaningActive(b),null);assert.deepEqual(b.tasks,before.tasks);
 for(const key of ['wins','questTimings','taskDataArchives','dailyLogRecords'])assert.deepEqual(b.features[key],before.features[key]);
});
test('forgotten early clock clips at 18:30 and finalizes once; pause excluded',()=>{
 const b=M.board();act(b,'start',start);act(b,'pause',start+min(60));act(b,'resume',start+min(90));
 assert.equal(M.cleaningExpire(b,t(day+'T19:00:00Z')),false);
 assert.equal(M.cleaningExpire(b,deadline),true);assert.equal(M.cleaningDailyMs(b,day),min(240));
 const id=b.features.cleaningSessions[0].id;assert.equal(M.cleaningExpire(b,deadline+min(10)),false);
 assert.equal(b.features.cleaningSessions.length,1);assert.equal(b.features.cleaningSessions[0].id,id);
 assert.equal(M.cleaningDailyMs(M.normalize(JSON.parse(JSON.stringify(b))),day),min(240));
});
test('14:00 forgotten unpaused = 270 minutes; exactly 18:30 = zero',()=>{
 const b=M.board();act(b,'start',start);M.cleaningExpire(b,deadline);assert.equal(M.cleaningDailyMs(b,day),min(270));
 const c=M.board();act(c,'start',t(day+'T18:30:00Z'));M.cleaningExpire(c,deadline);assert.equal(M.cleaningDailyMs(c,day),0);
});
test('forgotten late start = 15 minutes, normal late clock-out = actual active time',()=>{
 const b=M.board();act(b,'start',t(day+'T19:00:00Z'));act(b,'pause',t(day+'T19:05:00Z'));
 M.cleaningExpire(b,deadline);assert.equal(M.cleaningDailyMs(b,day),min(15));
 const c=M.board();act(c,'start',t(day+'T19:00:00Z'));act(c,'finish',t(day+'T19:07:00Z'));assert.equal(M.cleaningDailyMs(c,day),min(7));
});
test('normal cross-midnight session apportions actual worked time by UK day',()=>{
 const b=M.board();act(b,'start',t(day+'T23:50:00Z'));act(b,'finish',t('2026-12-02T00:20:00Z'));
 assert.equal(M.cleaningDailyMs(b,day),min(10));assert.equal(M.cleaningDailyMs(b,'2026-12-02'),min(20));
});
test('summer 18:30 and 03:00 use UK local time',()=>{
 const b=M.board();act(b,'start',t('2026-07-01T13:00:00Z'));
 assert.equal(M.cleaningDeadline(M.cleaningActive(b)),t('2026-07-02T02:00:00Z'));
 M.cleaningExpire(b,t('2026-07-02T02:00:00Z'));assert.equal(M.cleaningDailyMs(b,'2026-07-01'),min(270));
});
test('independent task timer and cleaning clock do not change one another',()=>{
 const b=M.board();const task=M.task({title:'Clean bath',room:'bathroom'});b.tasks.push(task);task.startedAt=start;task.elapsed=1234;
 const before=M.clone(b.tasks);act(b,'start',start);act(b,'pause',start+min(3));act(b,'finish',start+min(4));
 assert.deepEqual(b.tasks,before);assert.deepEqual(b.features.wins,[]);assert.deepEqual(b.features.questTimings,[]);
});
test('20 entered minutes plus 40 clocked-in minutes stays 60 when a 15-minute task timer overlaps',()=>{
 const b=M.board(),task=M.task({title:'Clean bath',room:'bathroom'});b.tasks.push(task);
 const clockIn=start+min(20),taskEnd=clockIn+min(25),clockOut=clockIn+min(40),owner=TIME.ownerOf(b);
 act(b,'start',clockIn,{alreadySpentMs:min(20)});
 assert.equal(M.cleaningElapsed(M.cleaningActive(b),clockIn),min(20));
 b.features.questTimings.push({id:'task-attempt',taskId:task.id,taskTitle:task.title,owner,kind:'valid',durationMs:min(15),at:new Date(taskEnd).toISOString(),room:task.room,completionWinIds:[]});
 act(b,'finish',clockOut);
 assert.equal(M.cleaningDailyMs(b,day),min(60));
 assert.equal(TIME.average(b.features.questTimings,task.id,owner),15);
 const credits=TD.selectTimeCredits(b,{owner});assert.equal(credits.length,1);assert.equal(credits[0].durationMs,min(15));
});
test('manual cleaning time cannot begin before the current 03:00 cleaning day and rejection preserves data',()=>{
 const b=M.board(),before=M.clone(b);
 assert.throws(()=>act(b,'start',start,{alreadySpentMs:min(12*60)}),/current cleaning day/);
 assert.deepEqual(b,before);
});
test('cleaning data is not projected or retained in household snapshot; accept preserves it',()=>{
 const b=M.board();const raw={tasks:[],side:[],rooms:[],wins:[],settings:[],homeless:[],sideTabs:[]};
 const native=Shared.snapshot(b);const before=Shared.project(b,raw,'owner');act(b,'start',start);act(b,'finish',start+min(10));act(b,'start',start+min(11));
 assert.deepEqual(Shared.project(b,raw,'owner'),before);assert.equal('cleaningSessions' in Shared.snapshot(b).features,false);
 const state={native,base:before,hidden:[],house:'test-house',account:'owner'};
 const accepted=Shared.accept(b,before,state);assert.deepEqual(accepted.features.cleaningSessions,b.features.cleaningSessions);
});
test('old saves gain empty collection; malformed collection and multiple active sessions reject',()=>{
 const b=M.board();delete b.features.cleaningSessions;assert.deepEqual(M.normalize(b).features.cleaningSessions,[]);
 b.features.cleaningSessions={};assert.throws(()=>M.normalize(b),/Invalid saved cleaning clock/);
 const c=M.board();act(c,'start',start);assert.throws(()=>act(c,'start',start+1),/already open/);
 const copy=M.clone(c.features.cleaningSessions[0]);copy.id+='-duplicate';c.features.cleaningSessions.push(copy);assert.throws(()=>M.normalize(c),/Invalid saved cleaning clock/);
});
