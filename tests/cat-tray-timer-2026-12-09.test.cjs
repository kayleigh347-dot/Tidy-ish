'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),CARE=require('../js/care-system'),S=require('../js/sharing-model'),Q=require('../js/quest-focus'),TD=require('../js/task-data'),R=require('../js/household-restore'),TIME=require('../js/quest-time-core'),fs=require('node:fs');
const id=CARE.CAT_TASK_ID;
test('explicitly activate one Cat Tray task, preserving legacy selection, history and unrelated same-name task',()=>{
 const b=M.board(),old=CARE.complete(b,'cat',()=> 'old-win',new Date('2026-12-06T12:00:00Z'));
 const unrelated=M.task({id:'manual-cat',title:'Cat Tray',room:'cats'});M.add(b,unrelated);b.features.catTrayDoingNow='';
 const t=CARE.prepareCatTask(b,M,{select:true,reopen:true});
 a.equal(t.id,id);a.equal(t.room,'cats');a.equal(t.doing,true);a.equal(b.features.catTrayDoingNow,undefined);
 a.equal(CARE.prepareCatTask(b,M,{select:true}).id,id);a.equal(b.tasks.filter(x=>x.id===id).length,1);a.ok(b.tasks.find(x=>x.id==='manual-cat'));a.deepEqual(CARE.wins(b,'cat'),[old]);
 a.ok(M.doing(b).some(x=>x.id===id));a.ok(Q.eligible(b,'cats','2026-12-09').mine.some(x=>x.id===id));a.ok(Q.doingEligible(b,'2026-12-09').some(x=>x.id===id));
});
test('regular timer completion records one win, updates care status, repeats without deleting old records',()=>{
 const b=M.board(),old=CARE.complete(b,'cat',()=> 'old-win',new Date('2026-12-06T12:00:00Z')),t=CARE.prepareCatTask(b,M,{select:true});
 t.elapsed=120000;M.finish(b,id,true);const win=b.features.wins.find(w=>w.id!==old.id);
 a.equal(win.taskId,id);a.equal(win.minutes,2);a.equal(win.measured,true);a.equal(CARE.wins(b,'cat').length,2);
 a.equal(CARE.status(b,'cat').state,'green');
 M.finish(b,id,true);a.equal(b.features.wins.length,2);
 CARE.prepareCatTask(b,M,{select:true,reopen:true});a.equal(t.done,false);a.equal(t.elapsed,0);a.equal(CARE.wins(b,'cat').length,2);
 M.finish(b,id,true);a.equal(b.features.wins.length,3);
});
test('timing linked to Cat Tray is present in Task Data and Undo affects exact new win only',()=>{
 const b=M.board(),old=CARE.complete(b,'cat',()=> 'old-win',new Date('2026-12-06T12:00:00Z')),t=CARE.prepareCatTask(b,M,{select:true});t.elapsed=120000;
 M.finish(b,id,true);const latest=b.features.wins.find(w=>w.id!==old.id);
 b.features.questTimings.push({id:'attempt',taskId:id,taskTitle:t.title,owner:TIME.ownerOf(b),kind:'valid',durationMs:120000,at:latest.at,room:'cats',completionWinIds:[latest.id]});
 const plan=TD.completionUndoPlan(b,latest.id);a.equal(plan.allowed,true);
 TD.applyCompletionUndo(b,latest.id,plan.signature,{M,CARE,owner:TIME.ownerOf(b)});
 a.deepEqual(b.features.wins,[old]);a.equal(t.done,false);
});
test('historical care records keep their original root ID through shared projection and new task syncs once',()=>{
 const b=M.board();CARE.complete(b,'cat',()=> 'old-win',new Date('2026-12-06T12:00:00Z'));const base=S.project(b,{},'owner');
 const t=CARE.prepareCatTask(b,M,{select:true});t.elapsed=120000;M.finish(b,id,true);
 const payload=S.project(b,base,'owner'),historical=payload.wins.find(w=>w.id==='old-win'),newer=payload.wins.find(w=>w.id!=='old-win');
 a.deepEqual(historical,base.wins[0]);a.equal(newer.rootTaskId,id);a.equal(payload.tasks.filter(r=>r.id===id).length,1);
 const reloaded=M.normalize(S.importRaw(M.clone(payload)));
 a.equal(CARE.catTask(reloaded).done,true);a.equal(CARE.wins(reloaded,'cat').length,2);
 const installed=R.install(M.board(),{house:'house',account:'andy',revision:2,restoreEpoch:1,payload},'project');
 a.equal(CARE.catTask(installed).id,id);a.equal(CARE.wins(installed,'cat').length,2);
});
test('structural edits and deletion cannot silently break the care identity; normal timing and ordering work',()=>{
 const b=M.board(),t=CARE.prepareCatTask(b,M,{select:true}),after=M.clone(b);
 after.tasks.find(x=>x.id===id).elapsed=30; a.doesNotThrow(()=>CARE.assertCatTaskTransition(b,after));
 const child=M.clone(b);child.tasks.find(x=>x.id===id).children.push(M.child({id:'nested',title:'nested'}));a.throws(()=>CARE.assertCatTaskTransition(b,child),/one care task/);
 const deleted=M.clone(b);deleted.tasks=[];a.throws(()=>CARE.assertCatTaskTransition(b,deleted),/existing care task/);
 a.equal(t.doing,true);
});
test('care card uses ordinary timer, Focus, exact Undo and explicit repeat controls',()=>{
 const s=fs.readFileSync(require.resolve('../js/app.js'),'utf8');a.match(s,/'cat-tray-timer':\(\)=>\{const current=CARE\.catTask\(board\);if\(current\)\{timerDialog\(current\);return;\}/);a.match(s,/'cat-tray-focus':\(\)=>\{if\(change\(b=>CARE\.prepareCatTask\(b,M,\{reopen:true\}\)\)\)startRoomFocus\('cats'\)/);
 a.match(s,/if\(current&&hasTimedAttempt\(current\)\)\{finishTimed\(current\.id\);return;\}/);a.match(s,/catTask\?\.done\?button\('Do again'/);
});

test('care and normal task name remain consistent without changing past wins; Focus activation does not select Doing Now',()=>{
 const b=M.board(),old=CARE.complete(b,'cat',()=> 'old-win',new Date('2026-12-06T12:00:00Z')),t=CARE.prepareCatTask(b,M,{reopen:true});
 a.equal(t.doing,false);
 CARE.saveRule(b,'cat',{title:'Scoop litter',warning:'',type:'daily'},M.uid);
 a.equal(t.title,'Scoop litter');a.equal(CARE.rule('cat',b).title,'Scoop litter');a.equal(old.title,'Cat Tray');
 t.title='Clean litter tray';a.equal(CARE.rule('cat',b).title,'Clean litter tray');
});
