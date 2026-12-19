const {contextBridge,ipcRenderer}=require('electron')
if(process.isMainFrame && location.href==='http://127.0.0.1:43741/'){
 const handlers=new Set()
 ipcRenderer.on('tutu-status',(_event,data)=>{
  for(const handler of handlers)handler({data})
 })
 contextBridge.exposeInMainWorld('tutuDesktop',{
  postMessage:message=>ipcRenderer.send('tutu-request',message),
  addEventListener:(name,handler)=>{
   if(name==='message' && typeof handler==='function')handlers.add(handler)
  }
 })
}
