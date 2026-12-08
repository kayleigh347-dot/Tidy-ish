/* Keep household transfer safety copies in IndexedDB when localStorage is full.
 * Do not delete the active board, authentication state or any existing backup. */
(function(root){'use strict';
 const database='tidyish-transfer-recovery-v1',storeName='copies';
 function open(dbFactory){
  return new Promise((resolve,reject)=>{
   if(!dbFactory)return reject(Error('Recovery storage is unavailable.'));
   const req=dbFactory.open(database,1);
   req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(storeName))req.result.createObjectStore(storeName);};
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('Recovery storage could not be opened.'));req.onblocked=()=>reject(Error('Recovery storage is blocked by another tab.'));
  });
 }
 async function request(dbFactory,mode,operation){
  const db=await open(dbFactory);
  try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction(storeName,mode),req=operation(tx.objectStore(storeName));let value;
   req.onsuccess=()=>{value=req.result;};
   tx.oncomplete=()=>resolve(value);tx.onabort=tx.onerror=()=>reject(tx.error||req.error||Error('Recovery storage transaction failed.'));
  });}finally{db.close();}
 }
 const get=(db,key)=>request(db,'readonly',s=>s.get(key));
 async function save(db,key,raw){
  if(typeof raw!=='string'||!raw)throw Error('No readable safety copy.');
  const prior=await get(db,key);
  if(prior!==undefined&&prior!==raw)throw Error('Recovery copy identity already contains different data.');
  if(prior===undefined)await request(db,'readwrite',s=>s.add(raw,key));
  if(await get(db,key)!==raw)throw Error('Safety copy could not be verified.');
 }
 const keys=db=>request(db,'readonly',s=>s.getAllKeys());
 async function removeSnapshot(db,key,prefix){if(!prefix.endsWith('-active-snapshot-')||!key.startsWith(prefix))throw Error('Not an active snapshot.');await request(db,'readwrite',s=>s.delete(key));}
 function quotaError(e){return e?.name==='QuotaExceededError'||e?.code===22||e?.code===1014;}
 async function preserve(storage,db,key,raw){
  const old=storage.getItem(key);
  if(old!==null){if(old!==raw)throw Error('Safety copy identity already contains different data.');return 'local';}
  try{storage.setItem(key,raw);if(storage.getItem(key)!==raw)throw Error('Safety copy read-back failed.');return 'local';}
  catch(e){if(!quotaError(e))throw e;}
  await save(db,key,raw);
  return 'recovery';
 }
 // Probe only incremental space needed for the replacement board and approval
 // marker. The original board key is NEVER overwritten by the capacity check.
 function checkCapacity(storage,boardKey,nextRaw,probeKey){
  const current=storage.getItem(boardKey)||'';
  if(storage.getItem(probeKey)!==null)throw Error('Storage check is already in use.');
  const extra=Math.max(0,nextRaw.length-current.length+1024);if(!extra)return;
  try{storage.setItem(probeKey,'x'.repeat(extra));}
  catch(e){if(quotaError(e))throw Error('There is not enough browser space for the connected board. Your saved data is unchanged; nothing was sent. Use the recovery storage option to move older safety copies, or download your backup.');throw e;}
  finally{if(storage.getItem(probeKey)!==null)storage.removeItem(probeKey);}
 }
 function oldSafetyKeys(storage,boardKey){
  const prefixes=[boardKey+'-before-fresh-house-',boardKey+'-before-connection-'];
  return Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(k=>typeof k==='string'&&prefixes.some(p=>k.startsWith(p))&&!k.endsWith('-capacity'));
 }
 async function relocate(storage,db,boardKey){
  let moved=0;
  for(const key of oldSafetyKeys(storage,boardKey)){
   const raw=storage.getItem(key);if(raw===null)continue;
   const prior=await get(db,key);
   if(prior!==undefined&&prior!==raw)throw Error('Different recovery copy already exists. Original retained.');
   if(prior===undefined)await save(db,key,raw);
   if(storage.getItem(key)!==raw)throw Error('Safety copy changed in another tab. Original retained.');
   storage.removeItem(key);moved++;
  }
  return moved;
 }
 const api={preserve,save,get,keys,removeSnapshot,relocate,oldSafetyKeys,checkCapacity,quotaError};
 root.TidyTransferRecovery=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
