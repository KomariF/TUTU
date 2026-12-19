// The staged file starts with applyPreferences from GameLook.cs.
// No Electron object, credentials or native messaging API is exposed to the site.
if(process.isMainFrame && location.origin==='https://tenhou.net' && /^\/3\/(?:index\.html)?$/.test(location.pathname)){
 const {ipcRenderer}=require('electron')
 const wanted=ipcRenderer.sendSync('game-style')
 if(wanted){
  try{
   applyPreferences(wanted)
   ipcRenderer.send('style-ready',Object.entries(wanted).every(([k,v])=>localStorage.getItem(k)===v))
  }catch{ipcRenderer.send('style-ready',false)}
 }
}
