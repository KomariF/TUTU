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
 const post=type=>bridge?.postMessage({type,owner,profile:profile(),temporary:localStorage.getItem('temporary')==='1'})
 let lastImport=''
 bridge?.addEventListener('message',async({data:m})=>{
  if(m.type==='play-status'){
   const message=el('playMessage')||el('recoverNote')
   if(message)message.textContent=m.text
  }
  if(m.type!=='play-archived'||m.owner!==owner)return
  lastImport='已自动归档 '+m.added+' 场个人牌谱'
  if(el('playMessage'))el('playMessage').textContent=lastImport
  if(el('recoverNote'))el('recoverNote').textContent=lastImport
  if(!el('bookState'))return
  if(desk.querySelector('textarea')){el('bookState').textContent=lastImport+'。保存笔记后重新打开牌谱库即可查看。';return}
  const token=view
  try{
   const rows=await books('list')
   if(token===view&&!desk.querySelector('textarea'))library(token,null,rows)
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
 function sync(){
  if(!owner)return
  const token=view
  books('sync').then(rows=>{
   if(view!==token||!el('bookState'))return
   if(document.querySelector('.book[open]')||desk.querySelector('textarea')){
    el('bookState').textContent='已在后台补查。重新打开牌谱库可查看最新结果。'
   }else library(token,null,rows)
  }).catch(()=>{})
 }
 if(owner)sync()
 setInterval(sync,120000)
 window.addEventListener('online',sync)
 if(bridge)setInterval(()=>{if(owner)fetch('/refresh',{method:'POST'}).catch(()=>{})},20*60*1000)
 window.closeDesk=()=>{
  view++;skins.close();desk.hidden=true;desk.replaceChildren()
  tabs.forEach(k=>el(k).classList.remove('active'))
 }
 async function open(tab,focus){
  window.closeDesk()
  const token=view
  el('lookup').hidden=el('lobby').hidden=true
  el('watchNav').classList.remove('active');el('home').classList.remove('active');el(tab).classList.add('active')
  desk.hidden=false
  if(tab==='gameNav'){
   desk.innerHTML='<section class="panel"><div class="row"><h2>天凤大厅</h2>'+(bridge?'<button class="primary right" id="play">进入 / 继续对局</button>':'<a href="https://tenhou.net/3/" target="_blank" rel="noopener">打开天凤官网 ↗</a>')+'</div><p>桌面版使用独立窗口。切回兔兔时保留对局，结束后再关闭窗口。</p><p id="archiveMode"></p></section>'+(bridge&&!owner?account():'')+login()+'<div class="settingsGrid"><section class="panel" id="statsSide"></section><div id="appearance"></div></div>'
   opponents(el('statsSide'))
   if(bridge)el('play').onclick=()=>post('play-open')
  }else if(tab==='settings'){
   desk.innerHTML='<div class="settingsGrid prefs"><div id="appearance"></div>'+account()+login()+'</div>'
  }else{
   desk.innerHTML=owner?'<section class="panel"><div class="row"><h2>'+esc(owner)+' 的牌谱库</h2><button id="switchPlayer" class="right">切换昵称</button></div><p>在兔兔内进入天凤后自动检查本机个人牌谱，结算后保留本人视角。公开战绩用于补充开局时间和规则。只有时段的记录尚未匹配到准确分钟。</p>'+recovery()+'<div class="row"><input id="keyword" placeholder="日期、玩家或规则"><select id="kind"><option>全部</option><option>已有链接</option><option>等待链接</option><option>收藏</option><option>个人牌谱</option></select></div><p id="bookState" role="status">正在读取…</p><div id="books"></div></section>':account()
   if(owner){
    el('switchPlayer').onclick=()=>open('settings').then(()=>el('mine')?.focus())
    if(el('recoverGames'))el('recoverGames').onclick=()=>{
     if(localStorage.getItem('temporary')==='1'){el('recoverNote').textContent='临时模式下不读取个人牌谱。';return}
     const previous=localStorage.getItem('play.profile.')
     if(!previous||!confirm('仅在自己的电脑上继续。将打开默认档案中的天凤，可能显示先前的登录。仅补收「'+owner+'」的已结算牌谱，不合并登录资料。'))return
     el('recoverNote').textContent='请在天凤窗口查看补收结果。'
     bridge.postMessage({type:'play-open',owner,profile:previous,temporary:false,previous:true})
    }
    library(token,focus)
   }
  }
  if(el('bind')){
   el('bind').onclick=()=>{
    const id=el('mine').value.trim()
    if(!valid(id)){el('bindNote').textContent='仅支持非匿名的公开昵称。';return}
    if(owner!==id){
     bridge?.postMessage({type:'play-stop'})
     lastImport=''
     if(el('adoptDefault')?.checked&&!localStorage.getItem('play.profile.'+id)){
      localStorage.setItem('play.profile.'+id,localStorage.getItem('play.profile.'))
      localStorage.removeItem('play.profile.')
     }
    }
    owner=id;localStorage.setItem('mine',id)
    if(tab==='gameNav'){sync();open(tab)}else open('libraryNav')
   }
   el('unbind').onclick=()=>{bridge?.postMessage({type:'play-stop'});lastImport='';owner='';localStorage.removeItem('mine');open('libraryNav')}
  }
  if(el('temporary')){
   el('temporary').checked=localStorage.getItem('temporary')==='1'
   function mode(){
    if(el('archiveMode')&&bridge)el('archiveMode').textContent=el('temporary').checked?'临时对局不读取个人牌谱。':owner?'自动归档 · '+owner+'　进入天凤时补查最近 40 条，结束后自动收录。':'当前是默认档案。请先设置公开昵称，否则本次对局不会自动归档。'
   }
   mode()
   el('temporary').onchange=e=>{localStorage.setItem('temporary',e.target.checked?'1':'0');mode()}
   el('erase').disabled=!bridge
   el('erase').onclick=()=>post('play-clear')
  }
  await skins.ready
  if(token===view&&el('appearance'))skins.open(el('appearance'),tab==='gameNav')
 }
 tabs.forEach(k=>el(k).onclick=()=>open(k))
 function replayUrl(r,ts){
  return 'https://tenhou.net/5/?log='+r.log+(Number.isInteger(r.tw)?'&tw='+r.tw:'')+(Number.isInteger(ts)?'&ts='+ts:'')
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
  const id=owner,state=el('bookState'),list=el('books'),filter=el('kind'),keyword=el('keyword')
  let entries,limit=30
  try{entries=source||await books('sync')}catch{
   try{entries=await books('list')}catch{state.textContent='牌谱库读取失败，请重新打开。';return}
  }
  if(view!==token)return
  function paint(){
   const term=keyword.value.trim()
   const matches=entries.filter(r=>(!term||[r.time,r.rule,compactRule(r.rule),...r.players.map(p=>p[0])].some(v=>v.includes(term)))&&[true,r.log,!r.log,r.star,r.tw!=null][filter.selectedIndex])
   state.textContent=matches.length+' 场 · '+matches.filter(r=>r.log).length+' 条链接 · '+matches.filter(r=>r.tw!=null).length+' 条个人牌谱'
   list.replaceChildren()
   if(focus)limit=Math.max(limit,matches.findIndex(r=>r.k===focus||r.pub===focus)+1)
   for(const r of matches.slice(0,limit)){
    const node=document.createElement('details');node.className='book'
    node.innerHTML='<summary><span>'+esc(r.time)+'</span><b>'+esc(compactRule(r.rule))+'</b><span>'+r.rank+' 位　'+score(r.score)+'</span><span class="pill">'+(r.tw!=null?'本人视角':r.log?'公开回放':'等待链接')+'</span><span class="mark">'+(r.star?'★':'')+'</span></summary>'
    list.append(node)
    node.ontoggle=()=>{
     if(!node.open||node.children.length>1)return
     const inner=document.createElement('div')
     inner.innerHTML='<p>'+r.players.map(p=>esc(p[0])).join('　')+'</p><div class="row">'+(r.log?replay(r.log):'')+'<label>局次书签 <input type="number" min="1" max="100" placeholder="第几局" value="'+(r.ts===null?'':r.ts+1)+'"></label><label><input type="checkbox" '+(r.star?'checked':'')+'> 收藏</label></div><textarea maxlength="5000" rows="3" placeholder="个人笔记，可分行记录">'+esc(r.note)+'</textarea><div class="row"><button class="primary">保存笔记与书签</button><span role="status"></span><button class="right">移除记录</button></div>'
     node.append(inner)
     const jump=inner.querySelector('a'),round=inner.querySelector('input'),note=inner.querySelector('textarea'),star=inner.querySelector('[type=checkbox]'),status=inner.querySelector('[role=status]')
     function updateLink(){if(jump)jump.href=replayUrl(r,round.value&&round.validity.valid?Number(round.value)-1:null)}
     round.oninput=updateLink;updateLink()
     inner.querySelector('.primary').onclick=async()=>{
      if(!round.reportValidity())return
      const values={key:r.k,ts:round.value?+round.value-1:null,note:note.value,star:star.checked}
      try{await books('edit',values,id);Object.assign(r,values);node.querySelector('.mark').textContent=r.star?'★':'';status.textContent='已保存到本机。'}
      catch{status.textContent='保存失败，请重试。'}
     }
     inner.querySelector('.right').onclick=async()=>{
      if(!confirm('从此档案移除这条记录及其笔记、书签，停止自动收录本局？战绩不会被删除。'))return
      try{await books('remove',{key:r.k},id);entries=entries.filter(v=>v!==r);paint()}catch{status.textContent='移除失败，请重试。'}
     }
    }
    if(focus&&(r.k===focus||r.pub===focus)){node.open=true;node.scrollIntoView({block:'center'});focus=null}
   }
   if(matches.length>limit){
    const more=document.createElement('button');more.textContent='显示更多';more.onclick=()=>{limit+=30;paint()};list.append(more)
   }
  }
  filter.onchange=keyword.oninput=()=>{limit=30;paint()}
  paint()
 }
})()
