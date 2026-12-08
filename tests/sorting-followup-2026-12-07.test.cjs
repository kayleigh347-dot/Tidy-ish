'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),S=require('../js/sharing-model.js');
const setup=()=>{
 const b=M.board(),root=M.task({id:'root',title:'Tidy desk',room:'kitchen',children:[M.child({id:'child',title:'Gather papers',followupTitle:'Sort the papers'}),M.child({id:'second',title:'Wipe desk'})]});M.add(b,root);
 return {b,root,child:root.children[0]};
};
const generated=b=>b.tasks.filter(t=>t.generatedFromWinId);
test('ordinary leaf creates one optional sorting task in the same room for its exact win',()=>{
 const {b,root,child}=setup();M.completeChild(b,root.id,child.id,true);
 const win=child._winId,f=generated(b)[0];assert.equal(f.id,'sorting-followup:'+win);assert.equal(f.generatedFromWinId,win);
 assert.equal(f.title,'Sort the papers');assert.equal(f.room,root.room);assert.equal(f.doing,false);assert.equal(b.features.wins.length,1);
 M.completeChild(b,root.id,child.id,true);assert.equal(generated(b).length,1);
 M.completeChild(b,root.id,'second',true);assert.equal(generated(b).length,1);assert.equal(b.features.wins.length,2);
 M.finish(b,root.id,false);assert.equal(generated(b).length,1,'earlier child follow-up survives undo of final child');assert.equal(child.done,true);
 M.completeChild(b,root.id,child.id,false);assert.equal(generated(b).length,0);assert.equal(b.features.wins.length,0);
});
test('whole task completion creates leaf follow-ups; whole-task Undo removes only the exact untouched generated tasks',()=>{
 const {b,root,child}=setup();
 root.children[1].followupTitle='Put cloth away';
 M.finish(b,root.id,true);assert.equal(generated(b).length,2);assert.equal(b.features.wins.length,2);
 const first=generated(b).find(t=>t.generatedFrom===child.id);first.touched=true;first.title='Already edited sorting task';
 M.finish(b,root.id,false);assert.deepEqual(generated(b).map(t=>t.id),[first.id]);assert.equal(first.title,'Already edited sorting task');assert.equal(b.features.wins.length,0);
});
test('later completion cannot delete older generated task; completed follow-ups do not prevent later new ones',()=>{
 const {b,root,child}=setup();M.completeChild(b,root.id,child.id,true);
 const old=generated(b)[0],oldEvent=old.generatedFromWinId;M.finish(b,old.id,true);
 M.completeChild(b,root.id,child.id,false);assert.ok(b.tasks.includes(old));assert.ok(old.done);
 M.completeChild(b,root.id,child.id,true);const fresh=generated(b).find(t=>t.id!==old.id);
 assert.ok(fresh);assert.notEqual(fresh.generatedFromWinId,oldEvent);
 M.undoCompletion(b,fresh.generatedFromWinId);
 assert.deepEqual(generated(b).map(t=>t.id),[old.id]);
});
test('existing unfinished follow-up is reused as outstanding work; legacy unlinked records never guessed or removed',()=>{
 const {b,root,child}=setup();const legacy=M.task({id:'legacy',title:'Prior sorting work',generatedFrom:child.id});M.add(b,legacy);
 M.completeChild(b,root.id,child.id,true);assert.equal(generated(b).length,0);
 M.completeChild(b,root.id,child.id,false);assert.ok(b.tasks.includes(legacy));
 M.completeChild(b,root.id,child.id,true);assert.equal(generated(b).length,0);
});
test('worked on, selected, edited, timed and nested follow-ups are preserved by Undo',()=>{
 for(const progress of ['doing','elapsed','touched','children','attempt']){
  const {b,root,child}=setup();M.completeChild(b,root.id,child.id,true);const f=generated(b)[0];
  if(progress==='doing')M.select(b,f.id,true);
  if(progress==='elapsed')f.elapsed=1000;
  if(progress==='touched')f.touched=true;
  if(progress==='children')f.children.push(M.child({title:'New work'}));
  if(progress==='attempt')b.features.questTimings.push({id:'saved-attempt',taskId:f.id});
  M.completeChild(b,root.id,child.id,false);assert.ok(b.tasks.includes(f),progress);
 }
});
test('event link round-trips and acknowledged Undo retires exact generated task; concurrent remote edit preserved',()=>{
 const {b,root,child}=setup();M.completeChild(b,root.id,child.id,true);
 const f=generated(b)[0],raw=S.project(b,{},'synthetic'),imported=S.importRaw(raw);
 assert.equal(generated(imported)[0].generatedFromWinId,f.generatedFromWinId);
 imported.features.browserSync={account:'synthetic',house:'synthetic-house',base:raw,native:S.snapshot(imported),retired:[],hidden:[],initial:false};
 const next=M.clone(imported);M.completeChild(next,root.id,child.id,false);S.transition(imported,next);
 const outgoing=S.outgoing(next,next.features.browserSync);
 assert.ok(!outgoing.tasks.some(t=>t.id===f.id));assert.ok(next.features.browserSync.retired.includes('tasks/'+f.id));
 const remote=M.clone(raw);remote.tasks.find(t=>t.id===f.id).text='Edited on second device';
 const merged=S.merge(raw,outgoing,remote);assert.equal(merged.payload.tasks.find(t=>t.id===f.id).text,'Edited on second device');
});
test('task-edit stamp marks generated work touched, ordinary tasks unaffected, template copies do not inherit event links',()=>{
 const {b,root,child}=setup();M.completeChild(b,root.id,child.id,true);
 const f=generated(b)[0],next=M.clone(b);next.tasks.find(t=>t.id===f.id).messImpact='big';
 const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8').split('\n').find(x=>x.startsWith('function stampTaskEdits('));
 const ctx={board:b,M,Date};vm.runInNewContext(src,ctx);ctx.stampTaskEdits(next);
 assert.equal(next.tasks.find(t=>t.id===f.id).touched,true);assert.equal(next.tasks.find(t=>t.id===root.id).touched,false);
 assert.equal(M.templateCopy(f,'kitchen').generatedFromWinId,undefined);
});
