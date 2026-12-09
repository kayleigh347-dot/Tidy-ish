'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),TIME=require('../js/quest-time-core'),S=require('../js/sharing-model'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../js/app'),'utf8');
function fixture(){
 const b=M.board(),root=M.task({id:'root',title:'Task',room:'kitchen',estimate:30,children:[M.child({id:'child',title:'Child',estimate:4})]});M.add(b,root);
 b.features.questTimings.push({id:'learned',taskId:'root',owner:TIME.ownerOf(b),kind:'valid',durationMs:300000,at:'2026-12-08T12:00:00Z'});
 const input={value:'5',validity:{badInput:false}},elapsed={value:'0',validity:{badInput:false}};
 const ctx={M,TIME,Date,board:b,task:id=>b.tasks.find(t=>t.id===id),editor:{querySelector:q=>q==='#quest-timer-estimate'?input:q==='#quest-timer-elapsed-minutes'?elapsed:null},questEstimateMs:t=>TIME.suggested(b,t)*60000,alarmSignals:new Set(),timerAlarmAudio:null,timerChange:(el,edit)=>{edit(el.dataset.child?root.children.find(c=>c.id===el.dataset.child):root);return true},timerDialog(){},notice(){}};
 const names=['task-clock-estimate','task-clock-start','task-clock-toggle'];
 vm.runInNewContext('this.actions={'+names.map(name=>source.split('\n').find(l=>l.startsWith(" '"+name+"':")).trim().replace(/,$/,'')).join(',')+'};',ctx);
 return {b,root,input,elapsed,act:(action,child='')=>ctx.actions[action]({dataset:{id:'root',child}})};
}
test('validation rejects blank, invalid, negative, zero, and excessive estimates',()=>{
 for(const v of ['',0,-1,'x','Infinity',100001])a.throws(()=>TIME.estimateInputMs({value:v},1),/estimate/i);
 a.equal(TIME.estimateInputMs({value:'1.5'},0),90000);
});
test('changing learned initial estimate saves task starting estimate and starts with edited value without a fabricated learning sample',()=>{
 const {b,root,input,elapsed,act}=fixture(),before=JSON.stringify(b.features.questTimings);
 input.value='12.5';act('task-clock-estimate');a.equal(root.estimate,12.5);a.equal(root.timerEstimateMs,750000);a.equal(root.startedAt,0);
 elapsed.value='2';act('task-clock-start');a.equal(root.timerEstimateMs,750000);a.equal(root.elapsed,120000);a.equal(root.done,false);a.equal(JSON.stringify(b.features.questTimings),before);a.equal(b.features.wins.length,0);a.equal(TIME.learnedFor(b,root),5);
 const raw=S.project(b,{},'owner');a.equal(S.importRaw(raw).tasks.find(t=>t.id==='root').estimate,12.5);
});
test('starting with unsaved field edit uses entered estimate immediately; unchanged learned value does not overwrite starting estimate',()=>{
 let f=fixture();f.act('task-clock-start');a.equal(f.root.estimate,30);a.equal(f.root.timerEstimateMs,300000);
 f=fixture();f.input.value='9';f.act('task-clock-start');a.equal(f.root.estimate,9);a.equal(f.root.timerEstimateMs,540000);
});
test('running or paused adjustment preserves elapsed, start, alarms, history and siblings',()=>{
 const {b,root,input,act}=fixture(),child=root.children[0];
 Object.assign(child,{elapsed:120000,startedAt:Date.now()-1000,timerEstimateMs:240000,alarmDismissed:true,alarmNextAtMs:600000});
 const original={elapsed:child.elapsed,startedAt:child.startedAt,alarmDismissed:child.alarmDismissed,alarmNextAtMs:child.alarmNextAtMs},prior=JSON.stringify(b.features.questTimings),parentEstimate=root.estimate;
 input.value='8';act('task-clock-estimate','child');
 a.equal(child.timerEstimateMs,480000);a.equal(child.estimate,8);for(const [k,v] of Object.entries(original))a.equal(child[k],v);
 a.equal(root.estimate,parentEstimate);a.equal(JSON.stringify(b.features.questTimings),prior);
 child.startedAt=0;input.value='2';act('task-clock-estimate','child');a.equal(child.elapsed,120000);a.equal(child.startedAt,0);a.equal(child.timerEstimateMs,120000);
 const snap=JSON.stringify(b);input.value='-1';a.throws(()=>act('task-clock-estimate','child'),/estimate/i);a.equal(JSON.stringify(b),snap);
});
