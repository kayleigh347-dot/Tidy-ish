const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../js/model.js'), TD=require('../js/task-data.js'), Time=require('../js/quest-time-core.js'), S=require('../js/sharing-model.js');
const day='2026-12-06', stamp=(time)=>day+'T'+time+'Z', ms=(time)=>Date.parse(stamp(time));
function fixture(){
 const b=M.board();b.features.displayName='Kayleigh';
 const owner=Time.ownerOf(b);
 const add=(id,time,extra={})=>b.features.wins.push({id,taskId:id,title:id,person:'Kayleigh',room:'kitchen',at:stamp(time),points:1,minutes:0,measured:false,...extra});
 const session=(id,start,end,intervals)=>b.features.cleaningSessions.push({id,startedAt:ms(start),state:'finished',intervals:intervals||[{start:ms(start),end:ms(end)}],finishedAt:ms(end),finishKind:'normal'});
 const data=()=>TD.dailyTime(b,{day,owner,now:ms('20:00:00')});
 return {b,owner,add,session,data};
}
test('sub-minute check-offs split clocked elapsed evenly, separate sessions do not contribute prior unused time',()=>{
 const {b,add,session,data}=fixture();
 session('a','09:00:00','09:15:00');session('b','10:00:00','10:30:00');
 add('bath','10:10:00');add('sink','10:10:30');add('floor','10:20:30');
 const before=JSON.stringify(b),d=data(),r=id=>d.rows.find(x=>x.id==='win:'+id);
 assert.equal(r('bath').durationMs,315000);assert.equal(r('sink').durationMs,315000);assert.equal(r('floor').durationMs,600000);assert.equal(d.totalMs,1230000);assert.equal(JSON.stringify(b),before);
});
test('recorded time takes precedence, paused clock time is excluded and stored timer not double counted',()=>{
 const {b,owner,add,session,data}=fixture();
 session('a','10:00:00','10:30:00',[{start:ms('10:00:00'),end:ms('10:04:00')},{start:ms('10:08:00'),end:ms('10:30:00')}]);
 add('timer','10:11:00',{minutes:3,measured:true});add('untimed','10:15:00');
 b.features.questTimings.push({id:'r',taskId:'timer',taskTitle:'timer',owner,kind:'valid',at:stamp('10:11:00'),durationMs:180000,completionWinIds:['timer']});
 const d=data();assert.equal(d.rows.find(x=>x.winId==='timer').durationMs,180000);assert.equal(d.rows.find(x=>x.winId==='untimed').durationMs,240000);assert.equal(d.totalMs,420000);
});
test('saved-open and combined timer rows counted once, later unclocked check-off estimated',()=>{
 const {b,owner,add,data}=fixture();add('a','10:00:00');add('b','10:00:10');add('c','11:00:00');
 b.features.questTimings.push({id:'combined',taskId:'parent',owner,taskTitle:'Parent',kind:'valid',at:stamp('10:00:10'),durationMs:600000,completionWinIds:['a','b']},{id:'open',taskId:'open',owner,kind:'valid',at:stamp('09:00:00'),durationMs:120000});
 const d=data();assert.equal(d.totalMs,720000+3590000);assert.equal(d.rows.filter(x=>x.winId&&x.durationMs===null).length,2);assert.equal(d.rows.find(x=>x.winId==='c').kind,'Estimated between check-offs');
});
test('chart correction affects exactly one entry, round-trips through shared model, keeps learned timers and points intact',()=>{
 const {b,owner,add,session,data}=fixture();session('a','10:00:00','10:30:00');add('one','10:10:00');add('two','10:10:30');
 const before=data().rows.find(r=>r.winId==='two').durationMs;
 const original={...b.features.wins.find(w=>w.id==='one')};
 TD.editDailyTime(b,'win:one',420000);
 assert.equal(data().rows.find(r=>r.winId==='one').durationMs,420000);assert.equal(data().rows.find(r=>r.winId==='two').durationMs,before);
 const {dailyChartMs,...rest}=b.features.wins.find(w=>w.id==='one');assert.deepEqual(rest,original);assert.equal(Time.average(b.features.questTimings,'one',owner),null);
 const payload=S.project(b,{tasks:[],side:[],rooms:[],wins:[],settings:[],homeless:[],sideTabs:[]},'household');
 assert.equal(payload.wins.find(w=>w.id==='one').htmlDailyChartMs,420000);assert.equal(S.importRaw(payload).features.wins.find(w=>w.id==='one').dailyChartMs,420000);
 TD.editDailyTime(b,'win:one',null);assert.equal(data().rows.find(r=>r.winId==='one').durationMs,315000);
 assert.throws(()=>TD.editDailyTime(b,'win:one',-1));assert.equal(data().rows.find(r=>r.winId==='one').durationMs,315000);
});
test('other members and corrected dates do not receive invented clock credit; recorded time remains visible',()=>{
 const {add,session,data}=fixture();session('a','10:00:00','11:00:00');
 add('other','10:05:00',{person:'Andy'});add('corrected','10:20:00',{at:'2026-12-05T10:20:00Z',_dailyLogCorrectedDate:day});add('measured','10:30:00',{person:'Andy',minutes:3,measured:true});
 const d=data();assert.equal(d.rows.find(x=>x.winId==='other').durationMs,null);assert.equal(d.rows.find(x=>x.winId==='corrected').durationMs,null);assert.equal(d.totalMs,180000);
});
