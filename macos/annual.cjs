const {execFile}=require('node:child_process')
const fs=require('node:fs/promises'),path=require('node:path')
const run=require('node:util').promisify(execFile)
const z=require('node:zlib')
async function read(args,maxBuffer){
 const {stdout}=await run('/usr/bin/unzip',args,{encoding:'buffer',maxBuffer,timeout:60000})
 return stdout
}
exports.importYear=async function(file,cache){
 const names=(await read(['-Z1',file],4*1024*1024)).toString().split('\n')
 let count=0
 for(const name of names){
  const match=/^(?:[\w.-]+\/)*(scb\d{8}(?:\d\d)?\.log|scc\d{8}(?:\d\d)?\.html)(\.gz)?$/.exec(name)
  if(!match)continue
  const target=path.join(cache,match[1]+'.gz')
  if(await fs.stat(target).catch(()=>null))continue
  const data=await read(['-p',file,name],50000000)
  if(!data.length)continue
  const gzip=match[2]?data:z.gzipSync(data)
  if(!z.gunzipSync(gzip,{maxOutputLength:50000000}).length)continue
  const tmp=target+'.import'
  await fs.writeFile(tmp,gzip)
  try{await fs.link(tmp,target);count++}catch(e){if(e.code!=='EEXIST')throw e}
  finally{await fs.unlink(tmp)}
 }
 return count
}
