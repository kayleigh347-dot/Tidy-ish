'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),C=require('../js/owner-calendar'),O=require('../js/occasional'),SW=require('../js/seasonal-workflow'),S=require('../js/sharing-model'),A=require('../js/activity-calendar-data'),TD=require('../js/task-data');
const source='2026-12-18',target='2026-12-21',today='2026-12-11';
const choose=(b,day=source)=>C.moveChoices(b,day).filter(r=>!r.reason);
function fixture(){
 const b=M.board();for(const [id,attrs] of [['a',{repeatMonths:3,calendarSchedule:{firstDue:source,unit:'months',every:3}}],['b',{repeatMonths:6}],['ordinary',{occasionKind:'',calendarEnabled:true}],['active',{doing:true}],['c',{calendarExcluded:true}]]){
  M.add(b,M.task({id,title:id,room:'bathroom',occasionKind:'occasional',nextDue:source,...attrs}));
 }
 b.features.wins.push({id:'historic',taskId:'a',rootId:'a',title:'a',room:'bathroom',at:'2026-09-18T12:00:00Z',points:1});
 return b;
}
test('move multiple planned maintenance tasks, preserving intervals, records and unselected tasks',()=>{
 const b=fixture(),before=M.clone(b),rows=choose(b);
 a.deepEqual(rows.map(r=>r.id).sort(),['a','b']);a.equal(C.movePlanned(b,source,target,rows,today),2);
 for(const id of ['a','b'])a.equal(O.reminderDate(b.tasks.find(t=>t.id===id)),target);
 a.equal(b.tasks.find(t=>t.id==='a').calendarSchedule.every,3);a.equal(b.tasks.find(t=>t.id==='b').repeatMonths,6);
 a.deepEqual(b.features.wins,before.features.wins);a.deepEqual(b.tasks.filter(t=>!['a','b'].includes(t.id)),before.tasks.filter(t=>!['a','b'].includes(t.id)));
 a.deepEqual(C.preview(b,target,1).days[0].items.map(r=>r.taskId).sort(),['a','b']);
 const raw=S.project(before,{},'synthetic'),local=S.project(b,raw,'synthetic'),back=S.importRaw(S.merge(raw,local,raw).payload);
 a.equal(O.reminderDate(back.tasks.find(t=>t.id==='a')),target);a.equal(O.reminderDate(back.tasks.find(t=>t.id==='b')),target);a.deepEqual(S.project(b,raw,'synthetic').wins,raw.wins);
});
test('stale/invalid/blocked selections are atomic, no fabricated calendar jobs',()=>{
 const b=fixture(),rows=choose(b),before=JSON.stringify(b);
 for(const day of ['2026-12-10',source,'2026-02-30'])a.throws(()=>C.movePlanned(b,source,day,rows,today),/different date/);
 a.throws(()=>C.movePlanned(b,source,target,[...rows,{id:'ordinary',signature:''}],today),/changed/);
 a.equal(JSON.stringify(b),before);
 b.tasks.find(t=>t.id==='b').notes='New edit';const updated=JSON.stringify(b);a.throws(()=>C.movePlanned(b,source,target,rows,today),/changed/);a.equal(JSON.stringify(b),updated);
 b.tasks.find(t=>t.id==='b').skippedDates=[target];const skipped=JSON.stringify(b);a.throws(()=>C.movePlanned(b,source,target,choose(b),today),/skipped/);a.equal(JSON.stringify(b),skipped);
});
test('one occasion moves without editing annual template or independent reminder, outside window blocked atomically',()=>{
 const draft={...SW.preset('christmas','2026-12-25'),preset:'christmas',recurrence:'annual',dateRule:'fixed',leapPolicy:'reject',annualEnabled:true,tasksEnabled:true,decorationsEnabled:true,celebrated:false,items:[{title:'A prep',startDate:source,reminderDate:source,selected:true,repeat:true,role:'normal',children:[]},{title:'B prep',startDate:source,reminderDate:'2026-12-16',selected:true,repeat:true,role:'normal',children:[]}]};
 const b=SW.create(M.board(),draft),rows=choose(b),before=M.clone(b);
 a.equal(rows.length,2);a.ok(rows.every(r=>r.seasonal));
 a.throws(()=>C.movePlanned(b,source,'2026-09-01',rows,'2026-08-01'),/occasion window/);a.deepEqual(b,before);
 a.equal(C.movePlanned(b,source,target,rows,today),2);
 const plan=b.features.occasionPlans.occurrences[0].plan;
 a.equal(plan.override,true);a.equal(plan.items[0].offset,-4);a.equal(plan.items[0].reminderOffset,-4);a.equal(plan.items[1].reminderOffset,-9);
 a.deepEqual(b.features.occasionPlans.templates,before.features.occasionPlans.templates);a.deepEqual(b.tasks,before.tasks);a.deepEqual(b.features.wins,before.features.wins);
 a.equal(C.preview(M.normalize(b),target,1).days[0].items.length,2);
 const active=M.clone(before),r=active.features.occasionPlans.occurrences[0].plan.items[0];active.features.occasionPlans.occurrences[0].plan.activated.push({definitionId:r.definitionId,taskId:r.taskId,wasDoing:false});a.match(C.moveChoices(active,source).find(x=>x.id===r.taskId).reason,/already started/);
});
test('group only exact recorded child/root identities, keep old titles and never infer parent completion',()=>{
 const b=M.board(),day='2026-12-10',at=day+'T12:00:00Z';
 M.add(b,M.task({id:'parent',title:'Deep clean',room:'bathroom',children:[M.child({id:'group',title:'Shower',parentId:'parent'}),M.child({id:'leaf',title:'Scrub tile',parentId:'group'})]}));
 M.add(b,M.task({id:'other',title:'Deep clean',room:'kitchen'}));
 b.features.wins=[{id:'w1',taskId:'leaf',rootId:'parent',title:'Old scrub tile',room:'bathroom',at,points:1},{id:'w2',taskId:'leaf',rootId:'parent',title:'Scrub tile again',room:'bathroom',at,points:1},{id:'w3',taskId:'other',rootId:'other',title:'Deep clean',room:'kitchen',at,points:1},{id:'w4',taskId:'missing-child',rootId:'missing',title:'Old child',room:'bathroom',at,points:1}];
 const before=JSON.stringify(b),d=A.dayInfo(A.analyze(b,{today}),day),groups=A.completionGroups(b,d.wins),g=groups.find(x=>x.title==='Deep clean'&&x.room==='bathroom');
 a.equal(groups.length,3);a.equal(g.rows.length,2);a.ok(g.rows.every(w=>w.subtask));a.deepEqual(g.rows[0].path,['Shower']);a.equal(g.rows[0].title,'Old scrub tile');a.equal(groups.find(g=>g.title==='Original parent unavailable').rows.length,1);
 a.equal(groups.flatMap(g=>g.rows).length,d.count);a.equal(groups.reduce((n,g)=>n+g.points,0),d.points);a.equal(JSON.stringify(b),before);
});
test('merged root identity groups historic aliases, no duplicate records or date changes',()=>{
 const b=M.board(),day='2026-12-10',at=day+'T12:00:00Z';
 M.add(b,M.task({id:'keep',title:'Clean bath',room:'bathroom',mergedTaskIds:['old']}));
 M.add(b,M.task({id:'old',title:'Clean the bath',room:'bathroom',archived:true,mergedInto:'keep'}));
 b.features.wins=[{id:'w1',taskId:'old',rootId:'old',title:'Clean the bath',room:'bathroom',at,points:1},{id:'w2',taskId:'keep',rootId:'keep',title:'Clean bath',room:'bathroom',at,points:1}];
 const d=A.dayInfo(A.analyze(b,{today}),day),g=A.completionGroups(b,[...d.wins,...d.wins])[0];a.equal(g.title,'Clean bath');a.equal(g.rows.length,2);a.ok(g.rows.every(w=>!w.subtask));a.equal(g.points,2);
});
test('completion date bulk correction retains recorded IDs, parent links and timings',async()=>{
 const core=await import('../addons/tidyish-daily-log/core.mjs'),b=M.board(),day='2026-12-10',dest='2026-12-09';
 M.add(b,M.task({id:'parent',title:'Parent',room:'bathroom',children:[M.child({id:'leaf1',title:'One'}),M.child({id:'leaf2',title:'Two'})]}));M.finish(b,'parent',true);
 b.features.wins.forEach(w=>w.at=day+'T12:00:00Z');const ids=b.features.wins.map(w=>w.id),wins=M.clone(b.features.wins),times=M.clone(b.features.questTimings);
 const p=TD.completionDateSelection(b,ids,core);a.equal(TD.bulkCompletionDate(b,ids,dest,p.signature,core),2);
 const history=core.projectCompletionDates(b,{schemaVersion:1,records:b.features.dailyLogRecords,rewashes:b.features.dailyLogRewashes});
 a.equal(A.dayInfo(A.analyze(history,{today}),day).count,0);const g=A.completionGroups(history,A.dayInfo(A.analyze(history,{today}),dest).wins);a.equal(g.length,1);a.equal(g[0].rows.length,2);a.deepEqual(b.features.wins,wins);a.deepEqual(b.features.questTimings,times);
});
