// Read only the three public JSON feeds used by Nodocchi. No player IDs,
// credentials, cookies, client URLs or local history are forwarded.
const origin='https://nodocchi.moe'
const metrics=['riser','dropper','bee','max3games','max5games','max10games','max20games']
function feed(q){
 const pick=(key,values)=>values.includes(q.get(key))?q.get(key):null
 const days=pick('days',['1','3','7','14','28'])
 switch(q.get('board')){
  case 'grade':return '/api/gradechanges.php'
  case 'hot':return days&&days!=='28'?'/s/querylog/'+days+'.js':null
  case 'top':{
   const playernum=pick('playernum',['3','4']),types=pick('types',metrics)
   const level=pick('level',['-1','2','3']),playlength=pick('playlength',['-1','1','2'])
   if(!playernum||!days||!types||!level||!playlength)return null
   return '/api/varity.php?'+new URLSearchParams({playernum,days,types,level,playlength})
  }
  default:return null
 }
}
function num(value,min=0,max=1e8,integer=true){
 if(!['number','string'].includes(typeof value)||!/^[-+]?\d+(\.\d+)?$/.test(value)||
    +value<min||+value>max||(integer&&!Number.isInteger(+value)))throw Error('Invalid number')
 return +value
}
const timestamp=v=>num(v,1,4102444800)
function player(r){
 if(typeof r.username!=='string'||!r.username.trim()||r.username.length>40||/[\x00-\x1f]/.test(r.username))throw Error('Invalid player')
 return r.username
}
function normalize(q,data){
 const board=q.get('board')
 const source=board==='grade'?data:board==='hot'?data.list:data.data
 if(!Array.isArray(source)||source.length>10000)throw Error('Unexpected board')
 const result={}
 if(board==='top'){
  result.start=timestamp(data.starttime)
  result.end=timestamp(data.endtime)
  if(result.end<result.start)throw Error('Unexpected range')
 }
 result.rows=source.map((r,index)=>{
  const name=player(r)
  if(board==='hot')return {name,rank:index+1,change:r.rankchange==null?null:num(r.rankchange,-100000)}
  if(board==='grade'){
   const time=timestamp(r.starttime),total=num(r.totalgameseq)
   return {name,time,players:num(r.playernum,3,4),from:num(r.oldgrade,0,20),to:num(r.newgrade,0,20),
    high:num(r.flags)===3,games:total-num(r.lastgradegameseq,0,total),total,
    days:Math.round((time-timestamp(r.lastgradetime))/86400)}
  }
  const seats=Array.from({length:Number(q.get('playernum'))},(_,i)=>num(r['o'+(i+1)]))
  return {name,rank:index+1,pt:num(r.pt,-1e8),games:num(r.games),seats,
   best:q.get('types').startsWith('max')?num(r.maxptr,-1e8,1e8,false):null}
 })
 if(board==='grade')result.rows.reverse().sort((a,b)=>b.time-a.time)
 return result
}
async function readFeed(request,path,q){
 const response=await request(origin+path,{redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{Accept:'application/json','User-Agent':'TuTu/1.5.0 (+https://github.com/KomariF/TUTU)'}})
 if(!response.ok)throw Error('Board unavailable')
 // The query log has a .js extension, but its content is strict JSON.
 const chunks=[]
 let bytes=0
 for await(const chunk of response.body){
  bytes+=chunk.byteLength
  if(bytes>2*1024*1024)throw Error('Feed too large')
  chunks.push(chunk)
 }
 return normalize(q,JSON.parse(Buffer.concat(chunks).toString('utf8')))
}
export function rankingSource(request=fetch,now=Date.now){
 const cache=new Map(),pending=new Map()
 return async q=>{
  const path=feed(q)
  if(!path)return {ok:false,reason:'filter'}
  if(pending.has(path))return pending.get(path)
  const saved=cache.get(path)
  const ttl=q.get('refresh')==='1'?15000:300000
  if(saved&&now()-saved.fetched<ttl)return saved
  const fallback=()=>saved?{...saved,stale:true}:{ok:false,reason:'unavailable'}
  if(pending.size>=4)return fallback()
  const job=readFeed(request,path,q).then(data=>{
   const snapshot={ok:true,fetched:now(),...data}
   cache.delete(path)
   if(cache.size>=24)cache.delete(cache.keys().next().value)
   cache.set(path,snapshot)
   return snapshot
  }).catch(fallback).finally(()=>pending.delete(path))
  pending.set(path,job)
  return job
 }
}
