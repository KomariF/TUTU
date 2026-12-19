// Usage: node check-auto.cjs [--live] <owner> <first.xml> <second.xml>
// Exercises two sanma games in a disposable desktop database, without copying a user profile.
const {chromium}=require('playwright')
const {spawn}=require('node:child_process')
const {DatabaseSync}=require('node:sqlite')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const args=process.argv.slice(2)
const live=args[0]==='--live'
if(live)args.shift()
const [id,...files]=args
assert.equal(files.length,2)
const inputs=files.map(file=>({name:path.basename(file),xml:fs.readFileSync(file,'utf8')}))
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'tutu-auto-'))
fs.mkdirSync(tmp+'/cache')
fs.writeFileSync(tmp+'/cache/sync.lock',String(process.pid))
const token=require('node:crypto').randomUUID()
const url='http://127.0.0.1:43758/'
const server=spawn(live?require.resolve('./desktop/build/app/node.exe'):process.execPath,[require.resolve(live?'./desktop/build/app/server.mjs':'./server.mjs'),'--desktop',...(live?[]:['--offline'])],{cwd:tmp,env:{...process.env,PORT:'43758',TUTU_REPLAY_TOKEN:token}})
;(async()=>{
 await new Promise(resolve=>server.stdout.once('data',resolve))
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const p=await browser.newPage()
  p.setDefaultTimeout(18000)
  p.on('pageerror',console.error)
  await p.addInitScript(()=>{window.chrome.webview=Object.assign(new EventTarget(),{postMessage(){}})})
  await p.goto(url)
  const items=await p.evaluate(async({inputs,id})=>{
   localStorage.mine=id
   localStorage.temporary='1'
   return Promise.all(inputs.map(async({name,xml})=>{
    const [row]=await historyFile(new File([xml],name),id)
    delete row.xml
    return row
   }))
  },{inputs,id})
  async function archive(item){
   const r=await fetch(url+'personal',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({owner:id,items:[item]})})
   assert.equal((await r.json()).added,1)
  }
  await archive(items[0])
  const db=new DatabaseSync(tmp+'/replays.sqlite',{readOnly:true})
  const saved=()=>db.prepare('SELECT count(*) n FROM replayFiles WHERE owner=?').get(id).n
  const attempts=[0,0]
  let release
  const gate=new Promise(resolve=>release=resolve)
  await p.route('**/books',async route=>{
   const {action,key}=route.request().postDataJSON()
   if(action!=='history-fetch')return route.continue()
   const index=items.findIndex(row=>row.log===key)
   assert.notEqual(index,-1)
   attempts[index]++
   if(!index)await gate
   if(index===1&&attempts[index]===1)return route.fulfill({status:503,json:{}})
   if(live)return route.continue()
   return route.fulfill({json:{ok:true,rows:inputs[index].xml}})
  })
  await p.reload()
  await p.waitForSelector('#play')
  await p.evaluate(()=>localStorage.removeItem('temporary'))
  assert.deepEqual(attempts,[0,0])
  await p.reload()
  await p.click('#careerNav')
  await p.click('#careerModes button:text("三麻")')
  const status=p.locator('#career [role=status]')
  await p.waitForFunction(()=>document.querySelector('#career [role=status]').textContent.includes('完整牌谱 0 场'))
  assert.equal(saved(),0)
  release()
  await p.waitForFunction(()=>document.querySelector('#career [role=status]').textContent.includes('完整牌谱 1 场'))
  assert.equal(saved(),1)
  console.log('PASS startup',await status.innerText())
  await archive(items[1])
  await p.evaluate(owner=>chrome.webview.dispatchEvent(new MessageEvent('message',{data:{type:'play-archived',owner,added:1}})),id)
  await p.waitForFunction(()=>document.querySelector('#career [role=status]').textContent.includes('完整牌谱 2 场 / 8 局'),null,{timeout:55000})
  const metrics=await p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('#careerBody dl div')].map(el=>[el.firstChild.textContent,el.lastChild.textContent])))
  assert.equal(metrics.和牌率,'62.50%')
  assert.equal(metrics.放铳率,'25.00%')
  assert.equal(saved(),2)
  assert.deepEqual(attempts,[1,2])
  console.log('PASS archive, retry, live career refresh',await status.innerText(),metrics.和牌率,metrics.放铳率)
  await p.screenshot({path:'dist/auto-career.png'})
  await p.reload()
  await p.click('#libraryNav')
  await p.waitForSelector('#bookState:text("2 份完整牌谱")')
  assert.deepEqual(attempts,[1,2])
  db.close()
  console.log('PASS restart without repeat download')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.stdin.end())
