import assert from 'node:assert/strict'
import {rankingSource} from './rankings.mjs'

let time=1740000000000
const calls=[]
const grade={username:'兔兔',starttime:'1739967200',playernum:'4',oldgrade:'14',newgrade:'15',flags:'3',lastgradetime:1739103200,lastgradegameseq:352,totalgameseq:456}
const top={username:'南风',pt:'-30',games:'10',o1:'3',o2:'4',o3:'3',o4:'0',maxptr:120.5}
let raw=[grade,{...grade,username:'青空',starttime:1739977200,flags:1}]
const source=rankingSource(async(url,options)=>{
 calls.push(url)
 assert.equal(options.redirect,'error')
 assert(!options.headers.Cookie&&!options.headers.Authorization)
 return new Response(JSON.stringify(raw))
},()=>time)
const read=q=>source(new URLSearchParams(q))
for(const q of ['board=bad','board=hot&days=28','board=hot&days=1/../','board=top&playernum=4&days=7&level=3&playlength=-1&types=other']){
 assert.equal((await read(q)).reason,'filter')
}
assert.equal(calls.length,0)
const pair=await Promise.all([read('board=grade'),read('board=grade&owner=private')])
assert.equal(calls.length,1)
assert.equal(calls[0],'https://nodocchi.moe/api/gradechanges.php')
assert.deepEqual(pair[0].rows[1],{name:'兔兔',time:1739967200,players:4,from:14,to:15,high:true,games:104,total:456,days:10})
assert.equal(pair[1].rows[0].high,false)
time+=30000
assert.equal((await read('board=grade')).fetched,pair[0].fetched)
assert.equal(calls.length,1)
raw={list:[{username:'白'},{username:'青',rankchange:-2},{username:'北',rankchange:0}]}
const hot=await read('board=hot&days=1')
assert.deepEqual(hot.rows.map(r=>r.change),[null,-2,0])
raw={starttime:1739967200,endtime:1739977200,data:[top]}
const filter='board=top&playernum=3&days=7&level=3&playlength=1&types='
const peak=await read(filter+'max3games')
assert.deepEqual(peak.rows[0],{name:'南风',rank:1,pt:-30,games:10,seats:[3,4,3],best:120.5})
assert.equal(calls.at(-1),'https://nodocchi.moe/api/varity.php?playernum=3&days=7&types=max3games&level=3&playlength=1')
assert.equal((await read(filter+'bee')).rows[0].best,null)
raw=[]
assert.equal((await read('board=grade&refresh=1')).rows.length,0)
time+=310000
raw={list:[{username:'青',rankchange:'<b>bad</b>'}]}
assert.equal((await read('board=hot&days=1')).stale,true)
assert.equal((await read('board=hot&days=3')).ok,false)
const broken=rankingSource(async()=>new Response('window.test=1'))
assert.equal((await broken(new URLSearchParams('board=grade'))).ok,false)
console.log('PASS feed allowlist, parsing, high rank, heat, metrics, time range, cache and failures')
