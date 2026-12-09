'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model');
globalThis.TidyQuestTime=require('../js/quest-time-core');globalThis.TidyQuestFocus=require('../js/quest-focus');
const Q=globalThis.TidyQuestFocus;
function fixture(){
 let house='house-a',member='account:one',oldMember='one|member:Me',counter=0,room='kitchen',completions=0,prompts=0,downloads=[];
 const b=M.board(),values=new Map(),dialogs=[],notices=[];
 for(const [id,room] of [['k','kitchen'],['bath','bathroom']])M.add(b,M.task({id,title:id,room}));
 const reload=()=>{delete require.cache[require.resolve('../js/quest-focus-ui')];const U=require('../js/quest-focus-ui');U.init({board:()=>b,room:()=>room,date:()=> '2026-12-08',memberId:()=>member,legacyMemberId:()=>oldMember,householdScope:()=>house,storage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)},makeId:()=> 'step-'+(++counter),render(){},notice:m=>notices.push(m),dialog:(title,body)=>dialogs.push({title,body}),closeDialog(){},leave(){},completeClear:()=>{completions++;return true;},resumeClearPrompt:()=>prompts++,downloadLegacy:x=>downloads.push(x)});return U;};
 return {b,values,dialogs,notices,reload,house:v=>house=v,member:v=>member=v,room:v=>room=v,completions:()=>completions,prompts:()=>prompts,downloads};
}
const click=(U,action,id='')=>U.handle({dataset:{action,id}});
test('same household, room and account restore their own Focus; different households and members cannot inherit it',()=>{
 const f=fixture(),U=f.reload();U.enter(f.b,'kitchen','focus');U.pick('k');click(U,'quest-accepted');
 const k=U.keyFor('kitchen',false,'room'),saved=f.values.get(k);
 f.house('house-b');a.equal(U.get(),null);U.ensureView(f.b,'kitchen','focus');a.deepEqual(U.get().startedIds,[]);
 f.house('house-a');f.member('account:two');U.ensureView(f.b,'kitchen','focus');a.deepEqual(U.get().startedIds,[]);
 f.member('account:one');const reopened=f.reload();reopened.ensureView(f.b,'kitchen','focus');a.deepEqual(reopened.get().startedIds,['k']);a.equal(f.values.get(k),saved);
});
test('history navigation selects the correct mode and room and preserves unfinished step identities after reload',()=>{
 const f=fixture(),U=f.reload();U.enter(f.b,'kitchen','clear');click(U,'quest-begin-clear');
 const first=JSON.stringify(U.get()),k=U.keyFor('kitchen',true,'room'),raw=f.values.get(k);
 U.ensureView(f.b,'bathroom','clear');a.equal(U.get().room,'bathroom');a.equal(U.get().phase,'clear-choose');a.ok(U.get().steps.includes(Q.standardSteps[3]));
 U.ensureView(f.b,'kitchen','focus');a.equal(U.get().phase,'pick');
 U.ensureView(f.b,'kitchen','clear');a.equal(JSON.stringify(U.get()),first);
 const R=f.reload();R.ensureView(f.b,'kitchen','clear');a.equal(JSON.stringify(R.get()),first);a.equal(f.values.get(k),raw);
});
test('older unassigned personal routines require explicit copy; old progress and another member routines are not imported',()=>{
 const f=fixture(),U=f.reload(),legacy=U.keyFor('kitchen',true,'room',true),old=Q.session('kitchen');old.phase='clear-active';old.clearQuests=[{id:'old-step',title:'Old task',followup:''}];
 const raw=JSON.stringify({version:2,session:old,personal:[{id:'old-routine',owner:'one|member:Me',room:'kitchen',scope:'personal',name:'Old routine',steps:['Personal step']},{id:'wrong',owner:'other',room:'kitchen',scope:'personal',steps:['Private step']}]});f.values.set(legacy,raw);
 U.enter(f.b,'kitchen','clear');a.equal(U.get().phase,'clear-choose');a.deepEqual(U.get().clearQuests,[]);a.match(U.content(f.b),/Recover older routines/);
 click(U,'quest-legacy-recover');a.match(f.dialogs.at(-1).title,/Recover older/);a.equal(JSON.parse(f.values.get(U.keyFor('kitchen',true,'room'))).personal.length,0);
 click(U,'quest-legacy-confirm');const saved=JSON.parse(f.values.get(U.keyFor('kitchen',true,'room')));a.deepEqual(saved.personal.map(r=>[r.id,r.owner]),[['old-routine','account:one']]);a.equal(f.values.get(legacy),raw);a.deepEqual(U.get().clearQuests,[]);
 click(U,'quest-legacy-download');a.equal(f.downloads[0][0].raw,raw);click(U,'quest-legacy-confirm');a.equal(JSON.parse(f.values.get(U.keyFor('kitchen',true,'room'))).personal.length,1);
});
test('stale private session cannot trigger shared completion or overwrite another tab',()=>{
 const f=fixture(),U=f.reload();U.enter(f.b,'kitchen','clear');click(U,'quest-begin-clear');const id=U.get().clearQuests[0].id,key=U.keyFor('kitchen',true,'room'),updated=JSON.parse(f.values.get(key));updated.session.praiseIndex=3;const raw=JSON.stringify(updated);f.values.set(key,raw);
 click(U,'quest-finish-clear',id);a.equal(f.completions(),0);a.match(f.notices.at(-1),/Another tab/);a.equal(f.values.get(key),raw);
 click(U,'quest-reload');click(U,'quest-finish-clear',id);a.equal(f.completions(),1);
 f.house('house-b');click(U,'quest-finish-clear',id);a.equal(f.completions(),1);a.equal(f.values.get(key),raw);
});
test('resume asks about preparation; after Clear the Way the original Focus resumes without repeating its prompt',()=>{
 const f=fixture(),U=f.reload();U.enter(f.b,'kitchen','focus');U.pick('k');click(U,'quest-accepted');U.enter(f.b,'kitchen','focus');a.match(f.dialogs.at(-1).body,/Resume Focus/);click(U,'quest-fresh-load');a.equal(f.prompts(),1);
 U.enter(f.b,'kitchen','clear');click(U,'quest-begin-clear');const before=f.dialogs.length;U.enter(f.b,'kitchen','focus','room',true);a.deepEqual(U.get().startedIds,['k']);a.equal(f.dialogs.length,before);
});
test('corrupt session is preserved with exit/reload and never replaced by defaults',()=>{
 const f=fixture(),U=f.reload(),key=U.keyFor('kitchen',true,'room');f.values.set(key,'not json');U.enter(f.b,'kitchen','clear');a.match(U.content(f.b),/cannot be opened/);a.match(U.content(f.b),/quest-reload/);a.equal(U.get(),null);a.equal(f.values.get(key),'not json');
});
test('Doing Now anchor keys are household scoped and legacy Doing Now path never imports while connected',()=>{
 const f=fixture(),U=f.reload(),k=U.keyFor('kitchen',false,'doing');U.ensureView(f.b,'kitchen','focus','doing');a.equal(U.get().scope,'doing');f.house('house-b');a.notEqual(U.keyFor('kitchen',false,'doing'),k);a.equal(U.get(),null);
});
test('explicit repeat preparation after completion starts a fresh checklist, preserves focus and prior raw history',()=>{
 const f=fixture(),U=f.reload();U.enter(f.b,'kitchen','focus');U.pick('k');click(U,'quest-accepted');const focusKey=U.keyFor('kitchen',false,'room'),focusRaw=f.values.get(focusKey);
 U.enter(f.b,'kitchen','clear');click(U,'quest-begin-clear');const first=U.get().clearQuests.map(x=>x.id);click(U,'quest-skip');a.equal(U.get().phase,'clear-finished');
 const old=JSON.stringify(f.b),R=f.reload();R.ensureView(f.b,'kitchen','clear');a.equal(R.get().phase,'clear-finished');
 R.enter(f.b,'kitchen','clear');a.equal(R.get().phase,'clear-choose');a.deepEqual(R.get().clearQuests,[]);click(R,'quest-begin-clear');a.ok(R.get().clearQuests.every(x=>!first.includes(x.id)));a.equal(f.values.get(focusKey),focusRaw);a.equal(JSON.stringify(f.b),old);
});
