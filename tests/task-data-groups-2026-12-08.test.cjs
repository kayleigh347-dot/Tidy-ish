'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const M=require('../js/model.js'),TD=require('../js/task-data.js'),L=require('../js/quest-library.js');
test('saved link is identity-based; explicit one-off child and unlinked tasks remain distinct',()=>{
 const b=M.board(),saved=M.task({id:'saved',title:'Clean bath',room:'bathroom',sourceTaskId:'source',mergedSavedDefinitions:[{id:'old-saved'}]}),
 root=M.task({id:'source',title:'Clean bath',room:'bathroom'}),linked=M.task({id:'copy',templateId:'saved',room:'kitchen',oneOff:true}),alias=M.task({id:'alias',templateId:'old-saved',room:'bathroom'}),other=M.task({id:'other',title:'Clean bath',room:'bathroom'}),once=M.task({id:'once',oneOff:true}),child=M.child({id:'child',oneOff:true});
 b.features.templates.push(saved);
 for(const t of [root,linked,alias])assert.equal(TD.taskDataCategory(t,t,L.linkedTemplate(b,t)),'saved');
 assert.equal(TD.taskDataCategory(root,child,L.linkedTemplate(b,root)),'oneoff');
 assert.equal(TD.taskDataCategory(other,other,L.linkedTemplate(b,other)),'unsaved');
 assert.equal(TD.taskDataCategory(once,once,null),'oneoff');
});
test('sort changes between latest completion and frequency, keeps unknown last, no mutation',()=>{
 const entry=(id,title,count,day)=>({item:{id,title},detail:{count},lastCompletedDay:day});
 const rows=[entry('a','A',5,'2026-12-05'),entry('b','B',2,'2026-12-08'),entry('c','C',0,''),entry('d','D',2,'2026-12-07')],before=JSON.stringify(rows);
 assert.deepEqual(TD.sortTaskDataEntries(rows,'recent').map(r=>r.item.id),['b','d','a','c']);
 assert.deepEqual(TD.sortTaskDataEntries(rows,'frequency').map(r=>r.item.id),['a','b','d','c']);
 assert.equal(JSON.stringify(rows),before);
});
test('corrected dates, not creation dates, drive the last-completed sort',async()=>{
 const C=await import('../addons/tidyish-daily-log/core.mjs'),b=M.board();
 b.features.wins.push({id:'a',taskId:'a',at:'2026-12-08T12:00:00Z',points:1},{id:'b',taskId:'b',at:'2026-12-07T12:00:00Z',points:1});
 const state=C.correctCompletionDate({schemaVersion:1,records:[],rewashes:[]},b.features.wins[0],'2026-12-06');
 const view=C.projectCompletionDates(b,state),rows=['a','b'].map(id=>{const wins=TD.selectCompletionRows(view,{taskId:id});return {item:{id,title:id},detail:{count:wins.length},lastCompletedDay:wins.map(TD.completionDay).sort().at(-1)||''};});
 assert.deepEqual(TD.sortTaskDataEntries(rows,'recent').map(r=>r.item.id),['b','a']);
});
test('Task Times renders separate categories and sorting and retains detail links and older history',()=>{
 const s=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
 for(const key of ["['saved','Saved tasks']","['oneoff','One-off tasks']","['unsaved','Other / unsaved tasks']","['recent','Last completed']","['frequency','Most completed']","'data-task-sort'","'data-open-task'","Older One-off Tasks","Merged saved tasks"])assert.ok(s.includes(key),key);
 assert.match(s,/lastCompletedDay=completionRows\.map\(TD\.completionDay\)/);
 assert.match(s,/TD\.taskDataCategory\(root,item,L\.linkedTemplate\(board,root\)\)/);
});
