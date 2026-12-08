'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const M=require('../js/model.js'),TD=require('../js/task-data.js'),S=require('../js/sharing-model.js');
function fixture(){
 const b=M.board(),t=M.task({id:'task-a',title:'Original Task',room:'bathroom'});M.add(b,t);
 b.features.wins.push({id:'win-a',taskId:t.id,rootId:t.id,title:'Original completion',room:t.room,at:'2026-12-08T13:00:00Z',points:2,person:'Another member',_actor:'actor-a'});
 b.features.questTimings.push({id:'attempt-a',taskId:t.id,room:t.room,at:'2026-12-08T13:00:00Z',durationMs:60000,completionWinIds:['win-a']});
 return b;
}
test('name-only correction preserves every other field, including existing date revision and original timer',async()=>{
 const C=await import('../addons/tidyish-daily-log/core.mjs'),b=fixture();
 b.features.dailyLogRecords=C.correctCompletionDate({schemaVersion:1,records:[],rewashes:[]},b.features.wins[0],'2026-12-07').records;
 const expected=M.clone(b),p=TD.completionTitleSnapshot(b,'win-a');
 expected.features.wins[0].title='Clean the bath';
 assert.equal(TD.editCompletionTitle(b,'win-a',' Clean the bath ',p.signature),true);
 assert.deepEqual(b,expected);
 const view=C.projectCompletionDates(b,{schemaVersion:1,records:b.features.dailyLogRecords,rewashes:[]});
 const rows=TD.summarizeDay(view,{day:'2026-12-07'});assert.equal(rows.points,2);assert.equal(rows.wins[0].title,'Clean the bath');
});
test('title-only edit works without the date core; no-op, invalid, stale and missing records are safe',()=>{
 const b=fixture(),p=TD.completionTitleSnapshot(b,'win-a'),before=JSON.stringify(b);
 assert.equal(TD.editCompletionTitle(b,'win-a',p.win.title,p.signature),false);
 for(const title of ['', '  ', 'x'.repeat(141)])assert.throws(()=>TD.editCompletionTitle(b,'win-a',title,p.signature),/1–140/);
 assert.throws(()=>TD.editCompletionTitle(b,'missing','Valid',p.signature),/unavailable/);
 assert.equal(JSON.stringify(b),before);b.features.wins[0].person='Changed';const changed=JSON.stringify(b);
 assert.throws(()=>TD.editCompletionTitle(b,'win-a','New',p.signature),/changed/);assert.equal(JSON.stringify(b),changed);
});
test('corrected title round-trips through sharing without changing award identity, actor or date',()=>{
 const b=fixture(),p=TD.completionTitleSnapshot(b,'win-a');TD.editCompletionTitle(b,'win-a','Clean bath',p.signature);
 const raw=S.project(b,{},'synthetic'),restored=S.importRaw(raw),win=restored.features.wins[0];
 for(const key of ['id','title','at','points','person','_actor'])assert.equal(win[key],b.features.wins[0][key]);
});
test('separate edit paths leave date out of name form and name out of date form',()=>{
 const s=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),name=s.slice(s.indexOf('function renameDataCompletion('),s.indexOf('function editDataCompletionDatePerson(')),date=s.slice(s.indexOf('function editDataCompletionDatePerson('),s.indexOf('function taskDataRangeFor('));
 assert.match(name,/field\('Completed task title','title'/);assert.doesNotMatch(name,/field\('Completion date'/);
 assert.match(date,/field\('Completion date'/);assert.doesNotMatch(date,/field\('Completed task title'/);
 assert.match(s,/button\('Edit name only','data-rename-completion'/);assert.match(s,/button\('Edit date or credited person','data-date-person-completion'/);
});
