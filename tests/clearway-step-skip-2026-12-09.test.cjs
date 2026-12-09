'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model');
globalThis.TidyQuestTime=require('../js/quest-time-core');globalThis.TidyQuestFocus=require('../js/quest-focus');const Q=globalThis.TidyQuestFocus;
function fixture(){
 const b=M.board(),values=new Map(),dialogs=[];let counter=0;
 const reload=()=>{delete require.cache[require.resolve('../js/quest-focus-ui')];const U=require('../js/quest-focus-ui');U.init({board:()=>b,room:()=> 'kitchen',date:()=> '2026-12-09',memberId:()=> 'one',householdScope:()=> 'test-house',storage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},makeId:()=> 'step-'+(++counter),render(){},notice(){},dialog:(title,body)=>dialogs.push({title,body}),closeDialog(){},completeClear:entry=>{const awarded=Q.recordClearWin(b,{room:'kitchen',entry,now:'2026-12-09T10:00:00Z',id:'win-'+entry.id,person:'Example'});if(awarded){const followup=Q.followupTitle(entry);if(followup)Q.addFollowup(b,'kitchen',{...entry,followup},M.task);}return awarded;},undoClear:entry=>{b.features.wins=b.features.wins.filter(w=>w.taskId!==entry.id);return true;}});return U;};
 const U=reload();U.enter(b,'kitchen','clear');U.handle({dataset:{action:'quest-begin-clear'}});
 return {b,values,dialogs,U,reload};
}
const click=(U,action,id='')=>U.handle({dataset:{action,id}});
test('skip is private checklist progress, creates no points or follow-up and survives reload',()=>{
 const {b,U,reload}=fixture(),entry=U.get().clearQuests.find(e=>e.title.includes('everything else')),before=JSON.stringify(b),html=U.content(b);
 a.match(html,new RegExp('data-action="quest-skip-clear-step" data-id="'+entry.id+'"'));click(U,'quest-skip-clear-step',entry.id);
 a.equal(Q.clearState(b,U.get()).skipped,1);a.equal(Q.clearState(b,U.get()).completed,0);a.equal(JSON.stringify(b),before);
 click(U,'quest-finish-clear',entry.id);a.equal(JSON.stringify(b),before);
 const R=reload();R.ensureView(b,'kitchen','clear');a.deepEqual(R.get().skippedClearIds,[entry.id]);a.match(R.content(b),/1 skipped/);a.match(R.content(b),/Undo skip/);
 click(R,'quest-undo-skip-clear',entry.id);a.equal(Q.clearState(b,R.get()).skipped,0);
 click(R,'quest-finish-clear',entry.id);a.equal(b.features.wins.length,1);a.equal(b.tasks.filter(t=>t.generatedFrom==='clear-way-session:'+entry.id).length,1);
 click(R,'quest-skip-clear-step',entry.id);click(R,'quest-finish-clear',entry.id);a.equal(b.features.wins.length,1);
});
test('all skipped stays reviewable; All Clear and Back review preserve identities and no false awards',()=>{
 const {b,U,dialogs}=fixture(),before=JSON.stringify(b),entries=U.get().clearQuests.map(e=>e.id);
 for(const id of entries)click(U,'quest-skip-clear-step',id);
 a.equal(U.get().phase,'clear-active');a.equal(Q.clearState(b,U.get()).remaining.length,0);
 click(U,'quest-clear-all');a.equal(U.get().phase,'clear-finished');a.equal(dialogs.at(-1).title,'Clear the Way complete');
 click(U,'quest-review-clear');a.equal(U.get().phase,'clear-active');a.deepEqual(U.get().clearQuests.map(e=>e.id),entries);a.deepEqual(U.get().skippedClearIds,entries);
 click(U,'quest-undo-skip-clear',entries[0]);a.equal(Q.clearState(b,U.get()).remaining.length,1);a.equal(JSON.stringify(b),before);
});
test('mixed completed/skipped preparation finishes without awarding skipped steps; stale skip never wins over completion',()=>{
 const {b,U}=fixture(),entries=U.get().clearQuests;for(const entry of entries.slice(0,-1))click(U,'quest-skip-clear-step',entry.id);
 click(U,'quest-finish-clear',entries.at(-1).id);a.equal(U.get().phase,'clear-finished');a.equal(b.features.wins.length,1);a.equal(Q.clearState(b,U.get()).skipped,entries.length-1);
 const raw={...U.get(),skippedClearIds:[...U.get().skippedClearIds,entries.at(-1).id,'unknown',entries[0].id]},restored=Q.sanitize(raw,b,'kitchen');
 a.equal(restored.skippedClearIds.length,entries.length);a.equal(Q.clearState(b,restored).completed,1);a.equal(Q.clearState(b,restored).skipped,entries.length-1);
 click(U,'quest-review-clear');click(U,'quest-undo-clear',entries.at(-1).id);a.equal(Q.clearState(b,U.get()).remaining.length,1);
});
test('skipping entire preparation then reviewing returns to original selected default steps',()=>{
 const {b,U}=fixture();U.enter(b,'bathroom','clear');const steps=U.get().steps.slice();click(U,'quest-skip');click(U,'quest-review-clear');a.equal(U.get().phase,'clear-choose');a.deepEqual(U.get().steps,steps);a.equal(b.features.wins.length,0);
});
