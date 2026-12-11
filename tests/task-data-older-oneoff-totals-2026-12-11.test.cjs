'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),M=require('../js/model.js'),TD=require('../js/task-data.js');
const owner='local|member:Me',cutoff='2026-06-11',opts={fromDay:'2025-12-01',toDayExclusive:'2026-12-12',owner};
function fixture(){
 const b=M.board(),t=M.task({id:'keep',title:'Old one-off',room:'bathroom',oneOff:true,done:true,mergedTaskIds:['old'],children:[M.child({id:'child',title:'Child',done:true})]});
 M.add(b,t);
 M.add(b,M.task({id:'open',title:'Still open',oneOff:true,room:'bathroom',createdAt:'2026-01-01T12:00:00Z'}));
 M.add(b,M.task({id:'unknown',title:'Unknown completion',oneOff:true,done:true,room:'bathroom',createdAt:'2026-01-01T12:00:00Z'}));
 M.add(b,M.task({id:'other',title:'Other',oneOff:true,done:true,room:'kitchen'}));
 const win=(id,taskId,rootId,person='Me',room='bathroom')=>({id,taskId,rootId,person,room,title:id,at:'2026-05-01T12:00:00Z',points:1});
 b.features.wins.push(win('w1','old','old'),win('w2','child','keep'),win('w3','keep','keep','Andy'),win('w4','other','other','Me','kitchen'));
 b.features.questTimings.push({id:'a1',taskId:'old',room:'bathroom',owner,at:'2026-05-01T12:00:00Z',kind:'valid',durationMs:120000,completionWinIds:['w1']},{id:'a2',taskId:'child',room:'bathroom',owner,at:'2026-05-01T12:00:00Z',kind:'valid',durationMs:240000,completionWinIds:['w2']},{id:'a3',taskId:'keep',room:'bathroom',owner:'local|member:Andy',at:'2026-05-01T12:00:00Z',kind:'valid',durationMs:600000,completionWinIds:['w3']});
 b.features.taskDataArchives.push({id:'archive-old',kind:'completion',taskId:'old',rootId:'old',room:'bathroom',person:'Me',period:'2026-04',count:3,points:3});
 return b;
}
test('older grouping uses completed evidence, not creation date; unknown and still-open tasks stay visible',()=>{
 const b=fixture(),get=id=>b.tasks.find(t=>t.id===id);
 assert.equal(TD.isOlderOneOff(b,get('keep'),'oneoff',cutoff),true);
 assert.equal(TD.isOlderOneOff(b,get('keep'),'saved',cutoff),false);
 assert.equal(TD.isOlderOneOff(b,get('open'),'oneoff',cutoff),false);
 assert.equal(TD.isOlderOneOff(b,get('unknown'),'oneoff',cutoff),false);
 get('keep').done=false;assert.equal(TD.isOlderOneOff(b,get('keep'),'oneoff',cutoff),false);
});
test('corrected dates and whole-month archive coverage govern older grouping',()=>{
 const b=fixture(),t=b.tasks.find(t=>t.id==='keep');b.features.wins[0]._dailyLogCorrectedDate='2026-12-01';
 assert.equal(TD.isOlderOneOff(b,t,'oneoff',cutoff),false);
 delete b.features.wins[0]._dailyLogCorrectedDate;b.features.taskDataArchives[0].period='2026-06';
 assert.equal(TD.isOlderOneOff(b,t,'oneoff',cutoff),false);
});
test('merged aliases, parent/child overlap and duplicate IDs are counted once; original history unchanged',()=>{
 const b=fixture(),before=JSON.stringify(b);
 const stats=TD.olderOneOffStats(b,['keep','child','keep'],opts);
 assert.equal(TD.selectTimeCredits(b,{...opts,taskId:'keep'}).reduce((n,r)=>n+r.durationMs,0),360000);
 assert.deepEqual(stats,{completions:6,points:6,timeMs:360000,timeKnown:true,validCount:2,averageMs:180000,archivedCompletions:3,timeRecords:2});
 assert.equal(JSON.stringify(b),before);
 const mine=TD.olderOneOffStats(b,['keep'],{...opts,memberId:'Me'});
 assert.equal(mine.completions,5);assert.equal(mine.timeMs,360000);
 assert.equal(TD.olderOneOffStats(b,['keep'],{...opts,roomId:'kitchen'}).completions,0);
});
test('missing or partially covered archive time is not fabricated; explicit timer and linked completion are not double credited',()=>{
 const b=fixture();b.features.wins[0].minutes=2;
 assert.equal(TD.olderOneOffStats(b,['keep'],opts).timeMs,360000);
 const partial=TD.olderOneOffStats(b,['keep'],{fromDay:'2026-04-15',toDayExclusive:'2026-05-01',owner});
 assert.equal(partial.completions,0);assert.equal(partial.timeKnown,false);assert.equal(partial.averageMs,null);
 const archived=TD.olderOneOffStats(b,['keep'],{fromDay:'2026-04-01',toDayExclusive:'2026-05-01',owner});
 assert.equal(archived.completions,3);assert.equal(archived.timeKnown,false);assert.equal(archived.averageMs,null);
});
