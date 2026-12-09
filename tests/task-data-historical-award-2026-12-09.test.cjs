'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),TD=require('../js/task-data'),T=require('../js/quest-time-core');
function fixture(){
 const b=M.board(),t=M.task({id:'removed-task',title:'Old task',room:'kitchen'});M.add(b,t);M.finish(b,t.id,true);const id=t._completionIds[0];
 b.tasks=b.tasks.filter(r=>r.id!==t.id);
 const other=M.task({id:'other-task',title:'Other task',room:'kitchen'});M.add(b,other);M.finish(b,other.id,true);
 b.features.questTimings.push({id:'own',owner:T.ownerOf(b),taskId:t.id,durationMs:90000,completionWinIds:[id]},{id:'other-time',owner:'other-account|member:Other',taskId:t.id,durationMs:60000,completionWinIds:[id]});
 return {b,t,id,other};
}
const apply=(b,id,p)=>TD.applyCompletionUndo(b,id,p.signature,{M,owner:T.ownerOf(b)});
test('exact deleted local task award removal preserves all current tasks, other awards and measured attempts',()=>{
 const {b,id,other}=fixture(),tasks=JSON.stringify(b.tasks),p=TD.completionUndoPlan(b,id);
 a.equal(p.action,'historical-award');a.equal(apply(b,id,p),'historical-award');
 a.equal(JSON.stringify(b.tasks),tasks);a.deepEqual(b.features.wins.map(w=>w.id),other._completionIds);
 a.deepEqual(b.features.questTimings.map(t=>t.durationMs),[90000,60000]);
 a.deepEqual(b.features.questTimings[0].completionWinIds,[]);a.deepEqual(b.features.questTimings[1].completionWinIds,[id]);
 a.equal(TD.completionUndoPlan(b,id).allowed,false);
});
test('missing parent and leaf with intact historical identity can remove one award only',()=>{
 const {b,id}=fixture();const w=b.features.wins.find(x=>x.id===id);w.taskId='removed-leaf';
 const p=TD.completionUndoPlan(b,id);a.equal(p.action,'historical-award');const count=b.features.wins.length;
 apply(b,id,p);a.equal(b.features.wins.length,count-1);
});
test('connected, hidden, managed, follow-up-linked and malformed records stay protected',()=>{
 for(const modify of [
  b=>{b.features.browserSync={house:'house'};},
  b=>{b.features.connectedHouse='house';},
  b=>{b.tasks.push(M.task({id:'alias',_sharedId:'removed-task'}));},
  (b,id)=>{b.tasks.push(M.task({id:'followup',generatedFromWinId:id}));},
  (b,id)=>{b.tasks[0]._finishState={added:[id]};},
  (b,id)=>{b.features.wins.find(w=>w.id===id)._kind='occasional';},
  (b,id)=>{b.features.wins.find(w=>w.id===id).clearTheWay=true;},
  (b,id)=>{b.features.wins.find(w=>w.id===id).rootId='';},
  (b,id)=>{b.features.wins.find(w=>w.id===id).at='';},
  (b,id)=>{b.features.occasionOccurrences=[{taskLinks:[{taskId:'removed-task'}]}];},
  (b,id)=>{b.features.wins.push({...b.features.wins.find(w=>w.id===id)});}
 ]){
  const {b,id}=fixture();modify(b,id);const before=JSON.stringify(b);a.equal(TD.completionUndoPlan(b,id).allowed,false);a.equal(JSON.stringify(b),before);
 }
});
test('stale review is refused when the task reappears, connection changes or award changes',()=>{
 for(const modify of [
  b=>{b.tasks.push(M.task({id:'removed-task',title:'Restored task'}));},
  b=>{b.features.browserSync={house:'new-house'};},
  (b,id)=>{b.features.wins.find(w=>w.id===id).title='Changed';}
 ]){
  const {b,id}=fixture(),p=TD.completionUndoPlan(b,id);modify(b,id);const before=JSON.stringify(b);
  a.throws(()=>apply(b,id,p));a.equal(JSON.stringify(b),before);
 }
});
