const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../js/model.js');
const Data = require('../js/task-data.js');

const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../css/task-data-daily-view.css'), 'utf8');

function boardWithHistory(){
 const board = M.board();
 const quest = M.task({id:'daily-q',title:'Wipe worktop',room:'kitchen'});
 board.tasks.push(quest);
 board.features.wins.push(
  {id:'win-a',taskId:quest.id,rootId:quest.id,room:'kitchen',title:'Wipe worktop',person:'First',at:'2026-11-14T11:00:00Z',points:2,minutes:10},
  {id:'win-b',taskId:quest.id,rootId:quest.id,room:'kitchen',title:'Hoover floor',person:'Second',at:'2026-11-15T11:00:00Z',points:1,minutes:5}
 );
 board.features.questTimings.push({id:'time-a',taskId:quest.id,kind:'valid',durationMs:600000,completionWinIds:['win-a']});
 return board;
}

test('Task Data opens a visual Overview with History, Task Times, and Daily Log destinations',()=>{
 assert.match(app, /dataVisible=12,dataView='overview'/);
 for(const marker of ["['overview','Overview']","['history','History']","['task-times','Task Times']","['daybook','Daily Log']"])
  assert.ok(app.includes(marker),marker);
 assert.match(app, /data-chart-mode/);
 assert.match(app, /data-chart-select-day/);
 assert.match(app, /data-chart-select-room/);
 assert.match(app, /data-chart-select-member/);
 assert.match(app, /function dataPage\(/);
});

test('Overview applies member, room, task, and range filters before chart totals and drill-downs',()=>{
 for(const action of ['data-filter-member','data-filter-room','data-filter-task','data-filter-start','data-filter-end','data-range','data-chart-mode','data-chart-select-day','data-chart-select-room','data-chart-select-member'])assert.ok(app.includes(action),action);
 assert.match(app,/selectCompletionRows\(historyBoard/);
 assert.match(app,/role="group" aria-label="Task Data chart modes"/);
 assert.match(app,/class="data-donut-slice" role="button" tabindex="0" data-action="data-chart-select-room"[\s\S]*stroke="transparent" stroke-width="40"[\s\S]*pointer-events="stroke"/);
 assert.match(app,/data-donut-slice\[data-action="data-chart-select-room"\][\s\S]*dispatchEvent\(new MouseEvent\('click'/);
 assert.match(app,/class="data-filter-details" \$\{dataFiltersOpen\?'open':''\}/);
 assert.match(app,/dataFiltersOpen=typeof window\.matchMedia==='function'\?window\.matchMedia\('\(min-width: 601px\)'\)\.matches:true/);
 assert.match(app,/data-history-back/);
 assert.match(app,/dataHistoryReturnContext=\{view:dataView,scroll:window\.scrollY\|\|0,selection:dataChartSelection\?\{\.\.\.dataChartSelection\}:null,range:dataRange,rangeStart:dataRangeStart,rangeEnd:dataRangeEnd,member:dataMember,room:dataRoom,task:dataTaskFilter,filtersOpen:dataFiltersOpen\}/);
 assert.match(app,/function taskDataBackFromHistory\(\)[\s\S]*dataRange=prior\.range[\s\S]*requestAnimationFrame\(\(\)=>window\.scrollTo\(0,scroll\)\)/);
 assert.match(app,/data-orphan-more/);
 assert.match(app,/orphanAttempts\.slice\(0,dataOrphanVisible\)/);
 assert.match(app,/class="data-older-oneoffs data-orphan-details" \$\{dataOrphanDetailsOpen\?'open':''\}/);
 assert.match(app,/class="data-older-oneoffs data-oneoff-details" \$\{dataOneoffDetailsOpen\?'open':''\}/);
 for(const label of ['Completions','Total recorded time','Average valid personal time','Points'])assert.ok(app.includes(label),label);
 assert.match(app,/olderWins=\[\.\.\.new Map\(chartRows\.filter\(win=>olderTaskIds\.has\(win\.taskId\)\)\.map\(win=>\[win\.id,win\]\)\)\.values\(\)\]/);
 assert.match(app,/olderStats\.timeKnown\?TIME\.format\(olderStats\.timeMs\):'Unknown'/);
 assert.ok(app.includes('any existing shared copy is left unchanged'));
 assert.match(app,/if\(el\.id==='data-filter-member'\)dataMember=el\.value/);
 assert.match(app,/dataTaskSearch=el\.value/);
 assert.match(app,/input\.setSelectionRange\(start,end\)/);
 assert.match(css,/\.data-chart-scroll[\s\S]*overflow-x:\s*auto/);
 assert.match(css,/\.data-filter-details > summary[\s\S]*min-height:\s*44px/);
 assert.match(css,/min-height:\s*44px/);
 assert.match(html,/css\/task-data-daily-view\.css/);
});

test('Completion edits refresh charts and the history projection only after successful save',()=>{
 assert.match(app,/change\(b=>TD\.editCompletion\(b,id,values,core\)\)/);
 assert.match(app,/closeDialog\(true\);render\(\)/);
 assert.match(app,/undoCompletion\(b,id,TIME\.ownerOf\(board\)\)/);
 assert.match(app,/field\('Completed task title','title'/);
 assert.match(app,/field\('Completed by \(display name\)','person'/);
 assert.match(app,/field\('Completion date','date'/);
 assert.match(app,/function taskDataUndoAllowed\(win\)/);
});

test('Editing historical date moves only that record to the selected day, preserving timings and points',async()=>{
 const core=await import('../addons/tidyish-daily-log/core.mjs');
 const board=boardWithHistory();
 const before=M.clone(board);
 const getProjected=()=>core.projectCompletionDates(board,core.normalizeState({schemaVersion:1,records:board.features.dailyLogRecords||[],rewashes:board.features.dailyLogRewashes||[]}));
 assert.deepEqual(Data.summarizeDay(getProjected(),{day:'2026-11-14'}).wins.map(x=>x.id),['win-a']);
 Data.editCompletion(board,'win-a',{title:'Changed title',person:'Updated member',date:'2026-11-15'},core);
 const view=getProjected();
 assert.equal(Data.summarizeDay(view,{day:'2026-11-14'}).count,0);
 assert.deepEqual(new Set(Data.summarizeDay(view,{day:'2026-11-15'}).wins.map(x=>x.id)),new Set(['win-a','win-b']));
 assert.deepEqual(new Set(Data.summarizeDay(view,{day:'2026-11-15'}).wins.map(x=>x.title+'|'+x.person)),new Set(['Hoover floor|Second','Changed title|Updated member']));
 assert.equal(board.features.wins[0].at,before.features.wins[0].at);
 assert.equal(board.features.wins[0].points,before.features.wins[0].points);
 assert.equal(board.features.wins[0].minutes,before.features.wins[0].minutes);
 assert.deepEqual(board.features.wins[1],before.features.wins[1]);
 assert.deepEqual(board.features.questTimings,before.features.questTimings);
 assert.deepEqual(board.tasks,before.tasks);
 assert.equal(Data.summarizeDay(view,{day:'2026-11-15'}).points,3);
});
