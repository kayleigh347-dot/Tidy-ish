'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),L=require('../js/quest-library'),S=require('../js/sharing-model');
const now=Date.parse('2026-12-15T19:00:00Z');
function fixture(){
 const b=M.board(),def=M.task({id:'qa-def',title:'Original saved',room:'bathroom',notes:'Saved notes',repeatDays:7,savedSubsection:'Weekly',children:[M.child({id:'qa-def-parent',title:'Sink'}),M.child({id:'qa-def-child',parentId:'qa-def-parent',title:'Taps',notes:'Saved tap instructions'})]});
 b.features.templates.push(def);const active=M.templateCopy(def,'kitchen',true),other=M.templateCopy(def,'living',false);M.add(b,active);M.add(b,other);return {b,def,active,other};
}
test('propagate only explicitly edited reusable fields, never room, state, schedule, assignment or unrelated notes',()=>{
 const {b,def,active,other}=fixture();active.notes='Room-specific note';active.children[1].notes='Room-only taps';const old=M.clone(active),next=M.clone(active),otherBefore=M.clone(other);
 next.title='New title';next.room='living';next.doing=false;next.assigned='Someone';next.warningEnabled=true;next.repeatDays=99;next.children[1].title='Polish taps';
 const before=M.clone(b),plan=L.planApplyLibraryEdit(b,old,next,M.clone(def),M);a.deepEqual(M.clone(b),before);a.deepEqual(plan.fields,['title','subtasks']);
 a.equal(L.applyLibraryEdit(b,old,next,M.clone(def),M,now),true);
 const saved=b.features.templates[0];a.equal(saved.title,'New title');a.equal(saved.room,'bathroom');a.equal(saved.repeatDays,7);a.equal(saved.doing,false);a.equal(saved.assigned,'');a.equal(saved.warningEnabled,false);a.equal(saved.notes,'Saved notes');a.equal(saved.savedSubsection,'Weekly');a.equal(saved.children[1].id,'qa-def-child');a.equal(saved.children[1].title,'Polish taps');a.equal(saved.children[1].notes,'Saved tap instructions');a.deepEqual(M.clone(other),otherBefore);a.deepEqual(M.clone(b.tasks),before.tasks);a.deepEqual(b.features.wins,before.features.wins);
 const entry=M.taskEditUndoEntry(b,saved.id,true,now);a.ok(entry);M.undoTaskEdit(b,saved.id,true,entry.token,now+1);a.deepEqual(b.features.templates[0],def);
});
test('nested additions and removal preserve matched definition IDs and never copy active runtime state',()=>{
 const {b,def,active}=fixture(),old=M.clone(active),next=M.clone(active);next.children[1].title='Clean taps';next.children.push(M.child({id:'new-occurrence-child',parentId:next.children[0].id,title:'Dry sink',done:true,startedAt:1,elapsed:5000,_winId:'runtime'}));
 L.applyLibraryEdit(b,old,next,def,M,now);
 const saved=b.features.templates[0],child=saved.children[2];a.notEqual(child.id,'new-occurrence-child');a.equal(child.parentId,'qa-def-parent');a.equal(child.done,false);a.equal(child.startedAt,0);a.equal(child.elapsed,0);a.equal(child._winId,undefined);a.equal(saved.children[1].id,'qa-def-child');
 const raw=S.project(b,{},'synthetic'),peer=S.importRaw(raw);a.deepEqual(peer.features.templates[0],saved);a.equal(peer.features.taskEditUndos.length,0);
 const token=M.taskEditUndoEntry(b,saved.id,true,now).token;M.undoTaskEdit(b,saved.id,true,token,now+1);a.deepEqual(b.features.templates[0].children,def.children);
});
test('ambiguous or diverged child paths fail closed; root-only edits remain possible',()=>{
 const {b,def,active}=fixture(),before=M.clone(active),next=M.clone(active);def.children[1].title='Different saved child';next.children[1].title='New child';
 const snapshot=M.clone(b);a.throws(()=>L.applyLibraryEdit(b,before,next,M.clone(def),M,now),/subtasks differ/);a.deepEqual(M.clone(b),snapshot);
 next.children=M.clone(before.children);next.title='New name';L.applyLibraryEdit(b,before,next,M.clone(def),M,now);a.equal(b.features.templates[0].children[1].title,'Different saved child');
 const x=fixture();x.def.children.push(M.child({title:'Sink'}));x.active.children.push(M.child({title:'Sink'}));const n=M.clone(x.active);n.children[0].title='Renamed';a.throws(()=>L.planApplyLibraryEdit(x.b,x.active,n,x.def,M),/same name/);
});
test('stale, hidden, merged, ambiguous links and duplicate definition names are rejected; no title-only linking',()=>{
 const {b,def,active}=fixture(),old=M.clone(active),next=M.clone(active);next.title='New name';const expected=M.clone(def);
 def.notes='Newer saved notes';a.throws(()=>L.applyLibraryEdit(b,old,next,expected,M,now),/changed or is unavailable/);
 b.features.hiddenTemplates=[def.id];a.equal(L.editableLinkedTemplate(b,active),null);b.features.hiddenTemplates=[];
 const duplicate=M.task({id:'duplicate',title:'New name',room:'bathroom'});b.features.templates.push(duplicate);a.throws(()=>L.planApplyLibraryEdit(b,old,next,def,M),/already exists/);
 duplicate.sourceTaskId=active.id;a.equal(L.editableLinkedTemplate(b,active),null);delete duplicate.sourceTaskId;
 def.mergedSavedDefinitions=[M.task({id:'merged'})];a.equal(L.editableLinkedTemplate(b,active),null);delete def.mergedSavedDefinitions;
 a.equal(L.editableLinkedTemplate(b,M.task({title:def.title,room:def.room})),null);
});
test('source-task link accepted, runtime-only edit produces no definition patch',()=>{
 const {b,def,active}=fixture();delete active.templateId;def.sourceTaskId=active.id;
 const next=M.clone(active);next.doing=false;next.done=true;next.room='living';a.equal(L.editableLinkedTemplate(b,active),def);a.deepEqual(L.planApplyLibraryEdit(b,active,next,def,M).fields,[]);a.equal(L.applyLibraryEdit(b,active,next,def,M,now),false);
});
