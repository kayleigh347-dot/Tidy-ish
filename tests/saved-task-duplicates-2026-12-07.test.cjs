'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../js/model.js'),L=require('../js/quest-library.js'),S=require('../js/sharing-model.js');
const setup=()=>{
 const b=M.board(),r=M.task({id:'old-a',title:'Clean toilet',room:'bathroom'}),s=M.task({id:'old-b',title:'Clean toilet.',room:'bathroom'}),unlinked=M.task({id:'older',title:'Clean the toilet',room:'bathroom'});
 for(const t of [r,s,unlinked]){M.add(b,t);M.finish(b,t.id,true);}
 const a=M.task({id:'a',title:r.title,room:r.room,sourceTaskId:r.id}),c=M.task({id:'b',title:s.title,room:s.room,sourceTaskId:s.id}),d=M.task({id:'common:toilet',title:'Clean the toilet',room:r.room});
 b.features.templates.push(a,c,d,M.task({id:'elsewhere',title:r.title,room:'master'}),M.task({id:'distinct',title:'Clean toilet unit',room:'bathroom'}));
 b.features.questTimings.push({id:'attempt-1',taskId:r.id,room:r.room,owner:'local|member:Me',kind:'valid',at:new Date().toISOString(),durationMs:90000,completionWinIds:[r._completionIds[0]]});
 return {b,a,c,d,r,s,unlinked};
};
test('room-scoped exact variants detected, new duplicates blocked, different objects and rooms kept',()=>{
 const {b}=setup();assert.equal(L.savedDuplicateGroups(b).length,1);assert.equal(L.savedDuplicateGroups(b)[0].length,3);
 const t=M.task({title:'Clean THE toilet!',room:'bathroom'});M.add(b,t);
 assert.throws(()=>L.saveFromTask(b,t.id,M),/already exists/);
 assert.ok(!L.duplicateSaved(b,M.task({title:'Clean toilet seat',room:'bathroom'})));
});
test('merge all original points and unlinked matching occurrences while retaining events and timing bytes',()=>{
 const {b}=setup(),before=M.clone(b),review=L.reviewDuplicateGroups(b);
 assert.equal(review.plans.length,1);assert.equal(review.blocked.length,0);
 const p=review.plans[0];assert.equal(p.history.points,3);assert.equal(p.history.wins.length,3);assert.equal(p.history.attempts.length,1);
 const survivor=L.mergeSaved(b,[p.keep.id,...p.others.map(t=>t.id)],p.keep.id,p.signature,M);
 assert.equal(b.features.templates.length,3);assert.equal(L.savedHistory(b,survivor).points,3);
 assert.deepEqual(b.tasks,before.tasks);assert.deepEqual(b.features.wins,before.features.wins);assert.deepEqual(b.features.questTimings,before.features.questTimings);
 assert.equal(L.roomSavedRows(b,'bathroom').find(t=>t.id===survivor.id).recordedCompletions,3);
 const back=M.normalize(S.importRaw(S.project(b,{},'synthetic')));
 const restored=back.features.templates.find(t=>t.id===survivor.id);
 assert.equal(L.savedHistory(back,restored).points,3);
 L.undoSavedMerge(b,survivor.id,M);assert.equal(b.features.templates.length,before.features.templates.length);assert.deepEqual(b.features.wins,before.features.wins);assert.deepEqual(b.features.questTimings,before.features.questTimings);
});
test('select detailed survivor; preserve its children and conflicting detailed definitions for manual review',()=>{
 const {b,a,c}=setup();c.children=[M.child({id:'deep',title:'Scrub underneath'})];c.estimate=25;
 const review=L.reviewDuplicateGroups(b);assert.equal(review.plans[0].keep.id,c.id);
 a.children=[M.child({id:'other',title:'Clean cistern'})];
 assert.equal(L.reviewDuplicateGroups(b).blocked.length,1);
 const p=L.previewSavedMerge(b,[a.id,c.id],c.id);assert.equal(p.conflicts.length,1);
 const kept=L.mergeSaved(b,[a.id,c.id],c.id,p.signature,M);assert.equal(kept.children[0].id,'deep');assert.equal(kept.mergedSavedDefinitions[0].children[0].id,'other');
 L.undoSavedMerge(b,c.id,M);assert.ok(b.features.templates.some(t=>t.children?.some(x=>x.id==='other')));
});
test('block competing active occurrences, conflicting schedules and stale review',()=>{
 const {b,a,c,r,s}=setup();r.done=false;s.done=false;assert.throws(()=>L.previewSavedMerge(b,[a.id,c.id],a.id),/More than one active/);
 r.done=true;s.done=true;c.repeatDays=7;assert.throws(()=>L.previewSavedMerge(b,[a.id,c.id],a.id),/Different schedules/);
 c.repeatDays=0;const p=L.previewSavedMerge(b,[a.id,c.id],a.id);c.title='Changed';assert.throws(()=>L.mergeSaved(b,[a.id,c.id],a.id,p.signature,M),/changed/);
});
test('merged activation reuses existing occurrence and template copies omit merge metadata',()=>{
 const {b,a,c,d}=setup();const p=L.previewSavedMerge(b,[a.id,c.id,d.id],a.id);
 const t=L.mergeSaved(b,[a.id,c.id,d.id],a.id,p.signature,M);const count=b.tasks.length;
 L.activateSaved(b,t.id,['bathroom'],false,M);L.activateSaved(b,t.id,['bathroom'],true,M);
 assert.equal(b.tasks.length,count);assert.equal(b.tasks.filter(r=>r.room==='bathroom'&&!r.done).length,1);
 const copy=M.templateCopy(t,'kitchen');assert.equal(copy.mergedSavedDefinitions,undefined);assert.equal(copy.savedMergeUndo,undefined);
});
test('new client refuses concurrent divergent saved-definition updates rather than overwriting merge lineage',()=>{
 const {b,a,c,d}=setup(),base=S.project(b,{},'synthetic'),local=M.clone(b),remote=M.clone(b);
 const p=L.previewSavedMerge(local,[a.id,c.id,d.id],a.id);L.mergeSaved(local,[a.id,c.id,d.id],a.id,p.signature,M);
 remote.features.templates.find(t=>t.id===c.id).notes='Other device edit';
 const mine=S.project(local,base,'synthetic'),theirs=S.project(remote,base,'synthetic');
 assert.throws(()=>S.merge(base,mine,theirs),/merge conflicts/i);
 assert.throws(()=>S.reconcile(b,local,remote),/merge conflicts/i);
 assert.equal(S.merge(base,mine,base).payload.settings.find(r=>r.id==='tidy-html-quest-definitions-v1').data.templates.length,3);
});
