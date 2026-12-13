'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model');
const time=n=>'2026-12-13T10:'+String(n).padStart(2,'0')+':00.000Z';
const get=b=>b.tasks.find(t=>t.id==='root');
const rawRoot=b=>b.tasks.find(t=>t.id==='root');
function fixture(){
 const b=M.board();
 M.add(b,M.task({id:'root',title:'Clean bath',room:'bathroom',doing:true,syncUpdatedAt:time(0),children:[M.child({id:'child',title:'Rim',syncUpdatedAt:time(0)}),M.child({id:'nested',title:'Taps',parentId:'child',syncUpdatedAt:time(0)})]}));
 M.finish(b,'root',true);
 b.features.questTimings.push({id:'time',taskId:'root',owner:'owner|member:Owner',kind:'valid',at:time(0),durationMs:120000});
 M.add(b,M.task({id:'other',title:'Clean sink',room:'bathroom'}));
 b.features.templates.push(M.task({id:'saved',title:'Clean bath',room:'bathroom',sourceTaskId:'root'}));
 const raw=S.project(b,{},'owner');
 const connect=account=>{const x=S.importRaw(M.clone(raw));x.features.browserSync={account,house:'house',base:M.clone(raw),native:S.snapshot(x),initial:false,restoreEpoch:0,retired:[],hidden:[]};return x;};
 return {raw,connect};
}
function remove(b,n,token='remove-one'){
 const plan=M.taskRemovalPlan(b,'root');M.applyTaskRemoval(b,plan,token);get(b).syncUpdatedAt=time(n);
 return plan;
}
function edit(b,n,child=false){const t=get(b);t.syncUpdatedAt=time(n);if(child){t.children.find(c=>c.id==='nested').notes='New child note';t.children.find(c=>c.id==='nested').syncUpdatedAt=time(n);}else t.notes='New root note';}
const outgoing=b=>S.outgoing(b,b.features.browserSync);
function check(payload,raw,deleted){
 const rows=payload.tasks.filter(t=>['root','child','nested'].includes(t.id));
 a.equal(rows.length,3);a.ok(rows.every(t=>!!t.archived===deleted));
 a.deepEqual(payload.wins,raw.wins);
 a.deepEqual(payload.settings.filter(t=>t.id.startsWith('tidy-timing:')),raw.settings.filter(t=>t.id.startsWith('tidy-timing:')));
 a.equal(S.importRaw(M.clone(payload)).tasks.some(t=>t.id==='root'),!deleted);
 a.equal(S.importRaw(M.clone(payload)).features.templates.some(t=>t.id==='saved'),true);
}
test('newest deletion or ordinary edit wins atomically in both merge directions',()=>{
 for(const child of [false,true])for(const newerDelete of [false,true]){
  const {raw,connect}=fixture(),one=connect('owner'),two=connect('andy');
  remove(one,newerDelete?20:10);edit(two,newerDelete?10:20,child);
  for(const [l,r] of [[outgoing(one),outgoing(two)],[outgoing(two),outgoing(one)]]){
   const payload=S.merge(raw,l,r).payload;check(payload,raw,newerDelete);
   if(!newerDelete)a.equal(payload.tasks.find(t=>t.id===(child?'nested':'root')).notes,child?'New child note':'New root note');
  }
 }
});
test('concurrent timestamped deletions choose newest removal identity and maintain full family',()=>{
 const {raw,connect}=fixture(),one=connect('owner'),two=connect('andy');
 remove(one,10,'older');remove(two,20,'newer');
 for(const [l,r] of [[outgoing(one),outgoing(two)],[outgoing(two),outgoing(one)]]){
  const payload=S.merge(raw,l,r).payload;check(payload,raw,true);
  a.equal(rawRoot(payload).androidTask.householdDeleted,'newer');
 }
 const newer=S.merge(raw,outgoing(one),outgoing(two)).payload;
 const accepted=S.accept(one,newer,one.features.browserSync);
 a.equal(get(accepted),undefined);
});
test('unknown timestamps, structural changes, and acknowledged tombstone edits stay protected',()=>{
 const {raw,connect}=fixture(),one=connect('owner'),two=connect('andy');
 remove(one,20);get(two).notes='Unknown time';
 a.throws(()=>S.merge(raw,outgoing(one),outgoing(two)),/Shared deletion overlaps/);
 edit(two,10);get(two).children.push(M.child({id:'extra',title:'New child'}));
 a.throws(()=>S.merge(raw,outgoing(one),outgoing(two)),/Shared deletion overlaps/);
 // Already acknowledged deletion: a stale archived edit and competing
 // attempted restore are not ordinary concurrent edits on a live family.
 const archived=S.merge(raw,outgoing(one),raw).payload;
 const restored=M.clone(archived),edited=M.clone(archived);
 for(const row of restored.tasks.filter(t=>['root','child','nested'].includes(t.id)))delete row.archived;
 delete rawRoot(restored).androidTask.householdDeleted;
 rawRoot(restored).androidTask.syncUpdatedAt=time(30);
 rawRoot(edited).notes='Changed archived record';rawRoot(edited).androidTask.syncUpdatedAt=time(40);
 a.throws(()=>S.merge(archived,restored,edited),/Shared deletion overlaps/);
});
test('two-device replay converges for either newest action, without duplicate records or extra awards',async()=>{
 for(const deleteWins of [false,true])for(const deleteFirst of [false,true]){
  const {raw,connect}=fixture();let shared=M.clone(raw),revision=0,one=connect('owner'),two=connect('andy');
  remove(one,deleteWins?20:10);edit(two,deleteWins?10:20,true);
  async function sync(b){
   const account=b.features.browserSync.account;
   const result=await S.synchronize(b,async()=>({account,house:'house',restoreEpoch:0,revision,payload:M.clone(shared)}),async(r,p)=>{a.equal(r.revision,revision);shared=M.clone(p);revision++;return true;});
   a.deepEqual(result.conflicts,[]);return result.accepted;
  }
  if(deleteFirst){one=await sync(one);two=await sync(two);}else{two=await sync(two);one=await sync(one);}
  one=await sync(one);two=await sync(two);
  check(shared,raw,deleteWins);
  for(const b of [one,two]){
   a.equal(b.tasks.filter(t=>t.id==='root'&&!t.archived).length,deleteWins?0:1);
   a.deepEqual(b.features.wins.map(w=>[w.id,w.points]).sort(),raw.wins.map(w=>[w.id,w.points]).sort());
  }
  const before=revision;one=await sync(one);two=await sync(two);a.equal(revision,before);
 }
});
