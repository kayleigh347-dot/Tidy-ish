'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),C=require('../js/task-cleanup'),S=require('../js/sharing-model'),TD=require('../js/task-data'),fs=require('node:fs');
const selection=(g,id)=>({key:g.key,signature:g.signature,approved:g.suggested===true,keepId:id});
function fixture(){
 const b=M.board();
 for(const [id,title,room] of [['short','Clean bath','bathroom'],['long','Clean the bath','bathroom'],['elsewhere','Clean bath','kitchen']]){
  M.add(b,M.task({id,title,room}));M.finish(b,id,true);
 }
 return b;
}
test('explicit retained task name and identity preserve same-room historical awards and timing',()=>{
 const b=fixture(),g=C.groups(b)[0];b.features.questTimings.push({id:'time',taskId:'short',kind:'valid',owner:'qa',durationMs:60000,at:'2026-12-11T12:00:00Z'});
 const before=M.clone(b.features.wins),times=M.clone(b.features.questTimings);
 a.deepEqual(new Set(C.keepChoices(b,g).map(t=>t.id)),new Set(['short','long']));
 C.apply(b,[selection(g,'long')]);
 a.equal(b.tasks.find(t=>t.id==='short').mergedInto,'long');
 a.equal(b.tasks.find(t=>t.id==='long').title,'Clean the bath');
 a.equal(b.tasks.find(t=>t.id==='elsewhere').archived,undefined);
 a.deepEqual(b.features.wins,before);a.deepEqual(b.features.questTimings,times);
 a.equal(TD.selectCompletionRows(b,{taskId:'long'}).length,2);a.equal(TD.selectCompletionRows(b,{taskId:'elsewhere'}).length,1);
});
test('cannot retain outside group, hide active task, discard subtask tree or use stale preview',()=>{
 let b=fixture(),g=C.groups(b)[0],before=JSON.stringify(b);
 a.throws(()=>C.apply(b,[selection(g,'elsewhere')]),/no longer belongs/);a.equal(JSON.stringify(b),before);
 b=fixture();M.reactivate(b,'short');g=C.groups(b)[0];
 a.ok(!C.keepChoices(b,g).some(t=>t.id==='long'));before=JSON.stringify(b);
 a.throws(()=>C.apply(b,[selection(g,'long')]),/Keep the active task/);a.equal(JSON.stringify(b),before);
 b=fixture();b.tasks.find(t=>t.id==='short').children.push(M.child({id:'child',title:'Rinse'}));g=C.groups(b)[0];
 a.ok(!C.keepChoices(b,g).some(t=>t.id==='long'));
 a.throws(()=>C.apply(b,[selection(g,'long')]),/Different subtask trees/);
 b=fixture();g=C.groups(b)[0];b.tasks.find(t=>t.id==='long').notes='New note';a.throws(()=>C.apply(b,[selection(g,'long')]),/changed/);
});
test('suggestion still requires explicit approval and shared projection retains the chosen identity',()=>{
 const b=fixture();b.tasks.find(t=>t.id==='short').title='Wash bath';const g=C.groups(b)[0];a.equal(g.suggested,true);
 a.throws(()=>C.apply(b,[{...selection(g,'long'),approved:false}]),/explicit approval/);
 const base=S.project(b,{},'owner');C.apply(b,[selection(g,'long')]);const payload=S.merge(base,S.project(b,base,'owner'),base).payload;
 a.deepEqual(payload.wins,base.wins);const imported=S.importRaw(payload);a.equal(TD.selectCompletionRows(imported,{taskId:'long'}).length,2);
});
test('task times offers dedicated opt-in review and excludes calendar changes',()=>{
 const src=fs.readFileSync(require.resolve('../js/app'),'utf8');
 a.match(src,/'data-review-duplicates':\(\)=>reviewTaskCleanup\(true\)/);
 a.match(src,/dataOnly\?\[\]:fd.getAll\('excludeCalendar'\)/);
 a.match(src,/!dataOnly&&!g.suggested/);
 a.match(src,/C.keepChoices\(board,g\)/);
});
