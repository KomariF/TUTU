import {importHistory,shares,importLink,restoreBooks,initLibrary,addPersonal,addPublic,validName,removeGame} from './archive.mjs'
import {rankingSource} from './rankings.mjs'
import {watchSource} from './watch.mjs'
import {DatabaseSync} from 'node:sqlite'
import {spawn} from 'node:child_process'
import fs from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createServer} from 'node:http'
import {fileURLToPath} from 'node:url'
import {Worker,isMainThread,parentPort} from 'node:worker_threads'
if(isMainThread){
 const desktop=process.argv.includes('--desktop')
 const root=fileURLToPath(new URL('.',import.meta.url))
 if(!desktop)process.chdir(root)
 fs.mkdirSync('cache',{recursive:true})
 const worker=new Worker(new URL(import.meta.url))
 const pending=new Map()
 let ticket=0
 worker.on('message',({key,body})=>{pending.get(key)?.end(body);pending.delete(key)})
 let active='',message='',job,lastError=false
 function sync(argument,label){
  if(process.argv.includes('--offline'))return
  active=label;message='';lastError=false
  job=spawn(process.execPath,[root+'sync.mjs',argument],{windowsHide:true,stdio:'ignore'})
  job.on('error',()=>{lastError=true;message='无法启动同步';active=''})
  job.on('exit',code=>{lastError=code!==0;message=active+(lastError?' 同步中断，已保留成功文件，请重试':' 同步完成，请重新查询');active=''})
 }
 function archives(){
 const options=new Set()
 for(const file of ['cache/list','cache/old'])if(fs.existsSync(file)){
 for(const m of fs.readFileSync(file,'utf8').matchAll(/scb(\d{6})\d{2,4}\.log\.gz/g))options.add(m[1])
 }
 return [...options].sort().reverse()
 }
 function syncing(){
 try{process.kill(Number(fs.readFileSync('cache/sync.lock','utf8')),0);return true}catch{return false}
 }
 // A one-launch token restricts imports to this desktop process, not web content.
 const replayToken=process.env.TUTU_REPLAY_TOKEN
 delete process.env.TUTU_REPLAY_TOKEN
 let library,fetching=false,nextFetch=0
 async function fetchReplay(id,log){
  if(!desktop||process.argv.includes('--offline')||fetching||Date.now()<nextFetch||
     typeof log!=='string'||!/^20\d{8}gm-[a-f0-9]{4}-\d{4,6}-[a-z0-9]{8,24}$/i.test(log)||
     !library.prepare('SELECT 1 FROM games WHERE owner=? AND log=? AND removed=0 AND tw IS NOT NULL UNION ALL SELECT 1 FROM pendingRooms WHERE owner=? AND log=?').get(id,log,id,log))throw Error()
  fetching=true
  try{
   const response=await fetch('https://tenhou.net/0/log/?'+log,{redirect:'error',signal:AbortSignal.timeout(12000)})
   if(!response.ok){
    if(response.status===429||response.status===403)nextFetch=Date.now()+60000
    await response.body?.cancel()
    throw Error()
   }
   let size=0,chunks=[]
   for await(const chunk of response.body){
    if((size+=chunk.length)>2000000)throw Error()
    chunks.push(chunk)
   }
   return Buffer.concat(chunks).toString('utf8')
  }finally{fetching=false;nextFetch=Math.max(nextFetch,Date.now()+1100)}
 }
 function database(){
  if(!library){
   const db=new DatabaseSync('replays.sqlite')
   try{initLibrary(db);library=db}catch(e){db.close();throw e}
  }
  return library
 }
 function clearPending(id){
  library.prepare('DELETE FROM pendingRooms WHERE owner=? AND (log IN (SELECT log FROM games WHERE owner=?) OR rowid NOT IN (SELECT rowid FROM pendingRooms WHERE owner=? ORDER BY rowid DESC LIMIT 40))').run(id,id,id)
 }
 async function importPersonal(req,res){
  res.setHeader('Content-Type','application/json; charset=utf-8')
  res.setHeader('Cache-Control','no-store')
  if(!desktop||!replayToken||req.method!=='POST'||req.headers.origin||req.headers.authorization!=='Bearer '+replayToken){
   res.writeHead(403);return res.end('{}')
  }
  try{
   let raw=''
   req.setEncoding('utf8')
   for await(const part of req){raw+=part;if(raw.length>65536)throw Error()}
   const {owner,items,rooms=[]}=JSON.parse(raw)
   if(!Array.isArray(rooms)||rooms.length>40)throw Error()
   const db=database(),result=addPersonal(db,owner,items)
   const queue=db.prepare('INSERT OR IGNORE INTO pendingRooms(owner,log,tw) VALUES(?,?,?)')
   for(const {log,tw} of rooms){
    if(typeof log!=='string'||!/^20\d{8}gm-[0-9a-f]{4}-[1-9]\d{3,5}-[a-z0-9]{8,24}$/i.test(log)||
       !Number.isInteger(tw)||tw<0||tw>3)continue
    queue.run(owner,log,tw)
   }
   clearPending(owner)
   const pending=db.prepare('SELECT count(*) n FROM pendingRooms WHERE owner=?').get(owner).n
   res.end(JSON.stringify({...result,pending}))
  }catch{res.writeHead(400);res.end('{}')}
 }
 async function books(req,res){
  res.setHeader('Content-Type','application/json; charset=utf-8')
  res.setHeader('Cache-Control','no-store')
  if(req.method!=='POST'||req.headers.origin!=='http://127.0.0.1:'+server.address().port){res.writeHead(403);return res.end('{}')}
  try{
   let raw=''
   req.setEncoding('utf8')
   for await(const part of req){raw+=part;if(raw.length>32*1024*1024)throw Error()}
   const {id,action,key,note,star,ts,url,backup,items}=JSON.parse(raw)
   if(!validName(id))throw Error()
   database()
   if(action==='bookmark'){
    if(!Number.isInteger(ts)||ts<0||ts>99)throw Error()
    if(!library.prepare('UPDATE games SET ts=? WHERE owner=? AND k=? AND removed=0 AND tw IS NOT NULL').run(ts,id,key).changes)throw Error()
    return res.end(JSON.stringify({ok:true}))
   }
   if(action==='career-files'){
    if(!Array.isArray(items)||items.length>12)throw Error()
    const find=library.prepare('SELECT f.xml FROM replayFiles f JOIN games g ON g.owner=f.owner AND g.log=f.log WHERE f.owner=? AND f.log=? AND g.removed=0 AND g.tw IS NOT NULL')
    const rows=items.map(log=>{
     if(typeof log!=='string'||!/^20\d{8}gm-[a-f0-9]{4}-\d{4,6}-[a-z0-9]{8,24}$/i.test(log))return null
     try{return gunzipSync(find.get(id,log).xml,{maxOutputLength:8000000}).toString('utf8')}catch{return null}
    })
    return res.end(JSON.stringify({ok:true,rows}))
   }
   if(action==='history-pending'){
    clearPending(id)
    const rows=library.prepare(`SELECT g.log,g.tw FROM games g
     WHERE g.owner=? AND g.removed=0 AND g.tw IS NOT NULL AND g.log IS NOT NULL
     AND NOT EXISTS(SELECT 1 FROM replayFiles f WHERE f.owner=g.owner AND f.log=g.log)
     ORDER BY g.rowid DESC`).all(id)
    rows.unshift(...library.prepare('SELECT log,tw,1 AS pending FROM pendingRooms WHERE owner=? ORDER BY rowid DESC').all(id))
    return res.end(JSON.stringify({ok:true,rows}))
   }
   if(action==='history-fetch')return res.end(JSON.stringify({ok:true,rows:await fetchReplay(id,key)}))
   if(action==='history-preview'||action==='history-save')
    return res.end(JSON.stringify({ok:true,rows:importHistory(library,id,items,action==='history-preview')}))
   if(action==='import')return res.end(JSON.stringify({ok:true,rows:importLink(library,id,url)}))
   if(action==='restore'){
    if(backup.id!==id||backup.format!=='tutu-1')throw Error()
    return res.end(JSON.stringify({ok:true,rows:restoreBooks(library,id,backup.rows,backup.revive===true)}))
   }
   if(action==='sync'){
    const info=await new Promise(resolve=>{
     const n=++ticket
     pending.set(n,{end:body=>resolve(JSON.parse(body))})
     worker.postMessage({key:n,id})
    })
    if(info.id!==id||!info.rows)throw Error()
    addPublic(library,id,info.rows)
   }else if(action==='recent'){
    const recent=library.prepare(`SELECT summary,log,tw,ts FROM games
     WHERE owner=? AND removed=0 AND tw BETWEEN 0 AND 3 AND log IS NOT NULL AND log<>''
     ORDER BY json_extract(summary,'$.time') DESC,rowid DESC LIMIT 3`).all(id)
    return res.end(JSON.stringify({ok:true,rows:recent.map(({summary,...r})=>({...JSON.parse(summary),...r}))}))
   }else if(action==='match'){
    const hit=library.prepare('SELECT log,tw,ts FROM games WHERE owner=? AND pub=? AND removed=0').get(id,key)
    return res.end(JSON.stringify({ok:true,rows:hit||null}))
   }else if(action==='remove'){
    // Keep a tombstone so the next scan cannot undo an explicit removal.
    if(key.startsWith('share:'))library.prepare('DELETE FROM shared WHERE owner=? AND k=?').run(id,key)
    else removeGame(library,id,key)
   }else if(action==='edit'){
    if(typeof note!=='string'||note.length>5000||typeof star!=='boolean'||(ts!==null&&(!Number.isInteger(ts)||ts<0||ts>99)))throw Error()
    if(key.startsWith('share:')){
     if(!library.prepare('UPDATE shared SET note=?,star=?,tj=CASE WHEN ts IS ? THEN tj ELSE NULL END,ts=? WHERE owner=? AND k=?').run(note,+star,ts,ts,id,key).changes)throw Error()
    }else if(!library.prepare('UPDATE games SET note=?,star=?,ts=? WHERE owner=? AND k=? AND removed=0').run(note,+star,ts,id,key).changes)throw Error()
   }else if(action!=='list')throw Error()
   const rows=['list','sync'].includes(action)?library.prepare('SELECT k,summary,log,note,star,ts,tw,pub,EXISTS(SELECT 1 FROM replayFiles f WHERE f.owner=games.owner AND f.log=games.log) AS complete FROM games WHERE owner=? AND removed=0 ORDER BY json_extract(summary,\'$.time\') DESC,rowid DESC').all(id).map(({summary,...r})=>({...JSON.parse(summary),...r})).concat(shares(library,id)).sort((a,b)=>b.time.localeCompare(a.time)):undefined
   res.end(JSON.stringify({ok:true,rows}))
  }catch{res.writeHead(400);res.end('{}')}
 }
 const lobby=watchSource()
 const rankings=rankingSource()
 const server=createServer(async(req,res)=>{
 if(desktop&&req.headers.host!=='127.0.0.1:'+server.address().port){res.writeHead(403);return res.end()}
 const url=new URL(req.url,'http://localhost')
 if(url.pathname==='/personal')return importPersonal(req,res)
 if(url.pathname==='/books')return books(req,res)
 if(url.pathname==='/rankings'){
  res.setHeader('Content-Type','application/json; charset=utf-8')
  res.setHeader('Cache-Control','no-store')
  if(req.method!=='GET'||req.headers.host!=='127.0.0.1:'+server.address().port||
     req.headers['x-tutu-board']!=='1'||req.headers['sec-fetch-site']==='cross-site'){
   res.writeHead(403);return res.end('{}')
  }
  const data=process.argv.includes('--offline')?{ok:false,reason:'offline'}:await rankings(url.searchParams)
  return res.end(JSON.stringify(data))
 }
 if(url.pathname==='/watch'){
  res.setHeader('Content-Type','application/json; charset=utf-8')
  res.setHeader('Cache-Control','no-store')
  if(req.method!=='GET'||req.headers.host!=='127.0.0.1:'+server.address().port||req.headers['sec-fetch-site']==='cross-site'){res.writeHead(403);return res.end('{}')}
  return res.end(JSON.stringify(process.argv.includes('--offline')?{ok:false}:await lobby()))
 }
 if(url.pathname==='/refresh'){
  res.setHeader('Content-Type','application/json; charset=utf-8')
  res.setHeader('Cache-Control','no-store')
  if(req.method==='POST'){
   if(req.headers.origin!=='http://127.0.0.1:'+server.address().port){res.writeHead(403);return res.end('{}')}
   if(!active&&!syncing())sync('43','近期数据')
  }
  return res.end(JSON.stringify({busy:!!active||syncing(),active,failed:lastError}))
 }
 if(url.pathname==='/archive'){
 res.setHeader('Content-Type','application/json; charset=utf-8')
 res.setHeader('Cache-Control','no-store')
 const months=archives()
 if(req.method==='POST'){
 const month=url.searchParams.get('month')
 if(req.headers.origin!=='http://127.0.0.1:'+server.address().port||!months.includes(month)||active||syncing()){
 res.writeHead(409);return res.end('{}')
 }
 sync(month,month)
 }
 return res.end(JSON.stringify({months,busy:!!active||syncing(),active,message}))
 }
 if(url.pathname==='/api'){
 res.setHeader('Content-Type','application/json; charset=utf-8')
 res.setHeader('Cache-Control','no-store')
 const key=++ticket
 pending.set(key,res)
 worker.postMessage({key,id:url.searchParams.get('id')?.trim().slice(0,60)})
 return
 }
 const type=new Map([['/','text/html'],['/app.js','text/javascript'],['/analysis.js','text/javascript'],['/style.css','text/css'],['/watch.js','text/javascript'],['/watch.css','text/css'],['/tiles.svg','image/svg+xml'],['/theme.css','text/css'],['/theme.js','text/javascript'],['/hub.js','text/javascript'],['/rankings.js','text/javascript'],['/rankings.css','text/css'],['/career.js','text/javascript'],['/history.html','text/html'],['/history.js','text/javascript'],['/desk.js','text/javascript'],['/moon.jpg','image/jpeg']]).get(url.pathname)
 if(!type){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',type+'; charset=utf-8')
 fs.createReadStream(root+'public'+(url.pathname==='/'?'/index.html':url.pathname)).pipe(res)
 })
 server.on('error',e=>{console.error(e.message);process.exit(1)})
 server.listen(Number(process.env.PORT||4174),'127.0.0.1',()=>{
  if(!desktop)return
  process.stdin.on('end',()=>{job?.kill();process.exit(0)}).resume()
  console.log('READY')
  if(!process.argv.includes('--offline')&&!syncing())sync('43','近期数据')
 })
}else{
 const cache=new Map()
 let bytes=0
 function read(file){
 const path='cache/'+file,size=fs.statSync(path).size
 const last=cache.get(file)
 if(last?.size===size)return last.buf
 const buf=gunzipSync(fs.readFileSync(path))
 bytes+=buf.length-(last?.buf.length||0)
 cache.set(file,{size,buf})
 while(bytes>256e6){
 const k=cache.keys().next().value;bytes-=cache.get(k).buf.length;cache.delete(k)
 }
 return buf
 }
 function lookup(id){
 const names=fs.readdirSync('cache')
 const dates=names.filter(x=>/^scb\d{8}(\d\d)?\.log\.gz$/.test(x)).map(x=>x.slice(3,-7))
 const days=new Set(dates.filter(x=>x.length===8))
 const hours=dates.filter(x=>x.length===8||!days.has(x.slice(0,8))).sort().reverse()
 const links=new Set(names.filter(x=>/^scc\d{8}(\d\d)?\.html\.gz$/.test(x)).map(x=>x.slice(3,-8)))
 const examples=[]
 for(const day of hours){
 if(!links.has(day))continue
 for(const match of read('scc'+day+'.html.gz').toString().matchAll(/<\/a> \| ([一-龥ぁ-んァ-ン]{2,7})\(/g)){
 if(!examples.includes(match[1]))examples.push(match[1])
 if(examples.length>=4)break
 }
 if(examples.length>=4)break
 }
 if(!examples.length&&hours.length)examples.push(...[...read('scb'+hours[0]+'.log.gz').toString().matchAll(/\| ([一-龥ぁ-んァ-ン]{2,7})\(/g)].slice(0,4).map(x=>x[1]))
 id=id||examples[0]||''
 const rows=[],needle=Buffer.from(id+'(')
 function matches(file,fn){
 const buf=read(file)
 let pos=0
 while((pos=buf.indexOf(needle,pos))!==-1){
 const start=buf.lastIndexOf(10,pos)+1,end=buf.indexOf(10,pos)
 pos=end<0?buf.length:end+1
 fn(buf.toString('utf8',start,end<0?buf.length:end).trim())
 }
 }
 if(id&&id!=='NoName')for(const date of hours){
 const replays=new Map(),selected=[]
 matches('scb'+date+'.log.gz',line=>{
 const m=line.match(/^(\d\d:\d\d)\s*\|\s*(\d+)\s*\|\s*([三四].+?)\s*\|\s*(.*)$/)
 if(!m)return
 const players=[...m[4].matchAll(/(.*?)\(([+-]?\d+(?:\.\d+)?)\)(?:\s+|$)/g)].map(x=>[x[1].trim(),Number(x[2])])
 const i=players.findIndex(p=>p[0]===id)
 if(i<0||players.length!==(m[3][0]==='三'?3:4)||players.filter(p=>p[0]===id).length!==1)return
 const time=date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6,8)+' '+m[1]
 selected.push({line,time,minutes:+m[2],rule:m[3],players,rank:i+1,score:players[i][1]})
 })
 if(selected.some(r=>r.rule[1]==='鳳')&&links.has(date)){
 const decode=s=>s.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&')
 const html=read('scc'+date+'.html.gz').toString()
 for(const line of html.split(/\r?\n/)){
 const m=line.match(/^(.*?)<a [^>]*\?log=([\da-zA-Z-]+)"[^>]*>.*?<\/a> \| (.*?)<br>/)
 if(m)replays.set(m[1]+decode(m[3]),m[2])
 }
 }
 for(const {line,...r} of selected)rows.push({...r,log:replays.get(line)})
 }
 return {hours,examples,id,rows,links:hours.filter(x=>links.has(x)).length,syncing:fs.existsSync('cache/sync.lock')}
 }
 parentPort.on('message',({key,id})=>{
 try{parentPort.postMessage({key,body:JSON.stringify(lookup(id))})}
 catch(e){console.error(e);parentPort.postMessage({key,body:'{}'})}
 })
}
