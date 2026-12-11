'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),TD=require('../js/task-data'),Time=require('../js/quest-time-core');
const day='2026-12-06',at=day+'T10:05:00Z';
function fixture(){const b=M.board();b.features.displayName='QA';b.features.wins.push({id:'w',taskId:'t',rootId:'t',title:'Clean bath',person:'QA',room:'bathroom',at,points:1,minutes:0});b.features.questTimings.push({id:'a',taskId:'t',owner:Time.ownerOf(b),kind:'valid',durationMs:120000,at,completionWinIds:['w']});return b;}
test('time correction changes chart only, supports reset and rejects a stale correction',async()=>{
 const core=await import('../addons/tidyish-daily-log/core.mjs'),b=fixture(),before=M.clone(b),id='win:w',snap=TD.dailyTimeEditSnapshot(b,id,core);
 TD.editDailyTime(b,id,60000,snap.signature,core);
 const {dailyChartMs,...rest}=b.features.wins[0];a.equal(dailyChartMs,60000);a.deepEqual(rest,before.features.wins[0]);a.deepEqual(b.features.questTimings,before.features.questTimings);
 a.throws(()=>TD.editDailyTime(b,id,2000,snap.signature,core),/changed/);
 TD.editDailyTime(b,id,null,TD.dailyTimeEditSnapshot(b,id,core).signature,core);a.deepEqual(b,before);
});
test('date, linked timer, identity and household changes invalidate the open edit',async()=>{
 const core=await import('../addons/tidyish-daily-log/core.mjs');
 for(const mutate of [
  b=>TD.editCompletion(b,'w',{title:'Clean bath',person:'QA',date:'2026-12-05'},core),
  b=>{b.features.questTimings[0].durationMs+=1000},
  b=>{b.features.wins[0].title='Other title'},
  b=>{b.features.browserSync={account:'other',house:'different',project:'test',restoreEpoch:1}},
  b=>{b.features.wins.push(M.clone(b.features.wins[0]))}
 ]){
  const b=fixture(),snap=TD.dailyTimeEditSnapshot(b,'win:w',core);mutate(b);const before=JSON.stringify(b);
  a.throws(()=>TD.editDailyTime(b,'win:w',42,snap.signature,core),/changed|ambiguous/);a.equal(JSON.stringify(b),before);
 }
});
test('standalone attempt correction rejects changed linked date and duplicate ID, but allows unrelated edits',async()=>{
 const core=await import('../addons/tidyish-daily-log/core.mjs'),b=fixture(),id='attempt:a',snap=TD.dailyTimeEditSnapshot(b,id,core);
 M.add(b,M.task({title:'Unrelated task',room:'kitchen'}));
 TD.editDailyTime(b,id,90000,snap.signature,core);
 const next=TD.dailyTimeEditSnapshot(b,id,core);
 TD.editCompletion(b,'w',{title:'Clean bath',person:'QA',date:'2026-12-05'},core);
 a.throws(()=>TD.editDailyTime(b,id,42,next.signature,core),/changed/);
 b.features.questTimings.push(M.clone(b.features.questTimings[0]));
 a.throws(()=>TD.editDailyTime(b,id,42),/ambiguous/);
});
