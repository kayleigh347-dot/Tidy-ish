/* Durable hybrid storage: immutable full-board snapshots in IndexedDB,
 * synchronous, lossless edit journal in localStorage. No async-only "saved"
 * edits: the journal write must succeed before the in-memory board changes.
 * Older app versions reject the envelope as an unsupported board, safely.
 */
(function(root){'use strict';
 const marker='idb-journal-v1',own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const safeKey=k=>typeof k==='string'&&!['__proto__','constructor','prototype'].includes(k);
 function diff(base,next){
  const ops=[];
  function walk(a,b,path){
   if(a===b)return;
   if(Array.isArray(a)&&Array.isArray(b)){
    const keyed=rows=>rows.every(r=>object(r)&&typeof r.id==='string')&&new Set(rows.map(r=>r.id)).size===rows.length;
    if(keyed(a)&&keyed(b)){
     const old=new Map(a.map(r=>[r.id,r])),ids=b.map(r=>r.id);
     if(!equal(a.map(r=>r.id),ids))ops.push(['keyed',path,ids,b.filter(r=>!old.has(r.id))]);
     for(let i=0;i<b.length;i++)if(old.has(b[i].id))walk(old.get(b[i].id),b[i],path.concat(i));
     return;
    }

    if(a.length===b.length){for(let i=0;i<a.length;i++)walk(a[i],b[i],path.concat(i));return;}
    let start=0,end=0;while(start<a.length&&start<b.length&&equal(a[start],b[start]))start++;
    while(end<a.length-start&&end<b.length-start&&equal(a[a.length-1-end],b[b.length-1-end]))end++;
    ops.push(['splice',path,start,a.length-start-end,b.slice(start,b.length-end)]);return;
   }
   if(object(a)&&object(b)){
    for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
     if(!safeKey(k))throw Error('Unsupported saved-board field. Original data preserved.');
     if(!own(b,k))ops.push(['delete',path.concat(k)]);
     else if(!own(a,k))ops.push(['set',path.concat(k),b[k]]);
     else walk(a[k],b[k],path.concat(k));
    }
    return;
   }
   if(!equal(a,b))ops.push(['set',path,b]);
  }
  walk(base,next,[]);return ops;
 }
 function apply(base,ops){
  if(!Array.isArray(ops))throw Error('Invalid saved-board journal.');
  const out=clone(base);
  function locate(path){
   let at=out;
   for(const k of path){if((typeof k==='number'?(!Number.isSafeInteger(k)||k<0||!Array.isArray(at)):!safeKey(k))||!at||typeof at!=='object'||!own(at,k))throw Error('Invalid saved-board journal path.');at=at[k];}
   return at;
  }
  for(const op of ops){
   if(!Array.isArray(op)||!Array.isArray(op[1]))throw Error('Invalid saved-board journal.');
   const [kind,path,value,count,items]=op;
   if(kind==='keyed'){
    const a=locate(path);if(!Array.isArray(a)||!Array.isArray(value)||!Array.isArray(count)||value.some(id=>typeof id!=='string')||new Set(value).size!==value.length)throw Error('Invalid saved-board journal order.');
    const map=new Map();for(const r of [...a,...count]){if(!object(r)||typeof r.id!=='string'||map.has(r.id))throw Error('Invalid saved-board journal identity.');map.set(r.id,r);}
    if(value.some(id=>!map.has(id)))throw Error('Unknown saved-board journal identity.');
    const rows=value.map(id=>clone(map.get(id)));a.length=0;for(const r of rows)a.push(r);continue;
   }
   if(kind==='splice'){
    const a=locate(path);if(!Array.isArray(a)||!Number.isSafeInteger(value)||value<0||value>a.length||!Number.isSafeInteger(count)||count<0||count>a.length-value||!Array.isArray(items))throw Error('Invalid saved-board journal splice.');
    // Avoid argument-count limits with large task imports.
    const tail=a.slice(value+count);a.length=value;for(const x of items)a.push(clone(x));for(const x of tail)a.push(x);continue;
   }
   if(!path.length)throw Error('Invalid saved-board journal root.');
   const parent=locate(path.slice(0,-1)),key=path.at(-1);
   if(!parent||typeof parent!=='object'||(typeof key==='number'?(!Array.isArray(parent)||!Number.isSafeInteger(key)||key<0||key>=parent.length):(!object(parent)||!safeKey(key))))throw Error('Invalid saved-board journal field.');
   if(kind==='set')parent[key]=clone(value);
   else if(kind==='delete'&&object(parent)&&own(parent,key))delete parent[key];
   else throw Error('Invalid saved-board journal operation.');
  }
  return out;
 }
 function envelope(raw){
  if(typeof raw!=='string'||!raw.startsWith('{"__tidyishBoard":'))return null;
  const x=JSON.parse(raw);if(x.__tidyishBoard!==marker||typeof x.snapshot!=='string'||typeof x.journal!=='string')throw Error('Unsupported saved-board snapshot format. Original data preserved.');return x;
 }
 function create({storage,db,codec,recovery,key,uuid}){
  const prefix=key+'-active-snapshot-',cache=new Map();let prepared=null;
  const pointer=(id,ops=[])=>JSON.stringify({__tidyishBoard:marker,snapshot:id,journal:codec.encode(ops)});
  function parse(raw){const e=envelope(raw);if(e&&(!e.snapshot.startsWith(prefix)||!/^[a-zA-Z0-9-]+$/.test(e.snapshot.slice(prefix.length))))throw Error('Invalid saved-board snapshot identity.');return e;}
  function decode(raw){const e=parse(raw);if(!e)return codec.decode(raw);if(!cache.has(e.snapshot))throw Error('Saved-board snapshot is not available. Reload without clearing storage.');return apply(cache.get(e.snapshot),codec.decode(e.journal));}
  async function load(raw){const e=parse(raw);if(!e)return codec.decode(raw);if(!cache.has(e.snapshot)){const saved=await recovery.get(db,e.snapshot);if(typeof saved!=='string')throw Error('Saved-board snapshot is missing. Original reference preserved.');const base=codec.decode(saved);if(!base||base.version!==1||!Array.isArray(base.tasks))throw Error('Saved-board snapshot is invalid.');cache.set(e.snapshot,base);}return decode(raw);}
  function encode(next,current){const e=parse(current);if(e&&!cache.has(e.snapshot))throw Error('Saved-board snapshot is not loaded. Reload before editing.');return e?pointer(e.snapshot,diff(cache.get(e.snapshot),clone(next))):codec.encode(next);}
  async function prepare(next){
   if(!db)throw Error('IndexedDB is unavailable. No board data was changed.');
   const raw=codec.encode(next);
   if(prepared?.raw===raw&&await recovery.get(db,prepared.id)===raw)return prepared;
   const id=prefix+uuid();await recovery.save(db,id,raw);
   const decoded=codec.decode(raw);cache.set(id,decoded);
   prepared={id,raw,pointer:pointer(id)};return prepared;
  }
  function commit(staged,expected){
   if((storage.getItem(key)||'')!==expected)throw Error('Saved board changed in another tab. No replacement was made.');
   if(!staged||!cache.has(staged.id))throw Error('The new board snapshot was not verified.');
   storage.setItem(key,staged.pointer);
   if(storage.getItem(key)!==staged.pointer)throw Error('Saved-board pointer changed in another tab. Reload the latest board.');
   const previous=parse(expected)?.snapshot;
   // Keep the current snapshot and the previous snapshot in memory; the old
   // persisted snapshot can be removed after the new reference is committed.
   if(previous&&previous!==staged.id)recovery.removeSnapshot?.(db,previous,prefix).catch(()=>{});
   for(const id of cache.keys())if(id!==staged.id&&id!==previous)cache.delete(id);
   return staged.pointer;
  }
  return {isPointer:raw=>!!parse(raw),load,decode,encode,prepare,commit,pointer,parse};
 }
 const api={create,diff,apply,envelope};root.TidyBoardStorage=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
