'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),C=require('../js/task-cleanup'),TD=require('../js/task-data');
const date=n=>'2026-12-13T10:'+String(n).padStart(2,'0')+':00.000Z';
function fixture(){
 const b=M.board();
 for(const [id,title,room] of [['a','Clean sink','bathroom'],['b','Clean sink','bathroom'],['c','Clean sink','kitchen']]){
  M.add(b,M.task({id,title,room,notes:id==='b'?'Original source note':'',syncUpdatedAt:date(0)}));
  M.finish(b,id,true);
 }
 const raw=S.project(b,{},'owner');
 const connect=account=>{const x=S.importRaw(M.clone(raw));x.features.browserSync={account,house:'house',base:M.clone(raw),native:S.snapshot(x),initial:false,restoreEpoch:0,retired:[],hidden:[]};return x;};
 return {raw,connect};
}
const edit=(b,id,fields,n)=>Object.assign(b.tasks.find(t=>t.id===id),fields,{syncUpdatedAt:date(n)});
function consolidate(b,n){
 const p=C.manualPlan(b,'a','b');C.applyManual(b,'a','b',p.signature);
 for(const id of ['a','b'])edit(b,id,{},n);
 return S.outgoing(b,b.features.browserSync);
}
const by=(raw,id)=>raw.tasks.find(t=>t.id===id);
test('newer routine edit on archived source preserves one consolidated task and all original awards',()=>{
 const {raw,connect}=fixture(),owner=connect('owner'),andy=connect('andy');
 const local=consolidate(owner,10);
 edit(andy,'b',{notes:'Newer source note',priority:1},20);
 const remote=S.outgoing(andy,andy.features.browserSync);
 for(const [l,r] of [[local,remote],[remote,local]]){
  const {payload,conflicts}=S.merge(raw,l,r);a.deepEqual(conflicts,[]);
  a.equal(payload.tasks.length,raw.tasks.length);a.equal(by(payload,'b').archived,true);
  a.equal(by(payload,'b').androidTask.mergedInto,'a');a.deepEqual(by(payload,'a').androidTask.mergedTaskIds,['b']);
  a.equal(by(payload,'b').notes,'Newer source note');a.equal(by(payload,'b').androidTask.priority,1);
  a.deepEqual(payload.wins,raw.wins);a.equal(TD.selectCompletionRows(S.importRaw(payload),{taskId:'a'}).length,2);
  a.deepEqual(S.importRaw(payload).tasks.map(t=>t.id).sort(),['a','c']);
 }
});
test('same field uses newest timestamp while independent metadata and merge lineage survive',()=>{
 const {raw,connect}=fixture(),owner=connect('owner'),andy=connect('andy');
 const local=consolidate(owner,10);
 edit(andy,'a',{notes:'Latest survivor note',priority:1},20);
 const remote=S.outgoing(andy,andy.features.browserSync);
 const payload=S.merge(raw,local,remote).payload;
 a.equal(by(payload,'a').notes,'Latest survivor note');a.equal(by(payload,'a').androidTask.priority,1);
 a.deepEqual(by(payload,'a').androidTask.mergedTaskIds,['b']);a.equal(by(payload,'b').archived,true);
 a.deepEqual(payload.wins,raw.wins);
});
test('ordinary simultaneous edits to same identity resolve newest conflicting field without a duplicate',()=>{
 const {raw,connect}=fixture(),a1=connect('owner'),a2=connect('andy');
 edit(a1,'a',{title:'Earlier title',priority:2},10);
 edit(a2,'a',{title:'Newer title',notes:'Independent note',priority:1},20);
 const payload=S.merge(raw,S.outgoing(a1,a1.features.browserSync),S.outgoing(a2,a2.features.browserSync)).payload;
 a.equal(by(payload,'a').text,'Newer title');a.equal(by(payload,'a').notes,'Independent note');a.equal(by(payload,'a').androidTask.priority,1);
 a.equal(payload.tasks.length,3);a.deepEqual(payload.wins,raw.wins);
});
test('global order and stamps alone no longer block consolidation; conflicting structural changes still stop',()=>{
 const {raw,connect}=fixture(),owner=connect('owner'),local=consolidate(owner,10),remote=M.clone(raw);
 by(remote,'b').order+=100;by(remote,'b').androidTask.syncUpdatedAt=date(20);
 const payload=S.merge(raw,local,remote).payload;a.equal(by(payload,'b').archived,true);
 const wrong=M.clone(raw);by(wrong,'b').androidTask.mergedInto='c';by(wrong,'b').archived=true;
 a.throws(()=>S.merge(raw,local,wrong),/merge destinations/);
 const changed=M.clone(raw);by(changed,'b').done=false;by(changed,'b').androidTask.syncUpdatedAt=date(20);
 a.throws(()=>S.merge(raw,local,changed),/cleanup overlaps/);
});
test('in-flight routine edit rebase keeps newest conflicting text and independent local change',()=>{
 const {connect}=fixture(),base=S.snapshot(connect('owner')),current=M.clone(base),incoming=M.clone(base);
 edit(current,'a',{title:'Older local title',notes:'Independent local note'},10);
 edit(incoming,'a',{title:'Newer remote title',priority:1},20);
 const merged=S.reconcile(base,current,incoming);
 const t=merged.tasks.find(t=>t.id==='a');a.equal(t.title,'Newer remote title');a.equal(t.notes,'Independent local note');a.equal(t.priority,1);a.equal(t.syncUpdatedAt,date(20));
 a.equal(merged.tasks.length,base.tasks.length);a.deepEqual(merged.features.wins,base.features.wins);
});


test('two simulated devices replay the edit and merge against one shared revision, then converge without extra rows or awards',async()=>{
 const {raw,connect}=fixture();let shared=M.clone(raw),revision=0;
 let owner=connect('owner'),andy=connect('andy');consolidate(owner,10);edit(andy,'b',{notes:'Latest source note',priority:1},20);
 async function sync(board){
  const account=board.features.browserSync.account;
  const result=await S.synchronize(board,async()=>({account,house:'house',restoreEpoch:0,revision,payload:M.clone(shared)}),async(remote,payload)=>{a.equal(remote.revision,revision);shared=M.clone(payload);revision++;return true;});
  a.deepEqual(result.conflicts,[]);return result.accepted;
 }
 andy=await sync(andy);owner=await sync(owner);andy=await sync(andy);
 for(const b of [owner,andy]){
  a.deepEqual(b.tasks.filter(t=>!t.archived).map(t=>t.id).sort(),['a','c']);
  a.deepEqual(b.tasks.find(t=>t.id==='a').mergedTaskIds,['b']);
  a.equal(TD.selectCompletionRows(b,{taskId:'a'}).length,2);
  a.deepEqual(b.features.wins.map(w=>w.id).sort(),raw.wins.map(w=>w.id).sort());
  a.ok(S.equal(S.outgoing(b,b.features.browserSync),shared));
 }
 a.equal(by(shared,'b').notes,'Latest source note');a.equal(shared.tasks.length,3);
 const before=revision;owner=await sync(owner);andy=await sync(andy);a.equal(revision,before);
});
