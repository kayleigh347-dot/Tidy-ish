'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model'),TD=require('../js/task-data');
function fixture(){
 const b=M.board();b.tasks.push(M.task({id:'root',title:'Wash bath',room:'bathroom',children:[M.child({id:'child',title:'Rinse'})]}),M.task({id:'other',title:'Wash bath',room:'kitchen'}));
 const row=(id,period,count,points,extra={})=>({id,kind:'completion',taskId:'child',rootId:'root',title:'Rinse',room:'bathroom',person:'Alex',period,count,points,...extra});
 b.features.taskDataArchives.push(row('a','2026-01',3,6),row('b','2026-02',4,4,{person:'Sam'}),row('c','2026-02',2,2,{taskId:'other',rootId:'other',room:'kitchen'}),row('d','2026-12',1,1),row('unknown','Undated',2,5),row('old','2025-12',7,7),row('timer','2026-01',9,0,{kind:'attempt'}));
 b.features.completionSummaries.push({id:'legacy',count:12});
 b.features.wins.push({id:'raw',taskId:'child',rootId:'root',title:'Rinse',room:'bathroom',person:'Alex',at:'2026-02-05T12:00:00Z',points:2});
 return b;
}
test('annual view counts full archived months and preserves records without duplicating individual points',()=>{
 const b=fixture(),before=JSON.stringify(b),opts={fromDay:'2026-01-01',toDayExclusive:'2027-01-01'},v=TD.completionArchiveView(b,opts);
 assert.deepEqual(v.totals,{count:10,points:13});assert.deepEqual(v.months.map(m=>[m.period,m.count,m.points]),[['2026-12',1,1],['2026-02',6,6],['2026-01',3,6]]);
 assert.deepEqual(v.undatedTotals,{count:2,points:5});assert.equal(v.legacy,12);assert.equal(v.partialTotals.count,0);
 const individual=TD.selectCompletionRows(b,opts);assert.equal(individual.length+v.totals.count,11);assert.equal(individual[0].points+v.totals.points,15);assert.equal(JSON.stringify(b),before);
});
test('partial date ranges do not pretend monthly summaries happened on a specific day',()=>{
 const b=fixture(),v=TD.completionArchiveView(b,{fromDay:'2026-01-15',toDayExclusive:'2026-02-12'});
 assert.deepEqual(v.totals,{count:0,points:0});assert.deepEqual(v.partialTotals,{count:9,points:12});
 assert.equal(TD.completionArchiveView(b,{fromDay:'2026-02-01',toDayExclusive:'2026-03-01'}).totals.count,6);
 assert.equal(TD.completionArchiveView(b,{fromDay:'2026-02-05',toDayExclusive:'2026-02-06'}).totals.count,0);
 assert.throws(()=>TD.completionArchiveView(b,{fromDay:'2026-02-30'}),/valid/);
});
test('room, task family and recorded member filters use identity, not matching names',()=>{
 const b=fixture(),opts={fromDay:'2026-01-01',toDayExclusive:'2027-01-01'};
 assert.equal(TD.completionArchiveView(b,{...opts,roomId:'bathroom',memberId:'Alex',taskId:'root'}).totals.count,4);
 assert.equal(TD.completionArchiveView(b,{...opts,taskId:'child',memberId:'Sam'}).totals.count,4);
 assert.equal(TD.completionArchiveView(b,{...opts,taskId:'other'}).totals.count,2);
 assert.equal(TD.completionArchiveView(b,{...opts,roomId:'kitchen',taskId:'root'}).totals.count,0);
 assert.equal(TD.completionArchiveView(b,{...opts,memberId:'Alex'}).legacy,null);
});
test('rendered monthly summaries expose their supporting records and explain partial and unknown dates',()=>{
 const s=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),a=s.indexOf('function taskDataArchiveSection('),z=s.indexOf('function dataPage()',a),ctx={esc:String,room:()=>null,card:x=>'<section>'+x+'</section>',taskDataDayLabel:x=>x};
 vm.runInNewContext(s.slice(a,z),ctx);
 const html=ctx.taskDataArchiveSection(TD.completionArchiveView(fixture(),{fromDay:'2026-01-15',toDayExclusive:'2026-03-01'}));
 assert.match(html,/Archived monthly history/);assert.match(html,/2026-02-01/);assert.match(html,/6 archived completions/);assert.match(html,/Rinse/);assert.match(html,/3 archived completions overlap a partial month/);assert.match(html,/2 undated archived completions/);assert.match(html,/12 legacy summary points/);assert.doesNotMatch(html,/data-action="data-undo/);
});
