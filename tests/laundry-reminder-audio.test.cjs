const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Alarm=require('../js/timer-alarm-audio.js');

const app=fs.readFileSync(require('node:path').join(__dirname,'..','js','app.js'),'utf8');
const speechReminderSource=app.split('\n').find(line=>line.startsWith('function speakLaundryReminder('));
const messageSource=app.split('\n').find(line=>line.startsWith('function laundryReminderMessage('));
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
 const context={window:{speechSynthesis:synth,SpeechSynthesisUtterance:FakeUtterance},timerAlarmAudio:alarm,laundryReminderAudioJobs:jobs,laundryReminderAudioValid:()=>true,laundryReminderAudioLoad:()=>({slot:1,startedAt:Date.now()-7200000}),Date,Promise,Map,setTimeout(fn,ms){timeout=fn;timeoutDelay=ms;return 1;},clearTimeout(){}};
 const speak=vm.runInNewContext(messageSource+';('+speechReminderSource+')',context);
 assert.equal(alarm.play({key:record.key,after:()=>speak(record),onCancel:()=>record.cancelSpeech?.()}),true);
 assert.equal(alarm.play({key:'timer:task-1'}),true);
 played[0].events.ended();
 assert.equal(utterance.text,'Washing load 1 is ready to dry.');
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

test('Owner quiet hours silence all automatic alarms, preserve warnings and resume eligible reminders',async()=>{
 const Model=require('../js/model.js');
 const local=(day,hour,minute)=>new Date(2026,11,day,hour,minute).getTime();
 const start=local(5,15,0);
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
  const paused={slot:2,step:1,startedAt:start,lastReminderAt:0,pauseUntil:local(6,11,31),pauseStep:1,pauseCycleStartedAt:start};
  const features={sound:true,laundry:[standard,paused],customLaundryLoads:[custom],wins:[{id:'preserved-win',points:1}]};
  const board={tasks:[],features},context={
   Date:FakeDate,Map,Promise,window:{Notification:FakeNotification,speechSynthesis:synth,SpeechSynthesisUtterance:FakeUtterance},
   Notification:FakeNotification,timerAlarmAudio:alarm,laundryReminderAudioJobs:jobs,F:()=>features,board,
   M:{...Model,laundryNeedsAttention:(l,t=now)=>Model.laundryNeedsAttention(l,t),customLaundryNeedsAttention:(l,t=now)=>Model.customLaundryNeedsAttention(l,t),laundryReminderPaused:(l,t=now)=>Model.laundryReminderPaused(l,t),cleaningActive:()=>null,cleaningElapsed:()=>0,nextTaskCompletionExpiry:()=>0},
   TIME:{format:()=>''},nextCompletionExpiry:0,expireCleaningClock:()=>false,reconcileCleaningDisplays(){},route:'home',
   document:{querySelector:()=>null,querySelectorAll:()=>[]},$:()=>null,editor:{open:false},
   focusBreakTimer:{check:()=>{const result=breakDue?{state:'due'}:{state:'idle'};breakDue=false;return result;},peek:()=>({state:'idle'})},
   notice:message=>notices.push(message),render:()=>{throw Error('Unexpected render');},
   change:(edit,options)=>{writes.push(options);edit(board);context.cancelStaleLaundryReminderAudio();return true;},
   setTimeout:()=>1,clearTimeout:()=>{},careWarnings:()=>[],customWarnings:()=>[],
   asset:value=>value,esc:value=>String(value),button:(label,action,id,cls='',attrs='')=>'<button class="'+cls+'" '+attrs+'>'+label+'</button>',
   laundryRewashHost:()=>''
  };
  vm.createContext(context);
  vm.runInContext(['laundryReminderAudioRecord','laundryReminderAudioLoad','laundryQuietHours','laundryReminderAudioValid','cancelStaleLaundryReminderAudio','laundryReminderMessage','speakLaundryReminder','queueLaundryReminderAudio','dispatchLaundryReminder','reminders','customLaundryReminders','playTimerAlert'].map(source).concat(app.slice(clockStart,clockEnd)).join('\n'),context);
  const dispatch=()=>{context.reminders();context.customLaundryReminders();};
  return {context,alarm,played,spoken,notifications,notices,writes,jobs,standard,custom,paused,features,dispatch,setNow:value=>{now=value;},setBreakDue:()=>{breakDue=true;},permission:value=>{FakeNotification.permission=value;}};
 }
 const f=fixture(local(5,18,59));
 const pauseSnapshot=JSON.stringify(f.paused),winsSnapshot=JSON.stringify(f.features.wins);
 assert.equal(f.context.laundryQuietHours(),false);
 assert.equal(f.context.laundryReminderMessage('standard',{slot:1,startedAt:local(5,15,0)},local(5,17,0)),'Washing load 1 is ready to dry.');
 assert.equal(f.context.laundryReminderMessage('standard',{slot:2,startedAt:local(5,15,0)},local(5,18,0)),'Washing load 2 has been ready for 1 hour.');
 assert.equal(f.context.laundryReminderMessage('custom',{name:'Bedding',startedAt:local(5,15,0)},local(5,19,32)),'Bedding has been ready for 2 hours and 32 minutes.');
 f.dispatch();
 assert.equal(f.played.length,1);assert.equal(f.alarm.queued(),1);assert.equal(f.jobs.size,2);
 assert.equal(f.notifications.length,2);
 f.played[0].events.ended();assert.equal(f.spoken.length,1);
 assert.equal(f.context.playTimerAlert(false,'task-alarm'),true);
 f.setNow(local(5,19,0));f.setBreakDue();
 assert.equal(f.context.laundryQuietHours(),true);
 f.context.updateClocks();
 assert.equal(f.spoken[0].cancelled,true);assert.equal(f.jobs.size,0);assert.equal(f.alarm.queued(),0);
 assert.equal(f.played.length,1);assert.ok(f.notices.some(n=>n.includes('Focus break is over')));
 assert.equal(f.context.playTimerAlert(false,'countdown'),false);
 assert.equal(f.context.playTimerAlert(true),true,'manual preview remains available');
 f.context.updateClocks();assert.notEqual(f.played[1].paused,true);
 f.played[1].events.ended();
 f.setNow(local(6,10,59));const beforeQuietWrites=f.writes.length;f.dispatch();
 assert.equal(f.context.laundryQuietHours(),true);assert.equal(f.played.length,2);assert.equal(f.writes.length,beforeQuietWrites);
 assert.equal(f.notifications.length,2,'quiet alerts are deferred, not marked delivered');
 assert.equal(f.standard.lastReminderAt,local(5,18,59));
 f.setNow(local(6,11,0));assert.equal(f.context.laundryQuietHours(),false);f.dispatch();
 assert.equal(f.played.length,3);assert.equal(f.alarm.queued(),1);assert.equal(f.notifications.length,4);
 assert.equal(f.standard.lastReminderAt,local(6,11,0));assert.equal(f.custom.lastReminderAt,local(6,11,0));
 assert.equal(f.notifications[2].options.body,'Washing load 1 has been ready for 18 hours.');
 assert.equal(f.notifications[3].options.body,'Bedding has been ready for 18 hours.');
 assert.equal(JSON.stringify(f.paused),pauseSnapshot);assert.equal(JSON.stringify(f.features.wins),winsSnapshot);
 assert.equal(f.standard.startedAt,start);assert.equal(f.custom.startedAt,start);
 f.dispatch();assert.equal(f.notifications.length,4);
 assert.equal(Model.laundryReminderDue(f.standard,local(6,11,59)),false);
 assert.equal(Model.laundryReminderDue(f.standard,local(6,12,0)),true);
 f.alarm.stop();
 for(const at of [local(5,19,0),local(6,10,59)]){
  const quiet=fixture(at);quiet.dispatch();
  assert.equal(quiet.played.length,0);assert.equal(quiet.spoken.length,0);assert.equal(quiet.jobs.size,0);
  assert.equal(quiet.notifications.length,0);assert.equal(quiet.standard.lastReminderAt,0);
  assert.ok(Model.laundryNeedsAttention(quiet.standard,at),'visual attention remains due');
  assert.ok(Model.customLaundryNeedsAttention(quiet.custom,at));
 }
 const race=fixture(local(5,18,59));race.dispatch();assert.equal(race.context.playTimerAlert(false,'task-alarm'),true);
 race.setNow(local(5,19,0));race.played[0].events.ended();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(race.spoken.length,0);assert.equal(race.jobs.size,0);assert.equal(race.alarm.queued(),0);assert.equal(race.played.length,1);
 race.alarm.stop();
 assert.match(fs.readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8'),/js\/app\.js\?v=[^"]+-alarmquiet1-completionsounds1-acoustichourly1[^"]*-clockdisplay1"/);
});
