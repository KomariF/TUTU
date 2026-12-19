import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {gunzipSync} from 'node:zlib'
const base='https://tenhou.net/sc/raw/'
fs.mkdirSync('cache',{recursive:true})
const size=p=>fs.existsSync(p)?fs.statSync(p).size:0
function get(file,path){
 const curl=process.platform==='win32'?'curl.exe':process.platform==='darwin'?'/usr/bin/curl':'curl'
 const buf=execFileSync(curl,['-q','-fsSL','--retry','2','--connect-timeout','10','--max-time','45',base+file],{maxBuffer:5000000,windowsHide:true})
 if(path.endsWith('.gz'))gunzipSync(buf)
 else if(!buf.toString().includes('scb'))throw Error('Invalid index')
 fs.writeFileSync(path+'.part',buf);fs.renameSync(path+'.part',path)
}
const lock='cache/sync.lock'
if(size(lock)){let alive=true;try{process.kill(+fs.readFileSync(lock),0)}catch{alive=false}if(alive)process.exit(2)}
fs.writeFileSync(lock,String(process.pid))
try{
const entries=[]
for(const name of ['old','list']){
 const p='cache/'+name
 if(!size(p)||Date.now()-fs.statSync(p).mtimeMs>=1200000)get('list.cgi'+(name==='old'?'?old':''),p)
 for(const [,file,local,kind,date,bytes] of fs.readFileSync(p,'utf8').matchAll(/file:'((?:\d{4}\/)?(sc([bc])(\d{8}(?:\d{2})?)\.(?:log|html)\.gz))',size:(\d+)/g)){
 entries.push({file,local,kind,date,bytes})
 }
}
const month=/^\d{6}$/.test(process.argv[2])?process.argv[2]:''
const depth=month?Infinity:Number(process.argv[2]||43)
const dates=[...new Set(entries.map(e=>e.date.slice(0,8)))].sort().reverse().slice(0,depth)
const latest=entries.filter(x=>x.kind==='b').at(-1)?.date
const priority=e=>e.date.length===8?1:e.date>=latest?0:2
const all=entries.filter(e=>e.date.startsWith(month)&&dates.includes(e.date.slice(0,8))).sort((a,b)=>priority(a)-priority(b)||b.date.localeCompare(a.date))
for(const {file,local,bytes} of all){
 const p='cache/'+local
 if(size(p)>=+bytes)continue
 get('dat/'+file,p)
 console.log(local)
}
}finally{fs.unlinkSync(lock)}

