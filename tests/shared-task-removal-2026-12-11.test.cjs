'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),L=require('../js/quest-library'),TD=require('../js/task-data');
const id='root',find=b=>b.tasks.find(t=>t.id===id);
function fixture(){
 const b=M.board();M.add(b,M.task({id,title:'Clean bath',room:'bathroom',doing:true,createdByAccount:'andy',createdByName:'Andy',children:[M.child({id:'child',title:'Wipe rim'}),M.child({id:'child2',title:'Wipe taps',parentId:'child'})]}));
 M.add(b,M.task({id:'other',title:'Clean mirror',room:'bathroom'}));
 M.finish(b,id,true);b.features.questTimings.push({id:'time',taskId:id,owner:'andy|member:Andy',kind:'valid',durationMs:120000,at:new Date().toISOString()});
 b.features.templates.push(M.task({id:'saved',title:'Clean bath',room:'bathroom',sourceTaskId:id}));
 const raw=S.project(b,{},'andy'),native=S.importRaw(raw);
 const connect=account=>{const x=M.clone(native);x.features.browserSync={account,house:'house',base:M.clone(raw),native:S.snapshot(x),initial:false,restoreEpoch:1,retired:[],hidden:[]};return x;};
 return {raw,connect};
}
test('shared removal archives complete family and retains original awards, time and definition on both devices',()=>{
 const {raw,connect}=fixture(),b=connect('owner'),other=connect('andy'),p=M.taskRemovalPlan(b,id);
 a.equal(p.other,true);a.equal(p.unknown,false);
 M.applyTaskRemoval(b,p,'token');a.equal(find(b).archived,true);a.equal(M.orderTaskList(b,b.tasks).some(t=>t.id===id),false);a.equal(M.doing(b).some(t=>t.id===id),false);
 const wins=M.clone(b.features.wins),times=M.clone(b.features.questTimings);
 const local=S.outgoing(b,b.features.browserSync),merged=S.merge(raw,local,raw).payload;
 a.deepEqual(merged.wins,raw.wins);a.equal(merged.tasks.filter(r=>r.archived).length,3);
 const accepted=S.accept(other,merged,other.features.browserSync);
 a.equal(find(accepted),undefined);a.deepEqual(accepted.features.wins,wins);a.deepEqual(accepted.features.questTimings,times);a.ok(accepted.features.templates.some(t=>t.id==='saved'));
 a.equal(TD.selectCompletionRows(accepted,{taskId:id}).length,wins.length);
 a.equal(S.importRaw(merged).tasks.some(t=>t.id===id),false);
});
test('exact Undo works before and after acknowledgment, but never across household or restore epoch',()=>{
 const {raw,connect}=fixture();
 for(const ack of [false,true]){
  let b=connect('owner');const p=M.taskRemovalPlan(b,id);M.applyTaskRemoval(b,p,'token');const saved=M.clone(find(b));
  if(ack){const merged=S.merge(raw,S.outgoing(b,b.features.browserSync),raw).payload;b=S.accept(b,merged,b.features.browserSync);}
  const oldWins=M.clone(b.features.wins);M.undoTaskRemoval(b,p,saved);
  a.equal(find(b).archived,undefined);a.equal(find(b).householdDeleted,undefined);a.deepEqual(b.features.wins,oldWins);
  const outgoing=S.outgoing(b,b.features.browserSync);a.ok(outgoing.tasks.filter(r=>['root','child','child2'].includes(r.id)).every(r=>!r.archived));
 }
 const b=connect('owner'),p=M.taskRemovalPlan(b,id);M.applyTaskRemoval(b,p,'token');const saved=M.clone(find(b));b.features.browserSync.house='other';
 a.throws(()=>M.undoTaskRemoval(b,p,saved),/different household/);
});
test('stale confirmation, conflicting child edits, concurrent deletion and in-flight edits stop safely',()=>{
 const {raw,connect}=fixture(),b=connect('owner'),p=M.taskRemovalPlan(b,id);
 find(b).notes='new';a.throws(()=>M.applyTaskRemoval(b,p,'token'),/changed/);a.equal(find(b).archived,undefined);
 const x=connect('owner');M.applyTaskRemoval(x,M.taskRemovalPlan(x,id),'token');const local=S.outgoing(x,x.features.browserSync),remote=M.clone(raw);remote.tasks.find(r=>r.id==='child2').notes='new child edit';
 a.throws(()=>S.merge(raw,local,remote),/Shared deletion overlaps/);
 const y=connect('andy');M.applyTaskRemoval(y,M.taskRemovalPlan(y,id),'different-token');a.throws(()=>S.merge(raw,local,S.outgoing(y,y.features.browserSync)),/Shared deletion overlaps/);
 const current=connect('andy');find(current).notes='new edit while syncing';const incoming=S.accept(connect('andy'),S.merge(raw,local,raw).payload,connect('andy').features.browserSync);
 a.throws(()=>S.reconcile(connect('andy'),current,incoming),/deletion changed/);
});
test('unknown creator is not attributed by guess, own creator recognised; managed and running tasks protected',()=>{
 const {connect}=fixture(),b=connect('andy');a.equal(M.taskRemovalPlan(b,id).other,false);
 delete find(b).createdByAccount;a.equal(M.taskRemovalPlan(b,id).unknown,true);
 find(b).startedAt=Date.now();a.throws(()=>M.taskRemovalPlan(b,id),/running timer/);
 find(b).startedAt=0;find(b).occasionKind='occasional';a.throws(()=>M.taskRemovalPlan(b,id),/managed task/);
});
test('local deletion and library visibility removal leave history and definitions intact',()=>{
 const b=M.board(),t=M.task({id:'x',title:'Clean bath',room:'bathroom'});M.add(b,t);M.finish(b,t.id,true);
 const p=M.taskRemovalPlan(b,'x'),wins=M.clone(b.features.wins);M.applyTaskRemoval(b,p,'token');a.equal(b.tasks.length,0);M.undoTaskRemoval(b,p,null);a.equal(b.tasks.length,1);a.deepEqual(b.features.wins,wins);
 b.features.templates.push(M.task({id:'saved',title:'Reusable bath',room:'bathroom',sourceTaskId:'x'}));
 const definition=M.clone(b.features.templates);L.hideSaved(b,'saved');L.hideSaved(b,'saved');a.deepEqual(b.features.hiddenTemplates,['saved']);a.deepEqual(b.features.templates,definition);a.equal(L.roomSavedRows(b,'bathroom').length,0);a.equal(L.libraryRows(b).saved[0].hidden,true);a.deepEqual(b.features.wins,wins);
});

test('hidden shared subtasks and changed acknowledged tombstone never restore a stale family',()=>{
 const {raw,connect}=fixture(),hidden=connect('owner');
 find(hidden).children=find(hidden).children.filter(c=>c.id!=='child2');
 a.throws(()=>M.taskRemovalPlan(hidden,id),/hidden on this device/);
 let b=connect('owner'),plan=M.taskRemovalPlan(b,id);M.applyTaskRemoval(b,plan,'token');const saved=M.clone(find(b)),merged=S.merge(raw,S.outgoing(b,b.features.browserSync),raw).payload;
 b=S.accept(b,merged,b.features.browserSync);
 const changed=M.clone(merged);changed.tasks.find(r=>r.id==='child2').notes='remote archived edit';
 const next=S.accept(b,changed,b.features.browserSync);
 a.equal(find(next),undefined);a.throws(()=>M.undoTaskRemoval(next,plan,saved),/changed/);
 const fresh=connect('owner'),p=M.taskRemovalPlan(fresh,id);M.applyTaskRemoval(fresh,p,'token');const t=M.clone(find(fresh));fresh.features.browserSync.restoreEpoch++;
 a.throws(()=>M.undoTaskRemoval(fresh,p,t),/different household/);
});
