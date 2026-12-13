'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),C=require('../js/task-cleanup'),L=require('../js/quest-library'),TD=require('../js/task-data');
const stamp=n=>'2026-12-13T10:'+String(n).padStart(2,'0')+':00Z';
const task=(b,id)=>b.tasks.find(t=>t.id===id),row=(p,id)=>p.tasks.find(t=>t.id===id),def=(b,id)=>b.features.templates.find(t=>t.id===id);
const send=b=>S.outgoing(b,b.features.browserSync);
function fixture({done=true,chain=false,saved=false}={}){
 let b=M.board();
 for(const id of ['a','b','c','d','e']){
  if(saved)b.features.templates.push(M.task({id:'saved-'+id,title:'Clean sink '+id,room:'bathroom',syncUpdatedAt:stamp(0)}));
  M.add(b,M.task({id,title:'Clean sink',room:'bathroom',notes:'Note '+id,tools:'Tool '+id,templateId:saved?'saved-'+id:'',syncUpdatedAt:stamp(0)}));
  if(done)M.finish(b,id,true);
  task(b,id).syncUpdatedAt=stamp(0);
 }
 if(chain)consolidate(b,'a','b',1);
 const raw=S.project(b,{},'owner');
 return {raw,connect:account=>{const x=S.importRaw(M.clone(raw));x.features.browserSync={account,house:'house',base:M.clone(raw),native:S.snapshot(x),initial:false,restoreEpoch:0,retired:[],hidden:[]};return x;}};
}
function consolidate(b,keep,source,n){
 const plan=C.manualPlan(b,keep,source);a.equal(plan.reason,'');
 C.applyManual(b,keep,source,plan.signature);for(const id of [keep,source])task(b,id).syncUpdatedAt=stamp(n);
}
function savedMerge(b,keep,source,n){
 const p=L.previewSavedMerge(b,[keep,source],keep);L.mergeSaved(b,[keep,source],keep,p.signature,M);def(b,keep).syncUpdatedAt=stamp(n);
}
function checkHistory(raw,result){a.deepEqual(result.wins,raw.wins);a.equal(new Set(result.tasks.map(t=>t.id)).size,result.tasks.length);}
async function replay(raw,one,two,first='owner'){
 let shared=M.clone(raw),revision=0;
 async function sync(b){
  const account=b.features.browserSync.account;
  const result=await S.synchronize(b,async()=>({account,house:'house',restoreEpoch:0,revision,payload:M.clone(shared)}),async(r,p)=>{a.equal(r.revision,revision);shared=M.clone(p);revision++;return true;});
  a.deepEqual(result.conflicts,[]);return result.accepted;
 }
 if(first==='owner'){one=await sync(one);two=await sync(two);}else{two=await sync(two);one=await sync(one);}
 one=await sync(one);two=await sync(two);const before=revision;
 one=await sync(one);two=await sync(two);a.equal(revision,before);
 for(const b of [one,two])a.ok(S.equal(send(b),shared));
 return {shared,one,two};
}
test('connected operations: newest overlapping group wins and compatible independent group survives',async()=>{
 for(const first of ['owner','andy'])for(const middleNewer of [true,false]){
  const {raw,connect}=fixture(),one=connect('owner'),two=connect('andy');
  consolidate(one,'a','b',10);consolidate(one,'c','d',30);consolidate(two,'b','c',middleNewer?40:20);
  const {shared}=await replay(raw,one,two,first);
  if(middleNewer){a.deepEqual(row(shared,'b').androidTask.mergedTaskIds,['c']);a.deepEqual(S.importRaw(shared).tasks.map(t=>t.id).sort(),['a','b','d','e']);}
  else{a.deepEqual(row(shared,'a').androidTask.mergedTaskIds,['b']);a.deepEqual(row(shared,'c').androidTask.mergedTaskIds,['d']);a.deepEqual(S.importRaw(shared).tasks.map(t=>t.id).sort(),['a','c','e']);}
  checkHistory(raw,shared);
 }
});
test('competing merges with previously acknowledged lineage keep every original history identity',async()=>{
 for(const first of ['owner','andy']){
  const {raw,connect}=fixture({chain:true}),one=connect('owner'),two=connect('andy');
  consolidate(one,'a','c',10);consolidate(two,'c','a',20);
  const {shared,one:accepted}=await replay(raw,one,two,first);
  a.deepEqual(row(shared,'c').androidTask.mergedTaskIds.sort(),['a','b']);a.equal(row(shared,'a').androidTask.mergedInto,'c');
  a.equal(row(shared,'b').androidTask.mergedInto,'a');
  a.deepEqual(accepted.tasks.filter(t=>!t.archived).map(t=>t.id).sort(),['c','d','e']);
  a.equal(TD.selectCompletionRows(accepted,{taskId:'c'}).length,3);checkHistory(raw,shared);
 }
});
test('completion and Undo remain independent events when a valid consolidation overlaps them',()=>{
 for(const undo of [false,true])for(const mergeWins of [false,true]){
  const {raw,connect}=fixture({done:undo}),one=connect('owner'),two=connect('andy');
  consolidate(one,'a','b',mergeWins?20:10);
  M.finish(two,'b',!undo);task(two,'b').syncUpdatedAt=stamp(mergeWins?10:20);
  for(const [l,r] of [[send(one),send(two)],[send(two),send(one)]]){
   const result=S.merge(raw,l,r).payload,expected=send(two);
   a.equal(!!row(result,'b').archived,mergeWins);
   a.equal(row(result,'b').done,!undo);
   a.deepEqual(result.wins.map(w=>w.id).sort(),expected.wins.map(w=>w.id).sort());
   S.importRaw(M.clone(result));
  }
 }
});
test('newest deletion or stamped child addition selects a coherent family, preserving child identities',async()=>{
 for(const deletionWins of [true,false]){
  const {raw,connect}=fixture({done:false}),one=connect('owner'),two=connect('andy');
  M.applyTaskRemoval(one,M.taskRemovalPlan(one,'a'),'deletion');task(one,'a').syncUpdatedAt=stamp(deletionWins?20:10);
  task(two,'a').children.push(M.child({id:'new-child',title:'New subtask',syncUpdatedAt:stamp(deletionWins?10:20)}));task(two,'a').syncUpdatedAt=stamp(deletionWins?10:20);
  const {shared}=await replay(raw,one,two,'andy');
  a.equal(!!row(shared,'a').archived,deletionWins);a.equal(!!row(shared,'new-child').archived,deletionWins);
  checkHistory(raw,shared);
 }
});
test('competing saved merges and newer retired-definition edits use one active identity set',async()=>{
 for(const first of ['owner','andy'])for(const mergeWins of [true,false]){
  const {raw,connect}=fixture({saved:true}),one=connect('owner'),two=connect('andy');
  savedMerge(one,'saved-a','saved-b',mergeWins?20:10);
  def(two,'saved-b').notes='New saved note';def(two,'saved-b').syncUpdatedAt=stamp(mergeWins?10:20);
  const {shared,one:accepted}=await replay(raw,one,two,first);
  a.equal(!!def(accepted,'saved-b'),!mergeWins);
  if(mergeWins)a.equal(L.savedHistory(accepted,def(accepted,'saved-a')).points,2);
  else a.equal(def(accepted,'saved-b').notes,'New saved note');
  checkHistory(raw,shared);
 }
 const {raw,connect}=fixture({saved:true}),one=connect('owner'),two=connect('andy');
 savedMerge(one,'saved-a','saved-b',10);savedMerge(two,'saved-b','saved-a',20);
 const {shared,one:accepted}=await replay(raw,one,two);
 a.ok(!def(accepted,'saved-a'));a.equal(def(accepted,'saved-b').mergedSavedDefinitions[0].id,'saved-a');
 a.equal(L.savedHistory(accepted,def(accepted,'saved-b')).points,2);checkHistory(raw,shared);
});
test('timestamped shared photo replacement or removal converges and unknown chronology stays protected',async()=>{
 const image='data:image/png;base64,AAAA';
 for(const first of ['owner','andy']){
  const {raw,connect}=fixture(),one=connect('owner'),two=connect('andy');
  Object.assign(task(one,'a'),{image,imageShared:true,syncUpdatedAt:stamp(10)});
  Object.assign(task(two,'a'),{image:'',imageShared:true,syncUpdatedAt:stamp(20)});
  const {shared,one:accepted}=await replay(raw,one,two,first);
  a.equal(row(shared,'a').htmlTaskImage,'');a.equal(task(accepted,'a').image,'');checkHistory(raw,shared);
 }
});
