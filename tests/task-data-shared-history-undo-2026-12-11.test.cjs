'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),TD=require('../js/task-data'),T=require('../js/quest-time-core');
function fixture(){
 const local=M.board(),removed=M.task({id:'gone',title:'Old task',room:'kitchen'}),other=M.task({id:'keep',title:'Other task',room:'kitchen'});
 M.add(local,removed);M.finish(local,removed.id,true);const id=removed._completionIds[0];
 M.add(local,other);M.finish(local,other.id,true);local.tasks=local.tasks.filter(t=>t.id!==removed.id);
 local.features.questTimings.push({id:'own',owner:'owner|member:Me',taskId:'gone',durationMs:90000,completionWinIds:[id]},{id:'other-time',owner:'andy|member:Andy',taskId:'gone',durationMs:60000,completionWinIds:[id]});
 const raw=S.project(local,{},'owner'),b=S.importRaw(M.clone(raw));b.features.browserSync={account:'owner',house:'house',restoreEpoch:1,base:M.clone(raw),native:S.snapshot(b),initial:false,hidden:[],retired:[],pendingUndos:[]};
 return {b,raw,id,otherId:other._completionIds[0]};
}
const undo=(b,id)=>{const p=TD.completionUndoPlan(b,id);a.equal(p.action,'shared-historical-award',p.reason);return TD.applyCompletionUndo(b,id,p.signature,{M,owner:T.ownerOf(b)});};
test('exact acknowledged award with no original household task removes only one win; preserves all attempts, other tasks and records',async()=>{
 const {b,raw,id,otherId}=fixture(),tasks=JSON.stringify(b.tasks),attempts=JSON.stringify(b.features.questTimings);
 undo(b,id);a.equal(JSON.stringify(b.tasks),tasks);a.equal(JSON.stringify(b.features.questTimings),attempts);
 let saved;
 const res=await S.synchronize(b,async()=>({account:'owner',house:'house',restoreEpoch:1,revision:2,payload:M.clone(raw)}),async(remote,payload)=>{saved=payload;return true;});
 a.deepEqual(saved.wins.map(w=>w.id),[otherId]);a.deepEqual(saved.tasks,raw.tasks);a.deepEqual(saved.settings,raw.settings);
 a.equal(res.accepted.features.wins.some(w=>w.id===id),false);a.deepEqual(res.skippedHistoricalUndoIds,[]);
});
test('raw hidden, archived, child, side and seasonal reference or ambiguous baseline cannot be undone',()=>{
 for(const modify of [
  (b,id)=>{b.features.browserSync.base.tasks.push({id:'gone',archived:true});},
  (b,id)=>{b.features.browserSync.base.side.push({id:'gone'});},
  (b,id)=>{b.features.browserSync.base.tasks.push({id:'child',parentId:'gone'});},
  (b,id)=>{b.features.browserSync.base.tasks.push({id:'followup',androidTask:{generatedFromWinId:id}});},
  (b,id)=>{b.features.browserSync.base.settings.push({id:'tidy-seasonal-plans-v1',data:{occasionOccurrences:[{taskLinks:[{taskId:'gone'}]}]}});},
  (b,id)=>{b.features.browserSync.base.wins.push(M.clone(b.features.browserSync.base.wins.find(w=>w.id===id)));},
  (b,id)=>{b.features.browserSync.native.features.wins.find(w=>w.id===id).title='Different';},
  (b,id)=>{b.features.browserSync.native.tasks.push(M.task({id:'gone'}));},
  b=>{b.features.browserSync.initial=true;},
  b=>{delete b.features.browserSync.native;}
 ]){const {b,id}=fixture();modify(b,id);const before=JSON.stringify(b);a.equal(TD.completionUndoPlan(b,id).allowed,false);a.equal(JSON.stringify(b),before);}
});
test('newer remote completion edit or restored task blocks deletion and restores exact shared award, without blocking other edits',async()=>{
 for(const change of [
  (raw,id)=>{raw.wins.find(w=>w.id===id).text='Corrected on Andy device';},
  raw=>{raw.tasks.push({id:'gone',text:'Restored task',roomId:'room-kitchen',parentId:null,done:false,order:999});},
  (raw,id)=>{raw.tasks[0].androidTask.generatedFromWinId=id;},
  raw=>{raw.tasks.push({id:'gone',archived:true});}
 ]){
  const {b,raw,id}=fixture();undo(b,id);const remote=M.clone(raw);change(remote,id);
  b.tasks[0].notes='Independent local edit';
  let saved;const res=await S.synchronize(b,async()=>({account:'owner',house:'house',restoreEpoch:1,revision:3,payload:remote}),async(_r,p)=>{saved=p;return true;});
  a.deepEqual(res.skippedHistoricalUndoIds,[id]);a.deepEqual(res.payload.wins.find(w=>w.id===id),remote.wins.find(w=>w.id===id));a.ok(res.accepted.features.wins.some(w=>w.id===id));a.equal(saved.tasks.find(t=>t.id==='keep').notes,'Independent local edit');
 }
});
test('same award already removed remotely is idempotent; real household change refuses stale confirmation',async()=>{
 const {b,raw,id}=fixture(),p=TD.completionUndoPlan(b,id);b.features.browserSync.house='other';a.throws(()=>TD.applyCompletionUndo(b,id,p.signature,{M}),/changed/);b.features.browserSync.house='house';undo(b,id);
 raw.wins=raw.wins.filter(w=>w.id!==id);let writes=0;const res=await S.synchronize(b,async()=>({account:'owner',house:'house',restoreEpoch:1,revision:3,payload:raw}),async()=>{writes++;return true;});
 a.equal(writes,0);a.equal(res.accepted.features.wins.some(w=>w.id===id),false);
});
test('fresh retry checks changed remote on the next revision and does not commit stale removal',async()=>{
 const {b,raw,id}=fixture();undo(b,id);let attempts=0,writes=0;const restored=M.clone(raw);restored.wins.find(w=>w.id===id).text='New name';
 const res=await S.synchronize(b,async()=>({account:'owner',house:'house',restoreEpoch:1,revision:++attempts,payload:attempts===1?raw:restored}),async()=>{writes++;return false;});
 a.equal(attempts,2);a.equal(writes,1);a.deepEqual(res.skippedHistoricalUndoIds,[id]);a.equal(res.accepted.features.wins.find(w=>w.id===id).title,'New name');
});
