'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),R=require('../js/household-restore'),X=require('../js/household-transfer'),fs=require('node:fs');
const p1='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV1sAAAAASUVORK5CYII=',p2='data:image/jpeg;base64,AAAA',p3='data:image/gif;base64,R0lGODlhAQABAIAAAAUEBA==';
const find=b=>b.tasks.find(t=>t.id==='root'),row=p=>p.tasks.find(t=>t.id==='root');
function fixture(){
 const b=M.board();M.add(b,M.task({id:'root',room:'bathroom',title:'Clean bath'}));M.add(b,M.task({id:'other',room:'kitchen',title:'Other'}));
 M.finish(b,'other',true);
 const raw=S.project(b,{},'owner');
 const connect=(payload=raw,account='owner')=>{const b=S.importRaw(payload);b.features.browserSync={account,house:'house',base:M.clone(payload),native:S.snapshot(b),initial:false,hidden:[],retired:[]};return b;};
 return {raw,connect};
}
const photo=(b,image)=>Object.assign(find(b),{image,imageShared:true});
const send=b=>S.outgoing(b,b.features.browserSync);
test('upload, replacement, removal and acknowledgement preserve task identities, history and another device',()=>{
 const {raw,connect}=fixture(),first=connect(),other=connect(raw,'andy');
 photo(first,p1);let saved=S.merge(raw,send(first),raw).payload;
 a.equal(row(saved).htmlTaskImage,p1);a.deepEqual(saved.wins,raw.wins);
 const received=S.accept(other,saved,other.features.browserSync);a.equal(find(received).image,p1);a.equal(find(received).imageShared,true);
 const ack=S.accept(first,saved,first.features.browserSync);a.deepEqual(send(ack),saved);
 photo(received,p2);let updated=S.merge(saved,send(received),saved).payload;a.equal(row(updated).htmlTaskImage,p2);
 const changed=S.accept(ack,updated,ack.features.browserSync);a.equal(find(changed).image,p2);
 photo(changed,'');let removed=S.merge(updated,send(changed),updated).payload;a.equal(row(removed).htmlTaskImage,'');
 const fresh=connect(removed,'andy');a.equal(find(fresh).image,'');a.equal(find(fresh).imageShared,true);a.deepEqual(send(fresh),removed);a.deepEqual(removed.wins,raw.wins);
});
test('legacy local photos migrate without treating absent remote field as removal; unsupported local attachments retained',()=>{
 const {raw,connect}=fixture(),b=connect();find(b).image=p1;
 const oldBase=M.clone(b.features.browserSync.native);find(oldBase).image='';b.features.browserSync.native=oldBase;
 const local=send(b);a.equal(row(local).htmlTaskImage,p1);const accepted=S.accept(b,local,b.features.browserSync);a.equal(find(accepted).image,p1);a.deepEqual(send(accepted),local);
 const older=connect();find(older).image='blob:legacy-only';a.equal(row(send(older)).htmlTaskImage,undefined);const keep=S.accept(older,raw,older.features.browserSync);a.equal(find(keep).image,'blob:legacy-only');
 a.throws(()=>S.accept(older,local,older.features.browserSync),/local attachment differs/);
});
test('concurrent photo edits and remove-versus-replace refuse to overwrite; independent note edits merge',()=>{
 const {raw,connect}=fixture(),a1=connect();photo(a1,p1);const base=send(a1);
 const left=connect(base),right=connect(base,'andy');photo(left,p2);photo(right,p3);
 const l=send(left),r=send(right),before=JSON.stringify([l,r]);
 a.throws(()=>S.merge(base,l,r),/photo changed on both/);a.equal(JSON.stringify([l,r]),before);
 photo(right,'');a.throws(()=>S.merge(base,l,send(right)),/photo changed on both/);
 const note=connect(base,'andy');find(note).notes='Independent note';
 const merged=S.merge(base,l,send(note)).payload;a.equal(row(merged).htmlTaskImage,p2);a.equal(row(merged).notes,'Independent note');
 a.throws(()=>S.reconcile(connect(base),left,right),/photo changed while syncing/);
});
test('old client without image marker must not resurrect removed shared photo or erase a new remote image',()=>{
 const {raw,connect}=fixture(),first=connect();photo(first,p1);const base=send(first);
 const old=connect(base);delete find(old).imageShared;find(old).image='';delete find(old.features.browserSync.native).imageShared;find(old.features.browserSync.native).image='';
 find(old).notes='Another note';const l=send(old);a.equal(row(l).htmlTaskImage,p1);
 const read=S.accept(old,l,old.features.browserSync);a.equal(find(read).image,p1);
 const removed=connect(base);photo(removed,'');const removedRaw=send(removed),stale=connect(removedRaw);
 delete find(stale).imageShared;find(stale).image=p1;a.throws(()=>send(stale),/local task photo differs/);
});
test('supported size and raster formats only; large payload round trips without byte changes; owner backup install preserves photos',()=>{
 const {raw,connect}=fixture(),b=connect(),big='data:image/jpeg;base64,'+'A'.repeat(180000);photo(b,big);
 const payload=send(b),parts=X.split(JSON.stringify(payload));a.ok(parts.length>1);a.deepEqual(JSON.parse(parts.join('')),payload);
 const p=R.prepareSource(raw,b,'owner','house');a.equal(row(p.payload).htmlTaskImage,big);
 const next=R.installOwner(p.source,{account:'owner',house:'house',restoreEpoch:1,payload:p.payload},'test');
 a.equal(find(next).image,big);a.deepEqual(send(next),p.payload);
 for(const invalid of ['data:image/svg+xml;base64,AAAA','https://example.com/image.png','data:image/png;base64,AA!!','data:image/jpeg;base64,'+'A'.repeat(2800000)]){
  const malformed=M.clone(payload);row(malformed).htmlTaskImage=invalid;a.throws(()=>S.importRaw(malformed),/Invalid shared task photo/);
  const local=connect();photo(local,invalid);a.throws(()=>send(local),/Unsupported shared task photo/);
 }
 const newTask=M.templateCopy(find(next),'kitchen');a.equal(newTask.image,big);a.equal(newTask.imageShared,undefined);
 const src=fs.readFileSync(require.resolve('../js/sharing'),'utf8');a.match(src,/task.image=photo.image;task.imageShared=true/);
});
