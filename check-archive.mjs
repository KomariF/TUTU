import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {addPersonal,addPublic,initLibrary,publicKey,removeGame} from './archive.mjs'

const owner='兔兔',db=new DatabaseSync(':memory:')
const log='2026121420gm-0009-0000-12345678'
const record={log,oya:3,sc:'270,12,150,-18,460,45,120,-39',uname:[owner,'青','白','南']}
const sheet={time:'2026-12-14 20:12',rule:'四上南喰赤－',players:[['白',45],[owner,12],['青',-18],['南',-39]],rank:2,score:12}
db.exec("CREATE TABLE games(owner TEXT NOT NULL,k TEXT NOT NULL,summary TEXT NOT NULL,log TEXT,note TEXT DEFAULT '',star INTEGER DEFAULT 0,ts INTEGER,removed INTEGER DEFAULT 0,PRIMARY KEY(owner,k), UNIQUE(owner,log))")
db.prepare('INSERT INTO games(owner,k,summary,note,star,ts) VALUES(?,?,?,?,?,?)').run(owner,publicKey(sheet),JSON.stringify(sheet),'笔记',1,4)
initLibrary(db);initLibrary(db)
const rows=()=>db.prepare('SELECT * FROM games WHERE removed=0 AND owner=?').all(owner)
const reset=()=>db.exec('DELETE FROM games')
const personal=(...r)=>addPersonal(db,owner,r)
const sync=(...r)=>addPublic(db,owner,r)
const remove=()=>removeGame(db,owner,rows()[0].k)
assert.equal(personal(record).added,1)
assert.equal(personal(record).added,0)
sync(sheet);sync({...sheet,log})
assert.equal(rows().length,1)
const first=rows()[0]
assert.deepEqual([first.tw,first.note,first.star,first.ts,first.log,first.pub],[1,'笔记',1,4,log,publicKey(sheet)])
remove();personal(record);sync(sheet);assert.equal(rows().length,0)
reset()
for(const invalid of [{oya:8},{log:'javascript:invalid'},{log:'2026131521gm-0009-0000-00000000'},{sc:''},{sc:'0,NaN'},{uname:['南','青','白',owner]},{uname:[owner,owner,'白','南']}]){
 assert.equal(personal({...record,...invalid}).added,0)
}
assert.equal(personal(record).added,1)
const key=rows()[0].k
sync(sheet);sync(sheet)
assert.equal(rows().length,1)
assert.equal(rows()[0].k,key)
assert.equal(rows()[0].pub,publicKey(sheet))
assert.equal(JSON.parse(rows()[0].summary).time,sheet.time)
reset()
sync(sheet,{...sheet,time:'2026-12-14 20:49'})
personal(record)
assert.equal(rows().length,3,'ambiguous public rows must stay unpaired')
reset()
sync(sheet);remove();personal(record);assert.equal(rows().length,0)
reset()
personal(record);remove();sync(sheet);personal(record);assert.equal(rows().length,0)
reset()
const sanma={log:'2026121417gm-00b9-0000-abcd1234',oya:2,uname:[owner,'南','青',''],sc:'0,-28.4,0,-12,0,40.4,0,0'}
assert.equal(personal(sanma).added,1)
assert.equal(rows()[0].tw,2)
assert.equal(JSON.parse(rows()[0].summary).rank,3)
assert.equal(personal({...sanma,oya:1,log:'2026121417gm-00b9-0000-11111111'}).added,0)
reset()
for(let n=0;n<46;n++)personal({...record,log:log.slice(0,-8)+String(n).padStart(8,'0'),oya:n%4})
assert.equal(rows().length,46)
assert.equal(addPersonal(db,'青',[record]).added,0)
console.log('PASS migration, public-first, personal-first, late links, notes, removal, ambiguity, three-player, perspectives and rollover')
// An empty seat does not have to be the final slot. Its score pair stays in sc.
for(const tw of [0,1,2]){
 reset()
 const uname=[owner,'白','南'],scores=['300,45.0','200,-36.7','250,-8.3']
 uname.splice(3-tw,0,'')
 scores.splice(3-tw,0,'0,0')
 const data={log:'2026121419gm-0051-0000-12345678',oya:(4-tw)%4,uname,sc:scores.join(',')}
 assert.equal(personal(data).added,1)
 const actual=rows()[0],result=JSON.parse(actual.summary)
 assert.equal(actual.tw,tw)
 assert.equal(result.rank,1)
 assert.deepEqual(result.players,[[owner,45],['南',-8.3],['白',-36.7]])
 assert.equal(personal(data).added,0)
 assert.equal(personal({...data,sc:'300,45.0,0,0,250,-8.3',uname:[owner,'','白','南']}).rejected,1)
 sync({...sheet,time:'2026-12-14 19:27',rule:'三般東喰赤速',players:result.players,score:45,rank:1})
 assert.equal(rows().length,1)
 assert.equal(rows()[0].tw,tw)
}
console.log('PASS all three vacant-seat positions retain scores, rank and replay perspective')
// Equal scores must not determine the replay perspective. The same log can
// also belong to two profiles, each with independent notes and deletion state.
reset()
const tied={...record,oya:2,sc:'270,12,270,12,320,20,140,-44'}
assert.equal(personal(tied).added,1)
const other={...tied,oya:1,uname:['青','白','南',owner],sc:'270,12,320,20,140,-44,270,12'}
assert.equal(addPersonal(db,'青',[other]).added,1)
const otherRow=()=>db.prepare("SELECT tw,note,removed FROM games WHERE owner='青' AND log=?").get(log)
db.prepare("UPDATE games SET note=? WHERE owner='青' AND log=?").run('独立笔记',log)
initLibrary(db)
assert.equal(personal(tied).added,0)
assert.equal(rows()[0].tw,2)
assert.equal(rows()[0].note,'')
remove()
assert.deepEqual({...otherRow()},{tw:3,note:'独立笔记',removed:0})
console.log('PASS tied scores, same log in two profiles, separate notes and removal')
db.close()

import {restoreBooks,importLink,shares} from './archive.mjs'
{
 const copy=new DatabaseSync(':memory:')
 initLibrary(copy)
 const mine={...sheet,log,k:'personal:'+log,pub:publicKey(sheet),tw:1,ts:4,note:'复盘',star:1}
 assert.throws(()=>restoreBooks(copy,owner,[mine,{...mine,rank:99}]))
 assert.equal(restoreBooks(copy,owner,[mine]),1)
 assert.equal(restoreBooks(copy,owner,[{...mine,note:'覆盖'}]),0)
 assert.equal(copy.prepare('SELECT note FROM games').get().note,'复盘')
 removeGame(copy,owner,mine.k)
 assert.equal(restoreBooks(copy,owner,[mine]),0)
 assert.equal(restoreBooks(copy,owner,[mine],true),1)
 const url='https://tenhou.net/5/?log='+log
 for(const arg of ['&tw=1','&tw=2','&tw=1'])importLink(copy,owner,url+arg)
 assert.equal(shares(copy,owner).length,2)
 assert.equal(shares(copy,'另一个').length,0)
 assert.throws(()=>importLink(copy,owner,url+'&tw=4'))
 copy.close()
 console.log('PASS rollback, merge, explicit recover, separate perspectives and profiles')
}
