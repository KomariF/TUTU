// Originals stay in the local UI. Only prepared game snapshots are sent to the desktop shell.
const skins=(()=>{
 const names={gold:'月下黑金',mint:'薄荷奶酪',auto:'图片取色'}
 const vars=['page','card','shade','base','sub','edge','accent','focus','nav','navText','soft','cta','ctaText','title','hero']
 const root=document.documentElement
 const defaultBack='#d4a550'
 const channels=['R','G','B']
 const clamp=(n,max)=>Math.max(0,Math.min(max,n))
 function frame(target,asset){
  target.classList.toggle('artCover',asset?.fit==='cover')
  target.style.setProperty('--art-fit',asset?.fit==='cover'?'cover':'contain')
  target.style.setProperty('--art-at',(asset?.x??50)+'% '+(asset?.y??50)+'%')
 }
 function fitControls(id,label){
  return `<div id="${id}Fit" class="fitControls" hidden>
   <div role="group" aria-label="${label}显示方式">
    <button data-fit="contain">完整显示</button><button data-fit="cover">铺满</button>
   </div>
   <span>拖动图片调整位置</span><button class="centerArt">居中</button>
  </div>`
 }
 let current={skin:'gold'},previous,activeUrl,cleanup=()=>{},db
 function store(value,id,look){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('local',value?'readwrite':'readonly'),os=tx.objectStore('local')
   const request=value?os.put(value,'appearance'):os.get('appearance')
   if(id&&look){
    os.put(look,lookKey(id))
    if(look.table)os.put(value.cloth,lookKey(id)+'.cloth')
    else os.delete(lookKey(id)+'.cloth')
   }
   tx.oncomplete=()=>resolve(request.result)
   tx.onabort=()=>reject(tx.error)
  })
 }
 // Weight vivid pixels, while retaining a neutral fallback for monochrome pictures.
 async function picture(file){
  if(file.size>20*1024*1024||!/^image\/(jpeg|webp|png)$/.test(file.type))throw Error('请选择 20 MB 内的 PNG、JPG 或 WebP 图片。')
  const bmp=await createImageBitmap(file,{resizeWidth:64,resizeHeight:64})
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64
  const ctx=canvas.getContext('2d');ctx.drawImage(bmp,0,0);bmp.close()
  const pixels=ctx.getImageData(0,0,64,64).data
  const bins=Array(72).fill(0)
  let count=0
  for(let i=0;i<pixels.length;i+=4){
   if(pixels[i+3]<128)continue
   count++
   const r=pixels[i],g=pixels[i+1],b=pixels[i+2],hi=Math.max(r,g,b),delta=hi-Math.min(r,g,b)
   if(delta<15)continue
   const hue=hi===r?(g-b)/delta:hi===g?2+(b-r)/delta:4+(r-g)/delta
   // Group nearby hues so dark illustrations with a blue gradient aren't
   // outweighed by a few bright pixels of exactly the same color.
   const bucket=Math.round((hue+6)*12)%72
   for(let d=-3;d<=3;d++)bins[(bucket+d+72)%72]+=delta*(4-Math.abs(d))/4
  }
  if(!count)throw Error('图片完全透明，请重新选择。')
  const max=Math.max(...bins)
  return {file,hue:max?bins.indexOf(max)*5:215,sat:max/count<1?6:52}
 }
 // Old records have no source flag. Prefer an existing custom home image.
 function tintSource(obj){
  return obj.auto&&(obj.tintFrom!=='cloth'||!obj.cloth)?'auto':'cloth'
 }
 function paint(obj){
  const {skin}=obj
  const source=obj[tintSource(obj)]
  root.dataset.skin=skin
  vars.forEach(k=>root.style.removeProperty('--'+k))
  if(skin==='auto'&&source){
   const color=(l,s=source.sat)=>'hsl('+source.hue+' '+s+'% '+l+'%)'
   const palette=[color(97),color(99),color(94),color(16),color(32,18),color(85),color(29),color(21),color(83),color(15),color(93),color(29),'#fff',color(21),color(90)]
   vars.forEach((k,i)=>root.style.setProperty('--'+k,palette[i]))
  }
  if(activeUrl)URL.revokeObjectURL(activeUrl)
  activeUrl=skin!=='gold'&&obj[skin]?URL.createObjectURL(obj[skin].file):null
  root.classList.toggle('hasArt',!!activeUrl)
  frame(root,obj[skin])
  if(activeUrl)root.style.setProperty('--art','url("'+activeUrl+'")')
  else root.style.removeProperty('--art')
 }
 const gallery=new Map()
 const unpack=asset=>{
  if(!asset)return []
  const {extra=[],...first}=asset
  return [first,...extra.map(item=>item.file?item:{...first,file:item,address:undefined})]
 }
 function writeGallery(add,remove=[]){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('local','readwrite'),os=tx.objectStore('local')
   for(const asset of add)os.put(asset,'cloth:'+asset.uid)
   for(const uid of remove)os.delete('cloth:'+uid)
   tx.oncomplete=resolve
   tx.onabort=()=>reject(tx.error)
  })
 }
 async function loadGallery(){
  const list=await new Promise((resolve,reject)=>{
   const req=db.transaction('local').objectStore('local').getAll(IDBKeyRange.bound('cloth:','cloth;'))
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
  })
  for(const asset of list.sort((a,b)=>a.created-b.created))gallery.set(asset.uid,asset)
  if(current.cloth&&!current.cloth.uid){
   const legacy=unpack(current.cloth).map((a,i)=>({...a,uid:crypto.randomUUID(),created:Date.now()+i}))
   for(const asset of legacy)gallery.set(asset.uid,asset)
   current.cloth={...legacy[0],extra:legacy.slice(1)}
   await writeGallery(legacy)
   await store(current)
  }
 }
 async function load(){
  try{
   db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('tutu.ui',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('local')
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
   })
   current=await store()||current
   await loadGallery()
  }catch{db=null}
  paint(current)
 }
 const ready=load()
 const channel=new BroadcastChannel('tutu.appearance')
 channel.onmessage=async()=>{if(db){current=await store()||current;paint(current)}}
 const initialTable={width:1600,height:1311}
 const lookKey=id=>'game-look.'+id
 const reports=new Map()
 async function gameLook(id,suffix=""){
  await ready
  if(!db)return null
  return new Promise((resolve,reject)=>{
   const req=db.transaction('local').objectStore('local').get(lookKey(id)+suffix)
   req.onsuccess=()=>resolve(req.result||null)
   req.onerror=()=>reject(req.error)
  })
 }
 function report({profile,stamp,text,restore,ok}){
  reports.set(profile,{stamp,text})
  const status=document.getElementById('lookStatus')
  if(status?.dataset.stamp===stamp)status.textContent=text
  if(restore&&ok&&db){
   const os=db.transaction('local','readwrite').objectStore('local')
   const key=lookKey(profile),req=os.get(key)
   req.onsuccess=()=>{if(req.result?.stamp===stamp)os.delete(key)}
  }
 }
 function tableSize(id){
  const [width,height]=(localStorage.getItem('table.size.'+id)||'').split('x').map(Number)
  return width>=200&&width<=16000&&height>=150&&height<=16000?{width,height}:null
 }
 function fitTable(view,size){
  const {width,height}=size||initialTable
  view.style.aspectRatio=width+' / '+height
  view.parentElement.querySelector('#tableSize').textContent=size?'牌桌尺寸　'+width+' × '+height+'　·　等比预览':'首次进入天凤后自动匹配牌桌比例'
 }
 async function resizeTable({profile,width,height,stamp,rotate=false}){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<200||height<150||width>16000||height>16000)return
  localStorage.setItem('table.size.'+profile,width+'x'+height)
  const view=document.querySelector('#clothPreview')
  if(view?.dataset.profile===profile)fitTable(view,{width,height})
  if(!stamp)return
  const [source,look]=await Promise.all([gameLook(profile,'.cloth'),gameLook(profile)])
  if(!source||look?.stamp!==stamp)return
  if(rotate&&!source.extra?.length)return
  const table=await tableImage(choose(profile,source,rotate),{width,height})
  window.chrome.webview.postMessage({type:'look-frame',profile,look:{width,height,stamp,table,rotate}})
 }
 const selected=new Map()
 function choose(profile,source,rotate){
  const pool=unpack(source)
  let index=selected.get(profile)??Number(localStorage.getItem('cloth.last.'+profile)??-1)
  if(index>=pool.length)index=-1
  if(rotate||index<0){
   index=index<0?Math.floor(Math.random()*pool.length):(index+1+Math.floor(Math.random()*(pool.length-1)))%pool.length
   selected.set(profile,index)
   localStorage.setItem('cloth.last.'+profile,String(index))
  }
  return pool[index]
 }
 async function launchLook(profile){
  const look=await gameLook(profile)
  if(look?.table){
   const source=await gameLook(profile,'.cloth')
   if(source?.extra?.length)look.table=await tableImage(choose(profile,source,true),look)
  }
  return look
 }
 async function tableImage(asset,size){
  const img=await createImageBitmap(asset.file)
  try{
   const canvas=document.createElement('canvas')
   const {width,height}=size
   const factor=Math.min(1,2048/Math.max(width,height))
   const w=canvas.width=Math.round(width*factor),h=canvas.height=Math.round(height*factor)
   const ctx=canvas.getContext('2d',{alpha:false})
   ctx.fillStyle='#144742';ctx.fillRect(0,0,w,h)
   const draw=(scale,x,y)=>{
    const width=img.width*scale,height=img.height*scale
    ctx.drawImage(img,(w-width)*x/100,(h-height)*y/100,width,height)
   }
   const cover=Math.max(w/img.width,h/img.height)
   if(asset.fit==='cover')draw(cover*(asset.zoom||1),asset.x??50,asset.y??50)
   else{
    ctx.save();ctx.filter='blur(36px)';ctx.globalAlpha=.58
    draw(cover*1.15,50,50);ctx.restore()
    draw(Math.min(w/img.width,h/img.height),50,50)
   }
   for(const quality of [.92,.82,.68,.52,.38]){
    const jpeg=canvas.toDataURL('image/jpeg',quality).split(',')[1]
    if(jpeg&&jpeg.length<=1800000)return jpeg
   }
   throw Error('桌布压缩失败，请换一张图片。')
  }finally{img.close()}
 }
 const voiceNames=['碰','杠','吃','立直','荣和','自摸'].flatMap(n=>[n+' · 男',n+' · 女'])
 function soundMap(pack){
  if(!pack)return null
  const sounds={...pack.effects}
  for(const clip of pack.clips){
   // v1.5.1 saved the exact label, but did not store sparse action numbers.
   const id=clip.id??(voiceNames.indexOf(clip.name)+25)
   if(id<25||id>36||sounds[id])throw Error('无法确认动作编号，请重新导入语音包。')
   sounds[id]=clip.url
  }
  return sounds
 }
 function open(host,id,owner){
  cleanup()
  let draft={...current},urls=[],disposed=false,revision=0
  host.innerHTML=`<section class="panel">
    <h2>软件皮肤</h2><p>主题和图片保存在本机。应用后可撤销上次更改。</p>
    <div class="choices">${Object.entries(names).map(([key,v],i)=>'<button data-skin-choice="'+key+'"><span class="swatch" style="background:'+['linear-gradient(120deg,#17171d 60%,#e7c487 60%)','linear-gradient(120deg,#81d8cf 60%,#f8f5d6 60%)','linear-gradient(120deg,#f9dbe5,#a3c4fa,#c8f5da)'][i]+'"></span>'+v+'</button>').join('')}</div>
    <div class="mini"><div id="heroPreview" class="artPreview"><img alt="首页主图预览" draggable="false"></div><b>天凤大厅</b><span>进入天凤</span></div>
    ${fitControls('hero','主图')}
    <div class="row" id="artChooser"><label class="tool">更换首页主图<input type="file" hidden data-file="hero" accept="image/jpeg,image/png,image/webp"></label><button id="unsetArt">移除主图</button></div>
    <div id="tintSource" class="fitControls" hidden>
     <span>取色来源</span>
     <div role="group" aria-label="取色来源"><button data-tint="auto">首页主图</button><button data-tint="cloth">桌布</button></div>
    </div>
    <p id="skinTips"></p><div class="row"><button class="primary" id="applySkin">应用主题</button><button id="cancelSkin">取消</button><button id="undoSkin">撤销</button></div>
    <p id="skinNote" role="status"></p></section>
   <section class="panel" id="mediaStudio"><div class="row"><h2>外观与声音</h2><span class="right" id="profileName"></span></div>
    <div id="mediaTabs" class="row"><button data-pane="clothPane">桌布</button><button data-pane="backPane">牌背</button><button data-pane="voicePane">语音包</button></div>
    <div id="clothPane">
    <div class="studioBox">
     <div class="row"><h3>桌布库</h3><small id="clothCount"></small><label class="tool right">＋ 导入桌布<input type="file" multiple hidden data-file="cloth" accept="image/jpeg,image/png,image/webp"></label></div>
     <div class="row" id="clothMode"><button id="singleCloth">固定单张</button><button id="shuffleCloth">随机轮换</button></div>
     <div id="clothGrid"></div>
     <div class="row" id="selection"><b id="poolInfo"></b><button class="right" id="allCloths">全选</button><button id="noneCloths">清空选择</button></div>
     <p id="poolHint"></p>
     <details id="clothLink"><summary>使用桌布网址</summary><p>导入时会访问该图片地址，请使用可信的 HTTPS 直链。</p><div class="row"><input id="clothURL" aria-label="桌布地址" type="url" placeholder="https://…/table.jpg"><button id="readCloth">导入</button><button id="copyCloth">复制地址</button></div></details>
    </div>
    <div class="studioBox" id="cropBox">
    <div class="row"><h3>调整取景</h3><span id="assets"></span></div>

    <div id="clothPreview" class="tableArt artPreview"><img alt="桌布预览" draggable="false"><div aria-hidden="true">${'<i></i>'.repeat(8)}</div></div>
    <p id="tableSize"></p>
    ${fitControls('cloth','桌布')}
    <label class="row" id="zoomLine">缩放<input id="clothZoom" type="range" min="100" max="300"><output id="zoomValue"></output></label>
    <p>每张桌布独立保存取景。选择「铺满」可拖动和缩放。</p>
    <div class="row" id="assetTools"><input id="clothName" aria-label="桌布名称" maxlength="60"><button id="renameCloth">重命名</button><button id="deleteCloth">删除</button></div>
    </div></div>
    <div id="backPane" hidden><div id="backSample" aria-hidden="true">${'<i></i>'.repeat(8)}</div>
    <section class="backColor" aria-label="牌背颜色">
     <div class="row"><h4>牌背颜色</h4><input type="color" id="backPicker" aria-label="选择牌背颜色"><output id="backHex"></output><button id="resetBack" title="恢复默认牌背颜色">重置</button></div>
     ${channels.map(c=>`<div class="rgbLine">
      <label for="back${c}">${c}</label>
      <input type="range" min="0" max="255" id="back${c}" aria-label="牌背 ${c}">
      <input type="number" id="value${c}" min="0" max="255" step="1" aria-label="牌背 ${c} 数值">
     </div>`).join('')}
    </section>
    <p id="gameRGB"></p></div><div id="voicePane" hidden>
    <h4>天凤语音包 · SE</h4>
    <div class="row"><input id="voiceURL" type="url" placeholder="https://…/se.json" aria-label="语音包配置地址"><button id="readVoice">读取</button><label class="tool">导入 JSON<input type="file" hidden id="voiceFile" accept=".json,application/json"></label></div>
    <div class="row" id="voiceButtons"></div><audio controls hidden preload="none" style="max-width:100%"></audio>
    <p id="voiceInfo"></p><div class="row"><button id="copyVoice">复制配置地址</button><button id="unsetVoice">移除语音包</button></div>
    <p>桌布留在本机。读取、试听和游戏加载语音时会连接音频来源，请使用可信的语音包。</p>
    </div><div class="row studioFoot"><b id="activeSet"></b><button id="cancelMedia" class="right">取消</button><button id="saveArt">仅保存方案</button><button id="applyGame" class="primary">应用到天凤</button></div>
    <p id="lookIntro"></p><button id="clearMedia">清空预览</button>
    <p role="status" id="mediaNote"></p>
    <div id="lookActions" class="row"><span id="lookStatus" role="status"></span><button id="restoreGame" class="right">恢复天凤原设置</button></div></section>`
  const find=q=>host.querySelector(q),audio=find('audio')
  find('#profileName').textContent='档案 · '+(owner||'默认档案')
  const tabs=[...host.querySelectorAll('[data-pane]')]
  for(const tab of tabs)tab.onclick=()=>{
   for(const item of tabs){
    item.setAttribute('aria-pressed',String(item===tab))
    find('#'+item.dataset.pane).hidden=item!==tab
   }
  }
  tabs[0].click()
  const status=find('#lookStatus')
  find('#clothPreview').dataset.profile=id||''
  fitTable(find('#clothPreview'),tableSize(id))
  find('#lookIntro').textContent=id?'应用到「'+(owner||'默认档案')+'」。下次打开天凤窗口时生效，临时模式和回放不受影响。':'浏览器仅供预览，请在兔兔桌面版应用到天凤。'
  find('#applyGame').hidden=find('#lookActions').hidden=!id
  if(!id)find('#saveArt').textContent='保存素材'
  function showStatus(plan){
   if(disposed)return
   const last=reports.get(id)
   find('#activeSet').textContent='已应用 · '+(plan?.table?plan.label||'自定义桌布':'天凤默认桌布')
   status.dataset.stamp=plan?.stamp||''
   find('#restoreGame').disabled=!plan||plan.restore
   status.textContent=!plan?'当前沿用天凤设置':last?.stamp===plan.stamp?last.text:
    plan.restore?'下次打开时恢复原设置':'已关联 · '+[plan.table?'桌布':'','牌背',plan.sounds?'语音包':''].filter(Boolean).join(' · ')
  }
  if(id)gameLook(id).then(showStatus).catch(()=>{status.textContent='本机设置读取失败'})
  function stop(){audio.pause();audio.removeAttribute('src');audio.load();urls.forEach(u=>URL.revokeObjectURL(u));urls=[]}
  cleanup=()=>{document.removeEventListener('visibilitychange',flushOnHide);window.removeEventListener('pagehide',saveFrames);saveFrames();disposed=true;stop();paint(current)}
  function url(asset){if(!asset)return '';const u=URL.createObjectURL(asset.file);urls.push(u);return u}
  const slot=id=>id==='hero'?draft.skin:'cloth'
  function updateFrame(id,src){
   const view=find('#'+id+'Preview'),image=view.querySelector('img')
   const controls=find('#'+id+'Fit')
   controls.hidden=!src
   image.hidden=!src
   if(src)image.src=src
   else image.removeAttribute('src')
   if(id==='cloth')view.style.setProperty('--art',src?'url("'+src+'")':'none')
   showFit(id)
  }
  function showFit(id){
   const asset=draft[slot(id)],view=find('#'+id+'Preview'),controls=find('#'+id+'Fit')
   const cover=asset?.fit==='cover'
   frame(id==='hero'?root:view,asset)
   if(id==='cloth'){
    const zoom=cover?asset.zoom||1:1
    const img=view.querySelector('img')
    img.style.transform='scale('+zoom+')'
    img.style.transformOrigin='var(--art-at)'
    find('#zoomLine').hidden=!asset
    find('#clothZoom').disabled=!cover
    find('#clothZoom').value=Math.round(zoom*100)
    find('#zoomValue').value=find('#clothZoom').value+'%'
   }
   view.classList.toggle('movable',cover)
   view.tabIndex=cover?0:-1
   for(const b of controls.querySelectorAll('[data-fit]')){
    b.setAttribute('aria-pressed',String((b.dataset.fit==='cover')===cover))
   }
   controls.querySelector('span').hidden=controls.querySelector('.centerArt').hidden=!cover
  }
  for(const id of ['cloth','hero']){
   const view=find('#'+id+'Preview'),image=view.querySelector('img'),controls=find('#'+id+'Fit')
   let drag
   function adjust(changes){
    const key=slot(id)
    if(!draft[key])return
    // Current and draft share the source file, never mutate the saved position.
    draft[key]={...draft[key],...changes}
    if(id==='cloth'){remember(draft[key]);if(!drag&&!find('#clothZoom').matches(':active'))saveFrames()}
    showFit(id)
    msg(id==='hero'?'点击「应用主题」保存主图。':'取景自动保存到桌布库。点击「应用到天凤」更新游戏。',id==='cloth')
   }
   if(id==='cloth')find('#clothZoom').oninput=e=>adjust({zoom:e.target.valueAsNumber/100})
   controls.onclick=e=>{
    if(e.target.dataset.fit)adjust({fit:e.target.dataset.fit})
    if(e.target.classList.contains('centerArt'))adjust({x:50,y:50})
   }
   view.onpointerdown=e=>{
    if(!view.classList.contains('movable')||!image.naturalWidth||e.button!==0||!e.isPrimary)return
    const asset=draft[slot(id)]
    const scale=Math.max(view.clientWidth/image.naturalWidth,view.clientHeight/image.naturalHeight)*(asset.zoom||1)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:asset.x??50,top:asset.y??50,
     dx:scale*image.naturalWidth-view.clientWidth,dy:scale*image.naturalHeight-view.clientHeight}
    view.setPointerCapture(e.pointerId)
   }
   view.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    const {x,y,left,top,dx,dy}=drag
    adjust({x:dx>0.5?clamp(left-(e.clientX-x)*100/dx,100):left,
            y:dy>0.5?clamp(top-(e.clientY-y)*100/dy,100):top})
   }
   view.onlostpointercapture=()=>{drag=null;if(id==='cloth')saveFrames()}
   view.onkeydown=e=>{
    if(!view.classList.contains('movable'))return
    const delta={ArrowLeft:[5,0],ArrowRight:[-5,0],ArrowUp:[0,5],ArrowDown:[0,-5]}[e.key]
    if(!delta)return
    e.preventDefault()
    const asset=draft[slot(id)]
    adjust({x:clamp((asset.x??50)+delta[0],100),y:clamp((asset.y??50)+delta[1],100)})
   }
  }
  const picker=find('#backPicker')
  const rgb=()=> (draft.backColor||defaultBack).slice(1).match(/../g).map(v=>parseInt(v,16))
  function displayBack(){
   const color=draft.backColor||defaultBack
   picker.value=color
   find('#backHex').textContent=color.toUpperCase()
   find('#mediaStudio').style.setProperty('--back-color',color)
   const values=rgb()
   find('#gameRGB').textContent='天凤面板档位　'+values.map((n,i)=>channels[i]+' '+Math.floor(n/17)).join('　')+'　·　应用时保留原色值'
   channels.forEach((c,i)=>{
    const slider=find('#back'+c),box=find('#value'+c)
    if(slider.valueAsNumber!==values[i])slider.value=values[i]
    if(box.valueAsNumber!==values[i])box.value=values[i]
    const at=v=>'rgb('+values.map((value,k)=>k===i?v:value).join(',')+')'
    slider.style.background='linear-gradient(90deg,'+at(0)+','+at(255)+')'
   })
  }
  function previewBack(hex){
   draft.backColor=hex
   displayBack()
   msg('点击「应用到天凤」更新牌背。',true)
  }
  picker.oninput=()=>previewBack(picker.value)
  find('#resetBack').onclick=()=>previewBack(defaultBack)
  channels.forEach((c,i)=>{
   const slider=find('#back'+c),box=find('#value'+c)
   slider.oninput=box.oninput=e=>{
    if(!Number.isFinite(e.target.valueAsNumber))return
    const values=rgb()
    values[i]=clamp(Math.round(e.target.valueAsNumber),255)
    previewBack('#'+values.map(n=>n.toString(16).padStart(2,'0')).join(''))
   }
   box.onblur=displayBack
  })
  function render(){
   stop()
   paint(draft)
   host.querySelectorAll('[data-skin-choice]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.skinChoice===draft.skin))
   find('#artChooser').hidden=draft.skin==='gold'
   find('#unsetArt').disabled=!draft[draft.skin]
   find('#undoSkin').disabled=!previous
   find('#tintSource').hidden=draft.skin!=='auto'||!draft.auto||!draft.cloth
   host.querySelectorAll('[data-tint]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.tint===tintSource(draft))))
   find('#skinTips').textContent=draft.skin==='gold'?'内置主图与署名随月下黑金显示。':draft.skin==='auto'?'更换首页主图或桌布后，自动跟随新图片取色。':'薄荷蓝绿与奶酪色，默认无主图。'
   updateFrame('hero',activeUrl)
   updateFrame('cloth',url(draft.cloth))
   displayBack()
   updateGrid()
   find('#clothURL').value=draft.cloth?.address||''
   find('#copyCloth').disabled=!draft.cloth?.address
   if(draft.cloth?.address)find('#clothLink').open=true
   const pack=draft.voice
   find('#voiceURL').value=pack?.address||''
   find('#copyVoice').disabled=!pack?.address
   find('#unsetVoice').disabled=!pack
   find('#voiceInfo').textContent=pack?(pack.label+' · '+pack.clips.length+' 条语音'+(pack.address?'':' · 本地配置')):'支持天凤官方 SE 配置，按动作试听男女声。'
   audio.hidden=true
   const buttons=find('#voiceButtons')
   buttons.replaceChildren()
   for(const clip of pack?.clips||[]){
    const button=document.createElement('button')
    button.textContent=clip.name
    button.onclick=()=>{
     audio.hidden=false;audio.src=clip.url
     audio.play().catch(()=>{if(audio.hasAttribute('src'))msg('该语音无法播放，请检查链接或格式。',true)})
    }
    buttons.append(button)
   }
  }
  const msg=(s,media=false)=>{find('#skinNote').textContent=media?'':s;find('#mediaNote').textContent=media?s:''}
  audio.onerror=()=>{if(audio.hasAttribute('src'))msg('无法播放该音频，请更换文件。',true)}
  host.querySelectorAll('[data-tint]').forEach(button=>button.onclick=()=>{
   draft.tintFrom=button.dataset.tint
   render();msg('已重新取色，点击「应用主题」保存。')
  })
  function setImage(slot,value){
   draft[slot]=value
   if(slot==='auto'||slot==='cloth')draft.tintFrom=slot
   render()
  }
  let pendingImages=0
  function readingImage(busy){
   pendingImages+=busy?1:-1
   for(const key of ['#applySkin','#applyGame','#saveArt'])find(key).disabled=pendingImages>0
  }
  const title=a=>a.name||a.file.name
  let random=false,chosen=new Set(),timer
  function resetSelection(){
   const saved=unpack(current.cloth).filter(a=>gallery.has(a.uid))
   random=saved.length>1
   chosen=new Set(saved.map(a=>a.uid))
   draft.cloth=gallery.get(saved[0]?.uid)
  }
  resetSelection()
  function updateGrid(){
   const grid=find('#clothGrid'),scroll=grid.scrollTop
   grid.replaceChildren()
   find('#clothCount').textContent=gallery.size+' 张'
   find('#singleCloth').classList.toggle('primary',!random)
   find('#shuffleCloth').classList.toggle('primary',random)
   find('#selection').hidden=!random
   find('#poolInfo').textContent='已选 '+chosen.size+' 张'
   find('#poolHint').textContent=!gallery.size?'导入 PNG、JPG 或 WebP 图片，原图保存在本机。':random?'点击图片调整取景，勾选至少两张。归档后自动更换，不连续重复。':'点击一张桌布预览和取景，应用后固定使用。'
   for(const a of gallery.values()){
    const card=document.createElement('div')
    card.className='clothCard'
    card.innerHTML='<button><img loading="lazy" alt=""><span></span></button><input type="checkbox">'
    const button=card.firstChild,check=card.lastChild
    button.querySelector('img').src=url(a)
    button.querySelector('span').textContent=title(a)
    button.title=title(a)
    button.setAttribute('aria-pressed',String(a.uid===draft.cloth?.uid))
    button.onclick=()=>{draft.cloth=a;draft.tintFrom='cloth';render()}
    check.hidden=!random
    check.checked=chosen.has(a.uid)
    check.setAttribute('aria-label','加入轮换 '+title(a))
    check.onchange=()=>{
     if(check.checked)chosen.add(a.uid);else chosen.delete(a.uid)
     find('#poolInfo').textContent='已选 '+chosen.size+' 张'
    }
    grid.append(card)
   }
   grid.scrollTop=scroll
   find('#assetTools').hidden=!draft.cloth
   find('#clothName').value=draft.cloth?title(draft.cloth):''
   find('#assets').textContent=draft.cloth?title(draft.cloth):'尚未选择'
  }
  function saveFrames(){
   clearTimeout(timer)
   if(!changedFrames.size)return
   const updates=[...changedFrames].map(key=>gallery.get(key)).filter(Boolean)
   changedFrames.clear()
   writeGallery(updates).catch(()=>msg('取景保存失败，请检查本机空间。',true))
  }
  find('#clothZoom').onchange=saveFrames
  const changedFrames=new Set()
  const flushOnHide=()=>{if(document.hidden)saveFrames()}
  document.addEventListener('visibilitychange',flushOnHide)
  window.addEventListener('pagehide',saveFrames)
  function remember(a){
   gallery.set(a.uid,a)
   changedFrames.add(a.uid)
   clearTimeout(timer);timer=setTimeout(saveFrames,250)
  }
  find('#renameCloth').onclick=()=>{
   const name=find('#clothName').value.trim()
   if(!name||!draft.cloth)return
   draft.cloth={...draft.cloth,name};remember(draft.cloth);saveFrames();render()
  }
  find('#deleteCloth').onclick=async()=>{
   const a=draft.cloth
   if(!a||!confirm('从桌布库删除「'+title(a)+'」？原文件和已应用的游戏设置不会改变。'))return
   saveFrames()
   try{
    await writeGallery([],[a.uid])
    gallery.delete(a.uid);chosen.delete(a.uid)
    draft.cloth=gallery.values().next().value
    if(!draft.cloth&&!draft.auto&&draft.skin==='auto')draft.skin='gold'
    if(!disposed)render()
   }catch{msg('删除失败。',true)}
  }
  find('#singleCloth').onclick=()=>{random=false;draft.cloth??=gallery.values().next().value;render()}
  find('#shuffleCloth').onclick=()=>{
   random=true
   draft.cloth??=gallery.values().next().value
   if(!chosen.size&&draft.cloth)chosen.add(draft.cloth.uid)
   render()
  }
  find('#allCloths').onclick=()=>{chosen=new Set(gallery.keys());render()}
  find('#noneCloths').onclick=()=>{chosen.clear();render()}
  find('#cancelMedia').onclick=()=>{
   revision++;draft.backColor=current.backColor;draft.voice=current.voice
   resetSelection();render();msg('已取消方案更改。导入的图片和独立取景已保留。',true)
  }
  async function addAssets(values){
   const items=values.map((a,i)=>({...a,uid:crypto.randomUUID(),created:Date.now()+i}))
   await writeGallery(items)
   for(const a of items)gallery.set(a.uid,a)
   if(disposed)return
   setImage('cloth',items[0])
   const grid=find('#clothGrid')
   grid.scrollTop=grid.scrollHeight
   msg('已导入 '+items.length+' 张。天凤设置未改变。',true)
  }
  find('[data-file=cloth]').onchange=async e=>{
   const files=[...e.target.files];e.target.value=''
   if(!files.length)return
   if(files.reduce((s,f)=>s+f.size,0)>80*1024*1024)return msg('单次导入请控制在 80 MB 以内。',true)
   readingImage(true)
   try{
    const assets=[]
    for(const file of files)assets.push(await picture(file))
    await addAssets(assets)
   }catch(e){if(!disposed)msg('导入失败，请检查图片格式和本机空间。',true)}
   finally{if(!disposed)readingImage(false)}
  }
  host.querySelectorAll('[data-file=hero]').forEach(input=>input.onchange=async()=>{
   const file=input.files[0];input.value=''
   if(!file)return
   const key=input.dataset.file,slot=key==='hero'?draft.skin:key,ticket=++revision
   readingImage(true)
   try{
    const value=await picture(file)
    if(disposed||ticket!==revision)return
    setImage(slot,value);msg('预览中，确认后保存。',key!=='hero')
   }catch(e){if(!disposed&&ticket===revision)msg(e.name==='Error'?e.message:'图片无法读取，请重新选择。',key!=='hero')}
   finally{if(!disposed)readingImage(false)}
  })
  function httpsURL(s){
   if(typeof s!=='string'||!s.toLowerCase().startsWith('https://')||s.length>2048)throw Error('请使用 HTTPS 地址。')
   const u=new URL(s)
   if(u.username||u.password)throw Error('地址中不能包含登录资料。')
   return u.href
  }
  async function remote(address,limit){
   const response=await fetch(address,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(10000)})
   if(!response.ok||!response.body)throw Error('链接不可用，请检查地址。')
   const reader=response.body.getReader(),parts=[]
   let total=0
   while(true){
    const {done,value}=await reader.read()
    if(done)break
    if((total+=value.length)>limit){reader.cancel();throw Error('文件过大，请使用 256 KB 内的配置或 20 MB 内的图片。')}
    parts.push(value)
   }
   return new File(parts,new URL(address).hostname,{type:(response.headers.get('content-type')||'').split(';')[0]})
  }
  find('#clothURL').oninput=()=>{revision++;find('#copyCloth').disabled=true}
  find('#readCloth').onclick=async()=>{
   const ticket=++revision
   msg('正在读取桌布…',true);readingImage(true)
   try{
    const address=httpsURL(find('#clothURL').value.trim())
    const value=await picture(await remote(address,20*1024*1024))
    if(disposed||ticket!==revision)return
    await addAssets([{...value,address}])
   }catch(e){if(!disposed&&ticket===revision)msg(e.name==='Error'?e.message:'图片不可用或网站限制跨域，请改选本地图片。',true)}
   finally{if(!disposed)readingImage(false)}
  }
  function copyAddress(button,field,success){
   find(button).onclick=async()=>{
    try{await navigator.clipboard.writeText(find(field).value);msg(success,true)}
    catch{find(field).select();msg('请按 Ctrl+C 复制地址。',true)}
   }
  }
  copyAddress('#copyCloth','#clothURL','已复制桌布地址。')
  copyAddress('#copyVoice','#voiceURL','已复制，粘贴至天凤 SE 设置。')
  async function loadVoice(file){
   const ticket=++revision
   let address=''
   msg('正在读取语音包…',true)
   try{
    if(!file){
     address=httpsURL(find('#voiceURL').value.trim())
     file=await remote(address,262144)
    }
    if(file.size>262144)throw Error('配置超过 256 KB。')
    const pack=JSON.parse(await file.text()),clips=[],effects={}
    if(pack?.ver!==1||!pack.se)throw Error('请使用天凤 SE 1.0 配置。')
    for(const i of [1,3,4,5,6,7,8,9,10,11,40,41]){
     if(Object.hasOwn(pack.se,i))effects[i]=httpsURL(pack.se[i]?.url)
    }
    for(let i=25;i<=36;i++){
     if(!Object.hasOwn(pack.se,i))continue
     clips.push({id:i,name:voiceNames[i-25],url:httpsURL(pack.se[i]?.url)})
    }
    if(!clips.length)throw Error('未找到动作语音（25–36）。')
    if(disposed||ticket!==revision)return
    draft.voice={address,clips,effects,label:file.name||new URL(address).hostname}
    render();msg('配置已读取，点击动作试听。保存素材后下次可用。',true)
   }catch(e){
    if(disposed||ticket!==revision)return
    render()
    msg(e.name==='Error'?e.message:'无法读取，请检查格式。如网站限制跨域，请导入本地 JSON。',true)
   }
  }
  find('#readVoice').onclick=()=>loadVoice()
  find('#voiceFile').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)loadVoice(file)}
  find('#voiceURL').oninput=()=>{revision++;find('#copyVoice').disabled=true;msg('点击读取以检查新地址。',true)}
  find('#unsetVoice').onclick=()=>{revision++;delete draft.voice;render();msg('点击仅保存方案确认移除。',true)}
  async function save(next,media=false,restore=false,plan=null){
   if(next.skin==='auto'&&!next.cloth&&!next.auto)return msg('请先选择首页主图或桌布。',media)
   try{
    await store(next,id,plan)
    previous=current;current=next
    draft=restore?{...next}:media?{...draft,cloth:draft.cloth,backColor:next.backColor,voice:next.voice}:{...next,cloth:draft.cloth,backColor:draft.backColor,voice:draft.voice}
    if(restore)resetSelection()
    channel.postMessage('updated')
    if(disposed){paint(current);return}
    render()
    if(plan)showStatus(plan)
    msg(plan?(plan.restore?'已安排恢复':'已保存')+'，下次打开非临时天凤窗口时生效。':'已保存到本机。',media)
   }catch{msg('本机空间不足或存储不可用，未保存。',media)}
  }
  host.querySelectorAll('[data-skin-choice]').forEach(b=>b.onclick=()=>{draft.skin=b.dataset.skinChoice;render();msg('预览中，点击「应用主题」保存。')})
  find('#unsetArt').onclick=()=>{revision++;delete draft[draft.skin];render()}
  find('#cancelSkin').onclick=()=>{revision++;draft={...current};resetSelection();render();msg('已取消更改。')}
  find('#applySkin').onclick=()=>save({...draft,backColor:current.backColor,voice:current.voice,cloth:draft.skin==='auto'&&!current.cloth?.extra?.length?draft.cloth:current.cloth})
  function mediaDraft(){
   saveFrames()
   const pool=random?[...chosen].map(k=>gallery.get(k)).filter(Boolean):[]
   if(random&&pool.length<2){msg('随机轮换至少勾选两张桌布。',true);return}
   const cloth=random?{...pool[0],extra:pool.slice(1)}:draft.cloth
   return {...current,skin:current.skin==='auto'&&!cloth&&!current.auto?'gold':current.skin,
    tintFrom:cloth?.file!==current.cloth?.file?'cloth':current.tintFrom,cloth,back:undefined,backColor:draft.backColor,voice:draft.voice}
  }
  find('#saveArt').onclick=()=>{const next=mediaDraft();if(next)save(next,true)}
  find('#applyGame').onclick=async()=>{
   const next=mediaDraft(),button=find('#applyGame')
   if(!next)return
   button.disabled=true;msg('正在准备桌布和声音…',true)
   try{
    const size=tableSize(id)||initialTable
    const plan={...size,stamp:crypto.randomUUID(),back:(next.backColor||defaultBack).slice(1).toLowerCase(),
     label:random?'随机轮换 · '+chosen.size+' 张':next.cloth?'固定单张 · '+title(next.cloth):'',sounds:soundMap(next.voice),table:next.cloth?await tableImage(next.cloth,size):null}
    if(!disposed)await save(next,true,false,plan)
   }catch(e){if(!disposed)msg(e.name==='Error'?e.message:'素材处理失败，请检查桌布和语音包。',true)}
   finally{if(!disposed)button.disabled=pendingImages>0}
  }
  find('#restoreGame').onclick=()=>save(current,true,false,{stamp:crypto.randomUUID(),restore:true})
  find('#clearMedia').onclick=()=>{revision++;random=false;chosen.clear();delete draft.backColor;delete draft.cloth;delete draft.voice;if(draft.skin==='auto'&&!draft.auto)draft.skin='gold';render();msg('已清空预览，点击仅保存方案确认。',true)}
  find('#undoSkin').onclick=()=>save({...previous},false,true)
  render()
 }
 return {ready,open,launchLook,gameLook,report,resizeTable,close(){cleanup();cleanup=()=>{}}}
})()
