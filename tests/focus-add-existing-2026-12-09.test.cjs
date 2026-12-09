'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),L=require('../js/quest-library'),fs=require('node:fs'),vm=require('node:vm');
globalThis.TidyQuestTime=require('../js/quest-time-core');globalThis.TidyQuestFocus=require('../js/quest-focus');const CQ=globalThis.TidyQuestFocus;
function fixture(){
 const b=M.board(),values=new Map(),dialogs=[],notices=[];
 for(const t of [M.task({id:'k',title:'Wipe shelf',room:'kitchen',estimate:8}),M.task({id:'second',title:'Wipe second shelf',room:'kitchen',estimate:8}),M.task({id:'b',title:'Wipe shelf',room:'bathroom'}),M.task({id:'p',title:'Wipe paused shelf',room:'kitchen',paused:true}),M.task({id:'d',title:'Wipe done shelf',room:'kitchen',done:true})])M.add(b,t);
 b.features.templates.push(M.task({id:'template',title:'Wipe shelf',room:'kitchen'}));
 delete require.cache[require.resolve('../js/quest-focus-ui')];const Q=require('../js/quest-focus-ui');Q.init({board:()=>b,room:()=> 'kitchen',date:()=> '2026-12-09',memberId:()=> 'one',storage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},render(){},notice:m=>notices.push(m),dialog:(title,body)=>dialogs.push({title,body}),closeDialog(){}});Q.enter(b,'kitchen','focus');
 return {b,Q,dialogs,notices};
}
const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
test('Focus existing selection is idempotent, respects scope, count and stale session, and never edits board',()=>{
 const {b,Q}=fixture(),before=JSON.stringify(b),first=Q.get();a.equal(Q.selectExisting('b',first),false);a.equal(Q.selectExisting('p',first),false);a.equal(Q.selectExisting('d',first),false);
 a.equal(Q.selectExisting('k',first),true);a.deepEqual(Q.get().questIds,['k']);a.equal(Q.selectExisting('second',first),false);
 a.equal(Q.selectExisting('k',Q.get()),true);a.deepEqual(Q.get().questIds,['k']);
 Q.change({target:{id:'quest-count',value:'1'}});a.equal(Q.selectExisting('second',Q.get()),false);a.equal(JSON.stringify(b),before);
});
test('time limit keeps existing task pending until explicitly accepted',()=>{
 const {b,Q,dialogs}=fixture(),before=JSON.stringify(b);Q.change({target:{id:'quest-time',value:'5'}});
 a.equal(Q.selectExisting('k',Q.get()),true);a.deepEqual(Q.get().questIds,[]);a.equal(dialogs.at(-1).title,'Task time exceeded');
 Q.handle({dataset:{action:'quest-over-leave'}});a.deepEqual(Q.get().questIds,[]);
 Q.selectExisting('k',Q.get());Q.handle({dataset:{action:'quest-over-add'}});a.deepEqual(Q.get().questIds,['k']);a.equal(JSON.stringify(b),before);
});
test('room Focus autocomplete offers existing ID ahead of same-name reusable, not another room or paused task',()=>{
 const {b,Q}=fixture(),input={value:'Wipe shelf',setAttribute(){}},host={innerHTML:''};
 const ctx={L,M,CQ,Q,board:b,route:'focus',roomId:'kitchen',pendingExternal:null,taskTitleSuggestionState:{focusSession:Q.get(),matches:[]},editor:{open:true,querySelector(s){return s.includes('[name="title"]')?input:s.includes('[name="room"]')?{value:'kitchen'}:s.includes('[name="side"]')?{checked:false}:host;}},button:(title,action,id)=>title+id,esc:String,hideTaskTitleSuggestions(){},notice(){},closeDialog(){},copyReusableTaskSettingsToForm(){throw Error('must not copy');},change(){throw Error('must not edit board');}};
 vm.runInNewContext(src.slice(src.indexOf('function renderTaskTitleSuggestion(){'),src.indexOf('function dismissTaskTitleSuggestion(){')),ctx);
 ctx.renderTaskTitleSuggestion();a.deepEqual(Array.from(ctx.taskTitleSuggestionState.matches.map(t=>t.id)),['k','second']);
 a.ok(host.innerHTML.includes('Select for Focus'));const before=JSON.stringify(b);ctx.useTaskTitleSuggestion({dataset:{sourceType:'focus-existing',id:'k'}});
 a.deepEqual(Q.get().questIds,['k']);a.equal(JSON.stringify(b),before);
});
