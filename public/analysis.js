const panel=el('analysis'), tabs=[...document.querySelectorAll('#tabs button')]
const months=()=>[...new Set(data.hours.map(x=>x.slice(0,4)+'-'+x.slice(4,6)))]
function tab(i){
 tabs.forEach((b,j)=>b.classList.toggle('on',i===j))
 el('standard').hidden=!!i;panel.hidden=!i
 if(i===1)monthly()
 if(i===2)danPage()
 if(i===3)viewer()
}
tabs.forEach((b,i)=>b.onclick=()=>tab(i))
function scope(title){
 panel.innerHTML='<div class="bar"><h3>'+title+'</h3><select id="scope" aria-label="分析人数"><option value="">全部人数</option><option value="四">四人</option><option value="三">三人</option></select></div><div id="report"></div>'
}
function coverage(m){
 const dates=data.hours.filter(x=>x.startsWith(m.replace('-','')))
 const n=new Date(+m.slice(0,4),+m.slice(5),0).getDate()
 const partial=[],missing=[]
 for(let i=1;i<=n;i++){
 const files=dates.filter(x=>+x.slice(6,8)===i)
 if(!files.length)missing.push(i)
 else if(files[0].length===10)partial.push(i+' 日 '+files.length+' 小时文件')
 }
 return '<details><summary>'+m+'　'+(n-missing.length)+' / '+n+' 天有记录'+(partial.length?' · 含小时文件':'')+'</summary>没有文件的日期　'+(missing.join('、')||'无')+'<br>'+partial.join('，')+'</details>'
}
function monthly(){
 scope('月度战绩')
 const draw=()=>{
 const all=data.rows.filter(r=>r.rule.startsWith(el('scope').value))
 el('report').innerHTML='<p>按开局时间（日本时间）统计。点击月份查看对应日志。</p>'+months().map(m=>{
 const a=all.filter(r=>r.time.startsWith(m)),n=a.length,sum=k=>a.reduce((s,r)=>s+r[k],0)
 const pct=f=>n?(a.filter(f).length/n*100).toFixed(1)+'%':'—'
 return '<button class="monthRow" data-month="'+m+'"><strong>'+m+' ›</strong><span>对局<b>'+n+' 场</b></span><span>平均顺位<b>'+(n?(sum('rank')/n).toFixed(2):'—')+'</b></span><span>一位率<b>'+pct(r=>r.rank===1)+'</b></span><span>末位率<b>'+pct(r=>r.rank===r.players.length)+'</b></span><span>累计得分<b class="'+color(sum('score'))+'">'+(n?score(sum('score')):'—')+'</b></span></button>'
 }).join('')+'<h4>文件覆盖情况</h4><p>小时文件可能仍有补录。仅统计本机实际收录的对局。</p>'+months().map(coverage).join('')
 el('report').querySelectorAll('[data-month]').forEach(b=>b.onclick=()=>{
 const mode=el('scope').value
 reset();el('month').value=b.dataset.month;el('mode').value=mode?mode+'人':'';render();tab(0)
 })
 }
 el('scope').onchange=draw;draw()
}
const levels=['新人','9级','8级','7级','6级','5级','4级','3级','2级','1级','初段','二段','三段','四段','五段','六段','七段','八段','九段','十段','天凤位']
const historyKey=id=>'dan:'+id
function records(id){return JSON.parse(localStorage.getItem(historyKey(id))||'[]')}
function record(id,obj){
 const a=records(id).filter(x=>x.date!==obj.date||x.mode!==obj.mode||x.source!==obj.source)
 a.push(obj);a.sort((x,y)=>y.date.localeCompare(x.date))
 localStorage.setItem(historyKey(id),JSON.stringify(a))
}
// 天凤段级位制 https://tenhou.net/man/ 。按 levels 的顺序排列。
const ptTargets=[20,20,20,20,40,60,80,100,100,100,400,800,1200,1600,2000,2400,2800,3200,3600,4000]
const ptModes=['四人','三人']
const tableMinimum=[0,0,13,16]
const gameLevels=new WeakMap()
function gamePoints(r,level){
 const table='般上特鳳'.indexOf(r.rule[1]),four=r.rule[0]==='四'
 if(!/^[三四][般上特鳳][東南]/.test(r.rule)||level===20||
    !Number.isInteger(r.rank)||r.rank<1||r.rank>(four?4:3))return null
 const factor=r.rule[2]==='南'?1.5:1
 if(r.rank===1)return (four?[20,40,50,60]:[30,50,70,90])[table]*factor
 if(r.rank===2)return four?[10,10,20,30][table]*factor:0
 if(four&&r.rank===3)return 0
 if(!Number.isInteger(level)||level<0||level>=20)return null
 return level<=7?0:-10*(level-7)*factor
}
// Walk the unfiltered log in order. A calibration only affects games played afterwards.
function currentPoints(games,mode,history){
 const snapshots=history.filter(x=>x.mode===mode).map(x=>({...x,at:x.date.replace(/时$/,'')}))
  .sort((a,b)=>a.at.localeCompare(b.at))
 const rounds=games.filter(r=>r.rule[0]===mode[0]).sort((a,b)=>a.time.localeCompare(b.time))
 let level=0,pt=0,estimated=true,index=0,calibrated=false
 if(rounds.length&&rounds[0].rule[1]!=='般'){level=undefined;pt=null}
 function applySnapshots(time){
  while(index<snapshots.length&&(!time||snapshots[index].at<time)){
   const s=snapshots[index++]
   if(Number.isInteger(s.pt)){pt=s.pt;estimated=false;calibrated=true}
   else if(level!==s.level||!calibrated)pt=null
   level=s.level
  }
 }
 for(const r of rounds){
  applySnapshots(r.time)
  const table='般上特鳳'.indexOf(r.rule[1])
  if(level<tableMinimum[table]){level=undefined;pt=null}
  gameLevels.set(r,level)
  if(level===20||pt===null)continue
  const delta=gamePoints(r,level)
  if(delta===null){level=undefined;pt=null;continue}
  pt+=delta
  estimated=true
  // 级位不会降级。升降段后丢弃溢出分，从新段位的初始值开始。
  if(level<10)pt=Math.max(0,pt)
  if(pt>=ptTargets[level]||pt<0){
   level+=pt<0?-1:1
   pt=level>=10&&level<20?ptTargets[level]/2:0
  }
 }
 applySnapshots()
 return {level:level??snapshots.at(-1)?.level,pt,estimated:pt!==null&&estimated}
}
function renderPt(redraw=true){
 const history=records(data.id)
 const values=ptModes.map(mode=>currentPoints(data.rows,mode,history))
 const box=el('currentPt')
 box.innerHTML='<span>当前 PT</span><span class="ptHint">'+(values.some(x=>x.estimated)?'估算 · ':'')+'校准 ›</span>'+
 values.map(({level,pt},i)=>{
  const target=ptTargets[level]
  const label=levels[level]??'待校准'
  const progress=pt!==null&&target&&(level||pt)
  const note=progress?'还差 '+(target-pt)+' PT 升至'+levels[level+1]:pt===null?'历史不足，请校准':''
  const amount=progress?'<span class="ptAmount" style="--progress:'+100*pt/target+'%">'+pt+'/'+target+'</span>':''
  return '<button type="button" title="'+note+'" data-pt="'+i+'">'+ptModes[i][0]+'麻 <span>'+label+'</span>'+amount+'</button>'
 }).join('')
 box.onclick=e=>editPt(+(e.target.closest('button')?.dataset.pt??0),values)
 if(redraw&&rows)draw()
}
function editPt(i,values){
 const mode=ptModes[i],{level,pt}=values[i]
 show('<h3>'+esc(data.id)+' · 校准当前 PT</h3><div class="ptSwitch">'+ptModes.map((m,j)=>'<button aria-pressed="'+(i===j)+'">'+m[0]+'麻</button>').join('')+'</div>'+
 '<form id="ptEdit"><label>段位<select id="ptLevel" required><option value="">请选择</option>'+levels.map((name,j)=>'<option value="'+j+'">'+name+'</option>').join('')+'</select></label>'+
 '<label id="ptField">当前 PT<br><input id="ptValue" type="number" min="0" required inputmode="numeric"><span id="ptLimit"></span></label><button>保存</button></form>'+
 '<p>公开日志不含当前 PT。默认从新人起算，未收录对局的模式暂按新人显示。记录不全时，估算可能有偏差。</p><p>请填写天凤大厅当前数值。校准保存在本浏览器，之后按新对局继续推算。可在「段位分析」中删除校准记录。</p>')
 document.querySelectorAll('.ptSwitch button').forEach((b,j)=>b.onclick=()=>editPt(j,values))
 const select=el('ptLevel'),input=el('ptValue')
 select.value=level??''
 select.onchange=()=>{
  const target=ptTargets[select.value]
  input.disabled=el('ptField').hidden=!target
  input.max=target?target-1:''
  input.value=select.value===String(level)?pt??'':select.value==='0'?0:''
  el('ptLimit').textContent=target?' / '+target:''
 }
 select.onchange()
 el('ptEdit').onsubmit=e=>{
  e.preventDefault()
  const date=new Date(Date.now()+32400000).toISOString().slice(0,16).replace('T',' ')
  record(data.id,{date,mode,level:+select.value,pt:input.disabled?0:input.valueAsNumber,source:'PT 校准'})
  modal.close()
  renderPt()
 }
}
function stability(a,compact=false){
 const t='般上特鳳'.indexOf(a[0].rule[1]),four=a[0].players.length===4
 const counts=Array.from({length:four?4:3},(_,i)=>a.filter(r=>r.rank===i+1).length)
 const x=(four?[20,40,50,60]:[30,50,70,90])[t],y=four?[10,10,20,30][t]:0
 const last=counts.at(-1)
 const estimate=last&&t>=0?((counts[0]*x+counts[1]*y)/last-20)/10:null
 const v=estimate===null?'—':estimate>10?'天凤位':estimate.toFixed(2)+' 段'
 if(compact)return v
 const perMonth=Object.entries(Object.groupBy(a,r=>r.time.slice(0,7))).sort((a,b)=>b[0].localeCompare(a[0]))
 const breakdown=perMonth.length>1?'<details><summary>每月估值</summary>'+perMonth.map(([m,items])=>'<div class="item">'+m+'　'+items.length+' 场<b>'+stability(items,true)+'</b></div>').join('')+'</details>':''
 return '<div class="stable"><b>'+type(a[0])+'</b><strong>'+v+'</strong><div>'+a.length+' 场 · '+counts.join(' / ')+' <br>'+(last?(a.length<100?'样本较少，波动较大':'各顺位次数，按名次排列'):'暂无末位，无法估算')+'</div>'+breakdown+'</div>'
}
function danPage(){
 scope('安定段位')
 el('scope').insertAdjacentHTML('beforebegin','<select id="period" aria-label="段位月份"><option value="">全部月份</option>'+months().map(m=>'<option>'+m+'</option>').join('')+'</select>')
 const draw=()=>{
 const a=data.rows.filter(r=>r.rule.startsWith(el('scope').value)&&r.time.startsWith(el('period').value))
 const groups=Object.groupBy(a,r=>r.rule.slice(0,3))
 const list=records(data.id)
 el('report').innerHTML='<p>按人数、桌级和局制分别估算。下方数字按一位至末位排列。</p><div class="cards">'+(Object.values(groups).map(group=>stability(group)).join('')||'当前条件下没有对局')+'</div><details><summary>如何计算安定段位？</summary>（（一位次数 × A + 二位次数 × B）÷ 末位次数 − 20）÷ 10。按一般、上级、特上、凤凰顺序，四麻 A 为 20、40、50、60，B 为 10、10、20、30。三麻 A 为 30、50、70、90，B 均为 0。超过十段显示为天凤位，仅代表估值。<a href="https://tenhou.net/man/" target="_blank" rel="noopener">官方说明 ↗</a></details><h3>实际段位变化</h3><p>公开成绩不含段位。可在牌谱检视导入本人的文件，或手动记录。以下显示本机保存的全部日期。</p><div class="entry"><input id="when" aria-label="记录日期" type="date"><select id="kind" aria-label="段位人数"><option>四人</option><option>三人</option></select><select id="level" aria-label="段位">'+levels.map((x,i)=>'<option value="'+i+'">'+x+'</option>').join('')+'</select><button id="add">保存段位</button></div><div id="timeline"></div>'
 el('when').value=new Date(Date.now()+32400000).toISOString().slice(0,10)
 el('add').onclick=()=>{
 if(!el('when').value)return el('when').focus()
 record(data.id,{date:el('when').value,mode:el('kind').value,level:+el('level').value,source:'手动'})
 draw()
 }
 renderPt()
 el('timeline').innerHTML=['四人','三人'].filter(k=>k.startsWith(el('scope').value)).map(k=>{
 const a=list.filter(x=>x.mode===k)
 if(!a.length)return ''
 return '<h4>'+k+' · '+levels[a.at(-1).level]+' → '+levels[a[0].level]+'</h4>'+rankChart(a)+a.map((x,i)=>'<div class="item">'+esc(x.date)+'　'+levels[x.level]+(Number.isInteger(x.pt)&&ptTargets[x.level]?' '+x.pt+'/'+ptTargets[x.level]:'')+'　'+esc(x.source)+'<b>'+(a[i+1]?x.level>a[i+1].level?'↑ 升段':x.level<a[i+1].level?'↓ 降段':'持平':'首次记录')+'</b><button data-remove="'+list.indexOf(x)+'">删除</button></div>').join('')
 }).join('')||'<p>暂无段位快照</p>'
 el('timeline').querySelectorAll('button').forEach(b=>b.onclick=()=>{list.splice(+b.dataset.remove,1);localStorage.setItem(historyKey(data.id),JSON.stringify(list));draw()})
 }
 el('scope').onchange=el('period').onchange=draw;draw()
}
function replay(log){return '<a class="watch" target="_blank" rel="noopener noreferrer" href="https://tenhou.net/0/?log='+encodeURIComponent(log)+'">天凤回放 ↗</a>'}
function viewer(){
 const logs=data.rows.filter(r=>r.log).sort((a,b)=>b.time.localeCompare(a.time))
 panel.innerHTML='<h3>牌谱检视</h3><p>已关联 '+logs.length+' 场凤凰桌对局。官方回放在新标签页打开，其他对局可导入本地牌谱。</p><label class="upload">打开本地牌谱　<input type="file" multiple id="files" accept=".xml,.mjlog,.gz"></label><div id="local"></div>'+logs.map(r=>'<div class="item">'+r.time+'　'+type(r)+'<b>'+r.rank+' 位</b>'+replay(r.log)+'</div>').join('')
 const out=el('local'),id=data.id
 el('files').onchange=async e=>{
 out.innerHTML=''
 for(const file of e.target.files){
 try{
 const buf=await file.arrayBuffer()
 const xml=new Uint8Array(buf)[0]===31?await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text():new TextDecoder().decode(buf)
 const doc=new DOMParser().parseFromString(xml,'application/xml'),un=doc.querySelector('UN[dan]')
 if(!un||doc.querySelector('parsererror')||!doc.querySelector('INIT'))throw Error()
 const names=[0,1,2,3].map(i=>decodeURIComponent(un.getAttribute('n'+i)||'')).filter(Boolean)
 const levelsInGame=un.getAttribute('dan').split(',').map(Number)
 const seat=names.indexOf(id),level=levelsInGame[seat]
 const key=(doc.querySelector('TAIKYOKU')?.getAttribute('log')||'')+' '+file.name
 const date=key.match(/(\d{4})(\d\d)(\d\d)(\d\d)gm/)?.slice(1)
 const box=document.createElement('div')
 box.className='localGame'
 box.innerHTML='<h4>'+esc(file.name)+'</h4>'+names.map((x,i)=>esc(x)+' · '+(levels[levelsInGame[i]]||'未知')).join('　')+'<details open><summary>逐局结果</summary></details>'
 let current=''
 for(const tag of doc.querySelectorAll('INIT,AGARI,RYUUKYOKU')){
 const attr=k=>tag.getAttribute(k)
 if(tag.tagName==='INIT'){
 const [n,h]=attr('seed').split(',').map(Number)
 current='东南西北'[Math.floor(n/4)]+(n%4+1)+' 局 · '+h+' 本场'
 }else{
 const pts=(attr('sc')||'').split(',').map(Number)
 const result=tag.tagName==='AGARI'?names[+attr('who')]+(attr('who')===attr('fromWho')?' 自摸':' 荣和 · '+names[+attr('fromWho')]+' 放铳'):'流局'
 box.querySelector('details').insertAdjacentHTML('beforeend','<p>'+esc(current)+'　'+esc(result)+'<br>'+names.map((x,i)=>esc(x)+' '+(pts[i*2+1]>0?'+':'')+(pts[i*2+1]||0)*100).join('　')+'</p>')
 }
 }
 if(seat>=0&&id!=='NoName'&&levels[level]&&names.filter(x=>x===id).length===1){
 box.insertAdjacentHTML('beforeend','<input type="date" aria-label="牌谱日期"><button class="watch">保存 '+levels[level]+' 到段位变化</button>')
 const input=box.querySelector('input')
 if(date)input.value=date.slice(0,3).join('-')
 box.querySelector('button').onclick=e=>{
 if(!input.value)return input.focus()
 record(id,{date:input.value+(date?' '+date[3]+'时':''),mode:names.length===3?'三人':'四人',level,source:'牌谱'})
 if(id===data.id)renderPt()
 e.target.textContent='已保存'
 }
 }
 addSteps(box,doc,names);out.append(box)
 }catch{out.insertAdjacentHTML('beforeend','<p>'+esc(file.name)+' 无法识别，请选择天凤 XML 或压缩的 mjlog 文件。</p>')}
 }
 }
}

let timer
el('archives').onclick=async()=>{
 clearTimeout(timer)
 show('<h3>历史数据</h3><p>补齐选定月份的段位战和凤凰桌牌谱索引。同步期间可继续查询，完成后请重新查询玩家。</p><div id="archiveControls"></div><p>更早年份可将天凤年度 ZIP 拖到项目目录中的 import-year.cmd。请保留压缩包原样。</p><a href="https://tenhou.net/sc/raw/" target="_blank" rel="noopener">天凤官方年度归档 ↗</a>')
 if(window.chrome?.webview){
 const button=document.createElement('button')
 button.className='watch'
 button.textContent='导入年度 ZIP'
 button.onclick=()=>window.chrome.webview.postMessage('import-year')
 el('archiveControls').nextElementSibling.replaceChildren(button)
 }
 async function refresh(){
 const box=el('archiveControls')
 if(!box||!modal.open)return
 try{
 const a=await (await fetch('/archive')).json()
 if(a.busy){
 box.textContent=(a.active||'近期数据')+' 同步中，请稍候…'
 timer=setTimeout(refresh,5000)
 }else if(!a.months.length)box.textContent='暂无官方索引，请联网后重启，或导入年度 ZIP。'
 else{
 box.innerHTML='<select aria-label="历史月份">'+a.months.map(m=>'<option value="'+m+'">'+m.slice(0,4)+' 年 '+m.slice(4)+' 月</option>').join('')+'</select><button class="watch">同步此月</button><p>'+esc(a.message)+'</p>'
 box.querySelector('button').onclick=async e=>{
 e.target.disabled=true
 try{await fetch('/archive?month='+box.querySelector('select').value,{method:'POST'});refresh()}catch{box.textContent='连接中断，请重试'}
 }
 }
 }catch{box.textContent='本机服务未连接'}
 }
 refresh()
}
function rankChart(a){
 if(a.length<2)return ''
 const low=Math.min(...a.map(x=>x.level)),high=Math.max(...a.map(x=>x.level))
 const points=a.slice().reverse().map((v,i)=>[54+i*394/(a.length-1),high===low?55:94-78*(v.level-low)/(high-low)])
 return '<svg viewBox="0 0 470 116" style="max-width:650px;width:100%" role="img" aria-label="段位记录从左至右按时间排列">'+[...new Set([high,low])].map(k=>{
 const y=high===low?55:k===high?16:94
 return '<path d="M50 '+y+'H460" stroke="#c9dfdb" stroke-dasharray="3 4"/><text x="3" y="'+(y+5)+'" fill="#506473" font-size="13">'+levels[k]+'</text>'
 }).join('')+'<polyline points="'+points.join(' ')+'" stroke="#00876a" stroke-width="2.5" fill="none"/>'+points.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="4" fill="#00876a"><title>'+esc(a.at(-1-i).date)+' '+levels[a.at(-1-i).level]+'</title></circle>').join('')+'</svg>'
}
function tileLabel(id,red){
 const k=Math.floor(Number(id)/4)
 if(k>=27)return ['东','南','西','北','白','發','中'][k-27]||'？'
 return (red&&[16,52,88].includes(+id)?'赤':'')+(k%9+1)+['万','筒','索'][Math.floor(k/9)]
}
function addSteps(box,doc,names){
 const red=!(Number(doc.querySelector('GO')?.getAttribute('type'))&2)
 const rounds=[]
 for(const tag of doc.documentElement.children){
 const attr=k=>tag.getAttribute(k),name=tag.tagName
 if(name==='INIT'){
 const [n,h]=attr('seed').split(',').map(Number)
 rounds.push({title:'东南西北'[Math.floor(n/4)]+(n%4+1)+' 局 · '+h+' 本场',events:[]})
 continue
 }
 if(!rounds.length)continue
 const events=rounds.at(-1).events
 const m=name.match(/^([TUVWDEFG])(\d+)$/i)
 if(m){
 const seat='TUVWDEFG'.indexOf(m[1].toUpperCase())
 events.push([names[seat%4],seat<4?'摸牌':'打牌',tileLabel(m[2],red)])
 }else if(name==='REACH'&&attr('step')==='1')events.push([names[+attr('who')],'立直',''])
 else if(name==='N'){
 const code=Number(attr('m'))
 events.push([names[+attr('who')],code&4?'吃':code&8?'碰':code&16?'加杠':code&32?'拔北':code&3?'明杠':'暗杠',''])
 }else if(name==='DORA')events.push(['','宝牌指示',tileLabel(attr('hai'),red)])
 else if(name==='AGARI')events.push([names[+attr('who')],attr('who')===attr('fromWho')?'自摸':'荣和',tileLabel(attr('machi'),red)])
 else if(name==='RYUUKYOKU')events.push(['','流局',''])
 }
 if(!rounds.some(r=>r.events.length))return
 const step=document.createElement('div')
 step.innerHTML='<div class="entry"><select aria-label="选择牌局">'+rounds.map((r,i)=>'<option value="'+i+'">'+esc(r.title)+'</option>').join('')+'</select><button>上一步</button><button>下一步</button></div><input type="range" min="1" style="width:100%" aria-label="牌谱进度"><div class="events"></div>'
 const [prev,next]=step.querySelectorAll('button'),select=step.querySelector('select'),slider=step.querySelector('input')
 function paint(n){
 const a=rounds[+select.value].events
 slider.max=a.length;slider.value=n
 next.disabled=n>=a.length;prev.disabled=n<=1
 step.querySelector('.events').innerHTML=a.slice(Math.max(0,n-4),n).map(([who,action,tile],i)=>'<div class="item">'+(Math.max(0,n-4)+i+1)+'　'+esc(who)+'　'+action+'<b>'+tile+'</b></div>').join('')
 }
 select.onchange=()=>paint(1)
 slider.oninput=()=>paint(+slider.value)
 prev.onclick=()=>paint(+slider.value-1)
 next.onclick=()=>paint(+slider.value+1)
 paint(1);box.append(step)
}
