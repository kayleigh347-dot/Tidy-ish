'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),L=require('../js/quest-library.js'),S=require('../js/sharing-model.js');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),ocr=fs.readFileSync(require.resolve('../js/photo-task-ocr.js'),'utf8');
const c={M,L,esc:s=>String(s).replace(/</g,'&lt;').replace(/>/g,'&gt;'),window:{}};
vm.runInNewContext(ocr,c);
vm.runInNewContext(source.slice(source.indexOf('function parsePhotoTaskLines('),source.indexOf('function openPhotoTaskImport(')),c);
const plain=x=>JSON.parse(JSON.stringify(x));
test('indentation, bullets, tabs and nested subtask identity are preserved',()=>{
 const g=plain(c.parsePhotoTaskLines('1. Kitchen\n  - Worktop\n    * Wipe edges\n\tSink\n2. Hall\n  Shoes'));
 assert.equal(g.length,2);assert.equal(g[0].title,'Kitchen');assert.deepEqual(g[0].children.map(x=>x.title),['Worktop','Wipe edges','Sink']);
 assert.equal(g[0].children[0].parentId,'');assert.equal(g[0].children[1].parentId,g[0].children[0].id);assert.equal(g[0].children[2].parentId,'');
 assert.equal(g[1].children[0].parentId,'');assert.equal(new Set(g.flatMap(x=>x.children.map(y=>y.id))).size,4);
 assert.throws(()=>c.parsePhotoTaskLines('  orphan'),/unindented/);
 assert.match(c.photoTaskPreview('Parent\n  <script>'),/&lt;script&gt;/);
});
test('OCR geometry restores indentation for matching vertical lines, falls back for unclear columns',()=>{
 const text='Kitchen\nWorktop\nEdges\nSink\nHall',lines=text.split('\n').map((t,i)=>({text:t,bbox:{x0:[50,100,150,100,50][i],y0:i*50,y1:i*50+25}}));
 assert.equal(c.window.TidyPhotoTaskOCR.listText({text,lines}),'Kitchen\n  Worktop\n    Edges\n  Sink\nHall');
 assert.equal(c.window.TidyPhotoTaskOCR.listText({text,lines:[]}),text);
 lines[2].bbox.y0=lines[1].bbox.y0;assert.equal(c.window.TidyPhotoTaskOCR.listText({text,lines}),text);
});
test('save uses fresh identities, preserves nested child links across sharing and skips active duplicate groups',()=>{
 const b=M.board(),old=M.task({id:'old',title:'Kitchen',room:'kitchen'});
 M.add(b,old);M.finish(b,old.id,true);
 M.add(b,M.task({id:'active',title:'Hall',room:'kitchen'}));
 const before=M.clone(b.features.wins);
 const groups=c.parsePhotoTaskLines('Kitchen\n  Sink\n    Tap\nHall\n  Shoes');
 for(const group of groups){if(L.hasActiveDuplicate(b,group.title,'kitchen',false))continue;const t=M.task({title:group.title,room:'kitchen',children:group.children.map(x=>M.child(x)),wasParent:true});L.prepareNewTask(b,t);M.add(b,t);}
 assert.equal(b.tasks.length,3);assert.deepEqual(b.features.wins,before);
 const restored=S.importRaw(S.project(b,{},'qa'));
 const task=restored.tasks.find(t=>!t.done&&t.title==='Kitchen');
 assert.equal(task.children.length,2);assert.equal(task.children[1].parentId,task.children[0].id);
 assert.equal(restored.tasks.find(t=>t.title==='Hall').children.length,0);
});
