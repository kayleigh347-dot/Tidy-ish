/* Surprise gifts are independent, online-only records. Never store the rows,
   their IDs, totals or recipient links in the ordinary board or its backups. */
(function(root){'use strict';
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const statuses=['idea','ordered','received','wrapped'];
 const editable=['recipient_label','occasion','event_date','occasion_id','title','price_pence','status','no_wrapping','link','notes','stage'];
 function str(value,max,required=false){
  const s=String(value??'').trim();if(s.length>max||required&&!s)throw Error('Enter valid gift details.');return s;
 }
 function day(value,required){
  if(!value&&!required)return null;
  const d=String(value||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d+'T12:00:00Z'))||new Date(d+'T12:00:00Z').toISOString().slice(0,10)!==d)throw Error('Choose a valid occasion date.');return d;
 }
 function clean(input){
  const occasion=input.occasion,status=input.status,price=String(input.price??'').trim();
  if(!['christmas','birthday'].includes(occasion)||!statuses.includes(status)||! /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(price)||!Number.isSafeInteger(Math.round(Number(price)*100)))throw Error('Choose an occasion, gift status and valid price.');
  const link=str(input.link,2000);if(link&&!/^https?:\/\/[^\s]+$/i.test(link))throw Error('Enter a valid gift link.');
  const no_wrapping=input.no_wrapping===true;if(no_wrapping&&status==='wrapped')throw Error('A wrapped gift cannot also be marked no wrapping needed.');
  return {recipient_label:str(input.recipient_label,100,true),occasion,event_date:day(input.event_date,occasion==='christmas'),occasion_id:str(input.occasion_id,200)||null,title:str(input.title,160,true),price_pence:Math.round(Number(price)*100),status,no_wrapping,link,notes:str(input.notes,4000),stage:str(input.stage,100)};
 }
 function scope(c){return [c.house,c.account,c.generation].join('|');}
 function create({context,guard}){
  const table=c=>c.db.from('tidyish_private_gifts');
  async function access(expected){const c=await context();guard(c);if(expected&&scope(c)!==expected)throw Error('Household or account changed. Reopen Surprise gifts.');return c;}
  const same=(a,b,keys)=>keys.every(k=>a?.[k]===b[k]||(k==='price_pence'&&Number(a?.[k])===b[k]));
  function verifyRow(c,r,id){
   if(!r||r.household_id!==c.house||r.recipient_account_id===c.account||!uuid.test(r.id)||id&&r.id!==id||!uuid.test(r.recipient_account_id)||!Number.isSafeInteger(Number(r.revision))||Number(r.revision)<1)throw Error('Unexpected private gift response. Reopen the tracker.');
   return r;
  }
  async function list(){
   const c=await access(),{data,error,count}=await table(c).select('*',{count:'exact'}).eq('household_id',c.house).order('event_date',{ascending:false}).order('id');
   guard(c);if(error||!Array.isArray(data)||count!==data.length)throw Error('Surprise gifts could not be completely loaded. Try again online.');
   return {scope:scope(c),rows:data.map(r=>verifyRow(c,r)),members:c.members};
  }
  async function add(id,recipient,input,expected){
   if(!uuid.test(id)||!uuid.test(recipient))throw Error('Choose the recipient’s actual household account.');
   const c=await access(expected);
   if(recipient===c.account||!c.members.some(m=>m.id===recipient))throw Error('Choose another current household member.');
   const row={id,household_id:c.house,recipient_account_id:recipient,...clean(input)};
   let result;
   try{result=await table(c).insert(row).select('*').single();}catch{result={error:true};}
   guard(c);
   if(!result?.error&&result?.data&&same(result.data,row,Object.keys(row)))return verifyRow(c,result.data,id);
   // Lost reply: the same generated ID is safe to retry, never fall back to
   // ordinary shared storage. A different row must not be overwritten.
   const read=await table(c).select('*').eq('household_id',c.house).eq('id',id).maybeSingle();guard(c);
   if(!read.error&&read.data&&same(read.data,row,Object.keys(row)))return verifyRow(c,read.data,id);
   throw Error('Private gift could not be verified. No shared gift was created. Retry this form or reopen Surprise gifts.');
  }
  async function edit(old,input,expected){
   const c=await access(expected);verifyRow(c,old);
   const row=clean(input),result=await table(c).update(row).eq('household_id',c.house).eq('id',old.id).eq('revision',old.revision).select('*').maybeSingle();
   guard(c);if(result.error||!result.data||!same(result.data,row,editable)||Number(result.data.revision)!==Number(old.revision)+1)throw Error('Gift changed or access expired. Reopen Surprise gifts.');
   return verifyRow(c,result.data,old.id);
  }
  async function remove(old,expected){
   const c=await access(expected);verifyRow(c,old);
   const result=await table(c).delete().eq('household_id',c.house).eq('id',old.id).eq('revision',old.revision).select('id').maybeSingle();guard(c);
   if(result.error||result.data?.id!==old.id)throw Error('Gift changed or access expired. Reopen Surprise gifts.');
  }
  return Object.freeze({list,add,edit,remove});
 }
 const api={clean,scope,create,editable};
 root.TidyPrivateGifts=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
