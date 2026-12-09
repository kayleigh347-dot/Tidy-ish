'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),T=require('../js/quest-time-core'),fs=require('node:fs'),vm=require('node:vm');
const ms=x=>Date.parse(x),start=ms('2026-12-08T23:00:00Z'),cutoff=ms('2026-12-09T03:00:00Z');
function fixture(){
 const b=M.board(),root=M.task({id:'root',title:'Root',room:'kitchen',startedAt:start,elapsed:60000,timerEstimateMs:300000,alarmNextAtMs:600000,alarmDismissed:false,doing:true,children:[M.child({id:'done',title:'Already done',done:true,elapsed:120000,_winId:'old'}),M.child({id:'child',title:'Running',startedAt:start+60000,elapsed:120000,timerEstimateMs:300000}),M.child({id:'nested',parentId:'child',title:'Nested running',startedAt:start+120000,timerEstimateMs:60000}),M.child({id:'paused',title:'Paused',startedAt:0,elapsed:240000,timerEstimateMs:300000})]});
 M.add(b,root);b.features.wins.push({id:'old',taskId:'done',rootId:'root',title:'Already done',room:'kitchen',at:'2026-12-08T20:00:00Z',minutes:2,measured:true,points:1,person:'Me'});b.features.questTimings.push({id:'earlier',taskId:'done',owner:T.ownerOf(b),kind:'valid',durationMs:120000,at:'2026-12-08T20:00:00Z',completionWinIds:['old']});
 return {b,root};
}
test('at 03:00 UK only running unfinished root, child and nested timers are discarded; no history, progress, laundry or clock changes',()=>{
 const {b,root}=fixture(),before=JSON.stringify(b);a.deepEqual(M.discardForgottenTaskTimers(b,cutoff-1),[]);a.equal(JSON.stringify(b),before);
 const features=JSON.stringify(b.features),order=JSON.stringify(b.doingOrder),paused=JSON.stringify(root.children[3]),done=JSON.stringify(root.children[0]);
 a.deepEqual(M.discardForgottenTaskTimers(b,cutoff),['root','child','nested']);
 for(const item of [root,root.children[1],root.children[2]]){a.equal(item.startedAt,0);a.equal(item.elapsed,0);a.equal(item.timerEstimateMs,0);a.equal(item.alarmNextAtMs,0);a.equal(item.alarmDismissed,true);a.equal(item.done,false);a.equal(T.hasAttempt(item),false);}
 a.equal(JSON.stringify(root.children[0]),done);a.equal(JSON.stringify(root.children[3]),paused);a.equal(JSON.stringify(b.features),features);a.equal(JSON.stringify(b.doingOrder),order);a.equal(root.doing,true);a.deepEqual(M.discardForgottenTaskTimers(b,cutoff+86400000),[]);
});
test('UK DST and just-after-boundary starts: actual local 03:00, not 24 elapsed hours or UTC midnight',()=>{
 for(const [s,e] of [['2026-06-15T23:30:00Z','2026-06-16T02:00:00Z'],['2026-03-29T00:30:00Z','2026-03-29T02:00:00Z'],['2026-10-25T00:30:00Z','2026-10-25T03:00:00Z'],['2026-10-25T01:30:00Z','2026-10-25T03:00:00Z']]){
  const t={startedAt:ms(s),elapsed:1000};a.equal(M.forgottenTaskTimer(t,ms(e)-1),false);a.equal(M.forgottenTaskTimer(t,ms(e)),true);a.equal(M.time(t,ms(e)),0);
  a.equal(M.forgottenTaskTimer({startedAt:ms(e)},ms(e)),false);
 }
 a.equal(M.forgottenTaskTimer({startedAt:cutoff},cutoff+86400000),true);
});
test('local reset survives save/reopen and remote refresh without publishing a zero or altering other shared records',()=>{
 const {b,root}=fixture();const raw=S.project(b,{},'owner');b.features.browserSync={account:'owner',house:'house',base:raw,native:S.snapshot(b),initial:false,hidden:[],choices:{},conflicts:[],retired:[]};
 const before=S.outgoing(b,b.features.browserSync);M.discardForgottenTaskTimers(b,cutoff);a.deepEqual(S.outgoing(b,b.features.browserSync),before);
 const reopened=M.normalize(JSON.parse(JSON.stringify(b)));a.equal(reopened.tasks[0]._localTimerDiscarded,true);a.equal(reopened.tasks[0].children[1].elapsed,0);
 const remote=M.clone(raw);remote.tasks.find(t=>t.id==='root').elapsedMs=888000;remote.tasks.find(t=>t.id==='child').elapsedMs=777000;remote.tasks.find(t=>t.id==='root').notes='Other device note';
 const refreshed=S.accept(reopened,remote,reopened.features.browserSync);a.equal(refreshed.tasks[0].elapsed,0);a.equal(refreshed.tasks[0].children[1].elapsed,0);a.equal(refreshed.tasks[0].notes,'Other device note');
 a.deepEqual(S.outgoing(refreshed,refreshed.features.browserSync),remote);
 // New local edits or new running attempts still cannot upload discarded time.
 refreshed.tasks[0].elapsed=120000;refreshed.tasks[0].startedAt=cutoff+1000;refreshed.tasks[0].notes='New local note';
 const pending=S.outgoing(refreshed,refreshed.features.browserSync);a.equal(pending.tasks.find(t=>t.id==='root').elapsedMs,888000);a.equal(pending.tasks.find(t=>t.id==='root').notes,'New local note');
});
test('a real shared completion after local discard takes precedence over local timer state',()=>{
 const {b}=fixture(),raw=S.project(b,{},'owner');b.features.browserSync={account:'owner',house:'house',base:raw,native:S.snapshot(b),initial:false,hidden:[],choices:{},conflicts:[],retired:[]};M.discardForgottenTaskTimers(b,cutoff);
 const remote=M.clone(raw),row=remote.tasks.find(t=>t.id==='child');row.done=true;row.elapsedMs=180000;row.completedAt='2026-12-09T10:00:00Z';
 const next=S.accept(b,remote,b.features.browserSync);const c=next.tasks[0].children.find(c=>c.id==='child');a.equal(c.done,true);a.equal(c.elapsed,180000);a.equal(c.startedAt,0);a.equal(c._localTimerDiscarded,undefined);
});
test('expiry protects against stale timed confirmation even before the periodic clock runs',()=>{
 const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),{b,root}=fixture(),before=JSON.stringify(b);
 const Clock=class extends Date{static now(){return cutoff;}};
 const ctx={Date:Clock,M,TIME:T,task:id=>b.tasks.find(t=>t.id===id),hasTimedAttempt:T.hasAttempt,discardOvernightTimers:()=>M.discardForgottenTaskTimers(b,cutoff),notice(){},change(){throw Error('must not record expired attempt');}};
 vm.runInNewContext(src.slice(src.indexOf('function commitTimed('),src.indexOf('// Quick-Finish uses')),ctx);
 a.equal(ctx.commitTimed('root','','valid',''),false);a.equal(root.startedAt,0);a.equal(root.done,false);a.equal(b.features.wins.length,1);a.equal(b.features.questTimings.length,1);
 a.equal(ctx.commitTimed('root','','no-time',''),false);a.notEqual(JSON.stringify(b),before);
});
