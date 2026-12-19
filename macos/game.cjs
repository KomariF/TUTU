const {BrowserWindow,session,dialog,ipcMain}=require('electron')
const {randomUUID}=require('node:crypto')
const path=require('node:path')
const {setTimeout:wait}=require('node:timers/promises')
const {read,fill}=require('./adapters.cjs')
const tenhou='https://tenhou.net',miai='https://riichi.miai.moe'
const gamePage=url=>/^https:\/\/tenhou\.net\/3\/(?:index\.html)?(?:\?L[1-7]\d{3})?(?:#.*)?$/.test(url)
const room=x=>typeof x==='string'&&/^[1-7]\d{3}$/.test(x)
const replay=x=>typeof x==='string'&&/^log=[\da-z-]{10,80}(?:&tw=[0-3])?(?:&ts=\d{1,2})?(?:&tj=\d{1,3})?$/i.test(x)
function focus(w){
 if(w&&!w.isDestroyed()){if(w.isMinimized())w.restore();w.show();w.focus();return true}
 return false
}
function profile(name){
 const s=session.fromPartition(name)
 s.setPermissionRequestHandler((_wc,_p,done)=>done(false))
 s.setPermissionCheckHandler(()=>false)
 return s
}
function remote(s,url,title,preload){
 const home=new URL(url).origin
 const w=new BrowserWindow({width:1140,height:860,minWidth:620,minHeight:520,title,backgroundColor:'#101015',
  webPreferences:{session:s,preload,sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true}})
 const wc=w.webContents
 w.on('page-title-updated',e=>e.preventDefault())
 for(const evt of ['will-navigate','will-redirect'])wc.on(evt,(e,target)=>{
  if(!target.startsWith(home+'/'))e.preventDefault()
 })
 wc.setWindowOpenHandler(({url})=>{
  if(home===miai&&/^https:\/\/riichi\.miai\.moe\/r\/[^?#/]+\/(simulate|take-over)\/\d+\/[^/?#]+(?:[?#].*)?$/.test(url))
   remote(s,url,'兔兔 · Miai')
  return {action:'deny'}
 })
 wc.on('did-fail-load',(_e,code,_msg,_url,top)=>{
  if(top&&code!==-3&&!w.isDestroyed())w.setTitle('连接失败 · 请检查网络后重新打开')
 })
 w.loaded=wc.loadURL(url).then(()=>true,()=>false)
 return w
}
function jpeg(value){
 if(typeof value!=='string'||value.length>6000000||!value.startsWith('/9j/'))throw Error('图像无效')
 return Buffer.from(value,'base64')
}
function style(look){
 if(!look)return {}
 const prefs={}
 if(look.restore)return {prefs}
 if(!/^[\da-f]{6}$/.test(look.back))throw Error('颜色无效')
 prefs.msk=look.back==='000000'?null:look.back
 const root='tutu-assets://local/'+randomUUID()+'/'
 const assets={prefs,root}
 if(look.table){assets.table=jpeg(look.table);prefs.backgroundImage=root+'table.jpg'}
 const se={}
 for(const [key,v] of Object.entries(look.sounds||{})){
  const u=new URL(v)
  if(!/^(1|[3-9]|1[01]|2[5-9]|3[0-6]|4[01])$/.test(key)||u.protocol!=='https:'||u.username||u.password||v.length>2048)throw Error('配置无效')
  se[key]={url:u.href}
 }
 if(Object.keys(se).length){assets.se=JSON.stringify({ver:1,se});prefs.se=root+'se.json'}
 return assets
}
function serve(s,obj){
 if(!obj.root)return
 s.protocol.handle('tutu-assets',req=>{
  const url=req.url.split('?')[0]
  const file=url===obj.root+'table.jpg'?obj.table:url===obj.root+'se.json'?obj.se:null
  if(!file||req.method!=='GET')return new Response(null,{status:404})
  return new Response(file,{headers:{'content-type':typeof file==='string'?'application/json':'image/jpeg',
   'access-control-allow-origin':tenhou,'cache-control':'no-store','x-content-type-options':'nosniff'}})
 })
}
exports.createGames=function({send,personal}){
 let game,dispatch,review,clearing=false
 const status=text=>send({type:'play-status',text})
 const sessionInfo=()=>send({type:'play-session',active:!!game})
 const dispatchInfo=(text,busy)=>send({type:'dispatch-status',text,busy})
 function trusted(e){
  return game&&e.sender===game.w.webContents&&e.senderFrame===e.sender.mainFrame&&gamePage(e.senderFrame.url)
 }
 ipcMain.on('game-style',e=>{e.returnValue=trusted(e)?game.assets.prefs??null:null})
 ipcMain.on('style-ready',(e,ok)=>{
  if(!trusted(e))return
  const {profile,look}=game.req
  if(look)send({type:'look-status',profile,stamp:look.stamp,ok:ok===true,restore:look.restore,
   text:ok?(look.restore?'已恢复天凤原设置':'外观已写入天凤'):'天凤未接受外观设置'})
 })
 function size(g,rotate=false){
  const {profile,look}=g.req
  if(g.width)send({type:'table-size',width:g.width,height:g.height,profile,stamp:g.assets.table?look.stamp:null,rotate})
 }
 async function scan(g){
  if(g.busy)return g.busy
  const {w,req}=g,{owner,temporary}=req
  if(temporary||g.paused||w.isDestroyed()||!gamePage(w.webContents.getURL()))return
  const wc=w.webContents
  g.busy=(async()=>{
   const measure=await wc.executeJavaScript("(()=>{const el=document.querySelector('div[style*=_bg9_1024x0768],div[style*=tutu-assets]');return el?[el.clientWidth,el.clientHeight]:null})()")
   if(game!==g||g.paused)return
   if(measure&&measure[0]>=200&&measure[1]>=150&&(measure[0]!==g.width||measure[1]!==g.height)){
    ;[g.width,g.height]=measure;size(g)
   }
   if(!owner)return
   const batch=await wc.executeJavaScript(read+'('+JSON.stringify(owner)+')')
   if(!batch||game!==g||g.paused)return
   const saved=JSON.stringify(batch)
   if(saved===g.last||saved.length>65536)return
   const {items,rooms}=batch
   let text=batch.foreign?'未发现当前昵称的牌谱，请核对昵称':batch.waiting?'等待结算':'自动归档已开启'
   if(items.length||rooms.length){
    const result=await personal({owner,items,rooms})
    if(game!==g||g.paused)return
    if(result.pending)send({type:'room-pending',owner})
    if(result.added){
     if(g.last)size(g,true)
     send({type:'play-archived',owner,added:result.added})
    }
    text=result.added?'已自动归档 '+result.added+' 场':result.pending?'个室牌谱待核对':'已检查个人牌谱'
   }
   g.last=saved
   send({type:'archive-status',owner,text})
  })().catch(()=>{if(game===g)status('牌谱检查暂未完成，将自动重试。')}).finally(()=>{g.busy=null})
  return g.busy
 }
 async function open(req){
  const {owner,temporary,profile:id}=req
  if(!/^[a-f0-9-]{36}$/.test(id)||typeof owner!=='string'||owner.length>40||/^(NoName$|ID[a-z0-9]{8}-)|[\x00-\x1f]/i.test(owner)||
   (req.room!=null&&!room(req.room)))return
  if(clearing)return status('正在清理登录资料，请稍候。')
  if(game){
   if(req.type==='play-clear'||req.previous||game.req.profile!==id||game.req.temporary!==temporary||game.req.room!==req.room)
    return status('请先结束对局并关闭当前天凤窗口。')
   focus(game.w);return
  }
  const key='persist:tenhou-'+id
  if(req.type==='play-clear'){
   clearing=true
   try{
    const {response}=await dialog.showMessageBox({type:'warning',message:'清除本档案的天凤登录和偏好？',detail:'请先备份引继码。兔兔的笔记和战绩会保留。',buttons:['取消','清除'],cancelId:0,defaultId:0})
    if(response===1){await profile(key).clearStorageData();await profile(key).clearCache();status('已清除天凤登录和偏好。')}
   }finally{clearing=false}
   return
  }
  const assets=style(temporary?null:req.look)
  const s=profile(temporary?'guest-'+randomUUID():key)
  serve(s,assets)
  const name='兔兔 · 天凤'+(req.room?' L'+req.room:'')+(temporary?' · 临时对局':owner?' · '+owner:'')
  const w=remote(s,tenhou+'/3/'+(req.room?'?L'+req.room:''),name,path.join(__dirname,'game-preload.cjs'))
  const g=game={req,w,assets}
  sessionInfo()
  const timer=setInterval(()=>scan(g),3000)
  w.webContents.on('did-finish-load',()=>scan(g))
  w.on('close',e=>{
   if(g.allow||temporary||!owner||g.paused)return
   e.preventDefault()
   if(g.closing)return
   g.closing=true
   Promise.race([(async()=>{await g.busy;await scan(g)})(),wait(4500)]).finally(()=>{
    g.allow=true;if(!w.isDestroyed())w.destroy()
   })
  })
  w.on('closed',()=>{
   clearInterval(timer)
   if(assets.root)s.protocol.unhandle('tutu-assets')
   if(temporary)s.clearStorageData().catch(()=>{})
   else s.flushStorageData()
   game=null;sessionInfo()
  })
 }
 async function ai(req){
  const isReview=req.query!=null
  if(![3,4].includes(req.players))return
  if(isReview){
   if(!replay(req.query)||focus(review))return
  }else if(focus(dispatch)||!room(req.room)||!Number.isInteger(req.count)||req.count<1||req.count>=req.players||
   ![0,1,2].includes(req.speed)||!['A','B','C'].includes(req.model))return
  const params={review:isReview,value:isReview?tenhou+'/5/?'+req.query:req.room,players:req.players,count:req.count,east:req.east,model:req.model,speed:req.speed}
  const w=remote(profile('persist:miai'),miai+'/','兔兔 · Miai '+(isReview?'复盘':'派遣 · L'+req.room))
  if(isReview)review=w
  else{
   dispatch=w;dispatchInfo('正在连接 Miai…',true)
   w.once('closed',()=>{dispatch=null;dispatchInfo('派遣窗口已关闭，已提交的请求不会自动撤销。',false)})
  }
  if(await w.loaded){
   for(let i=0;i<45&&!w.isDestroyed();i++){
    await wait(350)
    if(w.isDestroyed()||!w.webContents.getURL().startsWith(miai+'/'))return
    const done=await w.webContents.executeJavaScript(fill+'('+JSON.stringify(params)+')').catch(()=>false)
    if(done){
     if(!isReview)dispatchInfo('已请求派遣，请在 Miai 查看结果或完成验证。',true)
     return
    }
   }
  }
  if(w.isDestroyed())return
  w.setTitle('兔兔 · Miai 未能自动填写，请核对网络和页面')
  if(!isReview)dispatchInfo('请在 Miai 查看派遣状态，不会自动重试。',true)
 }
 return {
  active:()=>!!game,
  finish:async()=>{if(game){await game.busy;if(game)await scan(game)}},
  async handle(m){
   switch(m.type){
    case 'play-state':sessionInfo();break
    case 'play-focus':focus(game?.w);sessionInfo();break
    case 'play-stop':if(game)game.paused=true;break
    case 'play-open':case 'play-clear':return open(m)
    case 'play-replay':
     if(replay(m.query))remote(profile('persist:replays'),tenhou+'/5/?'+m.query,'兔兔 · 天凤回放')
     break
    case 'dispatch-focus':focus(dispatch);break
    case 'miai':return ai(m)
    case 'spectate':
     if(/^[a-f0-9]{8}$/i.test(m.id)&&[0,1,2,3].includes(m.seat))remote(profile('watch'),tenhou+'/3/?wg='+m.id+'&tw='+m.seat,'兔兔 · 观战')
     break
    case 'room-saved':
     if(game&&game.req.owner===m.owner)send({type:'archive-status',owner:m.owner,text:'已补收个室牌谱'})
     break
    case 'look-frame':
     if(game?.assets.table&&game.req.profile===m.profile&&m.look.stamp===game.req.look.stamp){
      game.assets.table=jpeg(m.look.table)
      const url=game.assets.prefs.backgroundImage
      await game.w.webContents.executeJavaScript("((url)=>{const el=document.querySelector('div[style*=tutu-assets]');if(el&&localStorage.backgroundImage===url)el.style.backgroundImage='url('+url+'?frame='+Date.now()+')'})("+JSON.stringify(url)+")")
     }
   }
  }
 }
}
