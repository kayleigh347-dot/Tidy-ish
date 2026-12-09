'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model');
globalThis.TidyQuestTime=require('../js/quest-time-core');globalThis.TidyQuestFocus=require('../js/quest-focus');const Q=globalThis.TidyQuestFocus;
const day='2026-12-09';
function fixture(){
 const b=M.board();
 const add=(id,title,extra={})=>{const t=M.task({id,title,room:'kitchen',estimate:5,...extra});b.tasks.push(t);return t;};
 const first=add('near','Put away items placed near their homes',{generatedFrom:'clear-way-session:near',priority:4});
 add('sort','Sort and put away collected bags or boxes',{generatedFrom:'clear-way-session:sort',priority:4});
 add('ordinary','Ordinary task',{priority:1,repeatDays:7});add('manual','My task',{priority:2});
 add('paused','Paused collected',{generatedFrom:'clear-way-session:paused',paused:true});add('done','Completed collected',{generatedFrom:'clear-way-session:done',done:true});add('other','Other room collected',{generatedFrom:'clear-way-session:other',room:'bathroom'});
 add('side','Side task',{side:true});
 const values=new Map(),dialogs=[];
 delete require.cache[require.resolve('../js/quest-focus-ui')];const U=require('../js/quest-focus-ui');U.init({board:()=>b,room:()=> 'kitchen',date:()=>day,memberId:()=> 'test',storage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},render(){},notice(){},dialog:(title,body)=>dialogs.push({title,body}),closeDialog(){},returnTasks:()=>Q.collectedTasks(b,'kitchen')});
 return {b,U,dialogs,first};
}
test('collected tasks get their own category, are room scoped, and do not duplicate ordinary rows',()=>{
 const {b}=fixture(),before=JSON.stringify(b),g=Q.eligible(b,'kitchen',day);
 a.deepEqual(g.collected.map(t=>t.id),['near','sort']);a.ok(!g.mine.some(t=>t.generatedFrom));
 a.equal(Object.values(g).flat().filter(t=>t.id==='near').length,1);a.deepEqual(g.side.map(t=>t.id),['side']);a.equal(JSON.stringify(b),before);
});
test('Plan for me puts near-home items first without exceeding limits; other priorities and side choice preserved',()=>{
 const {b}=fixture();a.deepEqual(Q.recommend(b,'kitchen',day,{count:1}),['near']);a.deepEqual(Q.recommend(b,'kitchen',day,{minutes:10}),['near','ordinary']);a.deepEqual(Q.recommend(b,'kitchen',day,{count:4}),['near','ordinary','manual','sort']);a.deepEqual(Q.recommend(b,'kitchen',day,{minutes:4}),[]);a.deepEqual(Q.recommend(b,'kitchen',day,{tab:'side'}),['side']);
 a.deepEqual(Q.recommend(b,'kitchen',day,{scope:'doing'}),[]);
});
test('picker top section is expandable and selectable; search/plan selection is read-only',()=>{
 const {b,U}=fixture(),before=JSON.stringify(b);U.enter(b,'kitchen','focus');const html=U.content(b);
 a.match(html,/<details class="quest-category" data-quest-section="collected" open><summary>Clear the Way collected items <small>2/);
 a.ok(html.indexOf('data-quest-section="collected"')<html.indexOf('data-quest-section="mine"'));
 a.equal((html.match(/data-quest-select="near"/g)||[]).length,1);
 U.change({target:{dataset:{questSelect:'near'},checked:true}});a.deepEqual(U.get().questIds,['near']);
 U.handle({dataset:{action:'quest-plan'}});a.equal(U.get().questIds[0],'near');a.equal(JSON.stringify(b),before);
});
