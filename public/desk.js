;(()=>{
 const desk=el('desk'),bridge=window.chrome?.webview
 const valid=id=>id&&id.length<=40&&!/^(NoName$|ID[0-9a-z]{8}-)|https?:|[?&]log=/i.test(id)
 function opponents(host){
  host.innerHTML='<h2>同桌战绩</h2><p>仅在允许的场景或赛后查询。输入公开昵称，勿填引继码。</p><div class="row"><input id="other" placeholder="完整公开昵称" maxlength="40" aria-label="同桌玩家"><select id="seats" aria-label="人数"><option value="四">四麻</option><option value="三">三麻</option></select><button class="primary" id="lookupOther">查询</button></div><div class="row" id="others"></div><p role="status" id="otherResult"></p>'
  const result=el('otherResult'),box=el('other'),seats=el('seats')
  let ticket=0,recent=[]
  async function lookup(){
   const id=box.value.trim(),n=++ticket
   if(!valid(id)){result.textContent='请输入非匿名的公开昵称。';return}
   result.textContent='正在查看本机缓存…'
   try{
    const d=await (await fetch('/api?id='+encodeURIComponent(id))).json()
    if(n!==ticket||!host.isConnected)return
    const games=d.rows.filter(g=>g.rule.startsWith(seats.value)),count=games.length
    if(!count){result.textContent='本机没有该玩家的'+seats.value+'麻战绩。';return}
    result.textContent=id+' · '+seats.value+'麻 '+count+' 场　平均顺位 '+(games.reduce((s,g)=>s+g.rank,0)/count).toFixed(2)+'　一位率 '+(games.filter(g=>g.rank===1).length*100/count).toFixed(1)+'%　最近一场 '+games[0].time+' JST'
    recent=[id,...recent.filter(v=>v!==id)].slice(0,3)
    el('others').replaceChildren(...recent.map(v=>{
     const b=document.createElement('button');b.textContent=v;b.onclick=()=>{box.value=v;lookup()};return b
    }))
   }catch{result.textContent='查询失败，稍后可重试。'}
  }
  el('lookupOther').onclick=lookup
  box.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter')lookup()}
  box.oninput=()=>{ticket++;result.textContent=''}
  seats.onchange=lookup
 }
 if(location.search==='?tools'){
  $('header').hidden=el('lookup').hidden=$('footer').hidden=true
  desk.hidden=false;desk.innerHTML='<section class="panel"></section>';opponents(desk.firstChild)
  return
 }
 let owner=localStorage.getItem('mine')||'',view=0
 const tabs=['careerNav','aiNav','gameNav','libraryNav','settings']
 function profile(){
  const key='play.profile.'+owner
  if(!localStorage.getItem(key))localStorage.setItem(key,crypto.randomUUID())
  return localStorage.getItem(key)
 }
 window.addEventListener('tutu-refreshed',()=>{if(owner===data?.id)sync()})
 async function launchGame(id,previous=false,lobby=null){
  const request={type:'play-open',owner,profile:id,temporary:temporary(),previous}
  try{
   if(lobby)request.room=lobby
   if(!request.temporary)request.look=await skins.launchLook(id)
   if(request.owner===owner&&request.temporary===temporary()&&(!active||lobby))bridge.postMessage(request)
  }catch{
   const status=el(lobby?'roomStatus':previous?'recoverNote':'playMessage')
   if(status)status.textContent='无法读取外观，请到「我的」重新保存或恢复天凤原设置。'
  }
 }
 let lastImport=''
 let active=false,recentTicket=0,libraryTicket=0,refreshLibrary=null
 const temporary=()=>localStorage.getItem('temporary')==='1'
 const filters={category:0,mode:0,keyword:'',kind:0,limit:30}
 const room={number:'',players:4,count:2,east:true,model:'B',speed:1}
 let dispatching=false,dispatchText=''
 function dispatchStatus(){
  if(!el('dispatch'))return
  el('dispatch').textContent=dispatching?'查看派遣':'派遣 AI'
  el('dispatchNote').textContent=dispatchText
 }
 function training(){
  desk.innerHTML=`<section class="training roomLayout">
   <div class="panel roomSide"><h2>天凤个室</h2>
    <label>个室号</label><div class="row"><input id="roomNo" aria-label="个室号" maxlength="5" placeholder="1000 – 7999"><button id="rollRoom">随机号码</button></div>
    <p>与好友使用同一房号，进入后预约相同规则。随机号码不独占。</p>
    <p id="archiveHint"></p><p id="roomStatus" role="status"></p>
    <button class="primary" id="goLobby">进入个室</button></div>
   <div class="panel roomSide"><div class="row"><h2>AI 派遣</h2><small class="right">Miai Mahjong · nanomena</small></div>
    <div class="row">个室号 <b id="destRoom"></b><span class="right pill" id="ruleName"></span></div>
    <div class="row"><select aria-label="人数" id="roomPlayers"><option value="4">四麻</option><option value="3">三麻</option></select>
    <select aria-label="局制" id="roomLength"><option>东风</option><option>半庄</option></select></div>
    <div class="row" id="botCounts"></div><b id="seatSummary"></b>
    <div class="row"><select id="botModel" aria-label="模型"><option value="A">Miai A · 争一</option><option value="B">Miai B · 均衡</option><option value="C">Miai C · 避末</option></select>
    <select id="botSpeed" aria-label="速度"><option>快</option><option>中速</option><option>慢</option></select></div>
    <small>仅需一人派遣。点击即向 Miai 提交，遇到验证请在官方窗口完成。</small>
    <span id="dispatchNote" role="status"></span><button class="primary" id="dispatch">派遣 AI</button></div></section>`
  el('archiveHint').textContent=owner&&!temporary()?'归档至 '+owner+' 的「个室」 · 不计入段位战':'未绑定昵称或处于临时模式，本次不自动归档。'
  el('botModel').value=room.model;el('botSpeed').selectedIndex=room.speed
  el('botModel').onchange=e=>room.model=e.target.value
  el('botSpeed').onchange=e=>room.speed=e.target.selectedIndex
  dispatchStatus()
  const field=el('roomNo'),players=el('roomPlayers'),length=el('roomLength'),status=el('roomStatus')
  field.value=room.number;players.value=room.players;length.selectedIndex=room.east?0:1
  function paint(){
   const humans=room.players-room.count
   el('botCounts').replaceChildren()
   for(let n=0;n<room.players;n++){
    const b=document.createElement('button')
    b.textContent=n?n+' 个':'纯真人';b.classList.toggle('primary',n===room.count)
    b.setAttribute('aria-pressed',String(n===room.count))
    b.onclick=()=>{room.count=n;paint()};el('botCounts').append(b)
   }
   el('seatSummary').textContent=humans+' 位真人 · '+room.count+' 个 AI'
   el('destRoom').textContent=valid()?'L'+room.number:'待填写'
   el('ruleName').textContent=(room.players===4?'四':'三')+'般'+(room.east?'東':'南')+'喰赤'
   el('dispatch').hidden=!room.count
   status.textContent=room.number&&!valid()?'请输入 1000–7999 的天凤个室号。':''
  }
  const valid=()=>/^[1-7][0-9]{3}$/.test(room.number)
  players.onchange=()=>{room.players=+players.value;room.count=Math.min(room.count,room.players-1);paint()}
  length.onchange=()=>{room.east=!length.selectedIndex;paint()}
  field.oninput=()=>{room.number=field.value.trim().replace(/^L/i,'');paint()}
  el('rollRoom').onclick=()=>{field.value=String(1000+Math.floor(Math.random()*7000));field.oninput()}
  function check(){
   if(valid())return true
   status.textContent='请先填写 1000–7999 的个室号。';field.focus();return false
  }
  el('dispatch').onclick=()=>{
   if(!bridge){status.textContent='请使用兔兔桌面版派遣。';return}
   if(dispatching)return bridge.postMessage({type:'dispatch-focus'})
   if(!check()||!room.count)return
   dispatching=true;dispatchText='L'+room.number+' · 正在连接 Miai…';dispatchStatus()
   bridge.postMessage({type:'miai',room:room.number,players:room.players,count:room.count,east:room.east,model:room.model,speed:room.speed})
  }
  el('goLobby').onclick=()=>{
   if(!check())return
   if(!bridge)return window.open('https://tenhou.net/3/?L'+room.number,'_blank','noopener')
   launchGame(profile(),false,room.number)
  }
  paint()
 }
 function resetFilters(){Object.assign(filters,{category:0,mode:0,keyword:'',kind:0,limit:30})}
 function identity(){
  const badge=el('identity')
  badge.textContent=temporary()?'临时使用':owner?'本机档案  ·  '+owner:'设置公开昵称'
  badge.title=badge.textContent
  badge.classList.toggle('bound',!!owner&&!temporary())
 }
 function session(){
  if(el('play'))el('play').innerHTML=(active?'返回天凤':'进入天凤')+' <span aria-hidden="true">→</span>'
  if(el('temporary'))el('temporary').disabled=active
  if(el('modeHint'))el('modeHint').textContent=active?'切换模式前请先关闭天凤窗口。':''
 }
 function home(){
  const launch=bridge?'<button class="primary" id="play"></button><label><input type="checkbox" id="temporary"> 临时使用</label>':'<a class="primary" href="https://tenhou.net/3/" rel="noopener noreferrer" target="_blank">打开天凤官网 ↗</a>'
  desk.innerHTML=`<section class="playHero">
    <div class="bannerArt" aria-hidden="true"></div>
    <div class="playTitle"><div class="eyebrow">TENHOU　/　对局</div><h2>天凤大厅</h2>
    <div id="archiveMode"></div>
    <div class="row launch">${launch}</div>
    <div id="modeHint"></div></div>
    <span class="artist">插画来源　小红书 ID · 秩序菜喵</span>
   </section>
   <div id="playMessage" role="status"></div>
   <div id="homeBind">${bridge&&!owner?account():''}</div>
   <section id="recents" class="panel">
    <div class="row"><h2>最近牌谱</h2><span>本人视角　/　日本时间</span>
    <button id="allReplays" class="right">全部牌谱　→</button></div>
    <div id="recentRows" aria-live="polite"></div>
   </section>
   <details class="panel" id="statsSide"><summary>同桌战绩</summary><div></div></details>`
  opponents(el('statsSide').lastChild)
  el('statsSide').querySelector('h2').remove()
  el('allReplays').onclick=()=>{resetFilters();open('libraryNav')}
  if(bridge){
   el('play').onclick=()=>{
    if(active){bridge.postMessage({type:'play-focus'});return}
    if(!navigator.onLine){el('playMessage').textContent='当前离线，联网后可进入天凤。';return}
    if(!owner&&!temporary()&&el('mine').value.trim()){
     el('bindNote').textContent='请先点击「使用此昵称」保存，或清空后跳过。';el('mine').focus();return
    }
    lastImport=''
    el('playMessage').textContent=''
    launchGame(profile())
   }
  }else{
   el('archiveMode').textContent='浏览器模式 · 自动归档需要兔兔桌面版'
   el('recents').hidden=true
  }
 }
 async function recent(){
  const list=el('recentRows'),ticket=++recentTicket
  if(!list||!owner||temporary()||!bridge)return
  if(!list.childElementCount)list.textContent='正在读取个人牌谱…'
  try{
   const records=await books('recent')
   if(ticket!==recentTicket||!list.isConnected||temporary())return
   list.innerHTML=records.map(r=>`<div class="recentGame">
    <time>${esc(r.time.slice(5).replace('-','/'))}</time>
    <b>${esc(compactRule(r.rule))}</b>
    <span class="position r${r.rank}">${r.rank} 位</span>
    <span class="result">得分 <b class="${color(r.score)}">${score(r.score)}</b></span>
    <a href="${esc(replayUrl(r,r.ts))}" target="_blank" rel="noopener" aria-label="${esc(r.time)} 本人视角回放">回放</a>
    </div>`).join('')||'<p>暂无个人牌谱。在兔兔内完成对局后，已结算的牌谱会自动出现在这里。</p>'
  }catch{
   if(ticket!==recentTicket||!list.isConnected)return
   list.innerHTML='<p>暂时无法读取个人牌谱。 <button>重试</button></p>'
   list.querySelector('button').onclick=recent
  }
 }
 function mode(){
  identity();session()
  if(!el('archiveMode')||!bridge)return
  const temp=temporary()
  el('archiveMode').textContent=temp?'临时使用 · 不保留登录，不收录牌谱':owner?owner+'　·　自动归档已开启':'未开启自动归档 · 可在下方设置公开昵称'
  el('archiveMode').classList.toggle('enabled',!!owner&&!temp)
  el('playMessage').textContent=!navigator.onLine?'离线，可查看本地摘要与笔记。':temp?'':lastImport
  el('homeBind').hidden=temp
  el('recents').hidden=temp||!owner
  if(temp)el('recentRows').replaceChildren()
  recent()
 }
 const dirty=new Set()
 function changed(node,value){
  const before=dirty.size>0
  if(value)dirty.add(node);else dirty.delete(node)
  if(before!==!!dirty.size)bridge?.postMessage(dirty.size?'notes-dirty':'notes-clean')
 }
 window.canLeaveDesk=()=>!dirty.size||confirm('有未保存的笔记、收藏或书签，放弃更改并离开？')
 window.addEventListener('beforeunload',e=>{if(dirty.size&&!bridge){e.preventDefault();e.returnValue=true}})
 el('identity').onclick=()=>open('settings').then(()=>el('mine')?.focus())
 window.addEventListener('offline',()=>{if(el('play'))el('playMessage').textContent='离线，可查看本地摘要与笔记。'})
 window.addEventListener('online',()=>{if(el('play'))el('playMessage').textContent=lastImport})

 bridge?.addEventListener('message',async({data:m})=>{
  if(m.type==='dispatch-status'){dispatching=m.busy;dispatchText=m.text;dispatchStatus();return}
  if(m.type==='play-session'){
   active=m.active;session()
   if(!active&&el('play'))recent()
   return
  }
  if(m.type==='archive-status'&&m.owner===owner&&!temporary()){
   lastImport=m.text
   if(el('playMessage'))el('playMessage').textContent=m.text
   return
  }
  if(m.type==='look-status')skins.report(m)
  if(m.type==='table-size')skins.resizeTable(m).catch(()=>{if(el('lookStatus'))el('lookStatus').textContent='尺寸同步失败，请重新应用桌布。'})
  if(m.type==='play-status'){
   const message=el('playMessage')||el('recoverNote')||el('roomStatus')
   if(message)message.textContent=m.text
  }
  if(m.type==='room-pending'&&m.owner===owner&&!temporary()){autoComplete();return}
  if(m.type!=='play-archived'||m.owner!==owner||temporary())return
  lastImport='已自动归档 '+m.added+' 场个人牌谱'
  if(el('playMessage'))el('playMessage').textContent=lastImport
  if(el('recoverNote'))el('recoverNote').textContent=lastImport
  recent()
  refreshSaved(owner)
  autoComplete()
 })
 function recovery(){
  const previous=localStorage.getItem('play.profile.')
  if(!owner||!bridge||!previous||previous===localStorage.getItem('play.profile.'+owner))return ''
  return '<div class="legacyBooks"><span>曾在设置昵称前打过牌？</span><button id="recoverGames">从默认档案补收</button><span id="recoverNote" role="status"></span></div>'
 }
 function login(){
  return '<section class="panel"><h2>天凤登录</h2><p>当前本机档案　'+esc(owner||'默认')+'　·　只在天凤官方页面输入引继码。再次打开能否免输由天凤决定。</p><div class="row"><label><input type="checkbox" id="temporary"> 临时使用，不保留本次登录</label><button id="erase">清除此档案的天凤数据</button></div><p class="securityHint">引继码可用于登录，请勿填入昵称框。兔兔不会另存引继码。共用电脑请选临时使用，结束后关闭天凤窗口。</p><details class="loginHelp"><summary>在天凤官网查找历史牌谱</summary><p>官网仅提供最近 10 天内以付费会员身份打的牌谱下载。下方链接会打开浏览器，请核对域名为 tenhou.net。查询时只在官网填写引继码，兔兔不会自动提交。</p><a href="https://tenhou.net/mjlog.html" target="_blank" rel="noopener noreferrer">天凤官方牌谱查询 ↗</a></details><p id="playMessage" role="status">'+esc(lastImport)+'</p></section>'
 }
 function account(){
  return '<section class="panel"><h2>我的公开昵称</h2><p>填写一次天凤公开昵称。兔兔会从内嵌天凤的个人牌谱列表自动收录同名已结算对局，保留本人视角。切换昵称会切换登录档案。请勿填写引继码。</p><div class="row"><input type="text" id="mine" maxlength="40" placeholder="天凤公开昵称" value="'+esc(owner)+'"><button class="primary" id="bind">使用此昵称</button><button id="unbind" '+(!owner?'disabled':'')+'>停止收录</button></div>'+(!owner&&localStorage.getItem('play.profile.')?'<p><label><input id="adoptDefault" type="checkbox"> 沿用我在默认档案中的天凤登录和牌谱列表</label></p>':'')+'<p id="bindNote" role="status"></p></section>'
 }
 async function books(action,values={},id=owner){
  const response=await fetch('/books',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,action,...values})})
  const d=await response.json()
  if(!d.ok)throw Error()
  return d.rows
 }
 const downloads=replayQueue(()=>temporary()?'':owner,
  (id,action,value)=>books(action,action==='history-fetch'?{key:value}:{items:value},id),
  (id,recovered)=>{
   if(recovered){
    bridge?.postMessage({type:'room-saved',owner:id})
    lastImport='已补收个室牌谱'
    if(el('playMessage'))el('playMessage').textContent=lastImport
    if(el('recentRows'))recent()
   }
   refreshSaved(id)
  })
 function autoComplete(){
  if(bridge&&owner&&!temporary())downloads.start()
 }
 let refreshTicket=0
 async function refreshSaved(id){
  if(!el('bookState')&&!el('career'))return
  const token=view,ticket=++refreshTicket
  try{
   const rows=await books('list',{},id)
   if(ticket!==refreshTicket||token!==view||owner!==id)return
   if(el('bookState'))updateLibrary(token,rows)
   el('career')?.updateCareer?.(rows)
  }catch{}
 }
 function updateLibrary(token,rows){
  if(refreshLibrary)refreshLibrary(rows)
  else library(token,null,rows)
 }
 function sync(){
  if(!owner||temporary())return
  const token=view
  books('sync').then(rows=>{
   if(view!==token)return
   if(el('recentRows'))recent()
   if(!el('bookState'))return
   updateLibrary(token,rows)
  }).catch(()=>{})
 }
 setInterval(sync,120000)
 window.addEventListener('online',()=>{sync();autoComplete()})
 if(bridge)setInterval(()=>{if(owner)fetch('/refresh',{method:'POST'}).catch(()=>{})},20*60*1000)
 window.closeDesk=()=>{
  view++;refreshLibrary=null;skins.close();desk.hidden=true;desk.replaceChildren()
  for(const node of dirty)changed(node,false)
 }
 async function open(tab,focus){
  if(!hub.enter(tab))return
  const token=view
  identity()
  desk.hidden=false
  if(tab==='careerNav'){
   if(!owner)desk.innerHTML=account()
   else{
    const id=owner
    showCareer(desk,id,(action,items)=>books(action,{items},id),async()=>{
     await open('libraryNav')
     const panel=el('historyImport')?.querySelector('details')
     if(panel){panel.open=true;panel.scrollIntoView({block:'center'})}
    },replayUrl,gameReport)
   }
  }else if(tab==='aiNav'){
   training()
  }else if(tab==='gameNav'){
   home()
  }else if(tab==='settings'){
   desk.innerHTML='<div class="settingsGrid prefs"><div id="appearance"></div>'+account()+login()+'</div>'
  }else{
   desk.innerHTML=owner?'<section class="panel"><div class="row"><h2>'+esc(owner)+' 的牌谱库</h2><button id="switchPlayer" class="right">切换昵称</button></div><p>在兔兔内进入天凤后自动检查本机个人牌谱，结算后保留本人视角。公开战绩用于补充开局时间和规则。只有时段的记录尚未匹配到准确分钟。</p>'+recovery()+'<div id="historyImport"></div><details><summary>个人数据统计</summary><button id="toCareer">查看个人生涯 →</button><div id="bookStats" class="cards"></div><p>默认只统计段位战。切换到「个室」单独统计真人和 AI 个室。</p></details><details><summary>备份与恢复</summary><p>导出当前昵称的牌谱索引、分享链接、笔记、收藏、书签和段位记录，另含本机收藏玩家。明文文件，请妥善保管。不含登录信息、素材或完整回放。</p><div class="row"><label><input type="checkbox" id="revive"> 恢复已移除的对局</label><button id="backupBooks">导出备份</button><label class="tool">恢复备份<input hidden type="file" id="restoreBooks" accept=".json"></label></div></details><div class="row" style="margin-top:16px"><input aria-label="天凤分享链接" id="shareUrl" placeholder="粘贴天凤牌谱链接" maxlength="2048"><button class="primary" id="addShare">导入牌谱</button></div><p role="status" id="bookNotice"></p><div class="row" id="categories" style="margin:16px 0"><button>我的对局</button><button>他人分享</button><button>我的收藏</button><button>段位战</button><button>个室</button></div><div class="row"><input aria-label="搜索牌谱" id="keyword" placeholder="日期、玩家、规则、笔记或编号"><select aria-label="人数" id="bookMode"><option>全部人数</option><option>四麻</option><option>三麻</option></select><select aria-label="牌谱类型" id="bookKind"><option>全部</option><option>已有链接</option><option>等待链接</option><option>收藏</option><option>个人牌谱</option><option>完整牌谱</option><option>待下载牌谱</option></select></div><p id="bookState" role="status">正在读取…</p><div id="books"></div></section>':account()
   if(owner){
    if(focus)resetFilters()
    el('toCareer').onclick=()=>open('careerNav')
    el('switchPlayer').onclick=()=>open('settings').then(()=>el('mine')?.focus())
    if(el('recoverGames'))el('recoverGames').onclick=()=>{
     if(localStorage.getItem('temporary')==='1'){el('recoverNote').textContent='临时模式下不读取个人牌谱。';return}
     const previous=localStorage.getItem('play.profile.')
     if(!previous||!confirm('仅在自己的电脑上继续。将打开默认档案中的天凤，可能显示先前的登录。仅补收「'+owner+'」的已结算牌谱，不合并登录资料。'))return
     el('recoverNote').textContent='请在天凤窗口查看补收结果。'
     launchGame(previous,true)
    }
    library(token,focus)
   }
  }
  if(el('bind')){
   el('mine').onkeydown=e=>{if(!e.isComposing&&e.key==='Enter')el('bind').click()}
   el('bind').onclick=()=>{
    const id=el('mine').value.trim()
    if(!valid(id)){el('bindNote').textContent='仅支持非匿名的公开昵称。';return}
    if(owner!==id){
     if(active){el('bindNote').textContent='切换档案前，请先结束对局并关闭天凤窗口。';return}
     resetFilters()
     bridge?.postMessage({type:'play-stop'})
     lastImport=''
     if(el('adoptDefault')?.checked&&!localStorage.getItem('play.profile.'+id)){
      localStorage.setItem('play.profile.'+id,localStorage.getItem('play.profile.'))
      localStorage.removeItem('play.profile.')
     }
    }
    owner=id;localStorage.setItem('mine',id);autoComplete()
    if(tab==='gameNav'||tab==='careerNav'){open(tab);sync()}else open('libraryNav')
   }
   el('unbind').onclick=()=>{resetFilters();bridge?.postMessage({type:'play-stop'});lastImport='';owner='';localStorage.removeItem('mine');open('libraryNav')}
  }
  if(el('temporary')){
   el('temporary').checked=localStorage.getItem('temporary')==='1'
   mode()
   el('temporary').onchange=e=>{
    localStorage.setItem('temporary',e.target.checked?'1':'0')
    lastImport=''
    if(el('playMessage'))el('playMessage').textContent=''
    mode()
    if(!temporary())autoComplete()
   }
   if(el('erase')){
    el('erase').disabled=!bridge
    el('erase').onclick=()=>bridge.postMessage({type:'play-clear',owner,profile:profile(),temporary:temporary()})
   }
  }
  await skins.ready
  if(token===view&&el('appearance'))skins.open(el('appearance'),bridge?profile():null,owner)
 }
 tabs.forEach(k=>el(k).onclick=()=>open(k))
 function replayUrl(r,ts){
  return 'https://tenhou.net/5/?log='+r.log+(Number.isInteger(r.tw)?'&tw='+r.tw:'')+(Number.isInteger(ts)?'&ts='+ts:'')+(ts===r.ts&&Number.isInteger(r.tj)?'&tj='+r.tj:'')
 }
 async function gameReport(row,index,markSaved){
  const id=owner,token=view
  let detail=row.detail
  if(!detail&&row.complete){
   try{
    const [xml]=await books('career-files',{items:[row.log]},id)
    detail=careerGame(xml,row,id)
   }catch{}
  }
  if(token!==view||id!==owner||modal.open)return
  const privateRoom=!!Number(row.log?.split('-')[2])
  const title='<h2>对局报告 · '+esc(compactRule(row.rule))+'</h2><p>'+esc(row.time)+' JST　'+(privateRoom?'个室 · 不计入生涯':'')+'　'+row.rank+' 位　得分 '+score(row.score)+'</p>'
  if(!detail){
   show(title+'<p>'+(row.complete?'文件或本人视角校验失败，请核对后重新导入原始牌谱。':'尚无完整牌谱，暂时只能查看结算摘要。')+'</p><button id="fillReport">补全历史牌谱</button>')
   el('fillReport').onclick=async()=>{
    modal.close()
    if(!el('historyImport'))await open('libraryNav')
    const panel=el('historyImport')?.querySelector('details')
    if(panel){panel.open=true;panel.scrollIntoView({block:'center'})}
   }
   return
  }
  const hands=detail.hands,wins=hands.filter(h=>h.win),count=k=>hands.filter(h=>h[k]).length
  const rate=n=>(100*n/hands.length).toFixed(2)+'%'
  show('<section id="gameReport">'+title+
   '<div class="reportStats">'+[['总局数',hands.length],['和牌',wins.length+' · '+rate(wins.length)],['放铳',count('loss')+' · '+rate(count('loss'))],['立直',count('reach')],['副露',count('open')],['平均打点',wins.length?Math.round(wins.reduce((a,h)=>a+h.win,0)/wins.length):'—']].map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')+'</div>'+
   '<p>右侧为本人净收支，含立直棒和本场。展开查看各家打点。</p>'+
   hands.map(h=>{
    const result=h.draw?(h.exhaustive?'荒牌流局':h.drawType==='nm'?'流局满贯':'途中流局'):h.win?(h.tsumo?'自摸':'荣和'):h.loss?'放铳':h.hit?'被自摸':'横移'
    return '<details><summary><b class="'+color(h.net)+'">'+(Number.isFinite(h.net)?(h.net>0?'+':'')+h.net:'—')+'</b>'+handTitle(h)+'　'+result+'</summary>'+
     h.results.map(r=>'<p>'+esc(r.name)+'　'+(r.tsumo?'自摸':'荣和')+'　'+r.pts+' 点<br>'+r.roles.map(t=>esc(t.name)+(t.rare?(t.value===2?'（双倍役满）':'（役满）'):' '+t.value+' 番')).join(' · ')+'</p>').join('')+
     '<div class="row"><a target="_blank" rel="noopener" href="'+esc(replayUrl(row,h.index))+'">本局回放 ↗</a><button data-ts="'+h.index+'">'+(row.ts===h.index?'已设书签':'设为书签')+'</button></div></details>'
   }).join('')+'<p role="status"></p><div class="row"><a target="_blank" rel="noopener" href="'+esc(replayUrl(row,null))+'">完整回放 ↗</a>'+(bridge?'<button id="reviewGame">Miai 复盘</button>':'')+'</div></section>')
  const panel=el('gameReport'),buttons=panel.querySelectorAll('[data-ts]')
  if(index!=null){
   const item=panel.querySelectorAll('details')[index]
   item.open=true;item.scrollIntoView({block:'nearest'})
  }
  if(bridge)el('reviewGame').onclick=()=>{
   if(confirm('将此局的天凤牌谱链接交给 Miai 在线复盘？不包含笔记或登录资料。'))
    bridge.postMessage({type:'miai',query:replayUrl(row,null).split('?')[1],players:row.players.length})
  }
  for(const b of buttons)b.onclick=async()=>{
   const msg=panel.querySelector('[role=status]')
   if(dirty.size){msg.textContent='请先保存正在编辑的笔记与书签。';return}
   const ts=+b.dataset.ts
   buttons.forEach(x=>x.disabled=true)
   try{
    await books('bookmark',{key:row.k,ts},id)
    row.ts=ts;markSaved?.(ts)
    buttons.forEach(x=>x.textContent=x===b?'已设书签':'设为书签')
   }catch{msg.textContent='保存失败，请重试。'}
   finally{buttons.forEach(x=>x.disabled=false)}
  }
 }
 function addCopy(summary,row){
  if(!row.log)return
  const button=document.createElement('button')
  button.type='button';button.className='copyReplay'
  button.title='复制牌谱链接'
  button.setAttribute('aria-label','复制 '+row.time+' 的牌谱链接')
  button.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2h10a1 1 0 0 1 1 1v1"/></svg><span aria-live="polite"></span>'
  let timer
  button.onclick=async e=>{
   e.preventDefault();e.stopPropagation()
   const tip=button.lastChild
   try{await navigator.clipboard.writeText(replayUrl(row,row.ts));tip.textContent='已复制'}
   catch{tip.textContent='复制失败，请重试'}
   clearTimeout(timer);timer=setTimeout(()=>{tip.textContent=''},2000)
  }
  summary.append(button)
 }
 window.openInLibrary=r=>{
  if(!owner||data.id!==owner)return
  const b=document.createElement('button');b.className='secondary';b.textContent='查看牌谱库'
  const key=JSON.stringify([r.time,r.rule,r.players])
  books('match',{key}).then(hit=>{
   if(!b.isConnected||!hit?.log)return
   let link=$('article a.watch')
   if(!link){b.insertAdjacentHTML('beforebegin',replay(hit.log));link=b.previousElementSibling}
   link.href=replayUrl(hit,hit.ts)
   if(Number.isInteger(hit.tw))link.textContent='本人视角回放 ↗'
  }).catch(()=>{})
  b.onclick=()=>{modal.close();open('libraryNav',JSON.stringify([r.time,r.rule,r.players]))}
  $('article').append(b)
 }
 document.addEventListener('click',e=>{
  const a=e.target.closest('a')
  if(!bridge||!a||a.origin!=='https://tenhou.net'||!a.search.startsWith('?log='))return
  e.preventDefault()
  if(!navigator.onLine){if(modal.open)modal.close();show('<p>天凤回放需要联网，笔记仍可查看。</p>');return}
  bridge.postMessage({type:'play-replay',query:a.search.slice(1)})
 })

 async function library(token,focus,source){
  const id=owner,state=el('bookState'),list=el('books'),filter=el('bookKind'),keyword=el('keyword')
  const notice=el('bookNotice'),mode=el('bookMode'),tabs=[...el('categories').children]
  let entries,limit=filters.limit,category=filters.category
  mode.selectedIndex=filters.mode
  const request=++libraryTicket
  mode.selectedIndex=filters.mode;category=filters.category;filter.selectedIndex=filters.kind;keyword.value=filters.keyword
  try{entries=source||await books('sync')}catch{
   try{entries=await books('list')}catch{state.textContent='牌谱库读取失败，请重新打开。';return}
  }
  if(view!==token||request!==libraryTicket)return
  tabs.forEach((b,i)=>b.onclick=()=>{
   if(dirty.size){notice.textContent='请先保存笔记。';return}
   category=i;filter.selectedIndex=mode.selectedIndex=0;keyword.value='';limit=30;paint()
  })
  mode.onchange=()=>{limit=30;paint()}
  const input=el('shareUrl')
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)el('addShare').click()}
  el('addShare').onclick=async()=>{
   if(dirty.size)return notice.textContent='请先保存笔记。'
   try{
    const result=await books('import',{url:input.value.trim()},id)
    const rows=await books('list',{},id)
    if(token!==view)return
    input.value='';refreshLibrary(rows);focus=result.k;tabs[1].click()
    notice.textContent=result.added?'已导入分享链接，回放可用性以天凤为准。':'已存在该视角，保留原有笔记和书签。'
   }catch{notice.textContent='导入失败，请检查天凤牌谱链接和视角。'}
  }
  setupHistory(el('historyImport'),id,(action,items)=>books(action,action==='history-fetch'?{key:items}:{items},id),
   ()=>view===token&&owner===id&&!temporary()&&!dirty.size,
   async()=>{const rows=await books('list',{},id);if(view===token)refreshLibrary(rows);if(owner===id)autoComplete()},downloads)
  el('backupBooks').onclick=async()=>{
   if(dirty.size)return notice.textContent='请先保存笔记。'
   try{
    const rows=await books('list',{},id)
    const file=new Blob([JSON.stringify({format:'tutu-1',id,rows,dan:records(id),favorites:fav})],{type:'application/json'})
    if(file.size>31*1024*1024)throw Error()
    const a=document.createElement('a')
    a.href=URL.createObjectURL(file);a.download='TUTU-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json'
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    notice.textContent='已请求保存 '+rows.length+' 条记录，请确认下载完成。'
   }catch{notice.textContent='备份失败，请检查数据大小（上限 31 MB）。'}
  }
  el('restoreBooks').onchange=async e=>{
   const file=e.target.files[0];e.target.value=''
   if(!file)return
   if(dirty.size)return notice.textContent='请先保存笔记。'
   try{
    if(file.size>31*1024*1024)throw Error()
    const backup=JSON.parse(await file.text())
    if(backup.format!=='tutu-1'||backup.id!==id||!Array.isArray(backup.rows)||!Array.isArray(backup.dan))throw Error()
    backup.revive=el('revive').checked
    const players=backup.favorites??[]
    if(!Array.isArray(players)||!players.every(x=>typeof x==='string'&&x.length<=60&&x.trim()&&!/^ID[0-9a-z]{8}-/i.test(x)))throw Error()
    const dan=records(id),before=dan.length
    for(const r of backup.dan){
     if(typeof r.date!=='string'||!/^[0-9 时:-]{10,22}$/.test(r.date)||!['三人','四人'].includes(r.mode)||!['手动','牌谱','PT 校准'].includes(r.source)||!Number.isInteger(r.level)||!levels[r.level]||r.pt!=null&&!Number.isFinite(r.pt))throw Error()
     if(!dan.some(d=>d.date===r.date&&d.mode===r.mode&&d.source===r.source))dan.push(r)
    }
    if(token!==view||!confirm('合并 '+backup.rows.length+' 条记录到 '+id+'？保留已有笔记、收藏和书签，合并收藏玩家。'+(backup.revive?'同时恢复已移除的个人对局。':'跳过已移除的个人对局。')))return
    const count=await books('restore',{backup},id)
    if(owner===id)autoComplete()
    if(players.length){
     const merged=[...new Set([...fav,...players])]
     localStorage.setItem('fav',JSON.stringify(merged));fav=merged
    }
    if(dan.length>before)localStorage.setItem(historyKey(id),JSON.stringify(dan.sort((a,b)=>b.date.localeCompare(a.date))))
    const rows=await books('list',{},id)
    if(token===view)refreshLibrary(rows)
    notice.textContent='恢复或补全 '+count+' 条牌谱，新增 '+(dan.length-before)+' 条段位记录。'
   }catch{notice.textContent='恢复未完成，请核对昵称、备份格式和本机空间。'}
  }
  // Keep expanded editors mounted during an automatic archive or late public match.
  const editors=new Map()
  refreshLibrary=rows=>{
   entries=rows.map(row=>{
    const edit=editors.get(row.k)
    if(!edit)return row
    Object.assign(edit.row,{time:row.time,rule:row.rule,log:row.log,tw:row.tw,pub:row.pub,complete:row.complete})
    edit.updateLink()
    return edit.row
   })
   paint(true)
  }
  function paint(background=false){
   if(!background&&!window.canLeaveDesk()){
    mode.selectedIndex=filters.mode;category=filters.category;filter.selectedIndex=filters.kind;keyword.value=filters.keyword;limit=filters.limit;return
   }
   if(!background){
    for(const node of dirty)changed(node,false)
    editors.clear()
   }
   filters.kind=filter.selectedIndex;filters.keyword=keyword.value;filters.limit=limit
   filters.category=category;filters.mode=mode.selectedIndex
   tabs.forEach((b,i)=>{b.classList.toggle('primary',i===category);b.setAttribute('aria-pressed',String(i===category))})
   const term=keyword.value.trim().toLowerCase().split(/\s+/)
   const privateGame=r=>!!Number(r.log?.split('-')[2])
   const matches=entries.filter(r=>[!r.shared,r.shared,r.star,!r.shared&&!privateGame(r),!r.shared&&privateGame(r)][category]&&(!filters.mode||r.rule.startsWith(filters.mode===1?'四':'三'))&&term.every(t=>[r.time,r.rule,compactRule(r.rule),r.note,r.log,...r.players.map(p=>p[0])].some(v=>v?.toLowerCase().includes(t)))&&[true,r.log,!r.log,r.star,!r.shared&&r.tw!=null,r.complete,!r.shared&&r.tw!=null&&!r.complete][filter.selectedIndex])
   el('bookStats').innerHTML=[4,3].map(n=>{
    const a=matches.filter(r=>!r.shared&&privateGame(r)===(category===4)&&r.players.length===n)
    const mean=f=>a.reduce((s,r)=>s+f(r),0)/a.length
    return '<div class="stable"><b>'+(category===4?'个室':'段位战')+' · '+n+' 人 · '+a.length+' 场</b>'+(a.length?'<p>平均顺位 '+mean(r=>r.rank).toFixed(2)+'　平均得分 '+score(mean(r=>r.score))+'</p><p>一位率 '+(100*mean(r=>+(r.rank===1))).toFixed(1)+'%　末位率 '+(100*mean(r=>+(r.rank===n))).toFixed(1)+'%</p>':'')+'</div>'
   }).join('')
   state.textContent=matches.length+' 场 · '+matches.filter(r=>r.log).length+' 条链接 · '+matches.filter(r=>!r.shared&&r.tw!=null).length+' 条个人牌谱 · '+matches.filter(r=>r.complete).length+' 份完整牌谱'
   for(const child of [...list.children])if(!background||!child.querySelector('textarea'))child.remove()
   if(focus)limit=Math.max(limit,matches.findIndex(r=>r.k===focus||r.pub===focus)+1)
   const visible=matches.slice(0,limit)
   const shown=new Set(visible.map(row=>row.k))
   for(const [key,editor] of editors){
    if(shown.has(key))continue
    if(dirty.has(editor.node)||editor.node.open){
     state.textContent+=' · 已保留正在查看的记录'
    }else{editor.node.remove();editors.delete(key)}
   }
   let cursor=list.firstChild
   for(const r of visible){
    const existing=editors.get(r.k)
    const node=existing?.node||document.createElement('details')
    node.className='book'
    const heading='<span class="bookMeta"><span>'+esc(r.time)+'</span><b>'+esc(compactRule(r.rule))+'</b><span>'+(r.shared?'视角 '+((r.tw??0)+1):r.rank+' 位　'+score(r.score))+'</span><span class="pill">'+(r.shared?'他人分享':privateGame(r)?'个室':r.tw!=null?'本人视角':r.log?'公开回放':'等待链接')+'</span><span class="mark">'+(r.star?'★':'')+'</span></span>'
    if(existing){
     node.firstChild.innerHTML=heading;addCopy(node.firstChild,r)
     if(node!==cursor&&list.moveBefore)list.moveBefore(node,cursor)
     cursor=node.nextSibling
     continue
    }
    node.innerHTML='<summary>'+heading+'</summary>';addCopy(node.firstChild,r)
    list.insertBefore(node,cursor)
    node.ontoggle=()=>{
     if(!node.isConnected||!node.open||node.children.length>1)return
     const inner=document.createElement('div')
     inner.innerHTML='<p>'+r.players.map(p=>esc(p[0])).join('　')+'</p><div class="row">'+(r.log?replay(r.log):'')+'<label>局次书签 <input type="number" min="1" max="100" placeholder="第几局" value="'+(r.ts===null?'':r.ts+1)+'"></label><label><input type="checkbox" '+(r.star?'checked':'')+'> 收藏</label></div><textarea maxlength="5000" rows="3" placeholder="个人笔记，可分行记录">'+esc(r.note)+'</textarea><div class="row"><button class="primary">保存笔记与书签</button><span role="status"></span><button class="right">移除记录</button></div>'
     if(!r.shared){
      const report=document.createElement('button')
      report.textContent='对局报告'
      report.onclick=()=>gameReport(r,null,index=>{
       round.value=String(index+1);updateLink();mark()
      })
      inner.querySelector('.row').append(report)
     }
     if(r.log&&bridge){
      const ai=document.createElement('button')
      ai.textContent='Miai 复盘'
      ai.onclick=()=>{
       if(!confirm('将此局的天凤牌谱链接交给 Miai 在线复盘？不包含你的笔记或登录资料。'))return
       bridge.postMessage({type:'miai',query:replayUrl(r,null).split('?')[1].split('&ts=')[0].split('&tj=')[0],players:r.rule.startsWith('三')?3:4})
      }
      inner.querySelector('.row').append(ai)
     }
     node.append(inner)
     const round=inner.querySelector('input'),note=inner.querySelector('textarea'),star=inner.querySelector('[type=checkbox]'),status=inner.querySelector('[role=status]')
     function updateLink(){
      if(!r.log)return
      if(!inner.querySelector('a'))inner.querySelector('.row').insertAdjacentHTML('afterbegin',replay(r.log))
      inner.querySelector('a').href=replayUrl(r,round.value&&round.validity.valid?Number(round.value)-1:null)
     }
     editors.set(r.k,{node,row:r,updateLink})
     function mark(){
      if(!node.isConnected)return
      changed(node,note.value!==r.note||star.checked!==!!r.star||round.value!==(r.ts==null?'':String(r.ts+1)))
     }
     inner.oninput=()=>{mark();status.textContent=''}
     round.oninput=updateLink;updateLink()
     inner.querySelector('.primary').onclick=async()=>{
      if(!round.reportValidity())return
      const values={key:r.k,ts:round.value?+round.value-1:null,note:note.value,star:star.checked}
      try{await books('edit',values,id);if(r.ts!==values.ts)r.tj=null;Object.assign(r,values);mark();paint(true);node.querySelector('.mark').textContent=r.star?'★':'';status.textContent=dirty.has(node)?'有新更改尚未保存。':'已保存到本机。'}
      catch{status.textContent='保存失败，请重试。'}
     }
     inner.querySelector('.right').onclick=async()=>{
      if(dirty.size>Number(dirty.has(node))){status.textContent='请先保存其他牌谱的更改。';return}
      if(!confirm(r.shared?'移除此分享链接及笔记？':'从此档案移除这条记录及其笔记、书签，停止自动收录本局？战绩不会被删除。'))return
      try{await books('remove',{key:r.k},id);if(view===token){changed(node,false);entries=entries.filter(v=>v!==r);paint()}}catch{status.textContent='移除失败，请重试。'}
     }
    }
    if(focus&&(r.k===focus||r.pub===focus)){node.open=true;node.scrollIntoView({block:'center'});focus=null}
   }
   if(matches.length>limit){
    const more=document.createElement('button');more.textContent='显示更多';more.onclick=()=>{if(dirty.size){state.textContent='请先保存更改，再显示更多。';return}limit+=30;paint()};list.append(more)
   }
  }
  filter.onchange=keyword.oninput=()=>{limit=30;paint()}
  paint()
 }
 bridge?.postMessage({type:'play-state'})
 open('gameNav')
 if(owner&&!temporary()){sync();autoComplete()}
})()
