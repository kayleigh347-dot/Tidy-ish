'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../js/model.js'),O=require('../js/occasional.js'),C=require('../js/owner-calendar.js'),TD=require('../js/task-data.js'),T=require('../js/quest-time-core.js'),Q=require('../js/quest-focus.js');
function fixture(props={}){
 const b=M.board(),today=M.date(),prior=M.plus(today,-5),t=M.task({id:'reminder',title:'Clean extractor fan',room:'bathroom',occasionKind:'occasional',repeatMonths:3,nextDue:prior,calendarSchedule:{firstDue:prior,unit:'months',every:3},...props});M.add(b,t);return {b,t,today,prior};
}
test('a ready reminder is read-only, absent from normal Focus and has no mess impact; activation uses original id',()=>{
 const {b,t,prior}=fixture(),before=JSON.stringify(b),room=b.rooms.find(r=>r.id==='bathroom');
 assert.equal(O.dueTasks(b).length,1);assert.equal(M.mess(b,room),0);
 assert.ok(!Object.values(Q.eligible(b,'bathroom',M.date())).flat().some(x=>x.id===t.id));
 assert.equal(JSON.stringify(b),before);
 assert.equal(O.activate(b,t.id,M),t);assert.equal(b.tasks.length,1);assert.equal(t.nextDue,prior);assert.equal(O.dueTasks(b).length,0);
 assert.equal(M.mess(b,room),0);assert.ok(Object.values(Q.eligible(b,'bathroom',M.date())).flat().some(x=>x.id===t.id));
 assert.throws(()=>O.activate(b,t.id,M),/not available/);assert.equal(b.features.wins.length,0);
});
test('one root completion advances date from completion, exact Undo restores it, no duplicate record',()=>{
 const {b,t,today,prior}=fixture();
 O.activate(b,t.id,M);M.finish(b,t.id,true);
 assert.equal(t.done,true);assert.equal(t.nextDue,M.months(today,3));assert.equal(t.calendarSchedule.firstDue,t.nextDue);assert.equal(b.features.wins.length,1);
 assert.equal(O.dueTasks(b).length,0);assert.equal(b.tasks.length,1);
 const id=b.features.wins[0].id,p=TD.completionUndoPlan(b,id);assert.ok(p.allowed,p.reason);TD.applyCompletionUndo(b,id,p.signature,{M,CARE:null,OCC:O,owner:T.ownerOf(b)});
 assert.equal(t.done,false);assert.equal(t.nextDue,prior);assert.equal(t.calendarSchedule.firstDue,prior);assert.equal(t.occasionalActive,true);assert.equal(b.features.wins.length,0);
});
test('partial subtasks do not advance; final child advances once; child Undo restores date and preserves first win',()=>{
 const {b,t,today,prior}=fixture({children:[M.child({id:'a',title:'Remove cover'}),M.child({id:'b',title:'Clean filter'})]});
 O.activate(b,t.id,M);M.completeChild(b,t.id,'a',true);
 assert.equal(t.nextDue,prior);assert.equal(t.done,false);assert.equal(b.features.wins.length,1);const earlier=b.features.wins[0].id;
 M.completeChild(b,t.id,'b',true);assert.equal(t.done,true);assert.equal(t.nextDue,M.months(today,3));assert.equal(b.features.wins.length,2);
 M.completeChild(b,t.id,'b',false);assert.equal(t.nextDue,prior);assert.equal(t.calendarSchedule.firstDue,prior);assert.equal(t.done,false);assert.deepEqual(b.features.wins.map(w=>w.id),[earlier]);
});
test('calendar shows only the next suggested date, not a projected recurring schedule',()=>{
 const {b,t,today,prior}=fixture();const before=JSON.stringify(b);
 const rows=C.preview(b,prior,366).days.flatMap(x=>x.items);assert.deepEqual(rows.map(x=>x.date),[prior]);assert.equal(JSON.stringify(b),before);
 O.activate(b,t.id,M);M.finish(b,t.id,true);
 const after=C.preview(b,today,366).days.flatMap(x=>x.items);assert.deepEqual(after.map(x=>x.date),[M.months(today,3)]);
});
test('future, undated and paused reminders not ready; library orders by date; original metadata preserved',()=>{
 const {b,t,today}=fixture();for(const [id,props] of [['future',{nextDue:M.plus(today,15)}],['undated',{nextDue:''}],['paused',{nextDue:today,paused:true}]])M.add(b,M.task({id,title:id,room:t.room,occasionKind:'occasional',...props}));
 assert.deepEqual(O.reminders(b).map(x=>x.id),['reminder','paused','future','undated']);assert.deepEqual(O.dueTasks(b).map(x=>x.id),['reminder']);
 for(const id of ['future','undated','paused'])assert.throws(()=>O.activate(b,id,M),/not available/);
});
test('seasonal maintenance stays occasional, other Seasonal event stays separate',()=>{
 const {b,t}=fixture({section:'Seasonal',taskType:'maintenance',seasonMonth:12});M.add(b,M.task({id:'event',title:'Christmas preparation',section:'Seasonal',room:'bathroom',nextDue:M.date()}));
 assert.deepEqual(O.reminders(b).map(x=>x.id),[t.id]);assert.equal(M.mess(b,b.rooms.find(r=>r.id==='bathroom')),0);
});
test('shared projection round trip keeps original task identity, activation, cadence and previous reminder date',()=>{
 const S=require('../js/sharing-model.js'),{b,t,today,prior}=fixture();
 const base={tasks:[],side:[],rooms:[],wins:[],settings:[],homeless:[]};
 const raw=()=>S.project(b,base,'qa');
 O.activate(b,t.id,M);
 let incoming=S.importRaw(raw()),shared=incoming.tasks.find(x=>x.title===t.title);
 assert.equal(shared.occasionalActive,true);assert.equal(shared.repeatMonths,3);assert.equal(O.dueTasks(incoming).length,0);
 b.features.browserSync={account:'qa',base,native:S.snapshot(b),retired:[],pendingUndos:[]};
 const before=M.clone(b);M.finish(b,t.id,true);S.transition(before,b);
 assert.equal(b.tasks.length,1);assert.equal(t.nextDue,M.months(today,3));assert.equal(b.features.wins.length,1);
 incoming=S.importRaw(raw());shared=incoming.tasks.find(x=>x.title===t.title);
 assert.equal(shared.done,true);assert.equal(shared.repeatMonths,3);assert.equal(shared.occasionalActive,true);assert.equal(shared.occasionalPreviousDue.nextDue,prior);assert.equal(O.reminderDate(shared),M.months(today,3));
 assert.equal(incoming.features.wins.length,1);
 M.finish(incoming,shared.id,false);assert.equal(shared.nextDue,prior);assert.equal(shared.calendarSchedule.firstDue,prior);
 assert.equal(incoming.features.wins.length,0);
});
