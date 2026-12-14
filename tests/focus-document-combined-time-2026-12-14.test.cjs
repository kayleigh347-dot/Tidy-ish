'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),TD=require('../js/task-data'),Time=require('../js/quest-time-core'),S=require('../js/sharing-model');
const day='2026-12-12',at=day+'T12:00:00Z',MIN=60000;
function fixture(){
 const b=M.board();b.features.displayName='QA';
 for(const id of ['a','b','c']){
  M.add(b,M.task({id,title:id,room:'kitchen',oneOff:true,createdAt:'2026-12-01T12:00:00Z'}));
  b.features.wins.push({id:'w-'+id,taskId:id,rootId:id,title:id,room:'kitchen',person:'QA',at,minutes:10,points:1,measured:false});
 }
 return b;
}
const view=b=>TD.dailyTime(b,{day,owner:Time.ownerOf(b)});
test('combined time counts once with original records untouched; reset restores original totals',async()=>{
 const core=await import('../addons/tidyish-daily-log/core.mjs'),b=fixture(),before=M.clone(b),ids=['w-b','w-a'];
 const initial=view(b);a.equal(initial.totalMs,30*MIN);
 const plan=TD.dailyGroupPlan(b,ids,day,core);TD.assignDailyGroup(b,ids,day,15*MIN,plan.signature,core);
 const data=view(b),group=data.rows.find(r=>r.id==='group:w-a');
 a.equal(data.totalMs,25*MIN);a.equal(group.durationMs,15*MIN);a.deepEqual(group.groupMembers.map(x=>x.id),['w-a','w-b']);a.equal(data.unknown,0);
 a.equal(data.rows.filter(r=>r.kind==='Included in combined time').length,2);
 a.deepEqual(b.tasks,before.tasks);a.deepEqual(b.features.questTimings,before.features.questTimings);
 const {dailyCombinedTime,...original}=b.features.wins[0];a.deepEqual(original,before.features.wins[0]);a.deepEqual(b.features.wins.slice(1),before.features.wins.slice(1));
 a.throws(()=>TD.editDailyTime(b,'win:w-b',MIN),/combined time/);
 a.throws(()=>TD.dailyGroupPlan(b,['w-b','w-c'],day,core),/existing combined time/);
 TD.clearDailyGroup(b,'w-a',TD.dailyTimeEditSnapshot(b,'win:w-a',core).signature,core);a.deepEqual(b,before);
});
test('stale group selection, timers, cross-person and corrected date are rejected before writes',async()=>{
 const core=await import('../addons/tidyish-daily-log/core.mjs');
 for(const mutate of [b=>b.features.wins[1].person='Someone else',b=>b.features.questTimings.push({id:'attempt',taskId:'b',durationMs:MIN,kind:'valid',at,completionWinIds:['w-b']}),b=>TD.editCompletion(b,'w-b',{title:'b',person:'QA',date:'2026-12-11'},core),b=>{b.features.browserSync={account:'other',house:'house',project:'test',restoreEpoch:1};}]){
  const b=fixture(),ids=['w-a','w-b'],plan=TD.dailyGroupPlan(b,ids,day,core);mutate(b);const before=JSON.stringify(b);
  a.throws(()=>TD.assignDailyGroup(b,ids,day,12*MIN,plan.signature,core));a.equal(JSON.stringify(b),before);
 }
});
test('group survives normalisation and shared projection; missing or overlapping members fail closed',async()=>{
 const core=await import('../addons/tidyish-daily-log/core.mjs'),b=fixture(),ids=['w-a','w-b'];
 TD.assignDailyGroup(b,ids,day,12*MIN,TD.dailyGroupPlan(b,ids,day,core).signature,core);
 const restored=M.normalize(JSON.parse(JSON.stringify(b)));a.equal(view(restored).rows.find(r=>r.id==='group:w-a').durationMs,12*MIN);
 const raw=S.project(b,{},'owner'),back=S.importRaw(raw);a.deepEqual(back.features.wins.find(w=>w.id==='w-a').dailyCombinedTime,b.features.wins[0].dailyCombinedTime);
 a.equal(view(back).rows.filter(r=>r.id.startsWith('group:')).length,1);
 b.features.wins[1].dailyCombinedTime={day,durationMs:8*MIN,winIds:['w-b','w-c']};a.equal(view(b).rows.filter(r=>r.id.startsWith('group:')).length,0);a.equal(view(b).groupWarnings.length,2);a.equal(view(b).totalMs,30*MIN);
 delete b.features.wins[1].dailyCombinedTime;b.features.wins=b.features.wins.filter(w=>w.id!=='w-b');a.equal(view(b).groupWarnings.length,1);a.equal(view(b).totalMs,20*MIN);
});
test('explicit manual worked time informs reusable learning only with timely saved identity; chart edits do not',async()=>{
 const core=await import('../addons/tidyish-daily-log/core.mjs'),b=fixture(),t=b.tasks.find(t=>t.id==='a');
 TD.assignManualDailyTime(b,'w-a',8*MIN,TD.manualTimePlan(b,'w-a',core).signature,core);a.equal(view(b).rows.find(r=>r.id==='win:w-a').kind,'Manually recorded work');a.equal(Time.learnedFor(b,t),null);
 const def=M.task({id:'saved-a',sourceTaskId:'a',createdAt:'2026-12-26T12:00:00Z',oneOff:true});b.features.templates.push(def);
 a.equal(Time.learnedFor(b,t),8);def.createdAt='2026-12-27T12:00:00Z';a.equal(Time.learnedFor(b,t),null);def.createdAt='2026-12-14T12:00:00Z';
 TD.editDailyTime(b,'win:w-a',4*MIN,TD.dailyTimeEditSnapshot(b,'win:w-a',core).signature,core);a.equal(Time.learnedFor(b,t),8);a.equal(view(b).rows.find(r=>r.id==='win:w-a').durationMs,4*MIN);
 const raw=S.project(b,{},'owner'),back=S.importRaw(raw);a.deepEqual(back.features.wins.find(w=>w.id==='w-a').dailyManualTime,b.features.wins[0].dailyManualTime);
 TD.assignManualDailyTime(b,'w-a',null,TD.manualTimePlan(b,'w-a',core).signature,core);a.equal(Time.learnedFor(b,t),null);a.equal(b.features.wins[0].points,1);a.equal(b.features.questTimings.length,0);
});
test('explicit one-off timer samples retain raw history but learn only through a timely reusable definition',()=>{
 const b=fixture(),t=b.tasks.find(t=>t.id==='a');b.features.questTimings.push({id:'record',taskId:'a',owner:Time.ownerOf(b),kind:'valid',durationMs:6*MIN,at});
 a.equal(Time.learnedFor(b,t),null);b.features.templates.push(M.task({id:'saved',sourceTaskId:t.id,createdAt:'2026-12-27T12:00:00Z'}));a.equal(Time.learnedFor(b,t),null);b.features.templates[0].createdAt='2026-12-26T12:00:00Z';a.equal(Time.learnedFor(b,t),6);a.equal(b.features.questTimings.length,1);
});
