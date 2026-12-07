const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const M=require('../js/model.js');

const utc=(y,m,d,h=0,min=0,s=0,ms=0)=>new Date(Date.UTC(y,m,d,h,min,s,ms));

test('Monday cleaning-day completions stay visible until Wednesday 03:00 UK',()=>{
 const board=M.board(),old=M.task({id:'old-done',title:'Older completion',done:true,completedAt:utc(2026,11,7,10).toISOString()}),latest=M.task({id:'latest-done',title:'Latest completion',done:true,completedAt:utc(2026,11,8,10).toISOString()}),active=M.task({id:'still-open',title:'Still open'});
 board.tasks.push(old,latest,active);board.features.wins.push({id:'old-win',taskId:old.id,title:old.title,at:old.completedAt},{id:'latest-win',taskId:latest.id,title:latest.title,at:latest.completedAt});
 const before=JSON.stringify(board),cutoff=utc(2026,11,9,3).getTime();
 assert.equal(M.taskCompletionExpiresAt(board,old),cutoff);
 assert.equal(M.isTaskCompletionVisible(board,old,cutoff-1),true);
 assert.equal(M.isTaskCompletionVisible(board,old,cutoff),false);
 assert.deepEqual(M.orderTaskList(board,[old,latest,active],cutoff-1).map(t=>t.id),[active.id,latest.id,old.id]);
 assert.deepEqual(M.orderTaskList(board,[old,latest,active],cutoff).map(t=>t.id),[active.id,latest.id]);
 assert.equal(M.nextTaskCompletionExpiry(board,cutoff-1),cutoff);
 assert.equal(M.nextTaskCompletionExpiry(board,cutoff),M.taskCompletionExpiresAt(board,latest));
 assert.equal(JSON.stringify(board),before,'hiding old task cards must not delete task or completion history');
 const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
 assert.match(app,/return M\.orderTaskList\(board,list,Date\.now\(\)\)/);
 assert.match(app,/M\.orderChildList\(board,t,parent,Date\.now\(\)\)/);
 assert.match(app,/nextCompletionExpiry=M\.nextTaskCompletionExpiry\(board,now\);if\(expiryPassed\)\{render\(\);return;\}/);
});

test('an active top-level task retains completed descendants at every depth past 3am; parent completion restores normal expiry',()=>{
 const board=M.board(),older=M.child({id:'child-old',title:'Wipe counters',done:true}),newer=M.child({id:'child-new',title:'Polish tap',done:true}),active=M.child({id:'child-active',title:'Rinse cloth'}),nested=M.child({id:'child-nested-old',parentId:older.id,title:'Clean behind toaster',done:true}),deep=M.child({id:'child-deep-old',parentId:nested.id,title:'Wipe crumbs',done:true}),parent=M.task({id:'parent',title:'Kitchen reset',children:[older,newer,active,nested,deep]});
 board.tasks.push(parent);board.features.wins.push(
  {id:'child-old-win',taskId:older.id,rootId:parent.id,at:utc(2026,11,7,11).toISOString(),points:1},
  {id:'child-new-win',taskId:newer.id,rootId:parent.id,at:utc(2026,11,8,10).toISOString(),points:1},
  {id:'child-nested-win',taskId:nested.id,rootId:parent.id,at:utc(2026,11,6,10).toISOString(),points:1},
  {id:'child-deep-win',taskId:deep.id,rootId:parent.id,at:utc(2026,11,5,10).toISOString(),points:1}
 );
 const now=utc(2026,11,9,4).getTime(),before=JSON.stringify(board);
 assert.equal(M.isTaskCompletionVisible(board,older,now),false,'the direct completion is past its own expiry');
 assert.equal(M.isTaskCompletionVisible(board,nested,now),false,'the nested completion is past its own expiry');
 assert.deepEqual(M.orderChildList(board,parent,'',now).map(c=>c.id),[active.id,newer.id,older.id],'active siblings stay first and stale completed children remain visible while the root is active');
 assert.deepEqual(M.orderChildList(board,parent,older.id,now).map(c=>c.id),[nested.id],'a stale grandchild remains under its completed intermediate parent');
 assert.deepEqual(M.orderChildList(board,parent,nested.id,now).map(c=>c.id),[deep.id],'retention applies recursively beyond one nested level');
 assert.equal(JSON.stringify(board),before,'display ordering must not rewrite task or win history');

 parent.done=true;parent.completedAt=utc(2026,11,9,2).toISOString();
 const afterParentCompletion=JSON.stringify(board);
 assert.deepEqual(M.orderChildList(board,parent,'',now).map(c=>c.id),[active.id,newer.id],'after root completion, expired children hide and a recent child follows normal retention');
 assert.deepEqual(M.orderChildList(board,parent,older.id,now).map(c=>c.id),[],'expired nested children also follow normal retention after root completion');
 assert.deepEqual(M.orderChildList(board,parent,nested.id,now).map(c=>c.id),[],'expired descendants at deeper levels follow normal retention after root completion');
 assert.equal(JSON.stringify(board),afterParentCompletion,'retention changes visibility only, not task or completion data');
 assert.equal(M.isTaskCompletionVisible(board,M.child({id:'legacy-done',done:true}),now),false,'undated completed cards are treated as old and hidden without deleting their data');
});

test('before 03:00 UK belongs to the preceding cleaning day; exact 03:00 starts a new day',()=>{
 const b=M.board();
 const expiry=at=>M.taskCompletionExpiresAt(b,M.task({id:'boundary',done:true,completedAt:at}));
 assert.equal(expiry('2026-12-07T02:59:59.999Z'),Date.parse('2026-12-08T03:00:00Z'));
 assert.equal(expiry('2026-12-07T03:00:00Z'),Date.parse('2026-12-09T03:00:00Z'));
});
test('UK spring and autumn clock changes retain the exact local 03:00 boundary',()=>{
 const b=M.board();
 const expiry=at=>M.taskCompletionExpiresAt(b,M.task({id:'dst',done:true,completedAt:at}));
 assert.equal(expiry('2026-03-28T15:00:00Z'),Date.parse('2026-03-30T02:00:00Z'));
 assert.equal(expiry('2026-10-24T15:00:00Z'),Date.parse('2026-10-26T03:00:00Z'));
});
test('undated records remain unknown, while hiding never removes wins, points or timing attempts',()=>{
 const b=M.board(),t=M.task({id:'recorded',done:true,completedAt:'2026-12-07T11:00:00Z'});
 b.tasks.push(t);b.features.wins.push({id:'completed',taskId:t.id,rootId:t.id,at:t.completedAt,points:1});
 b.features.questTimings.push({id:'timer',taskId:t.id,durationMs:120000,completionWinIds:['completed']});
 const before=JSON.stringify(b);
 assert.deepEqual(M.orderTaskList(b,b.tasks,Date.parse('2026-12-09T03:00:00Z')),[]);
 assert.equal(JSON.stringify(b),before);
 assert.equal(M.taskCompletionExpiresAt(b,M.task({id:'unknown',done:true})),0);
});
