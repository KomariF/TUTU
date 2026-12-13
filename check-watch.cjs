const {chromium}=require('playwright')
const {spawn}=require('node:child_process')
const assert=require('node:assert/strict')

const fs=require('node:fs')
const tmp=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'tutu-watch-'))
fs.mkdirSync(tmp+'/cache')
fs.writeFileSync(tmp+'/cache/scb20261101.log.gz',require('node:zlib').gzipSync('18:37 | 34 | 四鳳南喰赤－ | 月见(+45.0) 阿东(+12.0) 南风(-18.0) 白(-39.0)'))
fs.writeFileSync(tmp+'/cache/scb20261031.log.gz',require('node:zlib').gzipSync([
 '17:00 | 26 | 四上南喰赤－ | 兔兔(+42.0) 青空(+8.0) 流星(-16.0) 夏雨(-34.0)',
 '16:00 | 28 | 四特南喰赤－ | 流星(+48.0) 青空(+7.0) 兔兔(-17.4) 夏雨(-37.6)',
 '15:00 | 16 | 四上東喰赤速 | 兔兔(+37.0) 流星(+8.0) 青空(-12.0) 夏雨(-33.0)',
 '14:00 | 25 | 四特南喰赤 | 青空(+44.0) 流星(+9.0) 夏雨(-18.0) 兔兔(-35.0)',
 '13:00 | 25 | 四特南喰赤 | 流星(+40.0) 兔兔(+10.0) 青空(-10.0) 夏雨(-40.0)',
 '12:00 | 15 | 三鳳南喰赤－ | 兔兔(+50.0) 朝阳(-4.0) 秋月(-46.0)',
 '11:00 | 17 | 四般南喰赤－ | 兔兔(+35.0) 朝阳(+6.0) 秋月(-10.0) 青空(-31.0)'
].join('\n')))
const server=spawn(process.execPath,[require.resolve('./server.mjs'),'--desktop','--offline'],{cwd:tmp,env:{...process.env,PORT:'43749'}})
const sample=(id,name,start)=>({info:{id,starttime:start,playernum:4,playerlevel:3,playlength:2},players:[name,'阿东','南风','白'].map(name=>({name,grade:16,rate:2110}))})
;(async()=>{
 const {ranked,watchSource}=await import('./watch.mjs')
 const a=sample('AFE312EA','青岚',1797101940),b=sample('12DA46FE','月见',1797101970)
 let calls=0
 const source=watchSource(async()=>{calls++;return Response.json([a,a,b,{info:{ron2:1}}])})
 const batches=await Promise.all([source(),source(),source()])
 assert.equal(calls,1);assert.equal(batches[0].games.length,2)
 assert.equal((await watchSource(async()=>{throw Error()})()).ok,false)
 assert.throws(()=>ranked([sample('bad-url','a',123)]))
 assert.equal((await watchSource(async()=>Response.json([a],{headers:{date:'Sat, 12 Dec 2026 19:59:00 GMT','last-modified':'Sat, 12 Dec 2026 19:52:00 GMT'}}))()).ok,false)
 const browser=await chromium.launch({channel:'msedge'})
 try{
 const p=await browser.newPage({viewport:{width:1200,height:850}})
 p.setDefaultTimeout(6000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{
  window.events=[]
  window.chrome.webview={postMessage(m){events.push(m)},addEventListener(){}}
 })
 let data={games:ranked([a]),ok:true,asOf:Date.now()}
 await p.route('**/watch',r=>r.fulfill({json:data}))
 await p.goto('http://127.0.0.1:43749/')
 await p.click('#watchNav')
 await p.waitForSelector('.wg-person')
 await p.fill('#wg-id','月见')
 assert.match(await p.innerText('#wg-msg'),/无法判断/)
 await p.click('#wg-msg button')
 await p.click('#wg-config')
 await p.check('#wg-alerts')
 await p.waitForFunction(()=>!document.querySelector('#wg-refresh').disabled)
 await p.click('#close')
 data.games=ranked([a,b])
 const refresh=async()=>{await p.click('#wg-refresh');await p.waitForFunction(()=>!document.querySelector('#wg-refresh').disabled)}
 await refresh();await refresh()
 assert.equal(await p.evaluate(()=>events.filter(m=>m.type==='watch-alert').length),1)
 await p.selectOption('.wg-join select','1');await p.fill('#wg-id','月见');await p.click('.wg-join button')
 assert.equal(await p.evaluate(()=>events.at(-1).id),b.info.id);assert.equal(await p.evaluate(()=>events.at(-1).seat),0)
 await p.click('#wg-reset');await p.check('#wg-only')
 assert.equal(await p.locator('.wg-row').count(),1)
 await p.selectOption('#wg-room','特上')
 assert.equal(await p.locator('.wg-row').count(),0)
 await p.fill('#wg-id','月见')
 assert.equal(await p.locator('.wg-row').count(),1)
 await p.click('.wg-lit')
 assert(await p.isVisible('#lookup'))
 await p.waitForSelector('#list button')
 assert.equal(await p.innerText('#name'),'月见');assert.match(await p.innerText('#lookup'),/当前 PT/)
 assert.match(await p.innerText('#save'),/已收藏/)
 const history=p.locator('#recentPlayers button')
 assert.deepEqual(await history.allTextContents(),['月见'])
 await p.locator('#tabs button').nth(1).click()
 assert.match(await p.innerText('#analysis'),/2026-11/)
 await p.locator('#tabs button').nth(2).click()
 assert.match(await p.innerText('#analysis'),/安定段位/)
 await p.locator('#tabs button').nth(3).click()
 assert.match(await p.innerText('#analysis'),/牌谱/)
 await p.click('#watchNav')
 await p.click('#wg-manage')
 await p.fill('#wg-add input','风铃');await p.click('#wg-add button')
 assert.match(await p.innerText('#wg-saved'),/风铃/)
 await p.click('#close')
 data={...data,ok:false};await refresh()
 assert.match(await p.innerText('#wg-msg'),/状态未知/)
 assert(await p.isDisabled('.wg-join button'))
 await p.reload();await p.click('#watchNav')
 await p.waitForSelector('.wg-person')
 assert.match(await p.innerText('#wg-pins'),/月见/)
 await p.click('#home')
 assert.deepEqual(await history.allTextContents(),['月见'])
 const search=async id=>{
  await p.fill('#lookup form input',id)
  await p.click('#lookup form button')
  await p.waitForFunction(name=>!document.querySelector('#results').hidden&&document.querySelector('#name').textContent===name,id)
 }
 await search('阿东')
 await search('未参赛的测试玩家')
 assert.deepEqual(await history.allTextContents(),['阿东','月见'])
 await history.filter({hasText:'月见'}).click()
 await p.waitForSelector('#list button')
 assert.equal(await p.innerText('#name'),'月见')
 assert.deepEqual(await history.allTextContents(),['月见','阿东'])
 await p.click('#clearRecent');await p.click('#cancelRecent')
 assert.equal(await history.count(),2)
 await p.click('#clearRecent');await p.click('#confirmRecent')
 assert.equal(await history.count(),0)
 assert.match(await p.innerText('#save'),/已收藏/)
 await p.reload();await p.click('#home');await p.waitForSelector('#list button')
 assert.equal(await history.count(),0)
 await search('兔兔')
 const progression=await p.evaluate(()=>{
  const games=['10:00','11:00','12:00'].map(time=>({time:'2026-10-31 '+time,rule:'三特南',rank:3}))
  const state=currentPoints(games,'三人',[
   {mode:'三人',date:'2026-10-31 10:30',level:14,pt:50},
   {mode:'四人',date:'2026-10-31 11:30',level:18,pt:1200}
  ])
  return [state.level,state.pt,...games.map(r=>gamePoints(r,gameLevels.get(r)))]
 })
 assert.deepEqual(progression,[13,710,null,-105,-90])
 const deltas=()=>p.locator('#list .gamePt').allTextContents()
 assert.deepEqual(await deltas(),['+60 PT','0 PT','+40 PT','— PT','+30 PT','+135 PT','+30 PT'])
 const rules=()=>p.locator('#list .gameRule').allTextContents()
 const gameRanks=()=>p.locator('#list .gameLevel').allTextContents()
 assert.deepEqual(await rules(),['四上南喰赤','四特南喰赤','四上东喰赤速','四特南喰赤','四特南喰赤','三凤南喰赤','四般南喰赤'])
 assert.equal((await gameRanks())[3],'—')
 await p.selectOption('#lengthFilter','东风')
 assert.deepEqual(await rules(),['四上东喰赤速'])
 await p.click('#list .gameRule')
 assert.match(await p.innerText('dialog'),/四上東喰赤速/)
 await p.click('#close');await p.click('#clear')
 assert.equal(await p.locator('#list .grid > b').nth(1).innerText(),'-17.4')
 await p.locator('#list .placement').nth(3).click()
 await p.selectOption('#trialLevel','13')
 assert.equal(await p.innerText('#trialPt'),'-90 PT')
 await p.click('#close')
 assert.equal((await deltas())[3],'— PT')
 await p.evaluate(()=>record('兔兔',{mode:'四人',date:'2026-10-31 12:30',level:13,pt:1570,source:'PT 校准'}))
 await p.reload();await p.click('#home');await search('兔兔')
 assert.equal((await deltas())[3],'≈-105 PT')
 assert.deepEqual(await gameRanks(),['≈五段','≈五段','≈五段','≈五段','≈四段','—','≈新人'])
 assert.match(await p.innerText('#currentPt'),/995\/2000/)
 if(process.env.TUTU_PT_PREVIEW)await p.locator('.logs').screenshot({path:process.env.TUTU_PT_PREVIEW})
 await p.selectOption('#rank','4')
 await p.click('#sort')
 assert.deepEqual(await deltas(),['≈-105 PT'])
 assert.deepEqual(await gameRanks(),['≈五段'])
 await p.click('#clear')
 for(const width of [1024,901,820,761,760,700,466,465,390,320]){
  await p.setViewportSize({width,height:830})
  if(width===390&&process.env.TUTU_PT_MOBILE)await p.locator('.logs').screenshot({path:process.env.TUTU_PT_MOBILE})
  assert(await p.evaluate(()=>['.gameRule','.gameLevel','.placement'].every(selector=>{
   const head=document.querySelector('.head '+(selector==='.placement'?'.rankHeading':selector))
   return [...document.querySelectorAll('#list '+selector)].every(el=>
    Math.abs(head.getBoundingClientRect().left-el.getBoundingClientRect().left)<1 && el.scrollWidth<=el.clientWidth+1)
  })),'Misaligned or clipped game columns at '+width)
  assert(await p.evaluate(()=>[...document.querySelectorAll('.grid .gamePt')].every(pt=>
   pt.getBoundingClientRect().right<=pt.parentElement.nextElementSibling.getBoundingClientRect().left
  )),'PT overlaps score at '+width)
 }
 await p.setViewportSize({width:1200,height:850})
 await p.click('#watchNav')
 await p.waitForSelector('.wg-person')
 assert.match(await p.innerText('#wg-pins'),/月见/)
 data={...data,ok:true,asOf:Date.now()};await refresh()
 await p.fill('#wg-id','')
 await p.locator('#wg-id').blur()
 fs.mkdirSync('dist',{recursive:true})
 await p.screenshot({path:'dist/1.5.0-watch.png'})
 const checkContrast=async()=>{
  const ratios=await p.evaluate(()=>{
   function lum(rgb){
    const a=rgb.match(/[\d.]+/g).slice(0,3).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+.055)/1.055)**2.4)
    return a[0]*.2126+a[1]*.7152+a[2]*.0722
   }
   function ratio(col,bg){
    const l1=lum(col)+.05,l2=lum(bg)+.05
    return Math.max(l1/l2,l2/l1)
   }
   const sample=document.createElement('span');document.body.append(sample)
   const css=v=>{sample.style.color='var(--'+v+')';return getComputedStyle(sample).color}
   const head=document.querySelector('.wg-head')
   const colors=getComputedStyle(head).backgroundImage.match(/rgb\([^)]+\)/g)
   if(!colors||!colors.includes(css('hero')))throw Error('watch header is outside the selected palette')
   const results={}
   for(const sel of ['.wg-head h1','.wg-delay','#wg-pins','#wg-manage']){
    const col=getComputedStyle(document.querySelector(sel)).color
    results[sel]=Math.min(...colors.map(bg=>ratio(col,bg)))
   }
   const input=document.querySelector('#wg-id')
   results.placeholder=ratio(getComputedStyle(input,'::placeholder').color,getComputedStyle(input).backgroundColor)
   for(const sel of ['#wg-config','#wg-refresh','.wg-panel','.wg-join button','#wg-people']){
    const el=document.querySelector(sel),s=getComputedStyle(el)
    results[sel]=ratio(s.color,s.backgroundColor)
   }
   sample.remove()
   return results
  })
  console.log('Lobby text minimum contrast',Math.min(...Object.values(ratios)).toFixed(2))
  for(const [name,ratio] of Object.entries(ratios))assert(ratio>=4.5,name+' contrast '+ratio)
 }
 await checkContrast()
 await p.click('#wg-config');await p.screenshot({path:'dist/1.5.0-watch-settings.png'});await p.click('#close')
 await p.click('#settings');await p.click('[data-skin-choice=mint]');await p.click('#applySkin')
 await p.waitForSelector('#skinNote:text("已保存")')
 await p.click('#watchNav');await p.waitForSelector('.wg-person')
 await checkContrast()
 await p.click('#settings');await p.click('[data-skin-choice=auto]')
 const pink=await p.evaluate(()=>{const c=document.createElement('canvas');const g=c.getContext('2d');g.fillStyle='#ff80be';g.fillRect(0,0,300,150);return c.toDataURL().split(',')[1]})
 await p.setInputFiles('[data-file=cloth]',{name:'pink.png',mimeType:'image/png',buffer:Buffer.from(pink,'base64')})
 await p.waitForSelector('#assets:text("pink.png")');await p.click('#applySkin');await p.waitForSelector('#skinNote:text("已保存")')
 await p.click('#watchNav');await p.waitForSelector('.wg-person');await checkContrast()
 for(const width of [1200,820,420,390,320]){
  await p.setViewportSize({width,height:830})
  assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),'overflow at '+width)
 }
 assert.deepEqual(errors,[])
 console.log('PASS: PT by rank, promotion, demotion, manual preview, cache, filtering, search, query history, favorites, bridge, deduplication and widths')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.stdin.end())
