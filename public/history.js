// Self-contained bookmark. Only the selected player's finished Tenhou slots leave the page.
function exportTenhouHistory(){
 if(location.origin!=='https://tenhou.net')return alert('请在原来打牌的天凤官网页面使用这个书签。')
 const name=prompt('请输入要导出的天凤公开昵称（区分大小写），不要输入引继码。')?.trim()
 if(!name||name==='NoName'||/^ID[0-9a-z]{8}-/i.test(name))return
 const items=[]
 for(let i=0;i<40;i++){
  try{
   const {log,oya,uname,sc}=JSON.parse(localStorage.getItem('log'+i))
   if(Array.isArray(uname)&&uname[0]===name&&typeof sc==='string'&&sc&&typeof log==='string'&&Number.isInteger(oya))
    items.push({log,oya,uname,sc})
  }catch{}
 }
 if(!items.length)return alert('未找到该昵称的已结算牌谱。请检查昵称、浏览器和用户配置。')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'tutu-browser-1',items})],{type:'application/json'}))
 a.download='TuTu-tenhou-'+Date.now()+'.json'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

if(location.pathname==='/history.html'){
 document.getElementById('exportBookmark').href='javascript:'+encodeURIComponent('('+exportTenhouHistory.toString()+')()')
}

async function historyFile(file,id){
 if(file.size>2000000)throw Error()
 let stream=file.stream()
 const sig=new Uint8Array(await file.slice(0,2).arrayBuffer())
 if(sig[0]===31&&sig[1]===139)stream=stream.pipeThrough(new DecompressionStream('gzip'))
 const decoder=new TextDecoder('utf-8',{fatal:true})
 let raw=''
 for await(const chunk of stream){
  raw+=decoder.decode(chunk,{stream:true})
  if(raw.length>2000000)throw Error()
 }
 raw+=decoder.decode()
 if(raw.trimStart().startsWith('{')){
  const pack=JSON.parse(raw)
  if(pack.format!=='tutu-browser-1'||!Array.isArray(pack.items)||pack.items.length>40)throw Error()
  return pack.items.filter(r=>r?.uname?.[0]===id).map(({log,oya,uname,sc})=>({log,oya,uname,sc}))
 }
 const log=file.name.match(/20\d{8}gm-[a-f0-9]{4}-\d{4,6}-[a-z0-9]{8,24}/i)?.[0]
 if(!log||/<!|<\?[^x]/i.test(raw))throw Error()
 const root=new DOMParser().parseFromString(raw,'application/xml').documentElement
 if(root.nodeName!=='mjloggm'||root.querySelector('parsererror')||!root.querySelector('INIT'))throw Error()
 const un=root.querySelector('UN[n0]'),end=root.querySelector('AGARI[owari],RYUUKYOKU[owari]')
 const flags=parseInt(log.split('-')[1],16),count=flags&16?3:4
 const go=root.querySelector('GO[type]')
 if(!un||!end||!go||Number(go.getAttribute('type'))!==flags||
    go.hasAttribute('lobby')&&Number(go.getAttribute('lobby'))!==Number(log.split('-')[2]))throw Error()
 const names=Array.from({length:count},(_,i)=>decodeURIComponent(un.getAttribute('n'+i)||''))
 const tw=names.indexOf(id)
 if(tw<0)return []
 const scores=end.getAttribute('owari').replace(/,$/,'').split(',')
 if(![count*2,8].includes(scores.length))throw Error()
 // XML lists are in initial seat order. Browser slots start at the player's seat.
 const rotate=(a,n)=>a.slice(n).concat(a.slice(0,n))
 return [{log,oya:(4-tw)%4,uname:rotate(names,tw),sc:rotate(scores.slice(0,count*2),tw*2).join(','),xml:root.outerHTML}]
}

// One queue per desktop window. A page change never interrupts a download.
function replayQueue(current,request,onSaved){
 const retries=new Map()
 let running=false,again=false,timer,next=0,paused='',manual=false
 const active=id=>id&&id===current()&&navigator.onLine&&paused!==id
 function report(id,text,busy=false){
  if(id!==current())return
  const status=document.getElementById('fetchStatus'),button=document.getElementById('fetchHistory')
  if(status)status.textContent=text
  if(button)button.textContent=busy?'停止补全':'联网补全完整牌谱'
 }
 function schedule(ms){
  clearTimeout(timer)
  timer=setTimeout(()=>start(),Math.max(0,ms))
 }
 async function start(force=false){
  const id=current()
  if(!id)return
  if(force){
   paused='';manual=true
   for(const key of retries.keys())if(key.startsWith(id+'\n'))retries.get(key).at=0
  }
  if(!navigator.onLine){report(id,'网络恢复后自动补全。');return}
  if(!active(id))return
  if(running){again=true;return}
  clearTimeout(timer)
  running=true;again=false
  let count=0,failed=0,consecutive=0,delay=Infinity
  const immediate=manual
  manual=false
  try{
   const rows=await request(id,'history-pending')
   const pending=rows.filter(r=>{
    const wait=(retries.get(id+'\n'+r.log)?.at||0)-Date.now()
    if(wait>0)delay=Math.min(delay,wait)
    return wait<=0
   })
   if(!pending.length){
    if(immediate)report(id,'暂无可补全的本人视角链接。')
    return
   }
   const limit=Math.min(40,pending.length)
   for(const row of pending.slice(0,limit)){
    if(!active(id)||again)break
    report(id,'正在获取 '+(count+failed+1)+' / '+limit,true)
    if(next>Date.now())await new Promise(resolve=>setTimeout(resolve,next-Date.now()))
    if(!active(id)||again)break
    const key=id+'\n'+row.log
    try{
     let raw
     try{raw=await request(id,'history-fetch',row.log)}
     finally{next=Date.now()+1300}
     if(!active(id))break
     const items=await historyFile(new File([raw],row.log+'.xml'),id)
     if(!items.length||(4-items[0].oya)%4!==row.tw)throw Error()
     if(!active(id))break
     const result=await request(id,'history-save',items)
     retries.delete(key);consecutive=0
     if(result.files){
      count++
      if(active(id))onSaved(id,row.pending&&result.added)
     }
    }catch{
     const attempts=(retries.get(key)?.attempts||0)+1
     const wait=Math.min(row.pending&&attempts<30?120000:3600000,30000*4**(attempts-1))
     retries.set(key,{attempts,at:Date.now()+wait})
     delay=Math.min(delay,wait);failed++
     if(++consecutive>=3){delay=60000;break}
    }
   }
   if(pending.length>limit&&consecutive<3)delay=Math.min(delay,5000)
   if(active(id))report(id,'已保存 '+count+' 份，失败 '+failed+' 份。'+(failed?'稍后自动重试。':''))
  }catch{
   delay=60000
   report(id,'读取失败，稍后自动重试。')
  }finally{
   running=false
   if(again)schedule(0)
   else if(active(id)&&Number.isFinite(delay))schedule(delay)
  }
 }
 function toggle(){
  const id=current()
  if(running&&paused!==id){
   paused=id;clearTimeout(timer);report(id,'已停止，可手动继续。')
  }else start(true)
 }
 return {start,toggle}
}

function setupHistory(host,id,request,ready,reload,queue){
 host.innerHTML='<details><summary>补全历史牌谱</summary>'+
 '<p>Chrome / Edge　复制下方地址，在以前打牌的浏览器中打开，按提示导出 JSON。请保持兔兔运行。每个浏览器配置最多保留最近 40 条记录，导出的是链接和成绩。</p>'+
 '<div class="row"><input readonly aria-label="浏览器导出向导地址"><button>复制向导地址</button></div>'+
 '<p>天凤客户端　选择保留原始牌谱编号的 .mjlog、.xml 或 .gz 文件。兔兔会在本机保存完整牌谱，请另存原文件，常规备份不包含完整牌谱。也可从 <a href="https://tenhou.net/mjlog.html" target="_blank" rel="noopener noreferrer">天凤官网下载</a> 近 10 天内以付费会员身份打的牌谱。</p>'+
 '<div class="row"><label class="tool">选择文件（可多选）<input id="historyFiles" type="file" hidden multiple accept=".json,.xml,.mjlog,.gz"></label><button class="primary" id="historySave" hidden>确认补全</button></div><p role="status" id="historyStatus"></p>'+
 '<p>桌面版启动和对局结算后会自动下载本人视角的完整牌谱，每批最多 40 场。仅向天凤发送牌谱编号，失败后自动重试。</p><button id="fetchHistory">联网补全完整牌谱</button> <span role="status" id="fetchStatus"></span></details>'
 const addr=host.querySelector('input'),copy=host.querySelector('button'),input=host.querySelector('#historyFiles')
 const save=host.querySelector('#historySave'),msg=host.querySelector('#historyStatus')
 addr.value=location.origin+'/history.html'
 addr.onclick=()=>addr.select()
 copy.onclick=async()=>{
  try{await navigator.clipboard.writeText(addr.value);copy.textContent='已复制'}
  catch{addr.select();msg.textContent='请按 Ctrl+C 复制向导地址。'}
 }
 const fetchButton=host.querySelector('#fetchHistory'),status=host.querySelector('#fetchStatus')
 fetchButton.onclick=()=>{
  if(!ready())return status.textContent=blocked
  queue.toggle()
 }
 let items=[],bad=0,unmatched=0
 const blocked='请先保存笔记并退出临时模式。'
 function report(r,done){
  msg.textContent=id+' · '+(done?'已':'可')+'补全 '+r.added+' 场视角，'+(done?'已':'可')+'保存 '+r.files+' 份完整牌谱。已有视角 '+r.existing+'，重复、无效或已移除 '+r.skipped+'，昵称不符 '+unmatched+'，无法读取 '+bad+'。'
 }
 input.onchange=async()=>{
  const files=[...input.files]
  input.value='';save.hidden=true;items=[];bad=unmatched=0
  if(!ready())return msg.textContent=blocked
  if(files.length>1000)return msg.textContent='每批最多 1000 个文件。'
  input.disabled=fetchButton.disabled=true
  try{
   let size=0
   for(const file of files){
    msg.textContent='正在核对 '+file.name
    try{
     const rows=await historyFile(file,id)
     if(!rows.length)unmatched++
     size+=JSON.stringify(rows).length
     items.push(...rows)
    }catch{bad++}
    if(size>28*1024*1024||items.length>1000){items=[];return msg.textContent='请分批选择，每批最多 1000 场、解压后约 28 MB。'}
   }
   if(!items.length)return report({added:0,files:0,existing:0,skipped:0},false)
   const result=await request('history-preview',items)
   report(result,false)
   save.hidden=!result.added&&!result.files
  }catch{msg.textContent='预览失败，请重新选择文件。'}
  finally{input.disabled=fetchButton.disabled=false}
 }
 save.onclick=async()=>{
  if(!ready())return msg.textContent=blocked
  input.disabled=save.disabled=fetchButton.disabled=true
  try{
   report(await request('history-save',items),true)
   save.hidden=true;items=[]
   try{await reload()}catch{msg.textContent+=' 请重新打开牌谱库查看。'}
  }catch{msg.textContent='补全失败，请重试。'}
  finally{input.disabled=save.disabled=fetchButton.disabled=false}
 }
}
