/* Task Data Activity Calendar diary bridge: new day symbols belong to shared household data.
 * Legacy browser-only notes require explicit import before becoming visible to other members. */
(function(root){'use strict';
  const C=root.TidyActivityData;
  const namespace=new URLSearchParams(root.location.search).get('qa')==='1'?'-qa':'';
  const KEY='tidyish-html-v023-activity-diary-v1'+namespace;
  let storageIssue='', state={annotations:{},earned:[]};

  function tidy(input){
    if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid diary format');
    const annotations={};
    if(input.annotations&&typeof input.annotations==='object'&&!Array.isArray(input.annotations)){
      for(const [date,value] of Object.entries(input.annotations)){
        if(C.validDay(date)){
          const safe=C.annotation(value);
          if(safe)annotations[date]=safe;
        }
      }
    }
    const earned=Array.isArray(input.earned)?[...new Set(input.earned.filter(x=>typeof x==='string'&&/^\d{4}-\d{2}$/.test(x)&&C.validDay(x+'-01')))].sort():[];
    return {annotations,earned};
  }
  function read(){
    try{
      storageIssue='';
      const storedRaw=root.localStorage.getItem(KEY)||'';
      if(storedRaw.length>100000)throw Error('Saved diary exceeds its size limit. Original data has not been changed.');
      state=storedRaw?tidy(JSON.parse(storedRaw)):state;
    }catch(err){state={annotations:{},earned:[]};storageIssue='Diary storage cannot be read ('+err.message+'). Saved data will not be overwritten.';}
  }
  function shared(board){return tidy(board?.features?.activityDiary||{annotations:{},earned:[]});}
  function legacyNotes(board){
    read();const current=shared(board),count=Object.entries(state.annotations).filter(([d,v])=>!current.annotations[d]||JSON.stringify(current.annotations[d])!==JSON.stringify(v)).length+state.earned.filter(m=>!current.earned.includes(m)).length;
    return {count,issue:storageIssue,merged:tidy({annotations:{...state.annotations,...current.annotations},earned:[...new Set([...state.earned,...current.earned])]})};
  }
  function analysis(board){
    const diary=shared(board);
    return C.analyze(board,{annotations:diary.annotations,earned:diary.earned});
  }
  function saveDay(board,date,input){
    if(!C.validDay(date))throw Error('Choose a valid day.');
    const diary=shared(board),data=analysis(board),day=C.dayInfo(data,date);
    const a=input?C.annotation(input):null;
    if(input&&!a)throw Error('Choose a day symbol.');
    if(a&&date>data.today&&a.type!=='appointment')throw Error('Only appointments can be marked in advance.');
    if(a&&day.count&&['rest','outing','holiday'].includes(a.type)&&!diary.annotations[date])throw Error('This date already has recorded tasks.');
    if(a)diary.annotations[date]=a;else delete diary.annotations[date];
    const updated=C.analyze(board,{annotations:diary.annotations,earned:diary.earned});
    diary.earned=C.earnedMonths(updated,diary.earned);
    return diary;
  }
  // The public Calendar and Task Data share the same read-only historical projection.
  function monthSummary(board,month){
    if(!C||!C.monthDates(month))return {};
    const diary=shared(board),data=C.analyze(board,{annotations:diary.annotations,earned:diary.earned});
    const result=Object.create(null);
    for(const date of C.monthDates(month)){

      const d=C.dayInfo(data,date);
      const art=d.winner==='laundry'?'laundry.svg':C.artForRoom(d.winner)||'neutral.svg';
      result[date]={count:d.count,points:d.points,room:d.winner||'',name:d.winner?(data.roomNames[d.winner]||C.roomName(d.winner)):'',symbol:d.occasion?.symbol||'',occasion:d.occasion?.description||'',art,ring:C.ringFor(d.count),marked:d.marked};
    }
    return result;
  }
  root.TidyActivityHost=Object.freeze({analysis,legacyNotes,saveDay,monthSummary});
})(window);
