'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const R=require('../js/transfer-recovery.js');
function store(entries,limit){
 const m=new Map(entries);
 return {get length(){return m.size;},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,removeItem:k=>m.delete(k),setItem(k,v){
  const next=new Map(m);next.set(k,v);if([...next].reduce((n,[k,v])=>n+k.length+v.length,0)>limit){const e=Error('quota');e.name='QuotaExceededError';throw e;}
  m.set(k,v);
 },m};
}
test('capacity probes only growth, not entire board, preserves all existing keys',()=>{
 const s=store([['board','a'.repeat(10000)],['other','safe']],12500),before=[...s.m];
 R.checkCapacity(s,'board','b'.repeat(11000),'probe');assert.deepEqual([...s.m],before);
 assert.throws(()=>R.checkCapacity(s,'board','b'.repeat(13000),'probe'),/not enough browser space/);
 assert.deepEqual([...s.m],before);
});
test('relocation selection never includes board, account or household cache keys',()=>{
 const s=store([['board','active'],['board-before-fresh-house-old','old'],['board-before-connection-old','old2'],['tidyish-html-v023-house:account/house','private'],['auth','secret'],['other-before-connection-old','other']],100000);
 assert.deepEqual(R.oldSafetyKeys(s,'board'),['board-before-fresh-house-old','board-before-connection-old']);
});
