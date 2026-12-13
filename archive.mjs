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
 const mask=game.pub?'{}':JSON.stringify({fingerprint:signature(JSON.parse(game.summary))})
 db.prepare("UPDATE games SET removed=1,note='',star=0,ts=NULL,summary=?,tw=NULL WHERE owner=? AND k=?").run(mask,id,key)
}
function transaction(db,fn){
 db.exec('BEGIN IMMEDIATE')
 try{const result=fn();db.exec('COMMIT');return result}
 catch(e){db.exec('ROLLBACK');throw e}
}

export function initLibrary(db){
 db.exec("CREATE TABLE IF NOT EXISTS games(owner TEXT NOT NULL,k TEXT NOT NULL,summary TEXT NOT NULL,log TEXT,note TEXT DEFAULT '',star INTEGER DEFAULT 0,ts INTEGER,removed INTEGER DEFAULT 0,PRIMARY KEY(owner,k), UNIQUE(owner,log))")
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
 const records=items.map(r=>personalRow(id,r)).filter(Boolean)
 const byResult=candidates(records,r=>normalLobby(r.log)&&signature(r.summary))
 return transaction(db,()=>{
  const pending=db.prepare('SELECT k,summary,removed,pub FROM games WHERE owner=? AND pub IS NOT NULL AND log IS NULL').all(id)
  const publicRows=candidates(pending,r=>signature(previouslyRemoved(r)))
  const find=db.prepare('SELECT k,tw,removed FROM games WHERE owner=? AND log=?')
  const update=db.prepare('UPDATE games SET log=?,tw=? WHERE owner=? AND k=?')
  const insert=db.prepare('INSERT INTO games(owner,k,summary,log,tw) VALUES(?,?,?,?,?)')
  let added=0,matched=0
  for(const row of records){
   const {log,tw,summary}=row
   let target=find.get(id,log)
   if(!target&&byResult.get(signature(summary))===row)target=publicRows.get(signature(summary))
   if(target?.removed){
    update.run(log,null,id,target.k)
    continue
   }
   if(target&&target.tw!=null&&target.tw!==tw)continue
   matched++
   if(target?.tw!=null)continue
   if(target)update.run(log,tw,id,target.k)
   else insert.run(id,'personal:'+log,JSON.stringify(summary),log,tw)
   added++
  }
  return {added,matched,rejected:items.length-records.length}
 })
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
