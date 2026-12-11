/* Bounded, revision-checked transport. Only commit writes the shared board. */
(function(root){'use strict';
 const MAX_PARTS=1024,PART_CHARS=48000;
 const retryable=e=>[408,429,500,502,503,504].includes(Number(e?.status??e?.statusCode))||/failed to fetch|networkerror|network request failed|load failed|timeout|timed out/i.test(e?.message||'');
 function split(text){
  const parts=[];let start=0,count=0;
  for(let i=0;i<text.length;){const n=text.codePointAt(i)>0xffff?2:1;i+=n;if(++count===PART_CHARS){parts.push(text.slice(start,i));start=i;count=0;}}
  if(start<text.length)parts.push(text.slice(start));
  if(!parts.length||parts.length>MAX_PARTS)throw Error('Household transfer exceeds the supported size. Your saved data is unchanged.');
  return parts;
 }
 async function request(rpc,args,guard){
  guard?.();
  try{return await rpc(args);}catch(e){if(!retryable(e))throw e;guard?.();return rpc(args);}
 }
 async function read(rpc,house,guard){
  for(let attempt=0;attempt<2;attempt++){
   const info=await request(rpc,{action:'read-info',p_house_id:house},guard);
   if(!Number.isSafeInteger(info?.revision)||!Number.isSafeInteger(info.restoreEpoch))throw Error('Invalid household revision.');
   if(info.payload)return info;
   if(!Number.isSafeInteger(info.parts)||info.parts<1||info.parts>MAX_PARTS)throw Error('Invalid household size.');
   const parts=[];let changed=false;
   for(let i=0;i<info.parts;i++){
    const response=await request(rpc,{action:'read-part',p_house_id:house,part_no:i,expected_revision:info.revision,restore_epoch:info.restoreEpoch},guard);
    if(response?.changed){changed=true;break;}
    if(typeof response?.part!=='string'||!response.part)throw Error('Household download was incomplete. Your saved data is unchanged.');
    parts.push(response.part);
   }
   if(changed)continue;
   const text=parts.join('');if([...text].length!==info.characters)throw Error('Household download length differs. Your saved data is unchanged.');
   guard?.();return {...info,payload:JSON.parse(text)};
  }
  throw Error('Another device is updating this house. Saved data unchanged; retry after the current change.');
 }
 async function write(rpc,{house,revision,epoch,payload,kind,operation},guard,progress){
  const parts=split(JSON.stringify(payload)),args={p_house_id:house,operation_id:operation};
  const begin=await request(rpc,{...args,action:'begin-'+kind,expected_revision:revision,restore_epoch:epoch,part_count:parts.length},guard);
  if(begin?.changed)return kind==='restore'?{restored:false}:{saved:false};
  if(!begin?.ready)throw Error('Household transfer could not start. Saved data unchanged.');
  for(let i=0;i<parts.length;i++){
   const answer=await request(rpc,{...args,action:'part',part_no:i,payload_part:parts[i]},guard);
   if(answer?.changed)return kind==='restore'?{restored:false}:{saved:false};
   if(!answer?.received)throw Error('Household upload incomplete. Saved data unchanged.');
   progress?.(i+1,parts.length);
  }
  const result=await request(rpc,{...args,action:'commit'},guard);
  if(result?.changed)return kind==='restore'?{restored:false}:{saved:false};
  if(typeof result?.[kind==='restore'?'restored':'saved']!=='boolean')throw Error('Household transfer response could not be confirmed.');
  return result;
 }
 // An interrupted reply is not proof of a failed restore. Read the exact
 // operation receipt, never initiate a second upload to check its outcome.
 async function verifyRestore({remote,payload,operation,upload,readLatest,guard,equal}){
  guard();
  let result,writeError;
  try{result=await upload();}catch(e){writeError=e;}
  guard();
  if(!writeError&&result?.restored===false)throw Error('Cloud data changed. Nothing replaced; reopen the review.');
  let saved;
  try{saved=await readLatest();}catch(e){guard();throw Error('Upload could not be verified. Your device data and recovery copy remain safe. Refresh the household before trying again. '+(e?.message||'Connection unavailable.'));}
  guard();
  if(saved?.house!==remote.house||saved?.account!==remote.account||saved.restoreOperation!==operation||saved.restoreEpoch!==remote.restoreEpoch+1||!Number.isSafeInteger(saved.revision)||saved.revision!==remote.revision+1||!equal(saved.payload,payload)){
   throw Error('Upload could not be verified. Your device data and recovery copy remain safe. Refresh the household before trying again.'+(writeError?' '+(writeError.message||'Connection interrupted.'):''));
  }
  return saved;
 }
 const api={split,read,write,verifyRestore};root.TidyHouseholdTransfer=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
