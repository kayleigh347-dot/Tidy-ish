'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),L=require('../js/quest-library.js');
globalThis.TidyQuestTime=require('../js/quest-time-core.js');globalThis.TidyQuestFocus=require('../js/quest-focus.js');
const Q=globalThis.TidyQuestFocus,src=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),day='2026-12-08';
function fixture(scope='room'){
 const b=M.board(),values=new Map(),notices=[],confirmations=[];
 const today=new Date(),historyDate=new Date(today.getTime()-86400000*30).toISOString();
 const old=M.task({id:'old',title:'Clean shelf',room:'kitchen',done:true,completedAt:historyDate,templateId:'saved-old'});
 const active=M.task({id:'active',title:'Wash plates',room:'kitchen',doing:true}),due=M.task({id:'due',title:'Check shelves',room:'bathroom',doing:true,checkDays:7,conditionMode:'condition'});
 b.tasks=[old,active,due];
 b.features.templates=[M.task({id:'saved-old',title:old.title,room:'kitchen'}),M.task({id:'saved-recent',title:'Recent job',room:'kitchen'}),M.task({id:'other',title:'Other room',room:'bathroom'}),M.task({id:'hidden',title:'Hidden',room:'kitchen'}),M.task({id:'saved-active',title:active.title,room:'kitchen'})];
 b.features.hiddenTemplates=['hidden'];b.features.wins.push({id:'w-old',taskId:'old',rootId:'old',templateId:'saved-old',at:historyDate,room:'kitchen',points:1},{id:'w-due',taskId:'due',rootId:'due',at:historyDate,room:'bathroom',points:1},{id:'w-recent',taskId:'past',rootId:'past',templateId:'saved-recent',at:today.toISOString(),room:'kitchen',points:1});
 delete require.cache[require.resolve('../js/quest-focus-ui.js')];const UI=require('../js/quest-focus-ui.js');
 const c={M,L,Q:UI,board:b,F:()=>b.features,dailyLogHistoryBoard:()=>b,Date,roomId:'kitchen',route:scope==='room'?'focus':'doing-focus',pendingExternal:null,notice:m=>notices.push(m),render(){},confirmDialog:(t,n,fn,label)=>confirmations.push({t,n,fn,label}),change:fn=>{try{fn(b);return true;}catch(e){notices.push(e.message);return false;}}};
 vm.runInNewContext(src.slice(src.indexOf('function focusSavedChoices('),src.indexOf('function focusRoomOverview(')),c);
 UI.init({board:()=>b,date:()=>day,room:()=> 'kitchen',render(){},notice:c.notice,storage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},memberId:()=> 'qa',savedFocusChoices:c.focusSavedChoices,focusAttention:c.focusAttention,activateFocusSaved:c.activateFocusSaved,dialog:(t,h)=>confirmations.push({t,h}),closeDialog(){}});
 UI.enter(b,'kitchen','focus',scope);
 return {b,UI,c,notices,confirmations,click:(action,id='')=>UI.handle({dataset:{action,id}})};
}
test('room library section is last, contains all visible room saved definitions, and is read-only before confirmation',()=>{
 const f=fixture(),before=JSON.stringify(f.b),html=f.UI.content(f.b);
 assert.ok(html.indexOf('Future Tasks')<html.indexOf('Saved tasks in this room'));
 assert.match(html,/data-action="quest-choose-saved" data-id="saved-old"/);
 assert.match(html,/data-id="saved-recent"/);
 assert.doesNotMatch(html,/data-id="other"|data-id="hidden"/);
 assert.equal(JSON.stringify(f.b),before);
 f.click('quest-choose-saved','saved-old');assert.equal(JSON.stringify(f.b),before);
 assert.match(f.confirmations.at(-1).n,/preserve its past completion history/);
 assert.equal(f.confirmations.at(-1).fn(),true);
 assert.equal(f.b.tasks.find(t=>t.id==='old').done,false);
 assert.deepEqual(f.UI.get().questIds,['old']);
 assert.equal(f.b.features.wins.length,3);
 assert.match(f.UI.content(f.b),/data-id="saved-old"[^>]*disabled/);
});
test('existing task selected once, count limit enforced, changed definition blocks confirmation',()=>{
 const f=fixture();f.click('quest-choose-saved','saved-active');f.confirmations.at(-1).fn();
 assert.equal(f.b.tasks.length,3);assert.deepEqual(f.UI.get().questIds,['active']);
 f.click('quest-pick-method','amount');f.UI.change({target:{id:'quest-count',value:'1'}});f.UI.pick('active');
 const n=f.confirmations.length;f.click('quest-choose-saved','saved-old');assert.equal(f.confirmations.length,n);assert.match(f.notices.at(-1),/count limit/);
 f.UI.change({target:{id:'quest-count',value:''}});
 f.click('quest-choose-saved','saved-old');f.b.features.templates[0].notes='new notes';
 assert.equal(f.confirmations.at(-1).fn(),false);assert.equal(f.b.tasks.find(t=>t.id==='old').done,true);
});
test('Doing Now only displays current unfinished tasks by room and due status, not saved library',()=>{
 const f=fixture('doing'),before=JSON.stringify(f.b),html=f.UI.content(f.b);
 assert.match(html,/Kitchen/);assert.match(html,/Bathroom/);assert.match(html,/Due to check/);assert.match(html,/Needs doing/);
 assert.match(html,/data-quest-select="active"/);assert.match(html,/data-quest-select="due"/);
 assert.doesNotMatch(html,/Saved tasks in this room|data-quest-select="old"/);
 assert.equal(JSON.stringify(f.b),before);
});
