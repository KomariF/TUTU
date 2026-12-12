const $=s=>document.querySelector(s), el=id=>$('#'+id)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const score=n=>(n>0?'+':'')+n.toFixed(1),color=n=>n>0?'plus':n<0?'minus':''
let data,rows,page=1,desc=true,seq=0
const filters=['mode','lengthFilter','rank'].map(el), modal=$('dialog')
let fav=JSON.parse(localStorage.getItem('fav')||'[]')
function show(html){$('article').innerHTML=html;modal.showModal()}
el('close').onclick=()=>modal.close()
function stamp(s){return s.slice(0,4)+'/'+s.slice(4,6)+'/'+s.slice(6,8)+' '+s.slice(8)+':00'}
function range(){
 const h=data?.hours
 const fmt=s=>s.slice(0,4)+'/'+s.slice(4,6)+'/'+s.slice(6,8)
 return h?.length?(data.syncing?'同步中 · ':'')+fmt(h.at(-1))+' – '+fmt(h[0])+' · 已收录 '+new Set(h.map(x=>x.slice(0,8))).size+' 天（含部分时段）':'尚未同步日志'
}
el('info').onclick=()=>show('<h3>数据说明</h3>'+range()+'<p>天凤官方公开段位战日志，按日本时间记录。部分日期可能缺失，月度战绩可查覆盖详情。仅查询本地已同步的文件，不含私房、匿名 NoName 和无法区分的同名记录。</p><p>得分为日志记录的单局成绩，并非段位 PT。平均顺位越低越好。一位率为第一名次数除以当前筛选场数。走势从左到右由旧到新，位置越高代表名次越好。</p><a href="https://tenhou.net/sc/raw/" target="_blank" rel="noopener">官方日志与使用说明 ↗</a>')
function buttons(ids){return ids.map(id=>'<button data-user="'+esc(id)+'">'+esc(id)+'</button>').join('')}
el('favorites').onclick=()=>show('<h3>收藏玩家</h3>'+(buttons(fav)||'在查询结果中点击 ☆ 收藏，玩家将保存在此浏览器。'))
document.addEventListener('click',e=>{
 const id=e.target.dataset.user
 if(id){modal.close();query(id)}
})
function saved(){el('save').textContent=fav.includes(data.id)?'★ 已收藏':'☆ 收藏'}
el('save').onclick=()=>{fav=fav.includes(data.id)?fav.filter(x=>x!==data.id):[data.id,...fav];localStorage.setItem('fav',JSON.stringify(fav));saved()}
$('form').onsubmit=e=>{e.preventDefault();const id=$('input').value.trim();if(id)query(id);else $('input').value=''}
el('home').onclick=()=>query('')
async function query(id){
 const ticket=++seq
 $('input').value=id
 el('results').hidden=true
 el('status').textContent='正在查询…'
 try{
 const res=await fetch('/api?id='+encodeURIComponent(id))
 const next=await res.json();if(!next.rows)throw Error('invalid response')
 if(ticket!==seq)return
 data=next
 el('examples').innerHTML=data.examples.length?'试试查询'+buttons(data.examples):''
 if(!data.hours.length){
  const state=await (await fetch('/archive')).json()
  if(ticket!==seq)return
  el('status').textContent=state.busy?'正在从天凤同步对局，首次使用需要联网。数据就绪后将自动查询。':'暂无本地日志。请联网后重启，或在「历史数据」中导入年度 ZIP。'
  if(state.busy)setTimeout(()=>{if(ticket===seq&&$('input').value===id)query(id)},4000)
  return
 }
 el('status').textContent=data.rows.length?'':range()+'。未找到匹配记录，请核对完整 ID 或检查收录范围。'
 if(!data.id)return
 el('results').hidden=false
 el('name').textContent=data.id
 el('avatar').textContent=Array.from(data.id)[0]
 el('range').textContent=range()
 el('month').innerHTML='<option value="">全部月份</option>'+months().map(m=>'<option>'+m+'</option>').join('')
 saved();reset();tab(data.rows.length?0:3)
 }catch(e){if(ticket===seq)el('status').innerHTML='查询失败，请检查本地服务。 <button id="retry">重试</button>';if(ticket===seq)el('retry').onclick=()=>query(id)}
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
 renderPt()
 if(!desc)rows.reverse()
 el('sort').textContent='对局时间 '+(desc?'↓':'↑')
 page=1;draw()
}
function type(r){return r.rule[0]+'人'+(r.rule[2]==='東'?'东风':'半庄')+' · '+({般:'一般',上:'上级',特:'特上',鳳:'凤凰'}[r.rule[1]]||esc(r.rule[1]))}
function draw(){
 const count=Math.ceil(rows.length/10),offset=(page-1)*10
 el('list').innerHTML=rows.slice(offset,offset+10).map((r,i)=>'<button class="grid" data-i="'+(offset+i)+'"><span>'+r.time.replaceAll('-','/')+'</span><span>'+type(r)+'</span><span><em class="r'+r.rank+'">'+r.rank+' 位</em></span><b class="'+color(r.score)+'">'+score(r.score)+'</b><span>'+r.players.filter(p=>p[0]!==data.id).map(p=>esc(p[0])).join('、')+'</span><span>'+r.minutes+' 分</span><span class="arrow">›</span></button>').join('')||'<div class="empty">没有符合条件的对局，请重置筛选。</div>'
 el('pages').innerHTML=count>1?'<button id="prev">上一页</button>'+page+' / '+count+'<button id="next">下一页</button>':'共 '+rows.length+' 场'
 if(count>1)for(const [id,d] of [['prev',-1],['next',1]]){
 el(id).disabled=page+d<1||page+d>count
 el(id).onclick=()=>{page+=d;draw();$('.logs').scrollIntoView()}
 }
}
el('list').onclick=e=>{
 const r=rows[e.target.closest('button')?.dataset.i]
 if(r)show('<h3>'+type(r)+'</h3>'+r.time+' JST · '+r.minutes+' 分钟'+(r.log?replay(r.log):'')+'<p>规则代码　'+esc(r.rule)+'</p>'+r.players.map(([id,s],i)=>'<button class="item" '+(id==='NoName'?'disabled':'data-user="'+esc(id)+'"')+'>'+(i+1)+' 位　'+esc(id)+(id===data.id?'（当前）':'')+'<b class="'+color(s)+'">'+score(s)+'</b></button>').join('')+'<small>点击玩家名称可查询其日志</small>')
}

