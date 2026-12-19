const $=s=>document.querySelector(s), el=id=>$('#'+id)
const desktopBridge=window.tutuDesktop||window.chrome?.webview
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const score=n=>(n>0?'+':'')+n.toFixed(1),color=n=>n>0?'plus':n<0?'minus':''
let data,rows,page=1,desc=true,seq=0
const filters=['mode','lengthFilter','rank'].map(el), modal=$('dialog')
let fav=JSON.parse(localStorage.getItem('fav')||'[]')
function show(html){$('article').innerHTML=html;modal.showModal()}
el('close').onclick=()=>modal.close()
function stamp(s){return s.slice(0,4)+'/'+s.slice(4,6)+'/'+s.slice(6,8)+' '+s.slice(8)+':00'}
function range(){
 if(!data)return '打开战绩页可查看日志收录范围'
 const h=data?.hours
 const fmt=s=>s.slice(0,4)+'/'+s.slice(4,6)+'/'+s.slice(6,8)
 return h?.length?(data.syncing?'同步中 · ':'')+fmt(h.at(-1))+' – '+fmt(h[0])+' · 已收录 '+new Set(h.map(x=>x.slice(0,8))).size+' 天（含部分时段）':'尚未同步日志'
}
el('info').onclick=()=>show('<h3>数据说明</h3>'+range()+'<p>天凤官方公开段位战日志，按日本时间记录。部分日期可能缺失，月度战绩可查覆盖详情。仅查询本地已同步的文件，不含私房、匿名 NoName 和无法区分的同名记录。</p><p>顺位旁的 PT 为段位战规则分，升降段重置和级位保底可能影响实际余额。当时段位取开局前的记录和此前对局推算值，≈ 表示估算，— 表示信息不足。点开末位对局可选择段位试算。得分列保留原始对局成绩。平均顺位越低越好。一位率为第一名次数除以当前筛选场数。走势从左到右由旧到新，位置越高代表名次越好。</p><a href="https://tenhou.net/sc/raw/" target="_blank" rel="noopener">官方日志与使用说明 ↗</a>')
function buttons(ids){return ids.map(id=>'<button data-user="'+esc(id)+'">'+esc(id)+'</button>').join('')}
const recentKey='tutu.recentPlayers', recentLimit=6
function readRecent(){
 try{
  const stored=JSON.parse(localStorage.getItem(recentKey)||'[]')
  if(Array.isArray(stored))return [...new Set(stored.filter(id=>typeof id==='string'&&id.trim()&&id.length<=60))].slice(0,recentLimit)
 }catch{}
 return []
}
let recentPlayers=readRecent()
function renderRecent(){
 el('recentPlayers').innerHTML=buttons(recentPlayers)||'<span>暂无记录</span>'
 el('clearRecent').hidden=!recentPlayers.length
}
function setRecent(ids){
 recentPlayers=ids.slice(0,recentLimit)
 try{
  if(recentPlayers.length)localStorage.setItem(recentKey,JSON.stringify(recentPlayers))
  else localStorage.removeItem(recentKey)
 }catch{} // Keep the current session usable if persistent storage is full.
 renderRecent()
}
el('clearRecent').onclick=()=>{
 show('<h3>清空查询历史？</h3><p>只移除本机的查询记录，收藏、战绩和 PT 校准不会改变。</p><button id="cancelRecent">取消</button><button id="confirmRecent">确认清空</button>')
 el('cancelRecent').onclick=()=>modal.close()
 el('confirmRecent').onclick=()=>{setRecent([]);modal.close();$('#lookup form input').focus()}
}
renderRecent()
el('favorites').onclick=()=>show('<h3>收藏玩家</h3>'+(buttons(fav)||'在查询结果中点击 ☆ 收藏，玩家将保存在此浏览器。'))
document.addEventListener('click',e=>{
 const id=e.target.dataset.user
 if(id){modal.close();if(leaveLobby())query(id)}
})
function saved(){el('save').textContent=fav.includes(data.id)?'★ 已收藏':'☆ 收藏'}
el('save').onclick=()=>{fav=fav.includes(data.id)?fav.filter(x=>x!==data.id):[data.id,...fav];localStorage.setItem('fav',JSON.stringify(fav));saved()}
$('form').onsubmit=e=>{e.preventDefault();const id=$('input').value.trim();if(id)query(id);else $('input').value=''}
el('home').onclick=()=>{
 if(el('lookup').hidden&&!leaveLobby())return
 if(!data)query('')
 $('#lookup form input').focus({preventScroll:true})
}
async function query(id){
 const ticket=++seq
 refreshState(false,'')
 $('input').value=id
 el('results').hidden=true
 el('status').textContent='正在查询…'
 try{
 const res=await fetch('/api?id='+encodeURIComponent(id))
 const next=await res.json();if(!next.rows)throw Error('invalid response')
 if(ticket!==seq)return
 data=next
 if(!data.hours.length){
  const state=await (await fetch('/archive')).json()
  if(ticket!==seq)return
  el('status').textContent=state.busy?'正在从天凤同步对局，首次使用需要联网。数据就绪后将自动查询。':'暂无本地日志。请联网后重启，或在「历史数据」中导入年度 ZIP。'
  if(state.busy)setTimeout(()=>{if(ticket===seq&&$('input').value===id)query(id)},4000)
  return
 }
 el('status').textContent=data.rows.length?'':range()+'。未找到匹配记录，请核对完整 ID 或检查收录范围。'
 if(!data.id)return
 // Startup, failed searches and background refreshes must not add history.
 if(id&&data.id===id&&data.rows.length)setRecent([id,...recentPlayers.filter(other=>other!==id)])
 el('results').hidden=false
 el('name').textContent=data.id
 el('avatar').textContent=Array.from(data.id)[0]
 el('range').textContent=range()
 fillMonths()
 saved();reset();tab(data.rows.length?0:3)
 }catch(e){if(ticket===seq)el('status').innerHTML='查询失败，请检查本地服务。 <button id="retry">重试</button>';if(ticket===seq)el('retry').onclick=()=>query(id)}
}
function fillMonths(){
 const prev=el('month').value
 const options=months()
 el('month').innerHTML='<option value="">全部月份</option>'+options.map(m=>'<option>'+m+'</option>').join('')
 if(options.includes(prev))el('month').value=prev
}
function refreshState(busy,note,warn=false){
 el('refresh').disabled=busy
 el('refresh').querySelector('span').textContent=busy?'刷新中':'刷新'
 el('refreshNote').classList.toggle('warn',warn)
 el('refreshNote').textContent=note
}
el('refresh').onclick=async()=>{
 const ticket=seq,id=data.id,oldCount=data.rows.length
 refreshState(true,'正在同步近期日志，现有战绩仍可查看…')
 try{
  async function syncState(method){
   const res=await fetch('/refresh',{method,signal:AbortSignal.timeout(12000)})
   if(!res.ok)throw Error('sync')
   return res.json()
  }
  let state=await syncState('POST')
  const queued=/^\d{6}$/.test(state.active)
  const start=Date.now()
  let pending=queued
  while(state.busy&&ticket===seq&&Date.now()-start<120000){
   await new Promise(resolve=>setTimeout(resolve,1000))
   if(ticket!==seq)return
   state=await syncState('GET')
   if(!state.busy&&pending&&ticket===seq){pending=false;state=await syncState('POST')}
  }
  if(ticket!==seq)return
  const response=await fetch('/api?id='+encodeURIComponent(id),{signal:AbortSignal.timeout(60000)})
  const next=await response.json()
  if(ticket!==seq)return
  if(!response.ok||next.id!==id||!next.hours?.length||!Array.isArray(next.rows))throw Error('data')
  data=next
  window.dispatchEvent(new Event('tutu-refreshed'))
  el('range').textContent=range()
  el('status').textContent=data.rows.length?'':'当前玩家暂无对局。'
  fillMonths()
  render()
  if(tabs[1].classList.contains('on'))monthly()
  const diff=data.rows.length-oldCount
  const result=diff>0?'新增 '+diff+' 场对局':'共 '+data.rows.length+' 场对局'
  refreshState(false,state.busy?'仍在同步，已显示当前可用战绩。请稍后再刷新。':
   state.failed?'联网同步未完成，已重新查询本地记录。'+result:'已刷新 · '+result+'。天凤数据按 20 分钟间隔检查。',state.failed)
 }catch{if(ticket===seq)refreshState(false,'刷新失败，已保留上次战绩。请检查本地服务后重试。',true)}
}
el('month').onchange=render;function reset(){el('month').value='';filters.forEach(x=>x.value='');desc=true;render()}
el('clear').onclick=reset
filters.forEach(f=>f.onchange=render)
el('sort').onclick=()=>{desc=!desc;render()}
function chart(list){
 const a=list.slice(0,20).reverse(),n=a.length
 const pts=a.map((r,i)=>[n===1?145:18+266*i/(n-1),5+(r.rank-1)*13])
 return '<div class="chart">顺位走势 · 最近 '+n+' 场<svg viewBox="0 0 290 49" role="img" aria-label="顺位 '+a.map(x=>x.rank).join('、')+'">'+[5,18,31,44].map((y,i)=>'<path d="M16 '+y+'H290" stroke="#ddeae8" stroke-dasharray="4 3"/><text y="'+(y+4)+'" font-size="10" fill="#72838c">'+(i+1)+'</text>').join('')+'<polyline points="'+pts.join(' ')+'" fill="none" stroke="#0eaa88" stroke-width="2.3"/>'+pts.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="3" fill="white" stroke="#07977b" stroke-width="2"/>').join('')+'</svg></div>'
}
function render(){
 const [m,l,k]=filters.map(x=>x.value)
 rows=data.rows.filter(r=>r.time.startsWith(el('month').value)&&(!m||r.rule[0]===m[0])&&(!l||r.rule[2]===(l==='东风'?'東':'南'))&&(!k||r.rank==k)).sort((a,b)=>b.time.localeCompare(a.time))
 const n=rows.length,sum=f=>rows.reduce((s,r)=>s+f(r),0)
 el('stats').innerHTML=[['对局场数',n],['平均顺位',n?(sum(r=>r.rank)/n).toFixed(2):'—'],['一位率',n?(sum(r=>r.rank===1)*100/n).toFixed(1)+'%':'—']].map(([t,v])=>'<div>'+t+'<b>'+v+'</b></div>').join('')+'<div id="currentPt"></div>'+chart(rows)
 renderPt(false)
 if(!desc)rows.reverse()
 el('sort').textContent='对局时间 '+(desc?'↓':'↑')
 page=1;draw()
}
function type(r){return r.rule[0]+'人'+(r.rule[2]==='東'?'东风':'半庄')+' · '+({般:'一般',上:'上级',特:'特上',鳳:'凤凰'}[r.rule[1]]||esc(r.rule[1]))}
function compactRule(rule){
 return rule.replace(/[－-]+$/,'').replace('東','东').replace('鳳','凤')
}
function levelCell(r){
 const label=levels[gameLevels.get(r)]
 if(!label)return '<span class="gameLevel unknown" title="缺少赛前段位记录">—</span>'
 return '<span class="gameLevel" title="根据段位记录和此前对局估算的赛前段位"><span class="estimate">≈</span>'+label+'</span>'
}
function ptLabel(delta,approx=false){
 return (delta===null?'—':(approx?'≈':'')+(delta>0?'+':'')+delta)+' PT'
}
function placement(r){
 const level=gameLevels.get(r),delta=gamePoints(r,level)
 const last=r.rank===r.players.length
 const note=level===20?'天凤位无段位 PT':delta===null?
  (last?'缺少当时段位，点击对局可试算':'此规则暂无 PT 数据'):
  last?'按赛前'+levels[level]+'估算，点击对局可试算':'按桌级、人数和局制计算的顺位奖励'
 return '<span class="placement" title="'+note+'"><em class="r'+r.rank+'">'+r.rank+' 位</em>'+
  '<strong class="gamePt '+color(delta)+'">'+ptLabel(delta,last)+'</strong></span>'
}
function pointsDetail(r){
 const level=gameLevels.get(r),delta=gamePoints(r,level)
 if(level===20)return '天凤位无段位 PT'
 if(r.rank!==r.players.length||gamePoints(r,13)===null)
  return r.rank+' 位　'+ptLabel(delta)
 const minimum=tableMinimum['般上特鳳'.indexOf(r.rule[1])]
 const options=levels.slice(minimum,20).map((label,i)=>'<option value="'+(minimum+i)+'"'+(minimum+i===level?' selected':'')+'>'+label+'</option>').join('')
 return '<div class="ptTrial"><label>赛前段位 <select id="trialLevel"><option value="">请选择</option>'+options+'</select></label>'+
  '<output id="trialPt" for="trialLevel">'+ptLabel(delta,true)+'</output></div>'+
  '<p class="ptNote">'+(delta===null?'公开日志未提供当时段位。':'末位扣分按赛前段位估算。')+'切换段位仅供试算，不会修改校准记录。</p>'
}
function draw(){
 const count=Math.ceil(rows.length/10),offset=(page-1)*10
 el('list').innerHTML=rows.slice(offset,offset+10).map((r,i)=>
  '<button class="grid" data-i="'+(offset+i)+'"><span>'+r.time.replaceAll('-','/')+'</span>'+
  '<span class="gameRule" title="'+type(r)+' · '+esc(r.rule)+'">'+esc(compactRule(r.rule))+'</span>'+
  levelCell(r)+placement(r)+'<b class="'+color(r.score)+'">'+score(r.score)+'</b>'+
  '<span class="opponents">'+r.players.filter(p=>p[0]!==data.id).map(p=>esc(p[0])).join('、')+'</span>'+
  '<span class="duration">'+r.minutes+' 分</span><span class="arrow">›</span></button>'
 ).join('')||'<div class="empty">没有符合条件的对局，请重置筛选。</div>'
 el('pages').innerHTML=count>1?'<button id="prev">上一页</button>'+page+' / '+count+'<button id="next">下一页</button>':'共 '+rows.length+' 场'
 if(count>1)for(const [id,d] of [['prev',-1],['next',1]]){
 el(id).disabled=page+d<1||page+d>count
 el(id).onclick=()=>{page+=d;draw();$('.logs').scrollIntoView()}
 }
}
el('list').onclick=e=>{
 const r=rows[e.target.closest('button')?.dataset.i]
 if(!r)return
 show('<h3>'+type(r)+'</h3>'+r.time+' JST · '+r.minutes+' 分钟'+(r.log?replay(r.log):'')+'<p>规则代码　'+esc(r.rule)+'　·　当时段位　'+levelCell(r)+'</p>'+pointsDetail(r)+r.players.map(([id,s],i)=>'<button class="item" '+(id==='NoName'?'disabled':'data-user="'+esc(id)+'"')+'>'+(i+1)+' 位　'+esc(id)+(id===data.id?'（当前）':'')+'<b class="'+color(s)+'">'+score(s)+'</b></button>').join('')+'<small>点击玩家名称可查询其日志</small>')
 window.openInLibrary?.(r)
 const trial=el('trialLevel')
 if(trial)trial.onchange=()=>{el('trialPt').textContent=ptLabel(trial.value?gamePoints(r,+trial.value):null)}
}


// Desktop messages carry status only. Release URLs and file paths stay in the native updater.
if(location.search!=='?tools'&&desktopBridge&&!window.tutuDesktop){
 const bridge=desktopBridge
 const notes=el('updateNotes'),box=el('updateBox'),action=el('updateAction'),bar=el('updateProgress')
 el('uninstall').hidden=false
 el('uninstall').onclick=()=>bridge.postMessage('uninstall')
 el('hideUpdate').onclick=()=>{box.hidden=true}
 bridge.addEventListener('message',({data:m})=>{
  if(m?.type!=='update')return
  if(m.state==='quiet'){box.hidden=true;return}
  const closed=!m.focus&&box.hidden&&m.state==='download'&&m.percent>0
  const next=m.version?' v'+m.version:''
  const labels={
   checking:['正在检查新版本…','当前版本 v'+m.current],
   latest:['已是最新版本','当前版本 v'+m.current],
   available:['发现新版兔兔'+next,'约 '+m.mb+' MB · 下载后可一键安装并重启，保留战绩和设置。','下载更新','download-update'],
   download:['正在下载'+next+' · '+m.percent+'%','下载期间可继续查询战绩。'],
   ready:['更新已就绪'+next,'已通过 SHA-256 校验。安装将关闭兔兔，完成后自动重启。','安装并重启','apply-update'],
   failed:['更新未完成',m.detail,'重试','check-update']
  }
  const view=labels[m.state]
  if(!view)return
  el('updateTitle').textContent=view[0];el('updateDetail').textContent=view[1]
  action.hidden=!view[2];action.textContent=view[2]||''
  action.disabled=false
  action.onclick=()=>{
   action.disabled=true;bridge.postMessage(view[3])
  }
  bar.hidden=m.state!=='download';bar.value=m.percent||0
  notes.hidden=!['available','download','ready'].includes(m.state)
  if(!notes.hidden){
   const text=m.notes||'发布者未填写更新说明。'
   if(notes.lastChild.textContent!==text)notes.lastChild.textContent=text
   if(m.focus||notes.dataset.version!==m.version)notes.open=true
   notes.dataset.version=m.version
  }
  if(!closed)box.hidden=false
  if(m.focus)box.scrollIntoView({block:'nearest'})
 })
 bridge.postMessage('update-status')
}
