// Only the public Tenhou ranked tables. No local player names go upstream.
export function ranked(items){
 if(!Array.isArray(items)||items.length>5000)throw Error('列表格式异常')
 const games=new Map()
 for(const {info:g,players} of items){
  if(!g||g.ron2||![2,3].includes(g.playerlevel))continue
  if(!/^[0-9a-f]{8}$/i.test(g.id)||![3,4].includes(g.playernum)||![1,2].includes(g.playlength)||
     !Number.isSafeInteger(g.starttime)||!Array.isArray(players)||players.length!==g.playernum||
     !players.every(p=>typeof p?.name==='string'&&p.name.length>0&&p.name.length<=64))throw Error('对局字段异常')
  games.set(g.id,{id:g.id,start:g.starttime,room:g.playerlevel===3?'凤凰':'特上',length:g.playlength===2?'半庄':'东风',
   players:players.map(p=>({name:p.name,grade:Number.isInteger(p.grade)?p.grade:null,rate:Number.isFinite(p.rate)?p.rate:null}))})
 }
 return [...games.values()].sort((a,b)=>b.start-a.start)
}
export function watchSource(load=fetch){
 let pending,last,next=0,failures=0
 async function update(){
  try{
   const r=await load('https://nodocchi.moe/s/wg.js',{redirect:'error',signal:AbortSignal.timeout(10000)})
   if(!r.ok)throw Error('上游不可用')
   const time=Date.parse(r.headers.get('date')),modified=Date.parse(r.headers.get('last-modified'))
   if(time-modified>180000)throw Error('数据源未更新')
   const games=ranked(await r.json())
   last={games,asOf:modified||time||Date.now(),ok:true}
   failures=0
  }catch{
   failures++
   last={...last,ok:false}
  }
  next=Date.now()+Math.min(300000,30000*2**Math.min(4,failures))
  return last
 }
 return async()=>{
  if(last&&Date.now()<next)return last
  if(!pending)pending=update().finally(()=>pending=null)
  return pending
 }
}
