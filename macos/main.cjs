const {app,BrowserWindow,ipcMain,dialog,Menu,Notification,protocol,shell}=require('electron')
const {spawn}=require('node:child_process')
const {randomBytes}=require('node:crypto')
const path=require('node:path'),fs=require('node:fs')
const {createGames}=require('./game.cjs')
const {importYear}=require('./annual.cjs')
const origin='http://127.0.0.1:43741/'
const token=randomBytes(32).toString('hex')
const test=process.argv.includes('--tutu-smoke-test')
app.setName('TuTu')
const data=test?fs.mkdtempSync(path.join(app.getPath('temp'),'tutu-mac-')):path.join(app.getPath('appData'),'TuTuTenhou')
fs.mkdirSync(data,{recursive:true,mode:0o700})
app.setPath('userData',data)
protocol.registerSchemesAsPrivileged([{scheme:'tutu-assets',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}])
let main,service,games,dirty=false,importing=false,quitting=false,closing=false,watchTimer
const send=m=>{if(main&&!main.isDestroyed()&&main.webContents.getURL()===origin)main.webContents.send('tutu-status',m)}
function show(){if(main&&!main.isDestroyed()){main.restore();main.show();main.focus()}}
async function personal(batch){
 const res=await fetch(origin+'personal',{method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
  headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(batch)})
 if(!res.ok)throw Error('archive')
 return res.json()
}
function start(){
 return new Promise((resolve,reject)=>{
  const args=[path.join(__dirname,'server.mjs'),'--desktop']
  if(test)args.push('--offline')
  service=spawn(process.execPath,args,{cwd:data,windowsHide:true,stdio:['pipe','pipe','pipe'],
   env:{...process.env,ELECTRON_RUN_AS_NODE:'1',PORT:'43741',TUTU_REPLAY_TOKEN:token}})
  let ready=false,output=''
  const timer=setTimeout(()=>reject(Error('timeout')),18000)
  service.stderr.resume()
  service.stdout.on('data',buf=>{
   output+=buf.toString()
   if(!ready&&output.includes('READY')){ready=true;clearTimeout(timer);resolve()}
  })
  service.once('error',reject)
  service.once('exit',()=>{
   clearTimeout(timer)
   if(!ready)return reject(Error('service'))
   if(!quitting){
    dialog.showErrorBox('兔兔','本地数据服务意外停止，请重新打开兔兔。')
    app.exit(1)
   }
  })
 })
}
async function annual(){
 if(importing)return
 importing=true
 try{
  const files=await dialog.showOpenDialog(main,{title:'选择天凤官方年度 ZIP',properties:['openFile'],filters:[{name:'ZIP',extensions:['zip']}]})
  if(files.canceled)return
  const n=await importYear(files.filePaths[0],path.join(data,'cache'))
  await dialog.showMessageBox(main,{message:'已导入 '+n+' 个新日志文件，请重新查询。'})
 }catch{dialog.showErrorBox('导入未完成','请检查年度 ZIP 文件是否完整。已导入的文件会保留。')}
 finally{importing=false}
}
function receive(e,m){
 if(!main||main.isDestroyed()||e.sender!==main.webContents||e.senderFrame!==e.sender.mainFrame||e.senderFrame.url!==origin)return
 if(m==='notes-clean'||m==='notes-dirty'){dirty=m==='notes-dirty';return}
 if(m==='import-year')return annual()
 if(!m||typeof m!=='object')return
 if(['watch-test','watch-alert'].includes(m.type)){
  if(Notification.isSupported()){
   const note=new Notification({title:'兔兔 · 观战',body:String(m.text||'观战通知已开启').slice(0,180),silent:!m.sound})
   note.on('click',()=>{show();send({type:'watch-open'})})
   note.show()
  }
  return
 }
 games.handle(m).catch(()=>send({type:'play-status',text:'操作未完成，请检查网络和设置后重试。'}))
}
async function quit(){
 if(closing||quitting)return
 if(importing){dialog.showErrorBox('导入中','请等待年度日志导入完成。');return}
 closing=true
 if(dirty||games?.active()){
  const {response}=await dialog.showMessageBox({message:'退出兔兔？',detail:(dirty?'有尚未保存的笔记。':'')+(games?.active()?'天凤窗口也会关闭，请确认对局已经结束。':''),buttons:['取消','退出'],cancelId:0,defaultId:0})
  if(response!==1){closing=false;return}
 }
 await Promise.race([games?.finish(),new Promise(r=>setTimeout(r,4800))])
 quitting=true
 clearInterval(watchTimer)
 main?.webContents.session.flushStorageData()
 for(const w of BrowserWindow.getAllWindows())w.destroy()
 service?.stdin.end()
 app.quit()
}
function external(link){
 try{
  const u=new URL(link)
  if([origin+'history.html'].includes(link)||u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
    (['tenhou.net','nodocchi.moe'].includes(u.hostname)||u.hostname==='github.com'&&/^\/KomariF\/TUTU(?:\/|$)/.test(u.pathname)))
   shell.openExternal(u.href).catch(()=>{})
 }catch{}
}
let tools
function opponents(){
 if(tools&&!tools.isDestroyed()){tools.show();tools.focus();return}
 tools=new BrowserWindow({title:'兔兔 · 同桌战绩',width:430,height:560,minWidth:350,
  webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true}})
 tools.webContents.on('will-navigate',e=>e.preventDefault())
 tools.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 tools.loadURL(origin+'?tools').catch(()=>tools.close())
}
function menu(){
 const items=[
  {label:'兔兔',submenu:[{role:'about',label:'关于兔兔'},
   {label:'打开本地数据文件夹',click:()=>shell.openPath(data)},
   {label:'查看 GitHub 发布记录',click:()=>external('https://github.com/KomariF/TUTU/releases')},
   {type:'separator'},{role:'hide',label:'隐藏兔兔'},{role:'quit',label:'退出兔兔'}]},
  {label:'编辑',submenu:['undo','redo','cut','copy','paste','selectAll'].map(role=>({role}))},
  {label:'窗口',submenu:[{label:'返回兔兔',accelerator:'CmdOrCtrl+1',click:show},
   {label:'同桌战绩',accelerator:'CmdOrCtrl+2',click:opponents},
   {role:'minimize',label:'最小化'},{role:'togglefullscreen',label:'全屏'},{role:'close',label:'关闭窗口'}]}]
 Menu.setApplicationMenu(Menu.buildFromTemplate(items))
}
async function init(){
 await start()
 games=createGames({send,personal})
 ipcMain.on('tutu-request',receive)
 menu()
 main=new BrowserWindow({width:1210,height:915,minWidth:840,minHeight:590,title:'兔兔 · 天凤对局与复盘',backgroundColor:'#101015',
  webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false}})
 const wc=main.webContents
 wc.setWindowOpenHandler(({url})=>{external(url);return {action:'deny'}})
 wc.on('will-navigate',(e,url)=>{if(url!==origin){e.preventDefault();external(url)}})
 wc.session.setPermissionRequestHandler((_wc,perm,done)=>done(perm==='clipboard-sanitized-write'))
 main.on('close',e=>{if(!quitting){e.preventDefault();quit()}})
 await main.loadURL(origin)
 watchTimer=setInterval(()=>send({type:'watch-tick'}),45000)
}
if(!app.requestSingleInstanceLock())app.quit()
else{
 app.on('second-instance',show)
 app.on('activate',show)
 app.on('before-quit',e=>{if(!quitting){e.preventDefault();quit()}})
 app.whenReady().then(init).catch(e=>{
  if(test)console.error(e)
  quitting=true;service?.kill()
  dialog.showErrorBox('兔兔启动失败','请确认本地端口 43741 未被其他程序占用，且数据文件夹可写。')
  app.exit(1)
 })
}
