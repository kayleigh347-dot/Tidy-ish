const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Alarm=require('../js/timer-alarm-audio.js');

const app=fs.readFileSync(require('node:path').join(__dirname,'..','js','app.js'),'utf8');
const speechReminderSource=app.split('\n').find(line=>line.startsWith('function speakLaundryReminder('));
assert.ok(speechReminderSource,'laundry speech reminder helper should exist');

test('timed-out laundry speech is cancelled before the shared alarm queue advances',async()=>{
 const played=[];let utterance,timeout,timeoutDelay=0;
 class FakeAudio{
  constructor(src){this.src=src;this.events={};played.push(this);}
  addEventListener(name,fn){this.events[name]=fn;}
  play(){return Promise.resolve();}
  pause(){this.paused=true;}
 }
 class FakeUtterance{constructor(text){this.text=text;}}
 const alarm=Alarm.create({AudioCtor:FakeAudio,AudioContextCtor:null,urlForTone:file=>'sounds/'+file});
 const jobs=new Map(),record={key:'laundry:standard:1:1:123'};
 jobs.set(record.key,record);
 const synth={speak(value){utterance=value;},cancel(){if(utterance)utterance.cancelled=true;}};
 const context={window:{speechSynthesis:synth,SpeechSynthesisUtterance:FakeUtterance},timerAlarmAudio:alarm,laundryReminderAudioJobs:jobs,laundryReminderAudioValid:()=>true,Promise,Map,setTimeout(fn,ms){timeout=fn;timeoutDelay=ms;return 1;},clearTimeout(){}};
 const speak=vm.runInNewContext(`(${speechReminderSource})`,context);
 assert.equal(alarm.play({key:record.key,after:()=>speak(record),onCancel:()=>record.cancelSpeech?.()}),true);
 assert.equal(alarm.play({key:'timer:task-1'}),true);
 played[0].events.ended();
 assert.equal(utterance.text,'Time to put out the washing.');
 assert.equal(alarm.busy(),true);
 assert.equal(alarm.queued(),1);
 assert.equal(timeoutDelay,15000);
 timeout();
 assert.equal(utterance.cancelled,true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(jobs.has(record.key),false);
 assert.equal(played.length,2);
 assert.equal(played[1].src,'sounds/upbeat-rise.wav');
 assert.equal(alarm.busy(),true);
});

test('Laundry quiet hours silence both load types, cancel pending sound and preserve warnings, cadence and other alarms',async()=>{
 const Model=require('../js/model.js');
 const local=(day,hour,minute)=>new Date(2026,11,day,hour,minute).getTime();
 const start=local(5,18,0);
 const source=name=>{
  const line=app.split('\n').find(row=>row.startsWith('function '+name+'('));
  assert.ok(line,'Missing app function '+name);
  return line;
 };
 const clockStart=app.indexOf('function updateClocks(){'),clockEnd=app.indexOf('\nfunction playTimerAlert(',clockStart);
 assert.ok(clockStart>=0&&clockEnd>clockStart);
 function fixture(at){
  let now=at,breakDue=false;
  const played=[],spoken=[],notifications=[],notices=[],writes=[],jobs=new Map();
  class FakeDate extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
  class FakeAudio{
   constructor(src){this.src=src;this.events={};played.push(this);}
   addEventListener(name,fn){this.events[name]=fn;}
   play(){this.played=true;return Promise.resolve();}
   pause(){this.paused=true;}
  }
  class FakeUtterance{constructor(text){this.text=text;}}
  class FakeNotification{
   static permission='granted';
   constructor(title,options){notifications.push({title,options});}
  }
  const synth={speak(value){spoken.push(value);},cancel(){if(spoken.length)spoken.at(-1).cancelled=true;}};
  const alarm=Alarm.create({AudioCtor:FakeAudio,AudioContextCtor:null,urlForTone:file=>'sounds/'+file});
  const standard={slot:1,step:1,startedAt:start,lastReminderAt:0,route:'rail'};
  const custom={id:'custom-load:1',name:'Bedding',step:1,startedAt:start,lastReminderAt:0,reminderAfterFirst:true,steps:['Wash','Dry','Put away']};
  const paused={slot:2,step:1,startedAt:start,lastReminderAt:0,pauseUntil:local(6,10,31),pauseStep:1,pauseCycleStartedAt:start};
  const features={sound:true,laundry:[standard,paused],customLaundryLoads:[custom],wins:[{id:'preserved-win',points:1}]};
  const board={tasks:[],features},context={
   Date:FakeDate,Map,Promise,window:{Notification:FakeNotification,speechSynthesis:synth,SpeechSynthesisUtterance:FakeUtterance},
   Notification:FakeNotification,timerAlarmAudio:alarm,laundryReminderAudioJobs:jobs,F:()=>features,board,
   M:{...Model,laundryNeedsAttention:(l,t=now)=>Model.laundryNeedsAttention(l,t),customLaundryNeedsAttention:(l,t=now)=>Model.customLaundryNeedsAttention(l,t),laundryReminderPaused:(l,t=now)=>Model.laundryReminderPaused(l,t),cleaningActive:()=>null,cleaningElapsed:()=>0,nextTaskCompletionExpiry:()=>0},
   TIME:{format:()=>''},nextCompletionExpiry:0,expireCleaningClock:()=>false,
   document:{querySelector:()=>null,querySelectorAll:()=>[]},$:()=>null,editor:{open:false},
   focusBreakTimer:{check:()=>{const result=breakDue?{state:'due'}:{state:'idle'};breakDue=false;return result;},peek:()=>({state:'idle'})},
   notice:message=>notices.push(message),render:()=>{throw Error('Unexpected render');},
   change:(edit,options)=>{writes.push(options);edit(board);context.cancelStaleLaundryReminderAudio();return true;},
   setTimeout:()=>1,clearTimeout:()=>{},careWarnings:()=>[],customWarnings:()=>[],
   asset:value=>value,esc:value=>String(value),button:(label,action,id,cls='',attrs='')=>'<button class="'+cls+'" '+attrs+'>'+label+'</button>',
   laundryRewashHost:()=>''
  };
  vm.createContext(context);
  vm.runInContext(['laundryReminderAudioRecord','laundryReminderAudioLoad','laundryQuietHours','laundryReminderAudioValid','cancelStaleLaundryReminderAudio','speakLaundryReminder','queueLaundryReminderAudio','dispatchLaundryReminder','reminders','customLaundryReminders','playTimerAlert','globals','laundryLoad','customLaundryLoad'].map(source).concat(app.slice(clockStart,clockEnd)).join('\n'),context);
  const dispatch=()=>{context.reminders();context.customLaundryReminders();};
  const visible=()=>{
   assert.match(context.globals(true),/Laundry ready for transfer/);
   assert.match(context.laundryLoad(standard,true),/Laundry has been ready for two hours/);
   assert.match(context.customLaundryLoad(custom,true),/Laundry has been ready for two hours/);
   assert.match(context.laundryLoad(paused,true),/Reminders paused for this step/);
  };
  return {context,alarm,played,spoken,notifications,notices,writes,jobs,standard,custom,paused,features,dispatch,visible,setNow:value=>{now=value;},setBreakDue:()=>{breakDue=true;},permission:value=>{FakeNotification.permission=value;}};
 }
 const f=fixture(local(5,21,59));
 const pauseSnapshot=JSON.stringify(f.paused),winsSnapshot=JSON.stringify(f.features.wins);
 assert.equal(f.context.laundryQuietHours(),false);
 f.dispatch();f.visible();
 assert.equal(f.played.length,1);assert.equal(f.alarm.queued(),1);assert.equal(f.jobs.size,2);
 assert.equal(f.notifications.length,2);assert.ok(f.notifications.every(n=>n.options.silent!==true));
 f.played[0].events.ended();assert.equal(f.spoken.length,1);
 f.setNow(local(5,22,0));f.setBreakDue();
 assert.equal(f.context.laundryQuietHours(),true);
 f.context.updateClocks();f.visible();
 assert.equal(f.spoken[0].cancelled,true);assert.equal(f.jobs.size,0);assert.equal(f.alarm.queued(),0);
 assert.equal(f.played.length,2);assert.equal(f.played[1].played,true);
 assert.ok(f.notices.some(n=>n.includes('Focus break is over')));
 f.context.updateClocks();assert.notEqual(f.played[1].paused,true);
 f.setNow(local(6,9,59));f.permission('denied');
 const beforeQuietWrites=f.writes.length;
 f.dispatch();f.visible();
 assert.equal(f.context.laundryQuietHours(),true);
 assert.equal(f.played.length,2);assert.equal(f.writes.length,beforeQuietWrites);
 assert.equal(f.standard.lastReminderAt,local(5,21,59));assert.equal(f.custom.lastReminderAt,local(5,21,59));
 f.played[1].events.ended();
 f.setNow(local(6,10,0));f.permission('granted');
 assert.equal(f.context.laundryQuietHours(),false);
 f.dispatch();f.visible();
 assert.equal(f.played.length,3);assert.equal(f.alarm.queued(),1);
 assert.equal(f.notifications.length,4);assert.ok(f.notifications.slice(-2).every(n=>n.options.silent!==true));
 assert.equal(f.standard.lastReminderAt,local(6,10,0));assert.equal(f.custom.lastReminderAt,local(6,10,0));
 assert.equal(JSON.stringify(f.paused),pauseSnapshot);assert.equal(JSON.stringify(f.features.wins),winsSnapshot);
 assert.equal(f.standard.startedAt,start);assert.equal(f.custom.startedAt,start);
 f.dispatch();assert.equal(f.notifications.length,4);
 assert.equal(Model.laundryReminderDue(f.standard,local(6,10,29)),false);
 assert.equal(Model.customLaundryReminderDue(f.custom,local(6,10,29)),false);
 assert.equal(Model.laundryReminderDue(f.standard,local(6,10,30)),true);
 assert.equal(Model.customLaundryReminderDue(f.custom,local(6,10,30)),true);
 f.alarm.stop();

 // With notification permission, the visual alert still arrives silently at
 // both quiet boundaries, preserving its existing per-load 30-minute cadence.
 for(const at of [local(5,22,0),local(6,9,59)]){
  const quiet=fixture(at);quiet.dispatch();quiet.visible();
  assert.equal(quiet.played.length,0);assert.equal(quiet.spoken.length,0);assert.equal(quiet.jobs.size,0);
  assert.equal(quiet.notifications.length,2);assert.ok(quiet.notifications.every(n=>n.options.silent===true));
  assert.equal(quiet.standard.lastReminderAt,at);assert.equal(quiet.custom.lastReminderAt,at);
  quiet.dispatch();assert.equal(quiet.notifications.length,2);
 }
 // Race: jingle ends at 22:00 before the next one-second update; the speech
 // and next queued Laundry sound must not start, while a task alarm advances.
 const race=fixture(local(5,21,59));
 race.dispatch();assert.equal(race.context.playTimerAlert(false,'task-alarm'),true);
 race.setNow(local(5,22,0));race.played[0].events.ended();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(race.spoken.length,0);assert.equal(race.jobs.size,0);assert.equal(race.alarm.queued(),0);
 assert.equal(race.played.length,2);assert.equal(race.played[1].played,true);
 race.alarm.stop();
 assert.match(fs.readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8'),/js\/app\.js\?v=[^"]+-littleoftencompact1-laundryquiet1-focusterminology1-seasonalhomedone1"/);
});
