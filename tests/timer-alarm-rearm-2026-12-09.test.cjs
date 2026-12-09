'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Alarm=require('../js/timer-alarm-audio'),M=require('../js/model'),TIME=require('../js/quest-time-core');
test('cached audio re-arms a suspended/interrupted context without fetching or decoding again',async()=>{
 let resumes=0,fetches=0,decodes=0;
 const ctx={state:'suspended',async resume(){resumes++;this.state='running';},async decodeAudioData(){decodes++;return {};}};
 const alarm=Alarm.create({AudioContextCtor:function(){return ctx;},fetchFn:async()=>{fetches++;return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};}});
 a.equal(await alarm.prime(),true);a.equal(resumes,1);
 ctx.state='suspended';a.equal(await alarm.prime(),true);a.equal(resumes,2);
 ctx.state='interrupted';a.equal(await alarm.prime(),true);a.equal(resumes,3);
 a.equal(await alarm.prime(),true);a.equal(resumes,3);a.equal(fetches,1);a.equal(decodes,1);
});
test('invalid playing and queued alarms are removed before another starts',()=>{
 const played=[],cancelled=[];class Audio{constructor(src){this.src=src;played.push(this);this.events={};}addEventListener(k,f){this.events[k]=f;}play(){return Promise.resolve();}pause(){this.paused=true;}}
 const alarm=Alarm.create({AudioCtor:Audio,AudioContextCtor:null});
 let validA=true,validB=true;
 alarm.play({key:'a',isValid:()=>validA,onCancel:()=>cancelled.push('a')});alarm.play({key:'b',isValid:()=>validB,onCancel:()=>cancelled.push('b')});alarm.play({key:'c',isValid:()=>true});
 validA=false;validB=false;alarm.pruneInvalid();a.equal(played.length,2);a.equal(played[0].paused,true);a.deepEqual(cancelled,['b','a']);a.equal(alarm.queued(),0);
});
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
function fixture(hour=12,minute=0){
 let now=new Date(2026,11,9,hour,minute).getTime();const played=[],notices=[],timeouts=[];
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 class Audio{constructor(){played.push(this);this.events={};}addEventListener(k,f){this.events[k]=f;}play(){return Promise.resolve();}pause(){this.paused=true;}}
 const alarm=Alarm.create({AudioCtor:Audio,AudioContextCtor:null});
 const b=M.board(),root=M.task({id:'root',title:'Root',room:'kitchen',children:[M.child({id:'child',title:'Child'})]});
 Object.assign(root,{startedAt:now-5*60000,timerEstimateMs:60000,elapsed:0});Object.assign(root.children[0],{startedAt:now-5*60000,timerEstimateMs:60000,elapsed:0});M.add(b,root);
 const ctx={Date:Clock,M:{...M,time:(t,at=now)=>M.time(t,at),cleaningElapsed:()=>0,nextTaskCompletionExpiry:()=>0},TIME,board:b,F:()=>b.features,route:'home',editor:{open:false},window:{},timerAlarmAudio:alarm,laundryReminderAudioJobs:new Map(),expireCleaningClock:()=>false,reconcileCleaningDisplays(){},$:()=>null,document:{querySelectorAll:()=>[],querySelector:()=>null},focusBreakTimer:null,nextCompletionExpiry:0,alarmSignals:new Set(),lastTaskAlarmQuiet:null,notice:m=>notices.push(m),setTimeout:f=>timeouts.push(f),render(){}};
 const start=source.indexOf('function updateClocks(){'),end=source.indexOf('function focusTimer(){',start);
 const quiet=source.split('\n').find(s=>s.startsWith('function laundryQuietHours('));
 vm.runInNewContext(quiet+'\n'+source.slice(start,end),ctx);
 return {b,root,child:root.children[0],alarm,played,notices,ctx,tick:()=>ctx.updateClocks(),advance:ms=>{now+=ms;},expireThrottle:()=>{for(const f of timeouts.splice(0))f();}};
}
test('root and subtask alarms honor five-minute overtime buffer and cancel stale queued work',()=>{
 const f=fixture();f.tick();a.equal(f.played.length,0);
 f.advance(60000);f.tick();a.equal(f.played.length,1);a.equal(f.alarm.queued(),1);
 f.child.startedAt=0;f.tick();a.equal(f.alarm.queued(),0);
 f.root.alarmDismissed=true;f.tick();a.equal(f.played[0].paused,true);a.equal(f.alarm.busy(),false);
 a.equal(f.b.features.wins.length,0);a.equal(f.b.features.questTimings.length,0);
});
test('quiet hours do not delay a due alarm at 11am and sound stops at 7pm',()=>{
 const f=fixture(10,59);f.advance(30000);f.root.elapsed=60000;f.child.startedAt=0;f.tick();a.equal(f.played.length,0);
 f.advance(30000);f.tick();a.equal(f.played.length,1);
 f.advance(8*60*60000);f.tick();a.equal(f.played[0].paused,true);
});
test('snooze and changed timer identities invalidate stale playback',()=>{
 const f=fixture();f.advance(60000);f.tick();a.equal(f.alarm.queued(),1);
 f.root.alarmNextAtMs=11*60000;f.tick();a.equal(f.played[0].paused,true);a.equal(f.played.length,2);
 f.child.startedAt=Date.now()+1;f.tick();a.equal(f.played[1].paused,true);
});
