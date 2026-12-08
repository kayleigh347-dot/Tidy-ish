'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../js/model.js'),OCC=require('../js/occasional.js'),C=require('../js/owner-calendar.js'),TD=require('../js/task-data.js'),TIME=require('../js/quest-time-core.js');
test('only genuine occasional and seasonal tasks have calendar dates, independent of old opt-in flags',()=>{
 const b=M.board(),add=(id,v)=>M.add(b,M.task({id,title:id,room:'kitchen',nextDue:'2026-12-12',repeatMonths:3,...v}));
 add('ordinary',{calendarEnabled:true,repeatDays:7});
 add('occasional',{occasionKind:'occasional',calendarEnabled:false});
 add('maintenance',{occasionKind:'occasional',section:'Seasonal',taskType:'maintenance',seasonMonth:12,calendarEnabled:false});
 add('event',{section:'Seasonal',calendarEnabled:false,repeatMonths:0});
 add('paused',{occasionKind:'occasional',paused:true});
 add('archived',{occasionKind:'occasional',archived:true});
 add('undated',{occasionKind:'occasional',nextDue:''});
 const regular=require('../js/base-schedule-95.js').find(r=>r.section==='Room tasks');add('legacy',{occasionKind:'occasional',occasionSourceId:regular.id,calendarEnabled:true});
 const before=JSON.stringify(b),rows=C.preview(b,'2026-12-01',31).days.flatMap(d=>d.items);
 assert.deepEqual(rows.map(r=>r.taskId).sort(),['event','maintenance','occasional','paused']);
 assert.equal(rows.find(r=>r.taskId==='paused').paused,true);
 assert.equal(OCC.isSeasonal(b.tasks.find(t=>t.id==='maintenance')),false);
 assert.equal(OCC.isSeasonal(b.tasks.find(t=>t.id==='event')),true);
 assert.equal(JSON.stringify(b),before);
});
test('selected seasonal workflow task uses saved occurrence offset, without duplicate calendar date or maintenance reclassification',()=>{
 const b=M.board();for(const t of [M.task({id:'event',title:'Holiday prep',section:'Seasonal',nextDue:'2026-12-15',repeatMonths:0}),M.task({id:'maintenance',title:'Winter filter',occasionKind:'occasional',taskType:'maintenance',seasonMonth:12,nextDue:'2026-12-18',repeatMonths:12}),M.task({id:'ordinary',title:'Ordinary task',nextDue:'2026-12-15',calendarEnabled:true})])M.add(b,t);
 b.features.occasionOccurrences=[{id:'occ',eventDate:'2026-12-25',preparationStartDate:'2026-12-01',endDate:'2026-12-31'}];
 b.features.occasionPlans={templates:[],occurrences:[{id:'occ',plan:{closed:false,settings:{tasksEnabled:true},items:[{taskId:'event',selected:true,offset:-10},{taskId:'event',selected:true,offset:-10},{taskId:'maintenance',selected:true,offset:-10},{taskId:'ordinary',selected:true,offset:-10}]}}]};
 const before=JSON.stringify(b),rows=C.preview(b,'2026-12-01',31).days.flatMap(d=>d.items);
 assert.deepEqual(rows.map(r=>[r.taskId,r.date,r.seasonalPlan]),[['event','2026-12-15',true],['maintenance','2026-12-18',false]]);
 assert.equal(JSON.stringify(b),before);
});
test('unclocked gaps split evenly; first group stays unknown, corrected original timestamps preserved',()=>{
 const b=M.board();b.features.displayName='Example';
 const day='2026-12-08';
 for(const [id,time] of [['first','10:00:00'],['second','10:10:00'],['third','10:10:30']])b.features.wins.push({id,taskId:id,title:id,room:'kitchen',at:day+'T'+time+'Z',person:'Example',points:1,minutes:0});
 const rows=TD.dailyTime(b,{day,owner:TIME.ownerOf(b)}).rows;
 assert.equal(rows.find(r=>r.winId==='first').durationMs,null);
 for(const id of ['second','third']){const r=rows.find(r=>r.winId===id);assert.equal(r.durationMs,315000);assert.equal(r.kind,'Estimated between check-offs');}
});
