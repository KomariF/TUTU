// All three boards share the app's DOM, typography, keyboard controls and theme.
// Only the period / game filters leave this view. Nickname matching stays local.
const rankings=(()=>{
 const tabs=[...document.querySelectorAll('.rankTabs button')]
 const controls=el('rankFilters'),stage=el('rankStage'),list=el('rankList')
 const notice=el('rankNotice'),retry=el('rankRetry'),refresh=el('rankRefresh')
 const options=[
  {board:'grade',day:'',players:'',from:'',to:'',direction:'',high:false},
  {board:'top',playernum:'4',days:'7',types:'riser',level:'-1',playlength:'-1'},
  {board:'hot',days:'1'}
 ]
 const boards=options.map(filters=>({filters,page:1,term:'',scroll:0}))
 const pageSize=25
 const grade=['新人','9级','8级','7级','6级','5级','4级','3级','2级','1级','初段','二段','三段','四段','五段','六段','七段','八段','九段','十段','天凤位']
 const days=[1,3,7,14,28].map(v=>[v,v+' 天'])
 const metrics=[['riser','PT 增长'],['dropper','PT 损失'],['bee','对局场次'],
  ...[3,5,10,20].map(n=>['max'+n+'games','连续 '+n+' 战最高得分'])]
 const modes=[[4,'四麻'],[3,'三麻']]
 const stamp=seconds=>new Date((seconds+32400)*1000).toISOString().slice(0,16).replace('T',' ').replaceAll('-','/')
 const short=seconds=>stamp(seconds).slice(5)
 const mode=players=>Number(players)===4?'四麻':'三麻'
 const signed=n=>(Number(n)>0?'+':'')+n
 const direction=n=>n>0?'gain':n<0?'drop':''
 let index=0,controller,delay
 const current=()=>boards[index]
 function field(key,label,pairs){
  const selected=current().filters[key]
  return '<select aria-label="'+label+'" data-key="'+key+'">'+pairs.map(([v,title])=>
   '<option value="'+v+'"'+(String(v)===selected?' selected':'')+'>'+title+'</option>').join('')+'</select>'
 }
 function switches(key,label,pairs){
  return '<div class="rankSwitch" role="group" aria-label="'+label+'">'+pairs.map(([v,title])=>
   '<button data-key="'+key+'" value="'+v+'" aria-pressed="'+(String(v)===current().filters[key])+'">'+title+'</button>').join('')+'</div>'
 }
 function filters(){
  const s=current(),f=s.filters
  let html
  if(index===0){
   const dates=[...new Set((s.data?.rows||[]).map(r=>stamp(r.time).slice(0,10)))]
   if(!dates.includes(f.day))f.day=''
   const levels=grade.map((v,i)=>[i,v])
   html=field('day','日期',[['','全部日期'],...dates.map(d=>[d,d])])+
    field('players','人数',[['','全部人数'],...modes])+
    field('direction','升降段',[['','升降段'],['up','升段'],['down','降段']])+
    field('from','原段位',[['','原段位'],...levels.slice(12,20)])+
    field('to','新段位',[['','新段位'],...levels.slice(13)])+
    '<label><input type="checkbox" data-key="high"'+(f.high?' checked':'')+'>仅看新高</label>'
  }else if(index===1){
   html=switches('playernum','人数',modes)+field('types','排行指标',metrics)+
    field('days','统计周期',days)+field('level','桌别',[[-1,'特上和凤凰'],[2,'特上'],[3,'凤凰']])+
    field('playlength','局制',[[-1,'全部局制'],[1,'东风战'],[2,'半庄战']])
  }else html=switches('days','查询周期',days.slice(0,4))
  controls.dataset.board=f.board
  controls.innerHTML=html+'<input id="rankSearch" type="search" aria-label="在榜内查找玩家" placeholder="在榜内查找玩家" maxlength="40">'
  el('rankSearch').value=s.term
 }
 function match(r,s){
  if(s.term&&!r.name.toLowerCase().includes(s.term.trim().toLowerCase()))return false
  if(index!==0)return true
  const f=s.filters
  return (!f.day||stamp(r.time).startsWith(f.day))&&(!f.players||r.players===+f.players)&&
   (!f.from||r.from===+f.from)&&(!f.to||r.to===+f.to)&&(!f.high||r.high)&&
   (!f.direction||(r.to>r.from?'up':'down')===f.direction)
 }
 function position(rank){
  return '<span class="rankNumber place'+rank+'">'+rank+'</span>'
 }
 function row(r){
  const name='<button class="rankPlayer" data-user="'+esc(r.name)+'" title="查看 '+esc(r.name)+' 的战绩">'+esc(r.name)+'</button>'
  if(index===0){
   const trend=r.to-r.from
   return [short(r.time),name,mode(r.players),
    '<b class="'+direction(trend)+'">'+grade[r.from]+' → '+grade[r.to]+'</b>'+(r.high?'<span class="rankNew">新高</span>':''),
    r.games+' 场',r.days+' 天',r.total.toLocaleString('zh-CN')+' 场']
  }
  if(index===2){
   const delta=r.change
   const text=delta==null?'<span class="rankNew">新上榜</span>':delta===0?'持平':
    '<b class="'+direction(delta)+'">'+(delta>0?'↑ ':'↓ ')+Math.abs(delta)+'</b>'
   return [position(r.rank),name,text]
  }
  const games=r.games+' 场'
  const pt='<b class="'+direction(r.pt)+'">'+signed(r.pt)+' PT</b>'
  const metric=r.best!=null?'<b class="bestScore">'+signed(r.best.toFixed(1))+' 分</b>':current().filters.types==='bee'?'<b>'+games+'</b>':pt
  const order=r.seats.map((n,i)=>'<span title="'+(i+1)+' 位">'+n+'</span>').join('<i>/</i>')
  return [position(r.rank),name,metric,r.best==null&&current().filters.types==='bee'?pt:games,'<div class="rankSeats">'+order+'</div>']
 }
 function columns(){
  if(index===0)return ['变动时间','玩家','人数','段位变化','原段场次','原段时长','累计场次']
  if(index===2)return ['名次','玩家','排名变化']
  const f=current().filters
  return ['名次','玩家',metrics.find(([v])=>v===f.types)[1],f.types==='bee'?'累计 PT':'对局场次',f.playernum==='4'?'一 / 二 / 三 / 四位':'一 / 二 / 三位']
 }
 function paint(){
  const s=current(),d=s.data
  if(!d)return
  const rows=d.rows.filter(r=>match(r,s))
  const pages=Math.max(1,Math.ceil(rows.length/pageSize))
  s.page=Math.min(s.page,pages)
  const start=(s.page-1)*pageSize
  const range=index===0?'日本时间 JST':index===1?short(d.start)+' – '+short(d.end)+' JST':'按 Nodocchi 站内查询热度排序'
  el('rankMeta').innerHTML='<span>'+range+'</span><span>'+rows.length.toLocaleString('zh-CN')+' 条 · '+short(d.fetched/1000).slice(-5)+' JST 获取</span>'
  const labels=columns()
  const header=labels.map(t=>'<th scope="col">'+t+'</th>').join('')
  const body=rows.slice(start,start+pageSize).map(r=>'<tr>'+row(r).map((v,i)=>'<td data-label="'+labels[i]+'">'+v+'</td>').join('')+'</tr>').join('')
  list.innerHTML=body?'<table class="board'+index+'" aria-label="'+tabs[index].textContent+'"><thead><tr>'+header+'</tr></thead><tbody>'+body+'</tbody></table>':
   '<div class="rankEmpty">'+(s.term?'当前榜单中未找到该玩家。':'当前筛选条件下暂无记录。')+'</div>'
  el('rankPages').innerHTML=pages===1?'':'<button data-p="1" '+(s.page===1?'disabled':'')+'>首页</button><button data-p="'+(s.page-1)+'" '+(s.page===1?'disabled':'')+'>上一页</button><span>'+s.page+' / '+pages+'</span><button data-p="'+(s.page+1)+'" '+(s.page===pages?'disabled':'')+'>下一页</button><button data-p="'+pages+'" '+(s.page===pages?'disabled':'')+'>末页</button>'
  stage.hidden=false
 }
 function status(message='',failed=false){
  notice.hidden=!message
  notice.querySelector('p').textContent=message
  retry.hidden=!failed
 }
 function cancel(){
  clearTimeout(delay)
  controller?.abort()
  controller=null
  refresh.disabled=false
  stage.removeAttribute('aria-busy')
 }
 function unavailable(message){
  const s=current()
  if(s.data)paint()
  status(message+(s.data?' 正在显示上次获取的记录。':''),true)
 }
 async function load(force=false){
  cancel()
  const s=current(),q=new URLSearchParams(index===0?{board:'grade'}:s.filters)
  const key=q.toString()
  if(s.key!==key){s.key=key;s.data=null}
  stage.hidden=!s.data
  if(!s.data)list.replaceChildren()
  else paint()
  if(!navigator.onLine){unavailable('当前离线，联网后可重试。');return}
  if(!force&&s.data&&!s.data.stale&&Date.now()-s.data.fetched<300000){status();return}
  const task=controller=new AbortController()
  if(force)q.set('refresh','1')
  refresh.disabled=true
  stage.setAttribute('aria-busy','true')
  status('正在获取'+tabs[index].textContent+'…')
  try{
   const response=await fetch('/rankings?'+q,{headers:{'X-Tutu-Board':'1'},signal:task.signal})
   const data=await response.json()
   if(controller!==task)return
   if(!response.ok||!data.ok){
    unavailable(data.reason==='offline'?'当前离线，联网后可重试。':'暂时无法获取榜单。')
    return
   }
   s.data=data
   if(index===0){
    const previouslyFocused=document.activeElement===el('rankSearch')
    filters()
    if(previouslyFocused)el('rankSearch').focus({preventScroll:true})
   }
   paint()
   if(data.stale)unavailable('更新失败。')
   else status()
  }catch{
   if(controller===task)unavailable('无法连接榜单服务。')
  }finally{
   if(controller===task)cancel()
  }
 }
 function select(i){
  index=i
  tabs.forEach((tab,n)=>tab.setAttribute('aria-pressed',String(n===i)))
  el('rankExternal').href='https://nodocchi.moe/tenhoulog/'+['gradechanges','varity','querylog'][i]+'.html'
  filters()
  load()
 }
 function change(target){
  const s=current()
  s.filters[target.dataset.key]=target.type==='checkbox'?target.checked:target.value
  s.page=1
  if(index===0){paint();return}
  if(target.tagName==='BUTTON'){
   for(const b of target.parentElement.children)b.setAttribute('aria-pressed',String(b===target))
  }
  // Combine quick changes to table, period and metric into a single request.
  cancel()
  s.data=null
  stage.hidden=true
  refresh.disabled=true
  status('正在获取'+tabs[index].textContent+'…')
  delay=setTimeout(()=>load(),180)
 }
 controls.onchange=e=>{if(e.target.dataset.key)change(e.target)}
 controls.onclick=e=>{if(e.target.tagName==='BUTTON')change(e.target)}
 controls.oninput=e=>{
  if(e.target.id!=='rankSearch')return
  const s=current()
  s.term=e.target.value;s.page=1;paint()
 }
 el('rankPages').onclick=e=>{
  if(!e.target.dataset.p)return
  current().page=+e.target.dataset.p
  paint();el('rankFilters').scrollIntoView({block:'start'})
 }
 tabs.forEach((tab,n)=>tab.onclick=()=>{if(n!==index)select(n)})
 retry.onclick=refresh.onclick=()=>load(true)
 return {
  open(){select(index);window.scrollTo(0,current().scroll)},
  close(){current().scroll=scrollY;cancel()}
 }
})()
