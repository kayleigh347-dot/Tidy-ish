'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../js/model.js'),TD=require('../js/task-data.js'),S=require('../js/sharing-model.js');
const core=async()=>globalThis.TidyDailyLogCore=await import('../addons/tidyish-daily-log/core.mjs');
const at='2026-11-20T10:00:00Z',now=Date.parse('2026-12-08T12:00:00Z');
const state=b=>({schemaVersion:1,records:b.features.dailyLogRecords,rewashes:b.features.dailyLogRewashes});
function fixture(){
 const b=M.board(),t=M.task({id:'qa-root',title:'Clean bath',room:'bathroom',done:true,doing:true,completedAt:at,_completionIds:['current']});
 b.tasks.push(t);b.doingOrder.push(t.id);b.features.wins.push({id:'previous',taskId:t.id,rootId:t.id,title:t.title,room:t.room,at:'2026-11-10T10:00:00Z',points:1,person:'Example'},{id:'current',taskId:t.id,rootId:t.id,title:t.title,room:t.room,at,points:1,person:'Example'});return {b,t};
}
function correct(C,b,id,date){b.features.dailyLogRecords=C.correctCompletionDate(state(b),b.features.wins.find(w=>w.id===id),date).records;}
test('current corrected completion reappears until normal UK 03:00 expiry, without changing task or award',async()=>{
 const C=await core(),{b,t}=fixture();assert.equal(M.isTaskCompletionVisible(b,t,now),false);
 const before=M.clone(b);correct(C,b,'current','2026-12-07');
 assert.equal(M.isTaskCompletionVisible(b,t,now),true);
 assert.equal(M.taskCompletionExpiresAt(b,t),Date.parse('2026-12-09T03:00:00Z'));
 assert.equal(M.nextTaskCompletionExpiry(b,now),Date.parse('2026-12-09T03:00:00Z'));
 assert.equal(M.orderTaskList(b,[t],now)[0].id,t.id);
 assert.equal(M.isTaskCompletionVisible(b,t,Date.parse('2026-12-09T03:00:00Z')),false);
 assert.deepEqual(b.tasks,before.tasks);assert.deepEqual(b.features.wins,before.features.wins);assert.deepEqual(b.doingOrder,before.doingOrder);
});
test('older corrected win never revives the current occurrence; missing identity remains conservative',async()=>{
 const C=await core(),{b,t}=fixture();correct(C,b,'previous','2026-12-08');assert.equal(M.isTaskCompletionVisible(b,t,now),false);
 correct(C,b,'current','2026-12-08');delete t._completionIds;assert.equal(M.isTaskCompletionVisible(b,t,now),false);
 t.done=false;assert.equal(M.isTaskCompletionVisible(b,t,now),true);
});
test('correction to earlier date can hide a current completed card; conflicts leave original retention intact',async()=>{
 const C=await core(),{b,t}=fixture();const w=b.features.wins[1];w.at='2026-12-08T10:00:00Z';t.completedAt=w.at;
 assert.equal(M.isTaskCompletionVisible(b,t,now),true);
 const a=C.correctCompletionDate(state(b),w,'2026-11-20'),z=C.correctCompletionDate(state(b),w,'2026-11-21');
 b.features.dailyLogRecords=a.records;assert.equal(M.isTaskCompletionVisible(b,t,now),false);
 b.features.dailyLogRecords=C.mergeStates(a,z).records;assert.equal(M.isTaskCompletionVisible(b,t,now),true);
});
test('completed parent uses its exact linked leaves; no new completion or synthetic award',async()=>{
 const C=await core(),{b,t}=fixture();t.children=[M.child({id:'leaf-a',done:true,_winId:'a'}),M.child({id:'leaf-b',done:true,_winId:'b'})];t._completionIds=['a','b'];
 for(const c of t.children)b.features.wins.push({id:c._winId,taskId:c.id,rootId:t.id,title:c.title,room:t.room,at,points:1});
 correct(C,b,'a','2026-12-07');const before=JSON.stringify(b);
 assert.equal(M.isTaskCompletionVisible(b,t,now),true);
 assert.equal(M.isTaskCompletionVisible(b,t.children[0],now),true);
 assert.deepEqual(M.orderChildList(b,t,'',now).map(c=>c.id),['leaf-a']);
 assert.equal(JSON.stringify(b),before);
});
test('summer date correction retains the UK wall-clock cutoff after shared projection',async()=>{
 const C=await core(),{b,t}=fixture();correct(C,b,'current','2026-07-06');const restored=S.importRaw(S.project(b,{},'synthetic')),row=restored.tasks.find(x=>x.id===t.id);
 assert.ok(row);assert.equal(M.taskCompletionExpiresAt(restored,row),Date.parse('2026-07-08T02:00:00Z'));
 assert.equal(restored.features.wins.length,2);
});
