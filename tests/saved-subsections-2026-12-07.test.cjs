'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),L=require('../js/quest-library.js'),S=require('../js/sharing-model.js');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
function fixture(){
 const b=M.board();
 for(const [id,title,room,taskType] of [['a','Clean bath','bathroom','cleaning'],['b','Clean sink','bathroom','cleaning'],['c','Sort cupboard','bathroom','organising'],['d','Clean sink','kitchen','cleaning']])b.features.templates.push(M.task({id,title,room,taskType}));
 const t=M.task({id:'historical',title:'Clean bath',room:'bathroom',templateId:'a'});M.add(b,t);M.finish(b,t.id,true);
 b.features.questTimings.push({id:'attempt',taskId:t.id,durationMs:120000,room:'bathroom'});
 return b;
}
test('bulk assignment affects only selected saved definitions and case-insensitive grouping; blank removes grouping',()=>{
 const b=fixture(),before=M.clone(b);
 assert.equal(L.setSavedSubsection(b,['a','b'],'  Deep   clean '),2);
 assert.equal(L.setSavedSubsection(b,['d'],'DEEP CLEAN'),1);
 assert.deepEqual(L.savedSubsectionNames(b),['Deep clean']);
 const rows=L.roomSavedRows(b,'bathroom'),groups=L.savedSubsectionGroups(rows);
 assert.deepEqual(groups.map(g=>[g.name,g.rows.map(t=>t.id)]),[['Deep clean',['a','b']],['',['c']]]);
 assert.equal(L.setSavedSubsection(b,['b'],'Deep clean'),0);
 assert.equal(L.setSavedSubsection(b,['b'],''),1);
 assert.equal(b.features.templates.find(t=>t.id==='b').savedSubsection,undefined);
 assert.deepEqual(b.tasks,before.tasks);assert.deepEqual(b.features.wins,before.features.wins);assert.deepEqual(b.features.questTimings,before.features.questTimings);
});
test('sorting order inside each group, cross-room separation and unchanged task type',()=>{
 const b=fixture();L.setSavedSubsection(b,['a','b','c','d'],'Quick clean');
 const room=L.roomSavedRows(b,'bathroom','frequency');
 assert.deepEqual(L.savedSubsectionGroups(room)[0].rows.map(t=>t.id),room.map(t=>t.id));
 assert.equal(room.length,3);assert.equal(b.features.templates.find(t=>t.id==='c').taskType,'organising');
 assert.equal(L.libraryRows(b,{room:'kitchen'}).saved[0].savedSubsection,'Quick clean');
});
test('invalid stale selections and too-long names do not mutate any row',()=>{
 const b=fixture(),before=JSON.stringify(b);
 assert.throws(()=>L.setSavedSubsection(b,['a','absent'],'New'),/Select existing/);
 assert.throws(()=>L.setSavedSubsection(b,['a'],'x'.repeat(61)),/60 characters/);
 assert.throws(()=>L.setSavedSubsection(b,['a'],'New',{a:'old'}),/changed/);
 assert.equal(JSON.stringify(b),before);
});
test('saved subsection survives normalization, backup and shared projection but not active copies',()=>{
 const b=fixture();L.setSavedSubsection(b,['a','b'],'Deep clean');
 const raw=S.project(b,{},'synthetic'),restored=M.normalize(S.importRaw(raw)),backup=M.normalize(JSON.parse(JSON.stringify(b)));
 assert.equal(restored.features.templates.find(t=>t.id==='a').savedSubsection,'Deep clean');
 assert.equal(backup.features.templates.find(t=>t.id==='b').savedSubsection,'Deep clean');
 const copy=M.templateCopy(b.features.templates[0],'living');
 assert.equal(copy.savedSubsection,undefined);
});
test('independent concurrent saved edits preserve both device changes',()=>{
 const b=fixture(),base=S.project(b,{},'synthetic'),local=M.clone(b),remote=M.clone(b);
 L.setSavedSubsection(local,['a'],'Quick clean');remote.features.templates[1].notes='New notes';
 const mine=S.project(local,base,'synthetic'),theirs=S.project(remote,base,'synthetic');
 for(const result of [S.importRaw(S.merge(base,mine,theirs).payload),S.reconcile(b,local,remote)]){
  assert.equal(result.features.templates.find(t=>t.id==='a').savedSubsection,'Quick clean');
  assert.equal(result.features.templates.find(t=>t.id==='b').notes,'New notes');
  assert.deepEqual(result.features.wins.map(w=>[w.id,w.points]),b.features.wins.map(w=>[w.id,w.points]));
 }
 assert.equal(S.importRaw(S.merge(base,mine,base).payload).features.templates.find(t=>t.id==='a').savedSubsection,'Quick clean');
});
