'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),C=require('../js/task-cleanup'),TD=require('../js/task-data'),S=require('../js/sharing-model');
function fixture(){
 const b=M.board();
 for(const [id,title,room] of [['keep','Clean the bath','bathroom'],['source','Scrub bathtub','bathroom'],['other','Scrub bathtub','kitchen']]){
 M.add(b,M.task({id,title,room}));M.finish(b,id,true);
 }
 b.features.questTimings.push({id:'timer',taskId:'source',owner:'local|member:Me',kind:'valid',durationMs:120000,at:'2026-12-11T10:00:00Z'});
 return b;
}
test('explicit manual merge works without a suggested title match and retains original records',()=>{
 const b=fixture(),wins=M.clone(b.features.wins),times=M.clone(b.features.questTimings);
 a.equal(C.groups(b).length,0);
 const choices=C.manualChoices(b,'keep');a.deepEqual(choices.map(p=>p.others[0].id),['source']);
 C.applyManual(b,'keep','source',choices[0].signature);
 a.equal(b.tasks.find(t=>t.id==='source').mergedInto,'keep');a.equal(b.tasks.find(t=>t.id==='keep').title,'Clean the bath');
 a.ok(!b.tasks.find(t=>t.id==='other').archived);a.deepEqual(b.features.wins,wins);a.deepEqual(b.features.questTimings,times);
 a.equal(TD.selectCompletionRows(b,{taskId:'keep'}).length,2);
});
test('cross room, self, protected schedules, task category and active progress cannot be merged',()=>{
 const b=fixture();a.throws(()=>C.manualPlan(b,'keep','other'),/same room/);a.throws(()=>C.manualPlan(b,'keep','keep'),/different tasks/);
 for(const mutate of [
 b=>{b.tasks.find(t=>t.id==='source').oneOff=true},
 b=>{b.tasks.find(t=>t.id==='source').calendarSchedule={firstDue:'2026-12-11',unit:'months',every:3}},
 b=>{b.tasks.find(t=>t.id==='source').children.push(M.child({title:'Child'}))},
 b=>{b.tasks.find(t=>t.id==='source').startedAt=Date.now()},
 b=>{b.tasks.find(t=>t.id==='source').littleOften=true}
 ]){
 const c=fixture();mutate(c);const plan=C.manualPlan(c,'keep','source'),before=JSON.stringify(c);
 a.ok(plan.reason);a.throws(()=>C.applyManual(c,'keep','source',plan.signature));a.equal(JSON.stringify(c),before);
 }
});
test('changed task or household refuses stale confirmation; safe shared projection retains history',()=>{
 const b=fixture(),p=C.manualPlan(b,'keep','source');b.features.browserSync={account:'new',house:'different',base:{},restoreEpoch:1};
 a.throws(()=>C.applyManual(b,'keep','source',p.signature),/changed/);
 const c=fixture(),base=S.project(c,{},'owner'),plan=C.manualPlan(c,'keep','source');
 c.tasks.find(t=>t.id==='source').notes='new';a.throws(()=>C.applyManual(c,'keep','source',plan.signature),/changed/);
 C.applyManual(c,'keep','source',C.manualPlan(c,'keep','source').signature);
 const local=S.project(c,base,'owner'),payload=S.merge(base,local,base).payload;
 a.deepEqual(payload.wins,base.wins);a.equal(TD.selectCompletionRows(S.importRaw(payload),{taskId:'keep'}).length,2);
 const remote=M.clone(base);remote.tasks.find(t=>t.id==='source').notes='other device';
 a.throws(()=>S.merge(base,local,remote),/cleanup overlaps/);
});
