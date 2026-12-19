// Only ordinary ranked tables. Keep public summaries even when no replay survived.
function careerRule(row){
 if(row.shared||!row.players.length)return ''
 const n=row.players.length,mode=n===4?'四':'三'
 if(!row.log)return new RegExp('^'+mode+'[般上特鳳][東南]').test(row.rule)?row.rule.slice(0,3):''
 const parts=row.log.match(/^20\d{8}gm-([a-f0-9]{4})-0000-[a-z0-9]{8,24}$/i)
 if(!parts)return ''
 const flags=parseInt(parts[1],16)
 if(!(flags&1)||flags>=256||n!==(flags&16?3:4))return ''
 return mode+'般上特鳳'[(flags&128?1:0)+(flags&32?2:0)]+(flags&8?'南':'東')
}

function careerGame(xml,row,id){
 if(!xml||xml.includes('<!'))throw Error()
 const root=new DOMParser().parseFromString(xml,'application/xml').documentElement
 const go=root.querySelector('GO[type]'),un=root.querySelector('UN[n0]'),me=row.tw
 if(root.nodeName!=='mjloggm'||root.querySelector('parsererror')||!go||Number(go.getAttribute('lobby'))!==0||
    Number(go.getAttribute('type'))!==parseInt(row.log.split('-')[1],16)||!un||
    !Number.isInteger(me)||me<0||me>=row.players.length||decodeURIComponent(un.getAttribute('n'+me))!==id)throw Error()
 const hands=[],level=un.getAttribute('dan')?.split(',')[me]
 let h,finished=false,flew=false
 for(const tag of root.children){
  const name=tag.tagName,get=k=>tag.getAttribute(k)
  if(name==='INIT'){
   if(finished||h&&!h.done)throw Error()
   const [round,honba]=get('seed').split(',').map(Number)
   if(!Number.isInteger(round)||!Number.isInteger(honba))throw Error()
   h={round,honba,index:hands.length,dealer:+get('oya')===me,discards:0,riichis:0,loss:0}
   hands.push(h)
  }
  if(!h)continue
  if(name==='REACH'&&get('step')==='2'){
   if(+get('who')===me){h.reach=true;h.chase=h.riichis>0;h.reachTurn=h.discards}
   else if(h.reach)h.chased=true
   h.riichis++
  }
  if(name==='N'&&+get('who')===me){
   const m=+get('m')
   // Closed kan and north extractions do not open a hand.
   if(!(m&32)&&(m&3))h.open=true
  }
  if(name[0]==='DEFG'[me]&&/^\d+$/.test(name.slice(1)))h.discards++
  if(name!=='AGARI'&&name!=='RYUUKYOKU')continue
  h.done=true
  if(get('owari')){
   const points=Number(get('owari').split(',')[2*me])
   if(!Number.isFinite(points))throw Error()
   finished=true;flew=points<0
  }
  if(name==='RYUUKYOKU'){
   h.draw=true;h.exhaustive=!get('type');h.tenpai=!!get('hai'+me)
   continue
  }
  const who=+get('who'),from=+get('fromWho'),pts=Number(get('ten').split(',')[1])
  if(!Number.isFinite(pts)||pts<=0||!tag.hasAttribute('who')||!tag.hasAttribute('fromWho'))throw Error()
  if(who===me){
   h.win=pts;h.tsumo=who===from;h.turn=h.discards+1
   h.limit=Number(get('ten').split(',')[2])||0
   const y=(get('yaku')||'').split(',').map(Number)
   for(let i=0;i+1<y.length;i+=2){
    if(y[i]===2)h.ippatsu=true
    if(y[i]===53)h.ura=y[i+1]
    if(y[i]===52)h.dora=y[i+1]
    if(y[i]===54)h.red=y[i+1]
   }
  }else if(from===me){
   // Multiple winners on the same discard count as one deal-in.
   h.loss+=pts
  }else if(who===from)h.hit=true
 }
 if(!finished||!h?.done)throw Error()
 const rating=Number(un.getAttribute('rate')?.split(',')[me]||NaN)
 return {hands,level,flew,rating:Number.isFinite(rating)?'R '+rating.toFixed(1):null}
}

async function showCareer(host,id,request,complete,replayUrl){
 host.innerHTML='<section id="career" class="panel"><div class="row"><h2>'+esc(id)+' 的个人生涯</h2><div class="row right" id="careerModes"><button>四麻</button><button>三麻</button></div></div>'+
 '<div class="row careerMeta"><span role="status">读取本机段位战…</span><button class="right">补全历史牌谱 ↗</button></div>'+
 '<div id="careerTabs" class="row">'+['基本','立直','更多','和铳分布','血统','最近大铳','最常同桌'].map(x=>'<button>'+x+'</button>').join('')+'</div>'+
 '<div id="careerBody"></div><details><summary>统计口径</summary><p>仅统计当前昵称的段位战。场次、顺位、场均得分、安定段位和同桌玩家来自已收录战绩。其他数据来自可解析的本人完整牌谱。等级为最近一份有记录的赛前段位，分数为同场赛前 R。分数期望取实际场均得分。</p>'+
 '<p>安定段位按桌级加权，半庄权重为东风的 1.5 倍。没有末位时不估算。各项比率分母为零时显示 —。自摸率、默和率按和牌数计算，默和指未副露且未立直的和牌，流听率只看荒牌流局。副露不含暗杠与拔北。和牌巡数按本人已打牌数加一计。打点与铳点均不含本场和供托，一炮多响合并计算。血统展示一发与宝牌等实际结果。</p></details></section>'
 const box=host.querySelector('#career'),status=box.querySelector('[role=status]'),body=box.querySelector('#careerBody')
 const modes=[...box.querySelectorAll('#careerModes button')],tabs=[...box.querySelectorAll('#careerTabs button')]
 box.querySelector('.careerMeta button').onclick=complete
 let size=4,page=0,rows=[],loading=true
 const pct=(a,b)=>b?(100*a/b).toFixed(2)+'%':'—'
 const sum=(a,f)=>a.reduce((s,r)=>s+f(r),0)
 const avg=(a,f,n=0)=>a.length?(sum(a,f)/a.length).toFixed(n):'—'
 const count=(a,f)=>a.filter(f).length
 const rate=(a,f)=>pct(count(a,f),a.length)
 const grid=items=>'<dl>'+items.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>'
 function select(buttons,n){
  buttons.forEach((b,i)=>{b.setAttribute('aria-pressed',i===n);b.classList.toggle('primary',i===n)})
 }
 modes.forEach((b,i)=>b.onclick=()=>{size=4-i;render()})
 tabs.forEach((b,i)=>b.onclick=()=>{page=i;render()})
 function render(){
  select(modes,4-size);select(tabs,page)
  const games=rows.filter(r=>r.players.length===size),full=games.filter(r=>r.detail)
  const hands=full.flatMap(r=>r.detail.hands),wins=hands.filter(h=>h.win),losses=hands.filter(h=>h.loss)
  const ready=hands.filter(h=>h.reach),calls=hands.filter(h=>h.open),draws=hands.filter(h=>h.exhaustive)
  const sample=full.find(r=>levels[r.detail.level])?.detail
  const invalid=count(games,r=>r.complete&&!r.detail)
  status.textContent='段位战 '+games.length+' 场　·　完整牌谱 '+full.length+' 场 / '+hands.length+' 局　·　不含个室'+
   (loading?'　正在解析…':invalid?'　'+invalid+' 份未通过校验':'')
  if(!games.length){body.innerHTML='<p>'+(loading?'正在读取…':'尚无'+(size===4?'四麻':'三麻')+'段位战记录。可切换人数或补全历史牌谱。')+'</p>';return}
  let html=''
  if(page===0){
   const weight=r=>r.rule[2]==='南'?1.5:1
   const last=sum(games,r=>r.rank===size?weight(r):0)
   const estimate=(sum(games,r=>r.rank<size?gamePoints(r,10)||0:0)/last-20)/10
   html=grid([
    ['记录场数',games.length],['记录等级',levels[sample?.level]||'—'],['记录分数',sample?.rating||'—'],
    ['和牌率',pct(wins.length,hands.length)],['放铳率',pct(losses.length,hands.length)],['自摸率',rate(wins,h=>h.tsumo)],
    ['默和率',rate(wins,h=>!h.open&&!h.reach)],['流局率',rate(hands,h=>h.draw)],['流听率',rate(draws,h=>h.tenpai)],
    ['副露率',pct(calls.length,hands.length)],['立直率',pct(ready.length,hands.length)],['和牌巡数',avg(wins,h=>h.turn,3)],
    ['平均打点',avg(wins,h=>h.win)],['平均铳点',avg(losses,h=>h.loss)],['平均顺位',avg(games,r=>r.rank,3)],
    ['被飞率',rate(full,r=>r.detail.flew)],['安定段位',!last?'—':estimate>10?'天凤位':estimate.toFixed(2)+' 段'],['分数期望',avg(games,r=>r.score,3)]
   ])
  }else if(page===1){
   const rw=ready.filter(h=>h.win)
   html=grid([['立直次数',hands.length?ready.length:'—'],['立直率',pct(ready.length,hands.length)],['平均立直巡数',avg(ready,h=>h.reachTurn,2)],
    ['先制率',rate(ready,h=>!h.chase)],['追立率',rate(ready,h=>h.chase)],['被追立率',rate(ready,h=>h.chased)],
    ['立直和牌率',rate(ready,h=>h.win)],['立直放铳率',rate(ready,h=>h.loss)],['立直流局率',rate(ready,h=>h.draw)],
    ['立直平均打点',avg(rw,h=>h.win)],['立直自摸率',rate(rw,h=>h.tsumo)],['一发率',rate(ready,h=>h.ippatsu)]])
  }else if(page===2){
   html=grid([...Array.from({length:size},(_,i)=>[(i+1)+' 位率',rate(games,r=>r.rank===i+1)]),['累计得分',sum(games,r=>r.score).toFixed(1)],
    ['庄家和牌率',rate(hands.filter(h=>h.dealer),h=>h.win)],['闲家和牌率',rate(hands.filter(h=>!h.dealer),h=>h.win)],
    ['副露和牌率',rate(calls,h=>h.win)],['副露放铳率',rate(calls,h=>h.loss)],['被自摸率',rate(hands,h=>h.hit)],
    ['和牌次数',hands.length?wins.length:'—'],['放铳次数',hands.length?losses.length:'—'],['流局次数',hands.length?count(hands,h=>h.draw):'—']])
  }else if(page===3){
   html=[['和牌',wins,'win'],['放铳',losses,'loss']].map(([label,a,k])=>'<h3>'+label+' · '+a.length+' 次</h3>'+[0,3900,8000,12000,16000,24000].map((min,i,v)=>{
    const n=count(a,h=>h[k]>=min&&h[k]<(v[i+1]||Infinity))
    return '<div class="careerBar"><span>'+(v[i+1]?min+' – '+(v[i+1]-1):min+' 以上')+'</span><progress max="'+(a.length||1)+'" value="'+n+'"></progress><b>'+n+' 次　'+pct(n,a.length)+'</b></div>'
   }).join('')).join('')
  }else if(page===4){
   const rw=wins.filter(h=>h.reach)
   html=grid([['立直一发率',rate(ready,h=>h.ippatsu)],['立直和牌中里宝率',rate(rw,h=>h.ura)],['立直和牌均里宝',avg(rw,h=>h.ura||0,2)],
    ['和牌均表宝',avg(wins,h=>h.dora||0,2)],['和牌均赤宝',avg(wins,h=>h.red||0,2)],['满贯及以上',rate(wins,h=>h.limit>=1)]])
  }else if(page===5){
   html=full.flatMap(r=>r.detail.hands.filter(h=>h.loss>=8000).reverse().map(h=>'<a class="careerLine" target="_blank" rel="noopener" href="'+esc(replayUrl({log:r.log,tw:r.tw},h.index))+'"><span>'+esc(r.time)+'</span><span>'+'东南西北'[Math.floor(h.round/4)]+(h.round%4+1)+' 局 · '+h.honba+' 本场</span><b>−'+h.loss+'　回放 ↗</b></a>')).slice(0,10).join('')||'<p>暂无单局放铳合计 8000 点及以上的记录。</p>'
  }else{
   const players=new Map()
   for(const r of games)for(const [name] of r.players){
    if(name===id||name==='NoName')continue
    players.set(name,(players.get(name)||0)+1)
   }
   html=[...players].sort((a,b)=>b[1]-a[1]).slice(0,15).map(([name,n],i)=>'<div class="careerLine"><span>'+(i+1)+'　'+esc(name)+'</span><b>'+n+' 场</b></div>').join('')||'<p>暂无可识别的同桌玩家。</p>'
  }
  if(!full.length&&[1,3,4,5].includes(page))html=loading?'<p>正在解析…</p>':''
  body.innerHTML=html+(!full.length&&!loading&&page!==6?'<p>暂无完整牌谱。桌面版会自动补全本人视角链接，也可导入本地文件。</p>':'')
 }
 let ticket=0
 const cache=new Map()
 async function update(records){
  const version=++ticket
  try{
  if(!records)records=await request('sync').catch(()=>request('list'))
  if(version!==ticket||!box.isConnected)return
  loading=true
  rows=records.map(r=>({...r,rule:careerRule(r)})).filter(r=>r.rule)
  for(const row of rows)if(row.complete)row.detail=cache.get(row.log)
  const pending=rows.filter(r=>r.complete&&!r.detail)
  for(let i=0;i<pending.length;i+=12){
   if(version!==ticket||!box.isConnected)return
   const batch=pending.slice(i,i+12),files=await request('career-files',batch.map(r=>r.log))
   if(version!==ticket||!box.isConnected)return
   batch.forEach((r,j)=>{try{
    r.detail=careerGame(files[j],r,id)
    cache.set(r.log,r.detail)
   }catch{r.detail=null}})
   if(i%120===0)render()
  }
  loading=false;render()
  }catch{if(version===ticket)status.textContent='读取失败，请重新打开生涯。'}
 }
 box.updateCareer=update
 render()
 await update()
}
