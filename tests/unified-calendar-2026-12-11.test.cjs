'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model'),A=require('../js/activity-calendar-data'),TD=require('../js/task-data'),S=require('../js/sharing-model'),T=require('../js/quest-time-core'),H=require('../js/help-content');
const core=import('../addons/tidyish-daily-log/core.mjs');
const host=()=>{const w={TidyActivityData:A,location:{search:'?qa=1'},localStorage:{getItem:()=>null}};vm.runInNewContext(fs.readFileSync(require.resolve('../js/activity-calendar-host'),'utf8'),{window:w,URLSearchParams});return w.TidyActivityHost};
test('single calendar route and Help section; separate activity renderer removed',()=>{
 const app=fs.readFileSync(require.resolve('../js/app'),'utf8'),index=fs.readFileSync(require.resolve('../index.html'),'utf8');
 a.doesNotMatch(app,/calendar-view-activity|calendarView=|openActivityDate|tidyish-activity-calendar/);
 a.doesNotMatch(index,/js\/activity-calendar\.js\?/);
 a.match(app,/calendar-day-symbol/);a.match(app,/calendar-add-completions/);a.match(app,/organiserAppointments\(iso\)/);a.match(app,/calendar-day-history/);
 a.equal(H.topicFor({route:'calendar'}),'calendar-plan');
});
test('appointment can coexist with completed tasks or mark a future day; symbols earn no points',()=>{
 const b=M.board(),h=host(),today=A.today(),future=A.plus(today,1);
 M.add(b,M.task({id:'task',title:'A task',room:'kitchen'}));M.finish(b,'task',true);
 const before=JSON.stringify(b.features.wins);
 b.features.activityDiary=h.saveDay(b,today,{type:'appointment',description:'Dentist'});
 b.features.activityDiary=h.saveDay(b,future,{type:'appointment'});
 const d=A.dayInfo(h.analysis(b),today),n=A.dayInfo(h.analysis(b),future);
 a.equal(d.occasion.type,'appointment');a.equal(d.count,1);a.equal(d.points,1);a.equal(n.occasion.symbol,'▣');a.equal(n.points,0);a.equal(JSON.stringify(b.features.wins),before);
 a.throws(()=>h.saveDay(b,future,{type:'rest'}),/advance/);
});
test('batch retrospective completions are real one-off tasks with corrected day and no fabricated durations',async()=>{
 const C=await core,b=M.board(),day=A.plus(A.today(),-2);
 b.features.displayName='Me';
 const ids=TD.addCalendarCompletions(b,{day,roomId:'kitchen',titles:'Wipe counter\nWash mugs\n'},M,C);
 a.equal(ids.length,2);a.equal(b.tasks.length,2);a.ok(b.tasks.every(t=>t.done&&t.room==='kitchen'&&t.oneOff));
 a.ok(b.features.wins.every(w=>w.calendarAdded&&w.points===1&&!w.measured));a.equal(b.features.questTimings.length,0);
 const projected=C.projectCompletionDates(b,{schemaVersion:1,records:b.features.dailyLogRecords,rewashes:b.features.dailyLogRewashes});
 a.equal(A.dayInfo(A.analyze(projected),day).count,2);
 a.equal(A.dayInfo(A.analyze(projected),A.today()).count,0);
 const rows=TD.dailyTime(projected,{day,owner:T.ownerOf(b)}).rows;a.ok(rows.every(r=>r.durationMs===null));
 const raw=S.project(b,{},'owner'),again=S.importRaw(raw);a.ok(again.features.wins.every(w=>w.calendarAdded));
 a.equal(again.features.wins.length,2);a.equal(again.features.dailyLogRecords.length,2);
 const plan=TD.completionUndoPlan(b,ids[0]);a.ok(plan.allowed);TD.applyCompletionUndo(b,ids[0],plan.signature,{M,owner:T.ownerOf(b)});a.equal(b.features.wins.length,1);
});
test('same-day retrospective entry is excluded from inferred check-off anchors',async()=>{
 const C=await core,b=M.board(),day=A.today();b.features.displayName='Me';
 TD.addCalendarCompletions(b,{day,roomId:'kitchen',titles:'Extra A\nExtra B'},M,C);
 const rows=TD.dailyTime(b,{day,owner:T.ownerOf(b)}).rows;a.equal(rows.length,2);a.ok(rows.every(r=>r.durationMs===null));
 const before=JSON.stringify(b);a.throws(()=>TD.addCalendarCompletions(b,{day:A.plus(day,1),roomId:'kitchen',titles:'Future'},M,C));a.throws(()=>TD.addCalendarCompletions(b,{day,roomId:'missing',titles:'Invalid'},M,C));a.equal(JSON.stringify(b),before);
});
