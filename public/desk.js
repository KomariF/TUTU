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
 const tabs=['gameNav','libraryNav','settings']
 function profile(){
  const key='play.profile.'+owner
  if(!localStorage.getItem(key))localStorage.setItem(key,crypto.randomUUID())
  return localStorage.getItem(key)
 }
 window.addEventListener('tutu-refreshed',()=>{if(owner===data?.id)sync()})
 async function launchGame(id,previous=false){
  const request={type:'play-open',owner,profile:id,temporary:temporary(),previous}
  try{
   if(!request.temporary)request.look=await skins.gameLook(id)
   if(request.owner===owner&&request.temporary===temporary()&&!active)bridge.postMessage(request)
  }catch{
   const status=el(previous?'recoverNote':'playMessage')
   if(status)status.textContent='无法读取外观，请到「我的」重新保存或恢复天凤原设置。'
  }
 }
 let lastImport=''
 let active=false,recentTicket=0,libraryTicket=0,refreshLibrary=null
 const temporary=()=>localStorage.getItem('temporary')==='1'
 const filters={keyword:'',kind:0,limit:30}
 function resetFilters(){Object.assign(filters,{keyword:'',kind:0,limit:30})}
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
   const message=el('playMessage')||el('recoverNote')
   if(message)message.textContent=m.text
  }
  if(m.type!=='play-archived'||m.owner!==owner||temporary())return
  lastImport='已自动归档 '+m.added+' 场个人牌谱'
  if(el('playMessage'))el('playMessage').textContent=lastImport
  if(el('recoverNote'))el('recoverNote').textContent=lastImport
  recent()
  if(!el('bookState'))return
  const token=view
  try{
   const rows=await books('list')
   if(token===view)updateLibrary(token,rows)
  }catch{}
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
 window.addEventListener('online',sync)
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
  if(tab==='gameNav'){
   home()
  }else if(tab==='settings'){
   desk.innerHTML='<div class="settingsGrid prefs"><div id="appearance"></div>'+account()+login()+'</div>'
  }else{
   desk.innerHTML=owner?'<section class="panel"><div class="row"><h2>'+esc(owner)+' 的牌谱库</h2><button id="switchPlayer" class="right">切换昵称</button></div><p>在兔兔内进入天凤后自动检查本机个人牌谱，结算后保留本人视角。公开战绩用于补充开局时间和规则。只有时段的记录尚未匹配到准确分钟。</p>'+recovery()+'<div class="row"><input id="keyword" placeholder="日期、玩家或规则"><select id="bookKind"><option>全部</option><option>已有链接</option><option>等待链接</option><option>收藏</option><option>个人牌谱</option></select></div><p id="bookState" role="status">正在读取…</p><div id="books"></div></section>':account()
   if(owner){
    if(focus)resetFilters()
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
    owner=id;localStorage.setItem('mine',id)
    if(tab==='gameNav'){open(tab);sync()}else open('libraryNav')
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
  return 'https://tenhou.net/5/?log='+r.log+(Number.isInteger(r.tw)?'&tw='+r.tw:'')+(Number.isInteger(ts)?'&ts='+ts:'')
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
  let entries,limit=filters.limit
  const request=++libraryTicket
  filter.selectedIndex=filters.kind;keyword.value=filters.keyword
  try{entries=source||await books('sync')}catch{
   try{entries=await books('list')}catch{state.textContent='牌谱库读取失败，请重新打开。';return}
  }
  if(view!==token||request!==libraryTicket)return
  // Keep expanded editors mounted during an automatic archive or late public match.
  const editors=new Map()
  refreshLibrary=rows=>{
   entries=rows.map(row=>{
    const edit=editors.get(row.k)
    if(!edit)return row
    Object.assign(edit.row,{time:row.time,rule:row.rule,log:row.log,tw:row.tw,pub:row.pub})
    edit.updateLink()
    return edit.row
   })
   paint(true)
  }
  function paint(background=false){
   if(!background&&!window.canLeaveDesk()){
    filter.selectedIndex=filters.kind;keyword.value=filters.keyword;limit=filters.limit;return
   }
   if(!background){
    for(const node of dirty)changed(node,false)
    editors.clear()
   }
   filters.kind=filter.selectedIndex;filters.keyword=keyword.value;filters.limit=limit
   const term=keyword.value.trim()
   const matches=entries.filter(r=>(!term||[r.time,r.rule,compactRule(r.rule),...r.players.map(p=>p[0])].some(v=>v.includes(term)))&&[true,r.log,!r.log,r.star,r.tw!=null][filter.selectedIndex])
   state.textContent=matches.length+' 场 · '+matches.filter(r=>r.log).length+' 条链接 · '+matches.filter(r=>r.tw!=null).length+' 条个人牌谱'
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
    const heading='<span class="bookMeta"><span>'+esc(r.time)+'</span><b>'+esc(compactRule(r.rule))+'</b><span>'+r.rank+' 位　'+score(r.score)+'</span><span class="pill">'+(r.tw!=null?'本人视角':r.log?'公开回放':'等待链接')+'</span><span class="mark">'+(r.star?'★':'')+'</span></span>'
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
      try{await books('edit',values,id);Object.assign(r,values);mark();node.querySelector('.mark').textContent=r.star?'★':'';status.textContent=dirty.has(node)?'有新更改尚未保存。':'已保存到本机。'}
      catch{status.textContent='保存失败，请重试。'}
     }
     inner.querySelector('.right').onclick=async()=>{
      if(dirty.size>Number(dirty.has(node))){status.textContent='请先保存其他牌谱的更改。';return}
      if(!confirm('从此档案移除这条记录及其笔记、书签，停止自动收录本局？战绩不会被删除。'))return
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
 if(owner&&!temporary())sync()
})()
