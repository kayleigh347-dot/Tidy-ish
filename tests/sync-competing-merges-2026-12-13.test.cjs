'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),C=require('../js/task-cleanup'),TD=require('../js/task-data');
const time=n=>'2026-12-13T10:'+String(n).padStart(2,'0')+':00Z';
function fixture(){
 const b=M.board();
 for(const [id,room] of [['a','bathroom'],['b','bathroom'],['c','bathroom'],['d','kitchen']]){
  M.add(b,M.task({id,title:'Clean sink',room,notes:'Note '+id,tools:'Tool '+id,doing:id==='b',syncUpdatedAt:time(0)}));M.finish(b,id,true);b.tasks.find(t=>t.id===id).syncUpdatedAt=time(0);
 }
 const raw=S.project(b,{},'owner');
 const connect=account=>{const x=S.importRaw(M.clone(raw));x.features.browserSync={account,house:'house',base:M.clone(raw),native:S.snapshot(x),initial:false,restoreEpoch:0,retired:[],hidden:[]};return x;};
 return {raw,connect};
}
function mergeTasks(b,keep,source,n){
 const p=C.manualPlan(b,keep,source);a.equal(p.reason,'');C.applyManual(b,keep,source,p.signature);
 for(const id of [keep,source])b.tasks.find(t=>t.id===id).syncUpdatedAt=time(n);
 return S.outgoing(b,b.features.browserSync);
}
function check(payload,raw,keep,source){
 a.equal(payload.tasks.length,raw.tasks.length);
 const root=payload.tasks.find(t=>t.id===keep),retired=payload.tasks.find(t=>t.id===source);
 a.ok(!root.archived);a.deepEqual(root.androidTask.mergedTaskIds,[source]);a.ok(!root.androidTask.mergedInto);
 a.equal(retired.archived,true);a.equal(retired.androidTask.mergedInto,keep);a.ok(!retired.androidTask.mergedTaskIds?.length);
 a.equal(root.notes,'Note '+keep+'\nNote '+source);
 a.deepEqual(root.tools,['Tool '+keep,'Tool '+source]);
 a.deepEqual(payload.wins,raw.wins);
 const b=S.importRaw(M.clone(payload));
 a.deepEqual(b.tasks.map(t=>t.id).sort(),[keep,'c','d'].sort());
 a.equal(TD.selectCompletionRows(b,{taskId:keep}).length,2);
}
test('same original pair with competing survivors chooses newer complete merge in either order',()=>{
 const {raw,connect}=fixture(),one=connect('owner'),two=connect('andy');
 const l=mergeTasks(one,'a','b',10),r=mergeTasks(two,'b','a',20);
 for(const [x,y] of [[l,r],[r,l]]){const {payload,conflicts}=S.merge(raw,x,y);a.deepEqual(conflicts,[]);check(payload,raw,'b','a');}
});
test('unstamped extra edits stop; stamped newer coherent edits are accepted',()=>{
 const {raw,connect}=fixture(),one=connect('owner'),two=connect('andy');
 const l=mergeTasks(one,'a','b',10),r=mergeTasks(two,'b','c',20);
 const result=S.merge(raw,l,r).payload;
 a.deepEqual(S.importRaw(result).tasks.map(t=>t.id).sort(),['a','b','d']);
 a.deepEqual(result.tasks.find(t=>t.id==='b').androidTask.mergedTaskIds,['c']);
 a.deepEqual(result.wins,raw.wins);
 const modified=M.clone(r);modified.tasks.find(t=>t.id==='a').notes='Unrelated new edit';
 a.throws(()=>S.merge(raw,l,modified),/merge destinations|cleanup overlaps/);
 const x=connect('andy'),z=mergeTasks(x,'b','a',20);
 z.tasks.find(t=>t.id==='b').notes='Unexpected change';
 const edited=S.merge(raw,l,z).payload;
 a.equal(edited.tasks.find(t=>t.id==='b').notes,'Unexpected change');
 a.deepEqual(edited.tasks.find(t=>t.id==='b').androidTask.mergedTaskIds,['a']);
 a.deepEqual(edited.wins,raw.wins);
});
test('two simulated devices converge in both save orders with no replay or extra awards',async()=>{
 for(const first of ['owner','andy']){
  const {raw,connect}=fixture();let shared=M.clone(raw),revision=0,one=connect('owner'),two=connect('andy');
  mergeTasks(one,'a','b',10);mergeTasks(two,'b','a',20);
  async function sync(b){
   const account=b.features.browserSync.account;
   const result=await S.synchronize(b,async()=>({account,house:'house',restoreEpoch:0,revision,payload:M.clone(shared)}),async(r,p)=>{a.equal(r.revision,revision);shared=M.clone(p);revision++;return true;});
   a.deepEqual(result.conflicts,[]);return result.accepted;
  }
  if(first==='owner'){one=await sync(one);two=await sync(two);}else{two=await sync(two);one=await sync(one);}
  one=await sync(one);two=await sync(two);
  check(shared,raw,'b','a');
  for(const b of [one,two]){
   a.deepEqual(b.tasks.filter(t=>!t.archived).map(t=>t.id).sort(),['b','c','d']);
   a.equal(TD.selectCompletionRows(b,{taskId:'b'}).length,2);
   a.ok(S.equal(S.outgoing(b,b.features.browserSync),shared));
  }
  const before=revision;one=await sync(one);two=await sync(two);a.equal(revision,before);
 }
});
