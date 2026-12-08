'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../js/model.js'),TD=require('../js/task-data.js'),CARE=require('../js/care-system.js'),OCC=require('../js/occasional.js'),T=require('../js/quest-time-core.js');
const deps=b=>({M,CARE,OCC,owner:T.ownerOf(b)});
function undo(b,id){const p=TD.completionUndoPlan(b,id);assert.ok(p.allowed,p.reason);return TD.applyCompletionUndo(b,id,p.signature,deps(b));}
test('care and quick completion Undo removes selected record not most recent or task definition',()=>{
 const b=M.board(),t=M.task({id:'quick',title:'Quick',littleOften:true});M.add(b,t);
 CARE.complete(b,'cat',()=> 'care-old',new Date('2026-12-01T10:00:00Z'));CARE.complete(b,'cat',()=> 'care-new');
 CARE.littleOften(b,t.id,()=> 'quick-old');CARE.littleOften(b,t.id,()=> 'quick-new');
 const tasks=M.clone(b.tasks);
 assert.equal(undo(b,'care-old'),'care');assert.equal(undo(b,'quick-old'),'quick');
 assert.deepEqual(b.features.wins.map(w=>w.id),['care-new','quick-new']);assert.deepEqual(b.tasks,tasks);
});
test('occasional latest restores exact prior due date; older record blocked',()=>{
 const b=M.board(),t=M.task({id:'filter',title:'Filter',occasionKind:'occasional',nextDue:'2026-11-01',repeatMonths:3,calendarEnabled:true,calendarSchedule:{unit:'months',every:3,firstDue:'2026-11-01'}});M.add(b,t);
 const a=OCC.complete(b,t.id,M,new Date('2026-11-01T10:00:00Z')),due=t.nextDue,z=OCC.complete(b,t.id,M,new Date('2026-12-01T10:00:00Z'));
 assert.equal(TD.completionUndoPlan(b,a.id).allowed,false);
 assert.equal(undo(b,z.id),'occasional');assert.equal(t.nextDue,due);assert.equal(t.calendarSchedule.firstDue,due);assert.deepEqual(b.features.wins.map(w=>w.id),[a.id]);
});
test('ordinary Undo preserves other awards and saved attempt duration',()=>{
 const b=M.board(),t=M.task({id:'ordinary',title:'Ordinary'});M.add(b,t);M.finish(b,t.id,true);const id=t._completionIds[0];b.features.wins.push({id:'other',taskId:'other',points:1});
 b.features.questTimings.push({id:'timer',taskId:t.id,owner:T.ownerOf(b),durationMs:12345,completionWinIds:[id]});
 assert.equal(undo(b,id),'ordinary');assert.equal(t.done,false);assert.deepEqual(b.features.wins.map(w=>w.id),['other']);assert.equal(b.features.questTimings[0].durationMs,12345);
});
test('standard laundry only exact last step can undo; stale preview is rejected',()=>{
 const b=M.board(),l=b.features.laundry[0];M.laundry(b,l.slot);const first=l._undo.win,p=TD.completionUndoPlan(b,first);assert.equal(p.action,'laundry');
 M.laundry(b,l.slot);const second=l._undo.win,before=JSON.stringify(b);assert.equal(TD.completionUndoPlan(b,first).allowed,false);
 assert.throws(()=>TD.applyCompletionUndo(b,first,p.signature,deps(b)),/snapshot/);assert.equal(JSON.stringify(b),before);
 assert.equal(undo(b,second),'laundry');assert.equal(l.step,1);assert.deepEqual(b.features.wins.map(w=>w.id),[first]);
});
test('managed, ambiguous legacy, orphan and duplicate records fail closed',()=>{
 const b=M.board(),t=M.task({id:'managed',title:'Managed',scheduleMakerManaged:true,done:true,_completionIds:['managed-win']}),legacy=M.task({id:'legacy',title:'Legacy',done:true});b.tasks.push(t,legacy);
 for(const [id,taskId] of [['managed-win','managed'],['legacy-win','legacy'],['orphan','removed'],['dup','legacy'],['dup','legacy']])b.features.wins.push({id,taskId,rootId:taskId,points:1});
 const before=JSON.stringify(b);
 for(const id of ['managed-win','legacy-win','orphan','dup'])assert.equal(TD.completionUndoPlan(b,id).allowed,false,id);
 assert.equal(JSON.stringify(b),before);
});
test('care stale confirmation and duplicate IDs cannot remove any record',()=>{
 const b=M.board();CARE.complete(b,'cat',()=> 'care');const p=TD.completionUndoPlan(b,'care');b.features.wins[0].title='Changed';const before=JSON.stringify(b);
 assert.throws(()=>TD.applyCompletionUndo(b,'care',p.signature,deps(b)),/changed/);assert.equal(JSON.stringify(b),before);
});

test('removed ordinary subtask with explicit intact parent can undo historical award only',()=>{
 const b=M.board(),p=M.task({id:'parent',title:'Clean room',room:'kitchen',children:[M.child({id:'removed-child',title:'Old step'}),M.child({id:'remaining',title:'Other step'})]});
 M.add(b,p);M.completeChild(b,p.id,'removed-child',true);
 const id=p.children[0]._winId;
 p.children=p.children.filter(c=>c.id!=='removed-child');
 b.features.questTimings.push({id:'saved-time',taskId:'removed-child',owner:T.ownerOf(b),durationMs:45000,completionWinIds:[id]});
 b.features.wins.push({id:'other',taskId:'other',points:1});
 const original=JSON.stringify(p);
 assert.equal(undo(b,id),'historical-child');
 assert.equal(JSON.stringify(p),original);
 assert.deepEqual(b.features.wins.map(w=>w.id),['other']);
 assert.equal(b.features.questTimings[0].durationMs,45000);
 assert.deepEqual(b.features.questTimings[0].completionWinIds,[]);
});
test('removed child refuses ambiguous parent, managed workflow, active identity and stale review',()=>{
 const b=M.board(),p=M.task({id:'parent',room:'kitchen'});M.add(b,p);
 b.features.wins.push({id:'old',taskId:'missing',rootId:p.id,room:'kitchen',points:1});
 const plan=TD.completionUndoPlan(b,'old');assert.equal(plan.action,'historical-child');
 p._completionIds=['old'];assert.equal(TD.completionUndoPlan(b,'old').allowed,false);
 delete p._completionIds;
 p.occasionKind='occasional';assert.equal(TD.completionUndoPlan(b,'old').allowed,false);
 delete p.occasionKind;p.done=true;assert.equal(TD.completionUndoPlan(b,'old').allowed,false);p.done=false;
 p.notes='New instructions';const before=JSON.stringify(b);
 assert.throws(()=>TD.applyCompletionUndo(b,'old',plan.signature,deps(b)),/changed/);
 assert.equal(JSON.stringify(b),before);
});
test('custom laundry latest step Undo preserves other loads and restores only its snapshot',()=>{
 const b=M.board(),def=M.saveCustomCycle(b,'',{name:'Bedding',steps:['Wash','Dry','Put away'],reminderAfterFirst:true});
 const l=M.startCustomLoad(b,def.id),other=M.startCustomLoad(b,def.id);
 const first=M.completeCustomStep(b,l.id,Date.now()-7200000);
 const later=M.completeCustomStep(b,l.id,Date.now()-3600000);
 M.completeCustomStep(b,other.id,Date.now()-3600000);
 const otherBefore=JSON.stringify(other);
 assert.equal(TD.completionUndoPlan(b,first.id).allowed,false);
 assert.equal(undo(b,later.id),'custom-laundry');
 assert.equal(l.step,1);assert.equal(JSON.stringify(other),otherBefore);
 assert.ok(b.features.wins.some(w=>w.id===first.id));
});
