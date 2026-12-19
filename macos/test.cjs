const {_electron}=require('playwright')
const assert=require('node:assert/strict'),path=require('node:path')
const folder=path.resolve('dist/mac-stage/app')
async function run(){
 const packaged=process.argv[2]
 const args=packaged?['--tutu-smoke-test']:[folder,'--tutu-smoke-test']
 const app=await _electron.launch({executablePath:packaged||path.resolve('dist/mac-runtime/electron.exe'),args,timeout:20000})
 try{
  const page=await app.firstWindow({timeout:12000})
  page.setDefaultTimeout(6500)
  page.on('pageerror',e=>console.error('renderer',e.message))
  await page.waitForSelector('#play')
  const evalUI=fn=>page.evaluate(fn)
  assert(await evalUI(()=>!!window.tutuDesktop&&!window.require))
  console.log('PASS sandboxed app and service')
  await app.evaluate(({app})=>{
   app.on('session-created',s=>{
    s.protocol.handle('https',r=>new Response('<!doctype html><meta charset=utf-8><body>Fixture</body>',{headers:{'content-type':'text/html'}}))
   })
  })
  const send=m=>page.evaluate(m=>window.tutuDesktop.postMessage(m),m)
  await evalUI(()=>{localStorage.mine='TuTuTest'})
  await page.reload()
  await page.waitForSelector('#play')
  const id=await evalUI(()=>crypto.randomUUID())
  const req={type:'play-open',owner:'TuTuTest',profile:id,temporary:false,room:'7113',look:{stamp:'seed',back:'aabbcc',table:'/9j/AA==',sounds:{25:'https://example.org/p.ogg'}}}
  async function open(message,match){
   const promise=app.waitForEvent('window',{timeout:7000})
   await send(message)
   const w=await promise
   await w.waitForURL(match,{timeout:6000})
   await w.waitForSelector('body',{timeout:6000})
   return w
  }
  const g=await open(req,'https://tenhou.net/3/?L7113')
  const result=await g.evaluate(async()=>{
   const prefs=localStorage
   const se=prefs.se&&await (await fetch(prefs.se)).json()
   return [typeof window.tutuDesktop,typeof window.require,prefs.msk,se?.se[25].url,prefs.backgroundImage&& (await (await fetch(prefs.backgroundImage)).arrayBuffer()).byteLength]
  })
  assert.deepEqual(result,['undefined','undefined','aabbcc','https://example.org/p.ogg',4])
  console.log('PASS private room, remote isolation, table, RGB, SE')
  await g.evaluate(()=>{
   localStorage.marker='fixture'
   const item={log:'2026122011gm-0009-7113-12345678',oya:0,uname:['TuTuTest','A','B','C'],sc:'410,51,290,9,220,-18,80,-42'}
   localStorage.log0=JSON.stringify(item)
   localStorage.log1=JSON.stringify({...item,log:'2026122012gm-0009-0000-12345678'})
   localStorage.log2=JSON.stringify({...item,log:'2026122013gm-0009-0000-12345678',uname:['Other','A','B','C']})
  })
  const count=()=>evalUI(async()=>{const data=await fetch('/books',{method:'POST',body:JSON.stringify({id:'TuTuTest',action:'list'})});return (await data.json()).rows.length})
  for(let j=0;j<28&&await count()!==2;j++)await page.waitForTimeout(250)
  assert.equal(await count(),2)
  await page.click('#libraryNav')
  await page.click('#categories button:text-is("个室")')
  await page.waitForSelector('.book summary')
  assert.equal(await page.locator('.book summary').count(),1)
  console.log('PASS auto archive, own matches only, separate private room')
  async function close(w){
   const done=w.waitForEvent('close',{timeout:8000})
   await w.close();await done
  }
  await close(g)
  const tmp=await open({...req,temporary:true},'https://tenhou.net/3/?L7113')
  assert.equal(await tmp.evaluate(()=>localStorage.getItem('marker')),null)
  assert.equal(await tmp.evaluate(()=>localStorage.getItem('msk')),null)
  await close(tmp)
  const resumed=await open({...req,look:{restore:true,stamp:'s'}},'https://tenhou.net/3/?L7113')
  assert.deepEqual(await resumed.evaluate(()=>[localStorage.marker,localStorage.getItem('msk')]),['fixture',null])
  await close(resumed)
  assert.equal(await count(),2)
  console.log('PASS reopen profile, guest isolation, restore preferences, no duplicates')
  const r=await open({type:'play-replay',query:'log=2026122011gm-0009-7113-12345678&tw=1'},/tenhou.net\/5\/\?log=/)
  assert.equal(await r.evaluate(()=>localStorage.getItem('marker')),null)
  await close(r)
  const s=await open({type:'spectate',id:'aabbccdd',seat:2},'https://tenhou.net/3/?wg=aabbccdd&tw=2')
  await close(s)
  const m=await open({type:'miai',room:'7113',players:4,count:3,model:'B',speed:1},'https://riichi.miai.moe/')
  assert(await m.evaluate(()=>!window.tutuDesktop&&!window.require))
  await close(m)
  console.log('PASS replay, watch and Miai window routing')
 }catch(e){console.error(e);throw e}finally{
  await app.evaluate(({BrowserWindow})=>{for(const w of BrowserWindow.getAllWindows().filter(w=>!w.webContents.getURL().startsWith("http://127.0.0.1:")))w.destroy()}).catch(()=>{})
  await app.close()
 }
}
run().catch(e=>{console.error(e);process.exitCode=1})
