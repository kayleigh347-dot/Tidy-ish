const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../js/model.js');
const t=s=>Date.parse(s),min=n=>n*60000;
function start(at){const b=M.board();M.cleaningAction(b,'start',t(at));return b;}
test('forgotten midnight to 03:00 starts expire at the same morning boundary and credit the prior cleaning day once',()=>{
 for(const at of ['2026-12-02T00:00:00Z','2026-12-02T01:30:00Z','2026-12-02T02:59:59Z']){
  let b=start(at),end=t('2026-12-02T03:00:00Z');
  assert.equal(M.cleaningDeadline(M.cleaningActive(b)),end);
  assert.equal(M.cleaningExpire(b,end-1),false);
  b=M.normalize(JSON.parse(JSON.stringify(b)));
  assert.equal(M.cleaningExpire(b,end),true);
  assert.equal(b.features.cleaningSessions[0].finishedAt,end);
  assert.equal(b.features.cleaningSessions[0].finishKind,'forgotten-late');
  assert.equal(M.cleaningDailyMs(b,'2026-12-01'),min(15));
  assert.equal(M.cleaningDailyMs(b,'2026-12-02'),0);
  assert.equal(M.cleaningExpire(b,end+min(60)),false);
  assert.equal(M.cleaningDailyMs(M.normalize(JSON.parse(JSON.stringify(b))),'2026-12-01'),min(15));
 }
});
test('03:00 exactly begins a new cleaning day and expires the following morning',()=>{
 const b=start('2026-12-02T03:00:00Z');
 assert.equal(M.cleaningDeadline(M.cleaningActive(b)),t('2026-12-03T03:00:00Z'));
 assert.equal(M.cleaningExpire(b,t('2026-12-02T03:00:00Z')),false);
});
test('UK summer and both clock-change mornings use the next 03:00 local boundary',()=>{
 for(const [at,end,previous,day] of [
 ['2026-06-30T23:30:00Z','2026-07-01T02:00:00Z','2026-06-30','2026-07-01'],
 ['2026-03-29T00:30:00Z','2026-03-29T02:00:00Z','2026-03-28','2026-03-29'],
 ['2026-10-25T00:30:00Z','2026-10-25T03:00:00Z','2026-10-24','2026-10-25'],
 ['2026-10-25T01:30:00Z','2026-10-25T03:00:00Z','2026-10-24','2026-10-25']]){
  const b=start(at);assert.equal(M.cleaningDeadline(M.cleaningActive(b)),t(end));
  assert.equal(M.cleaningExpire(b,t(end)),true);
  assert.equal(M.cleaningDailyMs(b,previous),min(15));assert.equal(M.cleaningDailyMs(b,day),0);
 }
});
test('manual clock-out before the cutoff keeps actual active time on the calendar day, excluding pauses',()=>{
 const b=start('2026-12-02T00:30:00Z');
 M.cleaningAction(b,'pause',t('2026-12-02T00:40:00Z'));
 M.cleaningAction(b,'resume',t('2026-12-02T01:00:00Z'));
 M.cleaningAction(b,'finish',t('2026-12-02T01:20:00Z'));
 assert.equal(M.cleaningDailyMs(b,'2026-12-01'),0);
 assert.equal(M.cleaningDailyMs(b,'2026-12-02'),min(30));
 assert.equal(b.features.cleaningSessions[0].finishKind,'normal');
});
test('paused forgotten overnight session gets the existing late allowance and can start again at 03:00',()=>{
 const b=start('2026-12-02T01:00:00Z');
 M.cleaningAction(b,'pause',t('2026-12-02T01:05:00Z'));
 M.cleaningAction(b,'start',t('2026-12-02T03:00:00Z'));
 assert.equal(b.features.cleaningSessions.length,2);
 assert.equal(M.cleaningDailyMs(b,'2026-12-01'),min(15));
 assert.equal(M.cleaningActive(b).startedAt,t('2026-12-02T03:00:00Z'));
});
