'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),C=require('../js/task-cleanup'),TD=require('../js/task-data'),S=require('../js/sharing-model'),OC=require('../js/owner-calendar'),O=require('../js/occasional'),Q=require('../js/quest-focus');
function fixture(){
 const b=M.board();
 for(const [id,title,room] of [['a','Clean sink','bathroom'],['b','Clean sink','bathroom'],['c','Clean sink','kitchen']]){
  const t=M.task({id,title,room,notes:id==='b'?'keep note':'',estimate:5});
  M.add(b,t);M.finish(b,id,true);
 }
 b.features.questTimings.push({id:'time-a',taskId:'a',owner:'owner|member:Me',kind:'valid',durationMs:60000,at:new Date().toISOString()},{id:'time-b',taskId:'b',owner:'owner|member:Me',kind:'valid',durationMs:120000,at:new Date().toISOString()});
 return b;
}
const select=g=>({key:g.key,signature:g.signature});
test('merge exact same room tasks into one visible identity, preserving all dated records and original rows',()=>{
 const b=fixture(),wins=M.clone(b.features.wins),times=M.clone(b.features.questTimings),g=C.groups(b)[0];a.equal(C.groups(b).length,1);a.equal(g.reason,'');a.equal(g.count,2);
 a.equal(C.apply(b,[select(g)]),1);
 const t=b.tasks.find(t=>t.id===g.keep.id);a.equal(t.mergedTaskIds.length,1);a.equal(b.tasks.filter(x=>!x.archived).length,2);a.equal(b.tasks.length,3);
 a.deepEqual(b.features.wins,wins);a.deepEqual(b.features.questTimings,times);a.equal(TD.perQuest(b,t.id,'owner|member:Me').count,2);a.equal(TD.perQuest(b,t.id,'owner|member:Me').attempts.length,2);
 a.equal(TD.selectCompletionRows(b,{taskId:t.id}).length,2);a.equal(M.orderTaskList(b,b.tasks).length,2);a.equal(C.groups(b).length,0);
 a.ok(t.notes.includes('keep note'));a.equal(M.templateCopy(t,t.room).mergedTaskIds,undefined);
});
test('same room historical leaf can consolidate into completed richer parent without losing subtasks',()=>{
 const b=M.board(),parent=M.task({id:'parent',title:'Clean bath',room:'bathroom',children:[M.child({id:'kid',title:'Wipe edge'})]}),leaf=M.task({id:'leaf',title:'Clean bath',room:'bathroom'});
 M.add(b,parent);M.add(b,leaf);M.finish(b,parent.id,true);M.finish(b,leaf.id,true);
 const g=C.groups(b)[0];a.equal(g.keep.id,'parent');a.equal(g.reason,'');const wins=M.clone(b.features.wins);C.apply(b,[select(g)]);
 a.equal(b.tasks.find(t=>t.id==='parent').children[0].id,'kid');a.deepEqual(b.features.wins,wins);a.equal(TD.perQuest(b,'parent').count,2);a.equal(TD.perQuest(b,'kid').count,1);
});
test('different child trees, active timer, different saved definitions and stale preview are protected',()=>{
 for(const modify of [
  b=>{for(const t of b.tasks.filter(t=>t.room==='bathroom'))t.children=[M.child({title:t.id})]},
  b=>{for(const t of b.tasks.filter(t=>t.room==='bathroom')){t.done=false;t.startedAt=Date.now();}},
  b=>{b.tasks.find(t=>t.id==='a').templateId='one';b.tasks.find(t=>t.id==='b').templateId='two';}
 ]){const b=fixture();modify(b);const g=C.groups(b)[0];a.ok(g.reason);const before=JSON.stringify(b);a.throws(()=>C.apply(b,[select(g)]));a.equal(JSON.stringify(b),before);}
 const b=fixture(),g=C.groups(b)[0];b.tasks.find(t=>t.id==='a').notes='later edit';a.throws(()=>C.apply(b,[select(g)]),/changed/);
});
test('sync archives sources without deleting awards; a fresh client sees merged history; concurrent source change stops merge',()=>{
 const b=fixture(),raw=S.project(b,{},'owner'),g=C.groups(b)[0];C.apply(b,[select(g)]);
 const local=S.project(b,raw,'owner'),merged=S.merge(raw,local,raw).payload;
 a.deepEqual(merged.wins,raw.wins);a.equal(merged.tasks.length,raw.tasks.length);a.equal(merged.tasks.filter(t=>t.archived).length,1);
 const incoming=S.importRaw(merged);a.equal(incoming.tasks.length,2);a.equal(TD.perQuest(incoming,g.keep.id).count,2);
 const remote=M.clone(raw);remote.tasks.find(t=>t.id===g.others[0].id).notes='edited elsewhere';
 a.throws(()=>S.merge(raw,local,remote),/cleanup overlaps/);
});
test('calendar exclusion preserves task, schedule metadata and history but stops calendar and reminders',()=>{
 const b=M.board(),t=M.task({id:'maint',title:'Tidy shelves',room:'bathroom',occasionKind:'occasional',repeatMonths:3,nextDue:'2026-12-11',calendarSchedule:{firstDue:'2026-12-11',unit:'months',every:3}});
 M.add(b,t);a.equal(OC.preview(b,'2026-12-01',31).days.length,1);
 t.calendarExcluded=true;
 a.equal(OC.preview(b,'2026-12-01',31).days.length,0);a.equal(O.reminders(b).length,0);a.equal(t.calendarSchedule.firstDue,'2026-12-11');
 const raw=S.project(b,{},'owner'),next=S.importRaw(raw);a.equal(next.tasks[0].calendarExcluded,true);
 const groups=Q.eligible(b,'bathroom','2026-12-11');a.ok(Object.values(groups).flat().some(x=>x.id===t.id));
});
