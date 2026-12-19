const {chromium}=require('playwright')
const {spawn}=require('node:child_process')
const {DatabaseSync}=require('node:sqlite')
const assert=require('node:assert/strict')
const fs=require('node:fs'),{gzipSync,gunzipSync}=require('node:zlib')
const tmp=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'tutu-history-'))
const live=process.argv[2]==='--live'
if(live){
 fs.mkdirSync(tmp+'/cache')
 fs.writeFileSync(tmp+'/cache/sync.lock',String(process.pid))
}
const server=spawn(live?require.resolve('./desktop/build/app/node.exe'):process.execPath,[require.resolve(live?'./desktop/build/app/server.mjs':'./server.mjs'),'--desktop',...(live?[]:['--offline'])],{cwd:tmp,env:{...process.env,PORT:'43757'}})
const url='http://127.0.0.1:43757/'
const log='2026121905gm-0029-0000-ed95bd1d'
const input={log,oya:2,uname:['TUTU','南','西','北'],sc:'297,9.7,502,60.2,203,-19.7,-2,-50.2'}
async function test(channel){
 const browser=await chromium.launch({channel})
 try{
 const p=await browser.newPage()
 p.setDefaultTimeout(6000)
 p.on('pageerror',console.error)
 await p.goto(url+'history.html')
 const href=await p.getAttribute('#exportBookmark','href')
 await p.route('https://tenhou.net/**',route=>route.fulfill({contentType:'text/html',body:'<a>export</a>'}))
 await p.goto('https://tenhou.net/3/')
 await p.evaluate(({input,href})=>{
  localStorage.log39=JSON.stringify({...input,extra:'ignore'})
  localStorage.log0=JSON.stringify({...input,uname:['Other']})
  localStorage.log2=JSON.stringify({...input,sc:null})
  document.querySelector('a').href=href
 },{input,href})
 p.once('dialog',d=>d.accept('TUTU'))
 const [download]=await Promise.all([p.waitForEvent('download'),p.click('a')])
 const json=fs.readFileSync(await download.path())
 assert.deepEqual(JSON.parse(json),{format:'tutu-browser-1',items:[input]})
 console.log('PASS',channel,'bookmark export in isolated mock origin')
 if(channel==='chrome')return
 await p.goto(url)
 await p.evaluate(()=>localStorage.mine='TUTU')
 await p.reload()
 await p.click('#libraryNav')
 await p.click('#historyImport summary')
 const db=new DatabaseSync(tmp+'/replays.sqlite',{readOnly:true})
 const file={name:'test.json',mimeType:'application/json',buffer:json}
 const xml='<mjloggm><GO type="17" lobby="5423"/><UN n0="A" n1="TUTU" n2="C"/><INIT seed="0,0" oya="0"/><RYUUKYOKU owari="400,25,350,0,300,-25,0,0"/></mjloggm>'
 const batch=[file,file,{name:'2026122011gm-0011-5423-12345678.mjlog',mimeType:'application/octet-stream',buffer:gzipSync(xml)},{name:'bad.xml',mimeType:'text/xml',buffer:Buffer.from('bad')}]
 await p.setInputFiles('#historyFiles',batch)
 await p.waitForSelector('#historyStatus:text("可补全 2 场")')
 assert.equal(db.prepare('SELECT COUNT(*) n FROM games').get().n,0)
 await p.click('#historySave')
 await p.waitForSelector('#bookState:text("1 份完整牌谱")')
 assert.equal(db.prepare('SELECT tw FROM games WHERE log=?').get(log).tw,2)
 assert.equal(db.prepare('SELECT tw FROM games WHERE log<>?').get(log).tw,1)
 assert(gunzipSync(db.prepare('SELECT xml FROM replayFiles').get().xml).toString().includes('owari'))
 await p.setInputFiles('#historyFiles',batch)
 await p.waitForSelector('#historyStatus:text("已有视角 2")')
 assert(await p.isHidden('#historySave'))
 await p.click('#categories button:text("个室")')
 await p.waitForSelector('#bookState:text("1 场")')
 await p.click('#categories button:text("段位战")')
 await p.waitForSelector('#bookState:text("0 份完整牌谱")')
 if(!live){
 const raw=process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):xml.replace('type="17" lobby="5423"','type="41" lobby="0"').replace('n1="TUTU" n2="C"','n1="B" n2="TUTU" n3="D"')
 await p.route('**/books',route=>route.request().postDataJSON().action==='history-fetch'?route.fulfill({json:{ok:true,rows:raw}}):route.continue())
 }
 await p.click('#fetchHistory')
 await p.waitForSelector('#fetchStatus:text("已保存 1 份")',{timeout:16000})
 await p.waitForSelector('#bookState:text("1 份完整牌谱")')
 await p.selectOption('#bookKind',{label:'完整牌谱'})
 await p.waitForSelector('#bookState:text("1 场")')
 await p.selectOption('#bookKind',{label:'待下载牌谱'})
 await p.waitForSelector('#bookState:text("0 场")')
 assert.equal(db.prepare('SELECT COUNT(*) n FROM replayFiles').get().n,2)
 await p.click('#careerNav')
 await p.waitForSelector('#career [role=status]:text("完整牌谱 1 场")')
 const metrics=()=>p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('#careerBody dl div')].map(el=>[el.firstChild.textContent,el.lastChild.textContent])))
 const basic=await metrics()
 assert.equal(basic.记录场数,'1')
 if(live||process.argv[2]){
  console.log(basic)
  assert.equal(basic.和牌率,'42.86%')
  assert.equal(basic.放铳率,'14.29%')
  assert.equal(basic.平均打点,'5167')
  assert.equal(basic.平均铳点,'7700')
  assert.equal(basic.自摸率,'33.33%')
  assert.equal(basic.记录等级,'六段')
 }
 if(live||process.argv[2])await p.screenshot({path:'dist/career.png'})
 await p.setViewportSize({width:420,height:850})
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await p.setViewportSize({width:1280,height:760})
 await p.click('#careerModes button:text("三麻")')
 await p.waitForSelector('#careerBody p:text("尚无三麻")')
 await p.click('#careerModes button:text("四麻")')
 for(const name of ['立直','更多','和铳分布','血统','最近大铳','最常同桌']){
  await p.click('#careerTabs button:text-is("'+name+'")')
  assert((await p.textContent('#careerBody')).length)
 }
 const ranked=xml.replace('5423','0').replace('<INIT seed="0,0" oya="0"/>','<INIT seed="0,0" oya="0"/><N who="1" m="32"/><N who="1" m="256"/><E5/><REACH who="1" step="2"/><AGARI who="0" fromWho="1" ten="30,8000,1"/><AGARI who="2" fromWho="1" ten="30,3900,0"/><INIT seed="1,0" oya="1"/>').replace('RYUUKYOKU ','RYUUKYOKU hai1="2,3" ')
 await p.click('#libraryNav')
 await p.click('#historyImport summary')
 await p.setInputFiles('#historyFiles',{name:'2026122011gm-0011-0000-11111111.mjlog',mimeType:'text/xml',buffer:Buffer.from(ranked)})
 await p.click('#historySave')
 await p.waitForSelector('#historyStatus:text("已补全")')
 await p.click('#careerNav')
 await p.click('#careerModes button:text("三麻")')
 await p.waitForSelector('#career [role=status]:text("完整牌谱 1 场 / 2 局")')
 const sanma=await metrics()
 assert.equal(sanma.记录场数,'1')
 assert.equal(sanma.放铳率,'50.00%')
 assert.equal(sanma.平均铳点,'11900')
 assert.equal(sanma.立直率,'50.00%')
 assert.equal(sanma.流听率,'100.00%')
 assert.equal(sanma.副露率,'0.00%')
 const perf=await p.evaluate(()=>{
  const box=document.createElement('div')
  const report=()=>{},state={metric:1,window:20,term:''}
  const games=Array.from({length:1000},(_,i)=>({time:'2026-12-01 12:34',rule:'三般東',rank:1,players:['A','B','C'],detail:{hands:Array.from({length:8},(_,j)=>({win:j===0&&i<50?32000:0,roles:decodeYaku(k=>k==='yakuman'?'41,39':null)}))}}))
  const t=performance.now(),labels=[]
  for(const w of [20,50,100]){
   state.window=w;careerPanel(box,7,games,state,report)
   labels.push(box.querySelector('.trendPoint').textContent)
  }
  const duration=performance.now()-t
  state.rare=true;careerPanel(box,8,games,state,report)
  return {duration,labels,yaku:box.textContent}
 })
 assert.match(perf.labels[0],/12.50%/)
 assert.match(perf.labels[1],/12.50%/)
 assert.match(perf.labels[2],/6.25%/)
 assert.match(perf.yaku,/四暗刻单骑 · 双倍役满/)
 assert.match(perf.yaku,/大三元/)
 console.log('PASS simulated 1000 cached matches, three trend calculations (ms)',perf.duration)
 await p.click('#careerTabs button:text-is("最近大铳")')
 assert.match(await p.textContent('#careerBody'),/11900/)
 await p.click('#careerTabs button:text-is("基本")')
 await p.click('#careerModes button:text("四麻")')
 assert.deepEqual(await metrics(),basic)
 console.log('PASS career, sanma, yonma, private exclusion, double ron, north and closed kan')
 await p.click('#libraryNav')
 await p.click('#categories button:text-is("个室")')
 await p.click('.book summary')
 await p.click('.book button:text-is("对局报告")')
 assert.match(await p.innerText('#gameReport'),/个室 · 不计入生涯/)
 await p.keyboard.press('Escape')
 db.close()
 console.log('PASS preview, JSON, gzip, seats, deduplication, private game, XML enrichment')
 }finally{await browser.close()}
}
;(async()=>{
 await new Promise(resolve=>server.stdout.once('data',resolve))
 await test('msedge')
 await test('chrome')
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.stdin.end())
