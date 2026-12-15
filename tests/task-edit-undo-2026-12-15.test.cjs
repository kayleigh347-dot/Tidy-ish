'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),L=require('../js/quest-library');
const now=Date.parse('2026-12-15T17:00:00Z'),day=86400000;
function fixture(){
 const b=M.board(),t=M.task({id:'qa-parent',title:'Original',room:'bathroom',children:[M.child({id:'qa-child',title:'Original child'}),M.child({id:'qa-child2',title:'Another child'})]});
 M.add(b,t);return {b,t:b.tasks[0]};
}
function edit(b,t,fn,template=false,at=now){const old=M.clone(t),order=b.doingOrder.slice();fn(t);a.equal(M.recordTaskEdit(b,old,t,template,at,order),true);return M.taskEditUndoEntry(b,t.id,template,at).token;}
test('metadata-only inverse patch preserves later completed subtasks, points, timer attempts and unrelated fields',()=>{
 const {b,t}=fixture(),token=edit(b,t,x=>{x.title='Renamed';x.children[0].title='Renamed child';x.estimate=8;x.wasParent=true;});
 M.completeChild(b,t.id,t.children[0].id,true);t.notes='Newer notes';b.features.questTimings.push({id:'attempt',taskId:t.children[0].id,durationMs:10000,at:new Date(now).toISOString()});
 const history=M.clone({wins:b.features.wins,questTimings:b.features.questTimings,done:t.children[0].done});
 M.undoTaskEdit(b,t.id,false,token,now+1);
 a.equal(t.title,'Original');a.equal(t.wasParent,true);a.equal(t.children[0].title,'Original child');a.equal(t.estimate,0);a.equal(t.notes,'Newer notes');a.deepEqual({wins:b.features.wins,questTimings:b.features.questTimings,done:t.children[0].done},history);
 a.equal(M.taskEditUndoEntry(b,t.id,false,now+1),null);
});
test('saved template edit undo survives reload and is not copied into shared payload or new task',()=>{
 const {b,t}=fixture(),saved=L.saveFromTask(b,t.id,M),token=edit(b,saved,x=>{x.title='Updated template';x.children[0].notes='Instructions';},true);
 const peer=S.importRaw(S.project(b,{},'synthetic'));a.equal(peer.features.taskEditUndos.length,0);
 const copy=M.normalize(M.clone(b));M.undoTaskEdit(copy,saved.id,true,token,now+5);
 a.equal(copy.features.templates[0].title,'Original');a.equal(copy.features.templates[0].children[0].notes,'');a.deepEqual(copy.tasks,b.tasks);a.deepEqual(copy.features.wins,b.features.wins);
});
test('expiry, stale tokens, later conflicting changes and profile changes block undo atomically',()=>{
 const {b,t}=fixture(),token=edit(b,t,x=>x.title='Renamed'),after=M.clone(b);
 a.throws(()=>M.undoTaskEdit(b,t.id,false,token,now+day),/no longer/);a.deepEqual(b,after);
 t.title='Third version';const stale=M.clone(b);a.throws(()=>M.undoTaskEdit(b,t.id,false,token,now+1),/changed again/);a.deepEqual(b,stale);
 t.title='Renamed';b.features.browserSync={account:'test',house:'different'};a.throws(()=>M.undoTaskEdit(b,t.id,false,token,now+1),/no longer/);
 delete b.features.browserSync;const token2=edit(b,t,x=>x.title='Fourth',false,now+2);a.throws(()=>M.undoTaskEdit(b,t.id,false,token,now+3),/no longer/);M.undoTaskEdit(b,t.id,false,token2,now+3);a.equal(t.title,'Renamed');
});
test('local structural undo restores original child IDs; newer completion and shared structural undo are blocked',()=>{
 const {b,t}=fixture(),ids=t.children.map(c=>c.id),token=edit(b,t,x=>{x.children.splice(0,1);x.children.push(M.child({id:'qa-added',title:'New'}));});
 M.undoTaskEdit(b,t.id,false,token,now+1);a.deepEqual(t.children.map(c=>c.id),ids);
 const token2=edit(b,t,x=>x.children.push(M.child({id:'qa-added2',title:'New'})),false,now+2);
 M.completeChild(b,t.id,'qa-added2',true);const before=M.clone(b);a.throws(()=>M.undoTaskEdit(b,t.id,false,token2,now+3),/changed|activity/);a.deepEqual(b,before);
 const c=fixture();c.b.features.browserSync={account:'synthetic',house:'house-a'};const st=edit(c.b,c.t,x=>x.children.push(M.child({title:'New'})));a.throws(()=>M.undoTaskEdit(c.b,c.t.id,false,st,now+1),/shared subtask/);
});
test('Doing Now undo reverts membership without erasing unrelated task ordering',()=>{
 const {b,t}=fixture();M.add(b,M.task({id:'other',title:'Other',room:'bathroom'}));M.select(b,'other',true);
 const old=M.clone(t),order=b.doingOrder.slice();M.select(b,t.id,true);M.recordTaskEdit(b,old,t,false,now,order);
 const token=M.taskEditUndoEntry(b,t.id,false,now).token;M.undoTaskEdit(b,t.id,false,token,now+1);a.equal(t.doing,false);a.deepEqual(b.doingOrder,order);
});
