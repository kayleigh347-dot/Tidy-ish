'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),L=require('../js/quest-library'),S=require('../js/sharing-model');
const now=Date.parse('2026-12-16T16:00:00Z');
function fixture(){
 const b=M.board(),t=M.task({id:'saved',title:'Clean bathroom',room:'bathroom',children:[M.child({id:'parent',title:'Sink'}),M.child({id:'child',parentId:'parent',title:'Taps',notes:'Old',estimate:3}),M.child({id:'other',title:'Toilet'})]});
 b.features.templates.push(t);M.add(b,M.templateCopy(t,'bathroom'));return {b,t};
}
const fields={title:'Polish taps',notes:'Use soft cloth',tools:'Cloth',estimate:6.5,followupTitle:'Sort cloths'};
test('saved nested child fields edit in place, preserve identity, existing copies and history; local edit undo',()=>{
 const {b,t}=fixture(),before=M.clone(b);
 a.ok(L.editSavedChild(b,t.id,'child',M.clone(t),fields,M,now));
 const c=t.children[1];a.equal(c.id,'child');a.equal(c.parentId,'parent');for(const k of Object.keys(fields))a.equal(c[k],fields[k]);a.deepEqual(M.clone(t.children[2]),before.features.templates[0].children[2]);a.deepEqual(M.clone(b.tasks),before.tasks);a.deepEqual(b.features.wins,before.features.wins);
 const peer=S.importRaw(S.project(b,{},'synthetic'));a.deepEqual(peer.features.templates[0].children,t.children);a.equal(peer.features.taskEditUndos.length,0);
 const entry=M.taskEditUndoEntry(b,t.id,true,now);a.ok(entry);M.undoTaskEdit(b,t.id,true,entry.token,now+1);a.deepEqual(t,before.features.templates[0]);
});
test('stale, hidden, missing child and invalid values rejected without changes',()=>{
 const {b,t}=fixture(),expected=M.clone(t);t.notes='Newer notes';const snapshot=M.clone(b);
 a.throws(()=>L.editSavedChild(b,t.id,'child',expected,fields,M,now),/changed/);a.deepEqual(M.clone(b),snapshot);
 for(const [id,f] of [['missing',fields],['child',{...fields,title:' '}],['child',{...fields,title:'One\nTwo'}],['child',{...fields,estimate:-1}],['child',{...fields,estimate:Infinity}]]){a.throws(()=>L.editSavedChild(b,t.id,id,M.clone(t),f,M,now));a.deepEqual(M.clone(b),snapshot);}
 b.features.hiddenTemplates.push(t.id);a.throws(()=>L.editSavedChild(b,t.id,'child',M.clone(t),fields,M,now),/unavailable/);
});
test('no-op creates no Undo entry and changing one field does not recreate siblings',()=>{
 const {b,t}=fixture(),c=t.children[1],unchanged=Object.fromEntries(Object.keys(fields).map(k=>[k,c[k]]));
 a.equal(L.editSavedChild(b,t.id,c.id,M.clone(t),unchanged,M,now),false);a.equal(b.features.taskEditUndos.length,0);
 const parent=t.children[0];L.editSavedChild(b,t.id,c.id,M.clone(t),{...unchanged,notes:'New'},M,now);a.equal(t.children[0],parent);a.equal(t.children[1],c);
});
