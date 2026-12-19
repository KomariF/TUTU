// Explicit allowlist: never bundle the developer's cache, credentials or replay library.
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
const root=fileURLToPath(new URL('../',import.meta.url))
const dest=path.join(root,'dist','mac-stage','app')
fs.mkdirSync(dest,{recursive:true})
for(const name of ['public','server.mjs','sync.mjs','archive.mjs','rankings.mjs','watch.mjs','LICENSE']){
 fs.cpSync(path.join(root,name),path.join(dest,name),{recursive:true})
}
for(const name of ['main.cjs','preload.cjs','annual.cjs','game.cjs']){
 fs.copyFileSync(path.join(root,'macos',name),path.join(dest,name))
}
fs.writeFileSync(path.join(dest,'package.json'),JSON.stringify({name:'tutu-tenhou',productName:'TuTu',version:'1.8.1',main:'main.cjs'}))
// Reuse exactly the Windows adapter scripts, without shipping C# or doing runtime source evaluation.
function constant(file,key){
 const src=fs.readFileSync(path.join(root,'desktop',file+'.cs'),'utf8').replaceAll('\r\n','\n')
 const marker='const string '+key+'=@"'
 const pos=src.indexOf(marker)
 if(pos<0)throw Error('Missing adapter '+key)
 const value=src.slice(pos+marker.length).split('";\n')[0].replaceAll('""','"')
 if(value.length>6000)throw Error('Unexpected adapter '+key)
 return value
}
const apply=constant('GameLook','Apply').replace('"+LobbySearch+@"',constant('GameLook','LobbySearch'))
const read=constant('Play','ReadList'),fill=constant('Play','fill')
for(const src of [apply,read,fill])new Function('return '+src)
fs.writeFileSync(path.join(dest,'adapters.cjs'),'module.exports='+JSON.stringify({read,fill}))
fs.writeFileSync(path.join(dest,'game-preload.cjs'),
 'const applyPreferences='+apply+'\n'+fs.readFileSync(path.join(root,'macos','game-preload.cjs'),'utf8'))
console.log(dest)
