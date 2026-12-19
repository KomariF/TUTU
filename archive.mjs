import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'

// Only accept finished rows from the player's own entry in Tenhou Web's local replay list.
// Public logs may provide a precise start minute later. Never treat rank as seat.
export const publicKey=r=>JSON.stringify([r.time,r.rule,r.players])
export const validName=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=40&&!/[\x00-\x1f]|^ID[0-9a-z]{8}-|^NoName$|https?:|[?&]log=/i.test(s)

function personalRow(id,entry){
 const {log,oya,uname,sc}=entry||{}
 if(typeof log!=='string'||!/^20\d{8}gm-[0-9a-f]{4}-\d{4,6}-[a-z0-9]{8,24}$/i.test(log))return
 const date=log.slice(0,4)+'-'+log.slice(4,6)+'-'+log.slice(6,8),hour=log.slice(8,10)
 const t=new Date(date+'T'+hour+':00Z')
 if(!Number.isFinite(+t)||t.toISOString().slice(0,13)!==date+'T'+hour)return
 if(!Array.isArray(uname)||uname[0]!==id||uname.filter(n=>n===id).length!==1)return
 const [,mode,lobby]=log.split('-'),flags=parseInt(mode,16)
 const three=!!(flags&16),count=three?3:4
 if(uname.length<count||uname.length>4)return
 if(!Number.isInteger(oya)||oya<0||oya>3)return
 const tw=(4-oya)%4
 if(tw>=count||typeof sc!=='string')return
 const parts=sc.replace(/,$/,'').split(',')
 if(![count*2,8].includes(parts.length))return
 // Three-player results can contain an empty seat anywhere after self.
 // Scores remain indexed by the original seats. Pair first, then drop the vacancy.
 if(parts.length<uname.length*2&&uname.slice(parts.length/2).some(Boolean))return
 if(!parts.every(v=>/^[+-]?\d+(\.\d+)?$/.test(v)&&Number.isFinite(+v)))return
 const players=uname.map((name,i)=>[name,+parts[i*2+1]])
  .filter(([name])=>name!==''&&name!=null)
 if(players.length!==count)return
 if(players.some(([n])=>n!=='NoName'&&!validName(n)))return
 const score=players[0][1],rank=1+players.filter(p=>p[1]>score).length
 players.sort((a,b)=>b[1]-a[1])
 const room=+lobby?' · '+(+lobby>=10000?'C':'L')+lobby:''
 const rule=(three?'三麻':'四麻')+((flags&8)?'半庄':'东风')+room
 return {log,tw,summary:{time:date+' '+hour+' 时段',rule,players,score,rank}}
}

function signature(r){
 const key=JSON.stringify([r.time.slice(0,13),r.players.slice().sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:a[1]-b[1])])
 return createHash('sha256').update(key).digest('hex')
}
export function removeGame(db,id,key){
 // A personal game can be removed before the public log arrives. Retain its
 // fingerprint so a later public import cannot resurrect it under a second key.
 const game=db.prepare('SELECT summary,pub FROM games WHERE owner=? AND k=? AND removed=0').get(id,key)
 if(!game)return
 db.prepare('DELETE FROM replayFiles WHERE owner=? AND log=(SELECT log FROM games WHERE owner=? AND k=?)').run(id,id,key)
 const mask=game.pub?'{}':JSON.stringify({fingerprint:signature(JSON.parse(game.summary))})
 db.prepare("UPDATE games SET removed=1,note='',star=0,ts=NULL,summary=?,tw=NULL WHERE owner=? AND k=?").run(mask,id,key)
}
function transaction(db,fn,preview=false){
 db.exec('BEGIN IMMEDIATE')
 try{const result=fn();db.exec(preview?'ROLLBACK':'COMMIT');return result}
 catch(e){db.exec('ROLLBACK');throw e}
}

export function initLibrary(db){
 db.exec('CREATE TABLE IF NOT EXISTS pendingRooms(owner TEXT,log TEXT,tw INTEGER,PRIMARY KEY(owner,log))')
 db.exec('CREATE TABLE IF NOT EXISTS replayFiles(owner TEXT,log TEXT,xml BLOB NOT NULL,PRIMARY KEY(owner,log))')
 db.exec("CREATE TABLE IF NOT EXISTS games(owner TEXT NOT NULL,k TEXT NOT NULL,summary TEXT NOT NULL,log TEXT,note TEXT DEFAULT '',star INTEGER DEFAULT 0,ts INTEGER,removed INTEGER DEFAULT 0,PRIMARY KEY(owner,k), UNIQUE(owner,log))")
 db.exec("CREATE TABLE IF NOT EXISTS shared(owner TEXT,k TEXT,log TEXT,tw INTEGER,ts INTEGER,tj INTEGER,note TEXT,star INTEGER,PRIMARY KEY(owner,k))")
 const columns=db.prepare('PRAGMA table_info(games)').all().map(c=>c.name)
 if(!columns.includes('tw'))db.exec('ALTER TABLE games ADD COLUMN tw INTEGER')
 if(!columns.includes('pub'))db.exec('ALTER TABLE games ADD COLUMN pub TEXT')
 db.exec("CREATE UNIQUE INDEX IF NOT EXISTS public_game ON games(owner,pub)")
 // Older rows already use the public match identity as their key, including removed rows.
 db.exec("UPDATE games SET pub=k WHERE pub IS NULL AND substr(k,1,1)='['")
}

// Only pair an unmatched public score sheet with a unique personal result in that
// hour, with all names and scores equal. Both kinds of record keep a stable edit key.
function candidates(rows,key){
 const map=new Map()
 for(const row of rows){
  const sig=key(row)
  if(sig)map.set(sig,map.has(sig)?null:row)
 }
 return map
}
function previouslyRemoved(row){
 if(!row.removed)return JSON.parse(row.summary)
 const [time,rule,players]=JSON.parse(row.pub)
 return {time,rule,players}
}
const normalLobby=log=>Number(log.split('-')[2])===0
export function addPersonal(db,id,items){
 if(!validName(id)||!Array.isArray(items)||items.length>40)throw Error()
 return mergePersonal(db,id,items.map(r=>personalRow(id,r)).filter(Boolean),items.length)
}

// A dry run uses the same matching rules and rolls back before returning.
export function importHistory(db,id,items,preview){
 if(!validName(id)||!Array.isArray(items)||items.length>1000)throw Error()
 const unique=new Map()
 for(const item of items){
  const row=personalRow(id,item)
  if(!row)continue
  if(item.xml!=null){
   if(typeof item.xml!=='string'||item.xml.length>2000000||!item.xml.startsWith('<mjloggm')||!item.xml.endsWith('</mjloggm>'))continue
   row.xml=item.xml
  }
  if(!unique.has(row.log)||row.xml)unique.set(row.log,row)
 }
 return mergePersonal(db,id,[...unique.values()],items.length,true,preview)
}

function mergePersonal(db,id,records,total,history=false,preview=false){
 const byResult=candidates(records,r=>normalLobby(r.log)&&signature(r.summary))
 return transaction(db,()=>{
  const pending=db.prepare('SELECT k,summary,removed,pub FROM games WHERE owner=? AND pub IS NOT NULL AND log IS NULL').all(id)
  const publicRows=candidates(pending,r=>signature(previouslyRemoved(r)))
  const find=db.prepare('SELECT k,tw,removed FROM games WHERE owner=? AND log=?')
  const update=db.prepare('UPDATE games SET log=?,tw=? WHERE owner=? AND k=?')
  const insert=db.prepare('INSERT INTO games(owner,k,summary,log,tw) VALUES(?,?,?,?,?)')
  let added=0,matched=0,files=0
  const save=db.prepare('INSERT OR IGNORE INTO replayFiles(owner,log,xml) VALUES(?,?,?)')
  for(const row of records){
   const {log,tw,summary}=row
   let target=find.get(id,log)
   if(!target&&byResult.get(signature(summary))===row)target=publicRows.get(signature(summary))
   if(target?.removed){
    update.run(log,null,id,target.k)
    continue
   }
   if(target&&target.tw!=null&&target.tw!==tw)continue
   if(row.xml)files+=save.run(id,log,gzipSync(row.xml)).changes
   matched++
   if(target?.tw!=null)continue
   if(target)update.run(log,tw,id,target.k)
   else insert.run(id,'personal:'+log,JSON.stringify(summary),log,tw)
   added++
  }
  return history?{added,files,skipped:total-matched,existing:matched-added}:{added,matched,rejected:total-records.length}
 },preview)
}
export function addPublic(db,id,rows){
 return transaction(db,()=>{
  const personals=db.prepare('SELECT * FROM games WHERE owner=? AND pub IS NULL AND log IS NOT NULL').all(id)
  const byLog=new Map(personals.map(r=>[r.log,r]))
  const byResult=candidates(personals,r=>normalLobby(r.log)&&(r.removed?JSON.parse(r.summary).fingerprint:signature(JSON.parse(r.summary))))
  const unique=personals.length?candidates(rows,signature):null
  const attach=db.prepare('UPDATE games SET pub=?,summary=? WHERE owner=? AND k=?')
  const put=db.prepare('INSERT OR IGNORE INTO games(owner,k,summary,log,pub) VALUES(?,?,?,?,?) ON CONFLICT(owner,k) DO UPDATE SET log=excluded.log WHERE games.log IS NULL AND excluded.log IS NOT NULL AND games.removed=0')
  for(const row of rows){
   const {log,...r}=row,k=publicKey(r)
   let match=byLog.get(log)
   if(!log&&unique&&unique.get(signature(r))===row)match=byResult.get(signature(r))
   if(match){
    attach.run(k,match.removed?'{}':JSON.stringify(r),id,match.k)
    byLog.delete(match.log)
    continue
   }
   put.run(id,k,JSON.stringify(r),/^[0-9A-Za-z-]{10,80}$/.test(log||'')?log:null,k)
  }
 })
}

function sharedRow({log,tw,ts,tj,note='',star=0}){
 if(typeof log!=='string'||!/^20\d{8}gm-[0-9a-f]{4}-\d{4,6}-[a-z0-9]{8,24}$/i.test(log))throw Error()
 const date=log.slice(0,4)+'-'+log.slice(4,6)+'-'+log.slice(6,8)+'T'+log.slice(8,10)
 if(new Date(date+':00Z').toISOString().slice(0,13)!==date)throw Error()
 const flags=parseInt(log.split('-')[1],16),three=!!(flags&16)
 for(const [v,max] of [[tw,three?2:3],[ts,99],[tj,999]])if(v!=null&&(!Number.isInteger(v)||v<0||v>max))throw Error()
 if(typeof note!=='string'||note.length>5000||![0,1].includes(star))throw Error()
 return {shared:true,k:'share:'+log+':'+(tw??0),time:date.replace('T',' ')+' 时段',rule:(three?'三麻':'四麻')+(flags&8?'半庄':'东风'),players:[],log,tw:tw??null,ts:ts??null,tj:tj??null,note,star}
}
export function importLink(db,id,url){
 const u=new URL(url)
 if(url.length>2048||!/^https?:$/.test(u.protocol)||u.host!=='tenhou.net'||u.username||u.password||!/^\/(?:[0356]\/?)?$/.test(u.pathname))throw Error()
 const v={}
 for(const key of ['log','tw','ts','tj']){
  const values=u.searchParams.getAll(key)
  if(!values.length)continue
  if(values.length!==1||key!=='log'&&!/^\d{1,3}$/.test(values[0]))throw Error()
  v[key]=key==='log'?values[0]:Number(values[0])
 }
 return putShare(db,id,v)
}
function putShare(db,id,v){
 const {k,log,tw,ts,tj,note,star}=sharedRow(v)
 const added=db.prepare('INSERT OR IGNORE INTO shared(owner,k,log,tw,ts,tj,note,star) VALUES(?,?,?,?,?,?,?,?)').run(id,k,log,tw,ts,tj,note,star).changes
 return {added,k}
}
export function shares(db,id){
 return db.prepare('SELECT * FROM shared WHERE owner=?').all(id).map(sharedRow)
}
export function restoreBooks(db,id,rows,revive=false){
 if(!Array.isArray(rows))throw Error()
 return transaction(db,()=>{
  let added=0
  const insert=db.prepare('INSERT OR IGNORE INTO games(owner,k,summary,log,note,star,ts,tw,pub) VALUES(?,?,?,?,?,?,?,?,?)')
  for(const r of rows){
   if(r.shared){added+=putShare(db,id,r).added;continue}
   const {k,time,rule,players,rank,score,log,note,star,ts,tw,pub}=r
   if(typeof time!=='string'||!/^20\d\d-\d\d-\d\d \d\d(:\d\d| 时段)$/.test(time)||typeof rule!=='string'||rule.length>100||/[<>]/.test(rule)||
    !Array.isArray(players)||![3,4].includes(players.length)||!players.every(p=>Array.isArray(p)&&p.length===2&&(validName(p[0])||p[0]==='NoName')&&Number.isFinite(p[1]))||
    !players.some(p=>p[0]===id)||!Number.isInteger(rank)||rank<1||rank>players.length||!Number.isFinite(score)||
    typeof note!=='string'||note.length>5000||![0,1].includes(star)||ts!==null&&(!Number.isInteger(ts)||ts<0||ts>99)||
    tw!==null&&(!Number.isInteger(tw)||tw<0||tw>=players.length||!log)||log!==null&&(typeof log!=='string'||!/^[0-9A-Za-z-]{10,80}$/.test(log))||
    pub!==null&&pub!==publicKey(r)||typeof k!=='string'||!(k===pub||log&&k==='personal:'+log))throw Error()
   const summary=JSON.stringify({time,rule,players,rank,score})
   const hit=db.prepare('SELECT * FROM games WHERE owner=? AND (k=? OR log=? OR pub=?)').get(id,k,log,pub)
   if(!hit)added+=insert.run(id,k,summary,log,note,star,ts,tw,pub).changes
   else if(hit.removed&&revive){
    db.prepare('UPDATE games SET removed=0,summary=?,log=coalesce(?,log),tw=?,note=?,star=?,ts=?,pub=coalesce(?,pub) WHERE owner=? AND k=?').run(summary,log,tw,note,star,ts,pub,id,hit.k)
    added++
   }else if(!hit.removed&&!hit.note&&!hit.star&&hit.ts==null&&(note||star||ts!=null||tw!=null&&hit.tw==null)){
    db.prepare('UPDATE games SET note=?,star=?,ts=?,log=coalesce(log,?),tw=coalesce(tw,?) WHERE owner=? AND k=?').run(note,star,ts,log,tw,id,hit.k)
    added++
   }
  }
  return added
 })
}
