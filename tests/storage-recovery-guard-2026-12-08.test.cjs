'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),TSC=require('../js/local-storage-codec.js');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
function fixture(raw,{unreadable=false}={}){
 let saved=raw,writes=0,downloads=[],notices=[];
 const c={M,TSC,OCC:null,KEY:'qa',board:null,lastSaved:'',storageError:'',storageWarning:'',localStorage:{getItem(){if(unreadable)throw Error('Denied');return saved;},setItem(k,v){writes++;saved=v;}},notice:m=>notices.push(m),download:(...args)=>downloads.push(args),card:x=>x,button:(t,a)=>'<button data-action="'+a+'">'+t+'</button>',esc:String,detail:(t,x)=>x};
 const a=source.indexOf('try{const stored=localStorage.getItem(KEY);'),b=source.indexOf('\nconst focusBreakTimer=',a);
 vm.runInNewContext(source.slice(a,b),c);
 vm.runInNewContext(source.slice(source.indexOf('function assertReadableBoard(){'),source.indexOf('function reviewBackup(')),c);
 vm.runInNewContext(source.match(/^function exportBoard\(\)\{.*\}$/m)[0],c);
 return {c,downloads,notices,writes:()=>writes,raw:()=>saved,replace:v=>saved=v};
}
test('corrupt, empty, null, false and wrong-format stored values are not replaced or exported as valid empty boards',()=>{
 for(const raw of ['broken JSON','','null','false','0','{}']){
  const f=fixture(raw);assert.ok(f.c.storageError,raw);assert.equal(f.writes(),0);assert.equal(f.raw(),raw);
  assert.equal(f.c.exportBoard(),false);assert.equal(f.downloads.length,0);
  assert.match(f.c.backupPage(),/Saved data recovery/);assert.doesNotMatch(f.c.backupPage(),/data-action="export"|id="backup-file"/);
  assert.throws(()=>f.c.assertReadableBoard(),/No backup or household transfer/);
  assert.equal(f.c.exportRawRecovery(),true);assert.equal(f.downloads[0][1],raw);assert.match(f.downloads[0][0],/original-recovery.*\.txt$/);
  assert.equal(f.writes(),0);
 }
});
test('read failure cannot create an empty backup or fake recovery file',()=>{
 const f=fixture('original',{unreadable:true});assert.ok(f.c.storageError);assert.equal(f.c.exportBoard(),false);assert.equal(f.c.exportRawRecovery(),false);assert.equal(f.downloads.length,0);assert.equal(f.writes(),0);
});
test('new install is not mistaken for corrupt data; valid backup retains tasks and awards without connection metadata',()=>{
 const fresh=fixture(null);assert.equal(fresh.c.storageError,'');fresh.c.assertReadableBoard();
 const b=M.board(),t=M.task({id:'qa-task',title:'Real record',room:'kitchen'});M.add(b,t);M.finish(b,t.id,true);b.features.browserSync={account:'qa',house:'old'};
 const f=fixture(JSON.stringify(b));assert.equal(f.c.storageError,'');f.c.exportBoard();const exported=JSON.parse(f.downloads[0][1]);assert.equal(exported.tasks[0].id,t.id);assert.equal(exported.features.wins[0].id,b.features.wins[0].id);assert.equal(exported.features.browserSync,undefined);
});
test('external changes or removal block stale normal exports without altering stored contents',()=>{
 const f=fixture(JSON.stringify(M.board()));f.replace('new damaged value');assert.throws(()=>f.c.assertReadableBoard(),/changed outside/);assert.equal(f.c.exportBoard(),false);assert.equal(f.downloads.length,0);assert.equal(f.raw(),'new damaged value');
 f.replace(null);assert.equal(f.c.exportBoard(),false);
});
