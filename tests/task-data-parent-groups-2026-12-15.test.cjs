'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model'),TD=require('../js/task-data');
const day='2026-12-15';
function fixture(){
 const b=M.board();
 b.tasks.push(M.task({id:'bath',room:'bathroom',title:'Clean bathroom',children:[M.child({id:'sink',title:'Wipe sink'}),M.child({id:'toilet',title:'Clean toilet'})]}),M.task({id:'other',room:'kitchen',title:'Clean bathroom',children:[M.child({id:'other-sink',title:'Wipe sink'})]}));
 const w=(id,taskId,rootId,title,room='bathroom',minutes=0)=>({id,taskId,rootId,title,room,at:day+'T12:00:00Z',person:'Me',points:1,minutes,measured:minutes>0});
 b.features.wins.push(w('sink-win','sink','bath','Wipe sink','bathroom',3),w('other-win','other-sink','other','Wipe sink','kitchen',2),w('bath-win','bath','bath','Clean bathroom','bathroom',4),w('toilet-win','toilet','bath','Clean toilet','bathroom',1),w('old-root','deleted','deleted','Old parent'),w('old-child','gone','deleted','Old child'),w('unknown-child','unknown','missing','Unknown parent child'),w('unlinked','unlinked','','Standalone'));
 return b;
}
test('history groups exact root IDs without combining rooms or titles; parent header creates no event',()=>{
 const b=fixture(),before=JSON.stringify(b),groups=TD.completionFamilies(b,b.features.wins);
 a.deepEqual(groups.map(g=>g.rows.map(x=>x.row.id)),[['bath-win','sink-win','toilet-win'],['other-win'],['old-root','old-child'],['unknown-child'],['unlinked']]);
 a.equal(groups[0].title,'Clean bathroom');a.equal(groups[2].title,'Old parent');a.equal(groups[3].title,'Parent task (name unavailable)');a.equal(groups[4].hasChildren,false);
 a.equal(JSON.stringify(b),before);
});
test('filtered child-only history uses parent context without inventing a parent completion',()=>{
 const b=fixture(),g=TD.completionFamilies(b,[b.features.wins[0]])[0];
 a.equal(g.title,'Clean bathroom');a.equal(g.hasChildren,true);a.equal(g.rows.length,1);a.equal(g.rows[0].row.id,'sink-win');a.equal(g.rows[0].child,true);
});
test('daily totals, points, IDs and chart colours remain identical; combined time not attributed to a parent',()=>{
 const b=fixture(),data=TD.dailyTime(b,{day}),rows=[...data.rows,{id:'group:qa',groupMembers:[{id:'sink-win'}],durationMs:3000,title:'Combined time'}];
 const before=JSON.stringify(rows),flat=TD.completionFamilies(b,rows,r=>r.record).flatMap(g=>g.rows);
 a.deepEqual(flat.map(x=>x.row.id).sort(),rows.map(x=>x.id).sort());a.equal(flat.reduce((n,x)=>n+(x.row.durationMs||0),0),data.totalMs+3000);
 a.ok(flat.every(x=>rows[x.index]===x.row));a.equal(JSON.stringify(rows),before);
});
test('Task Times retains per-entry records and category boundaries, including child-only result',()=>{
 const b=fixture(),root=b.tasks[0],entries=[{root,item:root.children[0],category:'oneoff'},{root,item:root,category:'saved'},{root,item:root.children[1],category:'saved'}];
 const groups=TD.taskTimeFamilies(entries.filter(e=>e.category==='saved'));a.deepEqual(groups[0].rows.map(x=>x.row.item.id),['bath','toilet']);
 a.equal(TD.taskTimeFamilies(entries.filter(e=>e.category==='oneoff'))[0].title,'Clean bathroom');
});
test('real grouping renderer exposes original record controls exactly once, escapes heading, never adds fake completion',()=>{
 const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),start=source.indexOf('function renderDataFamilies('),end=source.indexOf('function manualTaskMerge(',start),b=fixture();
 b.tasks[0].title='<Parent>';
 const render=vm.runInNewContext('('+source.slice(start,end).trim()+')',{esc:s=>String(s).replace(/</g,'&lt;'),room:id=>({name:id})});
 const rows=TD.completionFamilies(b,[b.features.wins[0]]),html=render(rows,r=>'<button data-id="'+r.id+'">Edit</button>');
 a.match(html,/&lt;Parent>/);a.match(html,/data-task-children/);a.equal((html.match(/data-id=/g)||[]).length,1);a.doesNotMatch(html,/bath-win/);
});
