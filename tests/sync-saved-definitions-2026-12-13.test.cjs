'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model'),L=require('../js/quest-library'),S=require('../js/sharing-model');
const stamp=n=>'2026-12-13T10:'+String(n).padStart(2,'0')+':00.000Z';
const get=(b,id)=>b.features.templates.find(t=>t.id===id);
const row=(raw,id)=>raw.settings.find(t=>t.id==='tidy-html-quest-definitions-v1').data.templates.find(t=>t.id===id);
function fixture(){
 const b=M.board();
 for(const [id,title,room] of [['a','Clean bath','bathroom'],['b','Clean the bath','bathroom'],['c','Wipe taps','bathroom'],['d','Wipe counter','kitchen']]){
  b.features.templates.push(M.task({id,title,room,syncUpdatedAt:stamp(0)}));
  const t=M.task({id:'old-'+id,title,room,templateId:id});M.add(b,t);M.finish(b,t.id,true);
 }
 const raw=S.project(b,{},'owner');
 const connect=account=>{const x=S.importRaw(M.clone(raw));x.features.browserSync={account,house:'house',base:M.clone(raw),native:S.snapshot(x),initial:false,restoreEpoch:0,retired:[],hidden:[]};return x;};
 return {raw,connect};
}
const edit=(b,id,fields,n)=>Object.assign(get(b,id),fields,{syncUpdatedAt:stamp(n)});
test('same saved definition: newest conflicting field wins, unrelated fields and distinct identities preserved',()=>{
 const {raw,connect}=fixture(),local=connect('owner'),remote=connect('andy');
 edit(local,'a',{notes:'older',savedSubsection:'Deep clean'},10);
 edit(remote,'a',{notes:'newer',estimate:10},20);
 edit(local,'c',{title:'Wipe all taps'},10);edit(remote,'d',{notes:'Other room'},20);
 const mine=S.outgoing(local,local.features.browserSync),theirs=S.outgoing(remote,remote.features.browserSync);
 for(const [l,r] of [[mine,theirs],[theirs,mine]]){
  const result=S.merge(raw,l,r).payload;
  a.equal(row(result,'a').notes,'newer');a.equal(row(result,'a').savedSubsection,'Deep clean');a.equal(row(result,'a').estimate,10);
  a.equal(row(result,'c').title,'Wipe all taps');a.equal(row(result,'d').notes,'Other room');
  a.deepEqual(result.wins,raw.wins);
  a.equal(result.settings.find(t=>t.id==='tidy-html-quest-definitions-v1').data.templates.length,4);
 }
});
test('independent saved merge and edit converge on both simulated devices, including hide and tool changes',async()=>{
 const {raw,connect}=fixture();let shared=M.clone(raw),revision=0,owner=connect('owner'),andy=connect('andy');
 const p=L.previewSavedMerge(owner,['a','b'],'a');L.mergeSaved(owner,['a','b'],'a',p.signature,M);edit(owner,'a',{},10);
 edit(andy,'d',{notes:'Keep this edit'},20);
 owner.features.hiddenTemplates.push('c');andy.features.hiddenTemplates.push('d');
 owner.features.tools.push('Owner tool');andy.features.tools.push('Andy tool');
 async function sync(b){
  const account=b.features.browserSync.account;
  const result=await S.synchronize(b,async()=>({account,house:'house',restoreEpoch:0,revision,payload:M.clone(shared)}),async(r,p)=>{a.equal(r.revision,revision);shared=M.clone(p);revision++;return true;});
  a.deepEqual(result.conflicts,[]);return result.accepted;
 }
 andy=await sync(andy);owner=await sync(owner);andy=await sync(andy);
 for(const b of [owner,andy]){
  a.deepEqual(b.features.templates.map(t=>t.id).sort(),['a','c','d']);
  a.equal(get(b,'d').notes,'Keep this edit');a.equal(get(b,'a').mergedSavedDefinitions[0].id,'b');
  a.equal(L.savedHistory(b,get(b,'a')).points,2);
  a.ok(b.features.hiddenTemplates.includes('c')&&b.features.hiddenTemplates.includes('d'));
  a.ok(b.features.tools.includes('Owner tool')&&b.features.tools.includes('Andy tool'));
  a.deepEqual(b.features.wins.map(w=>w.id).sort(),raw.wins.map(w=>w.id).sort());
 }
 const before=revision;owner=await sync(owner);andy=await sync(andy);a.equal(revision,before);
});
test('in-flight rebase preserves separate changes and never revives retired identity',()=>{
 const {connect}=fixture(),base=S.snapshot(connect('owner')),local=M.clone(base),remote=M.clone(base);
 edit(local,'c',{notes:'Local'},10);edit(remote,'d',{savedSubsection:'Other'},20);
 local.features.hiddenTemplates.push('c');remote.features.hiddenTemplates.push('d');
 const result=S.reconcile(base,local,remote);a.equal(get(result,'c').notes,'Local');a.equal(get(result,'d').savedSubsection,'Other');
 a.deepEqual(result.features.hiddenTemplates.sort(),['c','d']);
 const p=L.previewSavedMerge(remote,['a','b'],'a');L.mergeSaved(remote,['a','b'],'a',p.signature,M);
 edit(local,'b',{notes:'Retired changed'},10);
 a.throws(()=>S.reconcile(base,local,remote),/merge conflicts/);
});
test('saved template edits receive timestamps without changing untouched definitions or task history',()=>{
 const {connect}=fixture(),board=connect('owner'),next=M.clone(board);
 get(next,'a').savedSubsection='Quick clean';get(next,'c').notes='New';
 const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8').split('\n').find(x=>x.startsWith('function stampTaskEdits('));
 const ctx={board,M,Date:class extends Date{constructor(...args){super(...(args.length?args:[stamp(30)]));}}};
 vm.runInNewContext(src,ctx);ctx.stampTaskEdits(next);
 a.equal(get(next,'a').syncUpdatedAt,stamp(30));a.equal(get(next,'c').syncUpdatedAt,stamp(30));
 a.equal(get(next,'b').syncUpdatedAt,get(board,'b').syncUpdatedAt);
 a.deepEqual(next.tasks,M.clone(board.tasks));a.deepEqual(next.features.wins,board.features.wins);
});
test('newest coherent schedule wins, unknown edit chronology remains protected',()=>{
 const {raw,connect}=fixture(),local=connect('owner'),remote=connect('andy');
 edit(local,'a',{repeatDays:7},10);edit(remote,'a',{repeatMonths:2},20);
 const saved=row(S.merge(raw,S.outgoing(local,local.features.browserSync),S.outgoing(remote,remote.features.browserSync)).payload,'a');
 a.equal(saved.repeatMonths,2);a.equal(saved.repeatDays,get(remote,'a').repeatDays);
 const x=connect('owner'),y=connect('andy');delete get(x,'a').syncUpdatedAt;delete get(y,'a').syncUpdatedAt;get(x,'a').notes='one';get(y,'a').notes='two';
 a.throws(()=>S.merge(raw,S.outgoing(x,x.features.browserSync),S.outgoing(y,y.features.browserSync)),/edit order is unknown/);
});
