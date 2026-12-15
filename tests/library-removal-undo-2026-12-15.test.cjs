'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),M=require('../js/model'),L=require('../js/quest-library'),S=require('../js/sharing-model');
const now=Date.parse('2026-12-15T17:00:00Z'),day=86400000;
function fixture(){
 const b=M.board(),t=M.task({id:'qa-task',title:'Wipe shelf',room:'bathroom',createdAt:new Date(now-day).toISOString()}),u=M.task({id:'qa-saved',title:'Clean bath',room:'bathroom',createdAt:new Date(now-day).toISOString()});
 b.tasks.push(t);b.features.templates.push(u);b.features.wins.push({id:'qa-win',taskId:t.id,rootId:t.id,title:t.title,room:t.room,at:new Date(now-day).toISOString(),points:1,person:'Me'});
 return b;
}
test('saved remove and undo preserve active occurrences and original points; timestamp survives shared and local copies',()=>{
 const b=fixture(),before=M.clone(b),s=b.features.templates[0];L.hideSaved(b,s.id,now);
 a.equal(L.roomSavedRows(b,'bathroom').length,0);a.equal(L.libraryRemovedRows(b,'saved',now)[0].recent,true);
 const raw=S.project(b,{},'synthetic'),peer=S.importRaw(raw),restored=M.normalize(M.clone(b));
 for(const copy of [peer,restored]){a.equal(L.libraryRemovedRows(copy,'saved',now)[0].at,now);L.undoLibraryRemoval(copy,'saved',s.id,now,now+1);a.equal(L.roomSavedRows(copy,'bathroom').length,1);a.equal(copy.features.templates[0].libraryRemovedAt,undefined);}
 a.deepEqual(b.tasks,before.tasks);a.deepEqual(b.features.wins,before.features.wins);a.equal(M.templateCopy(s,'bathroom').libraryRemovedAt,undefined);
});
test('expiry and stale saved undo fail closed; old hidden definition can still be explicitly restored',()=>{
 const b=fixture(),id=b.features.templates[0].id;L.hideSaved(b,id,now);
 a.throws(()=>L.undoLibraryRemoval(b,'saved',id,now,now+day),/no longer/);
 a.equal(L.libraryRemovedRows(b,'saved',now+day)[0].recent,false);L.restoreHiddenSaved(b,id,now);
 L.hideSaved(b,id,now+day);a.throws(()=>L.undoLibraryRemoval(b,'saved',id,now,now+day+1),/no longer/);
 L.restoreHiddenSaved(b,id,now+day);b.features.hiddenTemplates=[id];a.equal(L.libraryRemovedRows(b,'saved',now)[0].recent,false);L.restoreHiddenSaved(b,id,undefined);a.equal(b.features.hiddenTemplates.length,0);
});
test('custom removal local undo survives reload; no points or tasks removed; expired custom entries cannot return',()=>{
 const b=fixture(),id=b.tasks[0].id,before=M.clone(b);L.hideCustom(b,id,now);
 a.equal(L.libraryRows(b,{now}).custom.length,0);a.equal(L.libraryRemovedRows(b,'custom',now).length,1);
 const copy=M.normalize(M.clone(b));L.undoLibraryRemoval(copy,'custom',id,now,now+1);
 a.equal(L.libraryRows(copy,{now}).custom.length,1);a.deepEqual(copy.features.wins,before.features.wins);a.deepEqual(copy.tasks,before.tasks);
 a.equal(L.libraryRemovedRows(b,'custom',now+day).length,0);a.throws(()=>L.undoLibraryRemoval(b,'custom',id,now,now+day),/no longer/);
 const almost=fixture();almost.tasks[0].createdAt=new Date(now-30*day+100).toISOString();L.hideCustom(almost,id,now);a.equal(L.libraryRemovedRows(almost,'custom',now+100).length,0);
 a.equal(S.importRaw(S.project(b,{},'synthetic')).features.customLibraryRemovals.length,0);
});
test('removed tasks are excluded from active saved list and bottom section keeps original undo identities',()=>{
 const s=fs.readFileSync(require.resolve('../js/app.js'),'utf8');a.match(s,/rows\.saved\.filter\(t=>!t.hidden\)/);a.match(s,/libraryRemovalSection\(custom\?'custom':'saved'\)/);a.match(s,/data-removed-at=/);a.match(s,/library-undo-removal/);
});
