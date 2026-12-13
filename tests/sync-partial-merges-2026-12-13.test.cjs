'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),C=require('../js/task-cleanup'),TD=require('../js/task-data');
const time=n=>'2026-12-13T10:'+String(n).padStart(2,'0')+':00Z';
function fixture(){
 const b=M.board();
 for(const [id,room] of [['a','bathroom'],['b','bathroom'],['c','bathroom'],['d','bathroom'],['e','kitchen']]){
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
const row=(raw,id)=>raw.tasks.find(t=>t.id===id);
function check(payload,raw,keep,source){
 a.equal(payload.tasks.length,raw.tasks.length);
 const active=S.importRaw(M.clone(payload));
 a.deepEqual(active.tasks.map(t=>t.id).sort(),raw.tasks.map(t=>t.id).filter(id=>id!==source).sort());
 a.deepEqual(row(payload,keep).androidTask.mergedTaskIds,[source]);
 a.equal(row(payload,source).archived,true);
 a.equal(row(payload,source).androidTask.mergedInto,keep);
 a.equal(row(payload,keep).notes,'Note '+keep+'\nNote '+source);
 for(const id of raw.tasks.map(t=>t.id).filter(id=>id!==keep&&id!==source)){
  a.ok(!row(payload,id).archived);a.ok(!row(payload,id).androidTask.mergedInto);a.ok(!row(payload,id).androidTask.mergedTaskIds?.length);
  a.equal(row(payload,id).notes,'Note '+id);
  a.deepEqual(row(payload,id).tools,['Tool '+id]);
 }
 a.deepEqual(payload.wins,raw.wins);a.equal(TD.selectCompletionRows(active,{taskId:keep}).length,2);
}
test('isolated partial overlap chooses exactly the newest requested group, not a larger union',()=>{
 for(const [left,right] of [[['a','b'],['b','c']],[['a','b'],['a','c']],[['a','b'],['c','b']]])for(const localWins of [true,false]){
  const {raw,connect}=fixture(),one=connect('owner'),two=connect('andy');
  const l=mergeTasks(one,...left,localWins?20:10),r=mergeTasks(two,...right,localWins?10:20);
  for(const [x,y] of [[l,r],[r,l]])check(S.merge(raw,x,y).payload,raw,...(localWins?left:right));
 }
});
test('connected merges and stamped edits resolve; untrusted chronology still stops',()=>{
 const {raw,connect}=fixture(),one=connect('owner'),two=connect('andy');
 const l=mergeTasks(one,'a','b',10),r=mergeTasks(two,'b','c',20);
 const extra=M.clone(r);row(extra,'a').notes='Unrelated edit';row(extra,'a').androidTask.syncUpdatedAt=time(30);
 const edited=S.merge(raw,l,extra).payload;
 a.equal(row(edited,'a').notes,'Unrelated edit');
 a.deepEqual(row(edited,'b').androidTask.mergedTaskIds,['c']);
 a.deepEqual(edited.wins,raw.wins);
 const invalid=M.clone(r);row(invalid,'b').androidTask.syncUpdatedAt='invalid';
 a.throws(()=>S.merge(raw,l,invalid),/merge destinations|cleanup overlaps/);
 const three=mergeTasks(one,'c','d',10);
 check(S.merge(raw,three,r).payload,raw,'b','c');
});
test('both offline save orders converge on newer partial group without replaying losing merge',async()=>{
 for(const first of ['owner','andy'])for(const newer of ['owner','andy']){
  const {raw,connect}=fixture();let shared=M.clone(raw),revision=0,one=connect('owner'),two=connect('andy');
  mergeTasks(one,'a','b',newer==='owner'?20:10);mergeTasks(two,'b','c',newer==='andy'?20:10);
  async function sync(b){
   const account=b.features.browserSync.account;
   const result=await S.synchronize(b,async()=>({account,house:'house',restoreEpoch:0,revision,payload:M.clone(shared)}),async(r,p)=>{a.equal(r.revision,revision);shared=M.clone(p);revision++;return true;});
   a.deepEqual(result.conflicts,[]);return result.accepted;
  }
  if(first==='owner'){one=await sync(one);two=await sync(two);}else{two=await sync(two);one=await sync(one);}
  one=await sync(one);two=await sync(two);
  const [keep,source]=newer==='owner'?['a','b']:['b','c'];
  check(shared,raw,keep,source);
  for(const b of [one,two]){
   a.deepEqual(b.tasks.filter(t=>!t.archived).map(t=>t.id).sort(),raw.tasks.map(t=>t.id).filter(id=>id!==source).sort());
   a.equal(TD.selectCompletionRows(b,{taskId:keep}).length,2);
   a.ok(S.equal(S.outgoing(b,b.features.browserSync),shared));
  }
  const before=revision;one=await sync(one);two=await sync(two);a.equal(revision,before);
 }
});
