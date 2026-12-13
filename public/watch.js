function leaveLobby(){
 window.closeDesk?.()
 el('lookup').hidden=false
 el('lobby').hidden=true
 el('home').classList.add('active')
 el('watchNav').classList.remove('active')
}
;(()=>{
 if(location.search==='?tools')return
 const bridge=window.chrome?.webview, lobby=el('lobby')
 const opts={highlight:true,alerts:false,sound:true,tray:false,...JSON.parse(localStorage.getItem('watchPrefs')||'{}')}
 const seen=new Map(JSON.parse(localStorage.getItem('watchSeen')||'[]'))
 const fields=['people','room','format','grade']
 const combo=(id,title,values)=>'<select id="wg-'+id+'" aria-label="'+title+'"><option value="">'+title+'</option>'+values.map(v=>'<option>'+v+'</option>').join('')+'</select>'
 const w=k=>el('wg-'+k)
 const toggle=(k,t)=>'<label><input type="checkbox" id="wg-'+k+'" '+(opts[k]?'checked':'')+'>'+t+'</label>'
 let snapshot=null,busy=false,baseline=false,latest=[],page=1
 const time=ms=>new Date(ms).toLocaleTimeString('zh-CN',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
 const kind=g=>g.room+' · '+(g.players.length===4?'四麻':'三麻')+g.length
 const url=(g,seat)=>'https://tenhou.net/3/?wg='+g.id+'&tw='+seat
 const openGame=(g,seat)=>{
  if(!snapshot?.ok||!g||!g.players[seat])return
  if(!bridge){window.open(url(g,seat),'_blank','noopener,noreferrer');return}
  bridge.postMessage({type:'spectate',id:g.id,seat,names:g.players.map(p=>p.name)})
 }
 lobby.innerHTML=`<section class="wg-head">
  <div class="wg-flex"><h1>观战大厅</h1><span class="wg-delay">画面延迟约 5 分钟</span>
  <button id="wg-config" class="wg-btn">提醒设置</button></div>
  <form id="wg-search" role="search"><input type="search" id="wg-id" aria-label="搜索观战玩家" maxlength="40" placeholder="输入完整天凤 ID，查找公开对局"><button>查找玩家</button></form>
  <div class="wg-flex" id="wg-pins"></div>
 </section>
 <section class="wg-panel">
 <div class="wg-flex wg-summary"><h3 id="wg-title">公开对局</h3><span id="wg-clock"></span><button id="wg-refresh" class="wg-btn">刷新</button></div>
 <div class="wg-flex wg-filters">${combo('people','全部人数',['三麻','四麻'])}${combo('room','全部桌级',['凤凰','特上'])}${combo('format','全部局制',['东风','半庄'])}${combo('grade','全部段位',levels.slice(13))}${toggle('only','只看收藏')}<button id="wg-reset">重置</button></div>
 <div id="wg-msg" role="status"></div><div id="wg-list"></div><div id="wg-pages" class="wg-flex"></div>
 </section>
 <div class="wg-caption">列表来自 Nodocchi，仅收录天凤公开特上、凤凰桌。点击玩家可查战绩，选择视角后点观战，进入天凤页面时请点 OK。列表时间来自观战源，按 JST 显示。</div>`
 const toast=document.createElement('aside')
 toast.id='wg-toast';toast.hidden=true;toast.setAttribute('role','status');document.body.append(toast)
 let toastTimer
 function banner(text,action,label){
  clearTimeout(toastTimer)
  toast.innerHTML='<div>'+esc(text)+'</div>'+(action?'<button>'+label+'</button>':'')+'<button aria-label="关闭提示">×</button>'
  toast.hidden=false
  if(action)toast.querySelector('button').onclick=()=>{toast.hidden=true;action()}
  toast.lastChild.onclick=()=>toast.hidden=true
  toastTimer=setTimeout(()=>toast.hidden=true,12000)
 }
 function pins(){
  w('pins').innerHTML='<span>收藏玩家</span>'+fav.slice(0,6).map(id=>'<button data-pin="'+esc(id)+'">'+esc(id)+'</button>').join('')+'<button id="wg-manage">管理收藏 ('+fav.length+')</button>'
  w('manage').onclick=manage
 }
 function toggleFav(id){
  if(!id||id==='NoName')return
  fav=fav.includes(id)?fav.filter(n=>n!==id):[id,...fav]
  localStorage.setItem('fav',JSON.stringify(fav))
  if(data?.id)saved()
  pins();draw()
 }
 function manage(){
  show('<h3>收藏与开局提醒</h3><p>与战绩页共用收藏名单。开启提醒后，仅提醒新出现的对局。</p><form id="wg-add"><input aria-label="添加收藏" placeholder="完整的天凤 ID" maxlength="40" required><button>添加</button></form><div id="wg-saved">'+fav.map(id=>'<div class="item"><button data-pin="'+esc(id)+'">'+esc(id)+'</button><button data-remove-id="'+esc(id)+'">移除</button></div>').join('')+'</div>')
  w('add').onsubmit=e=>{
   e.preventDefault()
   const id=e.target.elements[0].value.trim()
   if(!fav.includes(id))toggleFav(id)
   manage()
  }
  w('saved').onclick=e=>{if(e.target.dataset.removeId){toggleFav(e.target.dataset.removeId);manage()}}
 }
 function settings(){
  show('<h3>观战设置</h3><div id="wg-settings">'+toggle('highlight','高亮收藏玩家')+toggle('alerts',bridge?'收藏玩家开局时显示 Windows 通知':'收藏玩家开局时显示页内提醒')+
   (bridge?toggle('sound','播放麻将提示音')+toggle('tray','最小化到系统托盘')+'<button id="wg-test" class="wg-btn">测试提醒</button>':'')+
   '<p>启用后约每 45 秒检查公开列表，首次加载不提醒。关闭兔兔后停止检查。系统通知受 Windows 设置影响。</p></div>')
  w('settings').onchange=e=>{
   opts[e.target.id.slice(3)]=e.target.checked
   if(e.target===w('alerts'))baseline=false
   localStorage.setItem('watchPrefs',JSON.stringify(opts))
   configure();draw()
   if(opts.alerts)refresh()
  }
  if(bridge)w('test').onclick=()=>{
   bridge.postMessage({type:'watch-test',sound:opts.sound})
   banner('测试提醒已发送。若未显示，请检查 Windows 通知设置。')
  }
 }
 function configure(){
  bridge?.postMessage({type:'watch-preferences',tray:opts.tray,alerts:opts.alerts})
 }
 function view(){
  window.closeDesk?.();el('lookup').hidden=true;lobby.hidden=false
  el('home').classList.remove('active');el('watchNav').classList.add('active')
  pins();draw();refresh()
 }
 el('watchNav').onclick=view
 w('config').onclick=settings
 w('refresh').onclick=refresh
 document.addEventListener('click',e=>{
  if(e.target.dataset.pin){modal.close();w('id').value=e.target.dataset.pin;search()}
 })
 function search(){selections.clear();page=1;draw()}
 w('search').onsubmit=e=>{e.preventDefault();search();refresh()}
 w('id').oninput=search
 const clearSearch=()=>{w('id').value='';search()}
 for(const f of [...fields,'only'])w(f).onchange=clearSearch
 w('reset').onclick=()=>{fields.forEach(k=>w(k).value='');w('only').checked=false;clearSearch()}
 const selections=new Map()
 function draw(){
  if(lobby.hidden)return
  const id=w('id').value.trim(),good=snapshot?.ok,all=snapshot?.games||[]
  const [size,room,length,grade]=fields.map(k=>w(k).value)
  const starred=g=>g.players.some(p=>fav.includes(p.name))
  const games=all.filter(g=>id?g.players.some(p=>p.name===id):
   (!size||size===(g.players.length===3?'三麻':'四麻'))&&(!room||room===g.room)&&(!length||length===g.length)&&
   (!grade||g.players.some(p=>levels[p.grade]===grade))&&(!w('only').checked||starred(g)))
  games.sort((a,b)=>Number(starred(b))-Number(starred(a)))
  w('title').textContent='公开对局'+(snapshot?.games?' · '+games.length+' 桌':'')
  w('clock').textContent=snapshot?.asOf?(good?'更新于 ':'上次数据 ')+time(snapshot.asOf)+' JST':''
  const message=!snapshot?'正在获取观战列表…':!good?'观战数据暂不可用，当前状态未知。稍后将自动重试。':id?
   (games.length?'已找到「'+id+'」的公开对局，搜索覆盖所有筛选条件。':'未找到「'+id+'」的公开对局，无法判断是否正在游戏。'):!games.length?'当前条件下没有可观战的对局。':''
  w('msg').textContent=message
  if(id&&id!=='NoName'){
   const b=document.createElement('button');b.textContent=fav.includes(id)?'★ 取消收藏':'☆ 收藏此 ID';b.onclick=()=>toggleFav(id);w('msg').append(b)
  }
  const pages=Math.ceil(games.length/12)
  page=Math.max(1,Math.min(pages,page))
  w('list').innerHTML=games.slice((page-1)*12,page*12).map(g=>{
   const target=g.players.findIndex(p=>id?p.name===id:fav.includes(p.name))
   const seat=selections.get(g.id)??Math.max(0,target)
   const players=g.players.map((p,i)=>{
    const lit=opts.highlight&&fav.includes(p.name)
    return '<button class="wg-person '+(lit||p.name===id?'wg-lit':'')+'" data-user="'+esc(p.name)+'" '+(p.name==='NoName'?'disabled':'')+' title="查看 '+esc(p.name)+' 的战绩">'+(lit?'★ ':'')+esc(p.name)+'<span>'+(levels[p.grade]||'未知段位')+' · R'+(p.rate??'—')+'</span></button>'
   }).join('')
   return '<div class="wg-row" data-game="'+g.id+'"><div class="wg-rule"><b>'+kind(g)+'</b><span>'+time(g.start*1000).slice(0,5)+' 列表时间</span></div><div class="wg-players">'+players+'</div><div class="wg-join"><select aria-label="观战视角">'+g.players.map((p,i)=>'<option value="'+i+'" '+(i===seat?'selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select><button '+(!good?'disabled':'')+'>观战'+(bridge?'':' ↗')+'</button></div></div>'
  }).join('')
  w('pages').innerHTML=pages>1?'<button class="wg-btn" '+(page===1?'disabled':'')+'>上一页</button>'+page+' / '+pages+'<button class="wg-btn" '+(page===pages?'disabled':'')+'>下一页</button>':''
  if(pages>1)w('pages').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{page+=i?1:-1;draw();w('title').scrollIntoView()})
 }
 w('list').onchange=e=>selections.set(e.target.closest('.wg-row').dataset.game,+e.target.value)
 w('list').onclick=e=>{
  if(!e.target.closest('.wg-join button'))return
  const row=e.target.closest('.wg-row')
  openGame(snapshot.games.find(g=>g.id===row.dataset.game),+row.querySelector('select').value)
 }
 function notify(games){
  if(!opts.alerts)return
  const hits=[]
  for(const g of games){
   const key=g.id+':'+g.start
   const seat=g.players.findIndex(p=>fav.includes(p.name))
   if(baseline&&!seen.has(key)&&seat>=0)hits.push({g,seat})
   seen.set(key,Date.now())
  }
  baseline=true
  for(const [k,t] of seen)if(Date.now()-t>86400000)seen.delete(k)
  localStorage.setItem('watchSeen',JSON.stringify([...seen]))
  if(!hits.length)return
  latest=hits
  const {g,seat}=hits[0]
  const text=hits.length===1?g.players[seat].name+' · '+kind(g):hits.length+' 桌收藏玩家的对局已可观战'
  banner(text,fromAlert,hits.length===1?'立即观战':'查看全部')
  bridge?.postMessage({type:'watch-alert',text,sound:opts.sound})
 }
 function fromAlert(){
  modal.close()
  const hit=latest[0]
  if(latest.length===1&&snapshot?.ok&&snapshot.games.some(g=>g.id===hit.g.id&&g.start===hit.g.start))openGame(hit.g,hit.seat)
  else{w('reset').click();w('only').checked=true;view()}
 }
 async function refresh(){
  if(busy||(lobby.hidden&&!opts.alerts))return
  busy=true;w('refresh').disabled=true;w('refresh').textContent='刷新中'
  try{
   const res=await fetch('/watch',{signal:AbortSignal.timeout(14000)})
   if(!res.ok)throw Error()
   const next=await res.json()
   snapshot=next
   if(next.ok){
    notify(next.games)
    for(const key of selections.keys())if(!next.games.some(g=>g.id===key))selections.delete(key)
   }
  }catch{snapshot={...snapshot,ok:false}}
  finally{busy=false;w('refresh').disabled=false;w('refresh').textContent='刷新';draw()}
 }
 bridge?.addEventListener('message',({data:m})=>{
  if(m.type==='watch-tick')refresh()
  if(m.type==='watch-open')fromAlert()
  if(m.type==='watch-lobby'){modal.close();view()}
  if(m.type==='watch-player'){modal.close();leaveLobby();query(m.id)}
 })
 if(!bridge)setInterval(refresh,45000)
 configure();if(opts.alerts)refresh()
})()
