'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),SW=require('../js/seasonal-workflow.js');
const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),today='2026-12-08';
const parser=vm.runInNewContext('('+src.slice(src.indexOf('function parseGiftOrderText('),src.indexOf('function renderGiftOrderImportRows(')).trim()+')');
const plain=x=>JSON.parse(JSON.stringify(x));
test('order OCR text supports same-line and separate-line prices without importing totals',()=>{
 assert.deepEqual(plain(parser('Order summary\nRobot toy\nQty: 1\n£12.99\nBook £4.50\nDelivery £2.00\nSubtotal £17.49\nGrand total £19.49\nTax guide £8.00')), [{title:'Robot toy',price:'12.99'},{title:'Book',price:'4.50'},{title:'Tax guide',price:'8.00'}]);
 assert.deepEqual(plain(parser('Puzzle £8.00 £5.00\nGift bag\nOrder total £20.00')),[{title:'Puzzle',price:''},{title:'Gift bag',price:''}]);
});
function fixture(seasonal){
 let b=M.board();
 b.features.giftPeople.push({id:'p1',name:'Example',tracker:true,ideas:[],checkoffs:{}});
 let oid='';
 if(seasonal){b=SW.create(b,{...SW.preset('christmas','2026-12-25'),preset:'christmas',recurrence:'annual',dateRule:'fixed',leapPolicy:'reject',annualEnabled:true,tasksEnabled:true,decorationsEnabled:true,celebrated:false},today);oid=b.features.occasionOccurrences[0].id;}
 b.features.gifts.push({id:'old',occasion:'christmas',recipientId:'p1',recipient:'Example',title:'Book',price:4.5,eventDate:'2025-12-25',status:'bought'});
 let modal,changes=0;
 const ctx={board:b,M:{...M,date:()=>today},SW:{...SW,christmasContext:(b,id)=>SW.christmasContext(b,id,today)},giftPersonTab:'p1',christmasPerson:'p1',giftView:'christmas',giftStatusTab:'wrapped',giftOrderImportState:null,pendingExternal:null,dialogCleanup:null,editor:{querySelector:()=>null},esc:String,select:()=>'',button:()=>'',dateLabel:String,dialog:(title,body,save)=>modal={title,body,save},notice(){},render(){},closeDialog(){},change:fn=>{const next=M.clone(ctx.board);fn(next);ctx.board=next;changes++;return true;}};
 vm.runInNewContext(src.slice(src.indexOf('function giftPeopleWithLegacy(){'),src.indexOf('function giftTrackerPage(){'))+src.slice(src.indexOf('function generalGiftRecord('),src.indexOf('async function readGiftOrderScreenshot(')),ctx);
 ctx.openGiftOrderImport('christmas',oid);
 const setRows=()=>{ctx.giftOrderImportState.read=true;ctx.giftOrderImportState.rows=[{title:'Book',price:'4.50'},{title:'Toy',price:'8.00'}];};
 const fd={getAll:()=>['0','1'],get:key=>({'gift-order-recipient':'p1','gift-order-occasion':'christmas','gift-order-title-0':'Book','gift-order-price-0':'4.50','gift-order-receipt-0':'ordered','gift-order-title-1':'Toy','gift-order-price-1':'8.00','gift-order-receipt-1':'received'})[key]};
 return {ctx,oid,modal,setRows,fd,changes:()=>changes};
}
for(const seasonal of [false,true])test((seasonal?'Seasonal':'General')+' import reviews before one atomic write; correct year and receipt statuses',()=>{
 const f=fixture(seasonal),c=f.ctx;
 assert.throws(()=>f.modal.save(f.fd),/Read the order screenshot/);
 assert.equal(f.changes(),0);f.setRows();f.modal.save(f.fd);
 assert.equal(f.changes(),1);
 const added=c.board.features.gifts.filter(g=>g.id!=='old');
 assert.equal(added.length,2);assert.equal(added[0].receiptStatus,'ordered');assert.equal(added[1].receiptStatus,'received');
 assert.equal(c.board.features.gifts.find(g=>g.id==='old').eventDate,'2025-12-25');
 if(seasonal){assert.equal(SW.christmasContext(c.board,f.oid,today).gifts.length,2);assert.equal(added[0].eventDate,'2026-12-25');assert.equal(SW.needsWrap(added[0]),false);assert.equal(SW.needsWrap(added[1]),true);}
 assert.equal(c.board.features.wins.length,0);
 f.modal.save(f.fd);assert.equal(f.changes(),1,'matching imports skipped without write');
});
test('stale recipient or pending remote changes prevent saving reviewed gifts',()=>{
 const f=fixture(false);f.setRows();f.ctx.pendingExternal={};assert.throws(()=>f.modal.save(f.fd),/changed/);assert.equal(f.changes(),0);
 f.ctx.pendingExternal=null;f.ctx.board.features.giftPeople[0]={...f.ctx.board.features.giftPeople[0],name:'Renamed'};assert.throws(()=>f.modal.save(f.fd),/changed/);assert.equal(f.changes(),0);
});
