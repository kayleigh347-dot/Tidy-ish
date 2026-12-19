'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../js/model.js'),L=require('../js/quest-library.js'),S=require('../js/sharing-model.js');
const fixture=()=>{
 const b=M.board(),t=M.task({id:'old',title:'Clean toilet',room:'bathroom',notes:'Old notes',children:[M.child({id:'old-child',title:'Seat'})]});
 M.add(b,t);M.finish(b,t.id,true);
 const template=L.saveFromTask(b,t.id,M);
 b.features.questTimings.push({id:'old-timing',taskId:t.id,room:t.room,durationMs:120000});
 return {b,t,template};
};
test('completed occurrence does not block add with matching saved identity; prior data and definition untouched',()=>{
 const {b,t,template}=fixture(),before=M.clone(b);
 const fresh=M.task({title:'Clean the toilet.',room:'bathroom',notes:'New instructions',children:[M.child({title:'New step'})]});
 L.prepareNewTask(b,fresh,template.id);M.add(b,fresh);
 assert.equal(fresh.templateId,template.id);assert.equal(b.tasks.length,2);
 assert.deepEqual(b.tasks.find(x=>x.id===t.id),before.tasks[0]);
 assert.deepEqual(b.features,before.features);
 assert.equal(L.hasActiveDuplicate(b,'Clean toilet','bathroom'),true);
 assert.throws(()=>L.prepareNewTask(b,M.task({title:'Clean toilet',room:'bathroom'})),/unfinished/);
 M.finish(b,fresh.id,true);
 assert.equal(L.savedHistory(b,template).wins.length,2);
 const raw=S.project(b,{},'synthetic'),restored=M.normalize(S.importRaw(raw));
 assert.ok(restored.tasks.find(t=>t.templateId===template.id));
});
test('active match after completed record cannot be missed; other room or side permitted',()=>{
 const {b,template}=fixture();
 b.tasks.push(M.task({id:'active',title:'Clean the toilet',room:'bathroom'}));
 assert.equal(L.hasActiveDuplicate(b,'Clean toilet','bathroom'),true);
 assert.throws(()=>L.prepareNewTask(b,M.task({title:'Clean toilet',room:'bathroom'}),template.id),/unfinished/);
 const elsewhere=M.task({title:'Clean toilet',room:'kitchen'});
 L.prepareNewTask(b,elsewhere,template.id);assert.equal(elsewhere.templateId,'');
 const side=M.task({title:'Clean toilet',room:'bathroom',side:true});
 L.prepareNewTask(b,side,template.id);assert.equal(side.templateId,'');
});
test('manual repeated unsaved task can be added, but no saved definition is guessed from ambiguous or special matches',()=>{
 const b=M.board(),old=M.task({title:'Wipe shelf',room:'living'});M.add(b,old);M.finish(b,old.id,true);
 const fresh=M.task({title:old.title,room:old.room});
 L.prepareNewTask(b,fresh);assert.equal(fresh.templateId,'');assert.equal(b.features.templates.length,0);
 const a=M.task({id:'a',title:old.title,room:old.room}),c=M.task({id:'c',title:old.title,room:old.room});
 b.features.templates.push(a,c);L.prepareNewTask(b,fresh);assert.equal(fresh.templateId,'');
 L.prepareNewTask(b,fresh,a.id);assert.equal(fresh.templateId,a.id);
 const changed=M.task({title:old.title,room:old.room,taskType:'organising'});L.prepareNewTask(b,changed,a.id);assert.equal(changed.templateId,'');
});
test('hidden legacy microwave import does not block a new saved task or alter history',()=>{
 const b=M.board(),O=require('../js/occasional'),source='task-kitchen-clean-microwave';
 const old=M.task({id:'tidy-occasional:'+source,occasionSourceId:source,occasionKind:'occasional',title:'Clean microwave',room:'kitchen',repeatMonths:2});
 M.add(b,old);const saved=M.task({title:old.title,room:old.room,sourceTaskId:old.id});b.features.templates.push(saved);
 const before=M.clone(b);
 assert.equal(O.suppressedDefault(old),true);
 assert.equal(L.hasActiveDuplicate(b,old.title,old.room),false);
 const draft=M.task({title:old.title,room:old.room});
 L.prepareNewTask(b,draft,saved.id);assert.equal(draft.templateId,saved.id);
 assert.deepEqual(b,before);
 const result=L.activateSavedBatch(b,[saved.id],old.room,M)[0];
 assert.equal(result.status,'added');assert.notEqual(result.taskId,old.id);
 assert.deepEqual(b.tasks.find(x=>x.id===old.id),before.tasks[0]);
 assert.deepEqual(b.features,before.features);
 assert.throws(()=>L.prepareNewTask(b,M.task({title:old.title,room:old.room}),saved.id),/unfinished/);
 assert.equal(L.activateSavedBatch(b,[saved.id],old.room,M)[0].status,'existing');
});
test('chosen legacy defaults and paused tasks remain protected against duplicates',()=>{
 const b=M.board(),old=M.task({id:'tidy-occasional:task-kitchen-clean-microwave',title:'Clean microwave',room:'kitchen',occasionKind:'occasional',baseScheduleChosen:true});
 M.add(b,old);const saved=M.task({title:old.title,room:old.room});b.features.templates.push(saved);
 assert.throws(()=>L.prepareNewTask(b,M.task({title:old.title,room:old.room}),saved.id),/unfinished/);
 assert.equal(L.savedActivationPlan(b,saved.id,old.room,M).status,'review');
 old.occasionKind='';old.paused=true;
 assert.match(L.savedActivationPlan(b,saved.id,old.room,M).reason,/Paused/);
});
