'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const T=require('../js/quest-time-core.js');
const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
const ctx={esc:String};vm.runInNewContext(src.split('\n').find(s=>s.startsWith('const field='))+'\nthis.field=field;',ctx);
test('hours and minutes combine without changing stored unit or rounding fractional minutes',()=>{
 assert.equal(T.durationMinutes('1','35'),95);
 assert.equal(T.durationMinutes('2',''),120);
 assert.equal(T.durationMinutes('','2.25'),2.25);
 assert.equal(T.durationMinutes('',''),null);
 assert.equal(T.durationMinutes('0','0'),0);
 assert.equal(T.durationMinutes('0','90'),90);
});
test('invalid, negative, fractional hours, and excessive total duration are rejected',()=>{
 for(const [h,m] of [['-1','0'],['1.5','2'],['0','-1'],['0','bad'],['Infinity','2'],['24','1'],['9999999999999999','0']])assert.throws(()=>T.durationMinutes(h,m,1440));
 assert.equal(T.durationMinutes('24','0',1440),1440);
});
test('clock faces show hours when needed, retain seconds and zero-padded short timers',()=>{
 assert.equal(T.format(59999),'00:59');
 assert.equal(T.format(3599999),'59:59');
 assert.equal(T.format(3600000),'1:00:00');
 assert.equal(T.format(5730000),'1:35:30');
 assert.equal(T.format(90000000),'25:00:00');
 assert.equal(T.formatMinutes(95),'1h 35m');
});
test('actual field helper splits existing estimate and leaves unknown values empty',()=>{
 const html=ctx.field('Estimated time','estimate',95.25,'number','min="0" max="1440" step="any"');
 assert.match(html,/name="estimateHours"[^>]*value="1"/);
 assert.match(html,/name="estimate" value="35.25"/);
 assert.match(html,/<legend>Estimated time<\/legend>/);
 const blank=ctx.field('Task time','minutes','','number','min="0" max="1440" step="0.01"');
 assert.match(blank,/name="minutesHours"[^>]*value=""/);
 assert.match(blank,/name="minutes" value=""/);
 const zeroDuration=ctx.field('Task time','minutes',0,'number','min="0" max="1440" step="0.01"');
 assert.match(zeroDuration,/name="minutesHours"[^>]*value=""/);
 assert.match(zeroDuration,/name="minutes" value=""/);
 assert.match(ctx.field('Repeat every','repeatMonths',0,'number'),/value=""/);
 assert.match(ctx.field('Repeat every','repeatMonths',3,'number'),/value="3"/);
 assert.doesNotMatch(ctx.field('Repeat every','repeatMonths',3,'number'),/duration-fields/);
});
