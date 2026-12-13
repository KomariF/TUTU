// The user's sources never leave this WebView. One atomic record keeps settings and files together.
const skins=(()=>{
 const names={gold:'月下黑金',mint:'薄荷奶酪',auto:'跟随桌布'}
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
 function store(value){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('local',value?'readwrite':'readonly'),os=tx.objectStore('local')
   const request=value?os.put(value,'appearance'):os.get('appearance')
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
  const bins=Array(24).fill(0)
  let count=0
  for(let i=0;i<pixels.length;i+=4){
   if(pixels[i+3]<128)continue
   count++
   const r=pixels[i],g=pixels[i+1],b=pixels[i+2],hi=Math.max(r,g,b),delta=hi-Math.min(r,g,b)
   if(delta<15)continue
   const hue=hi===r?(g-b)/delta:hi===g?2+(b-r)/delta:4+(r-g)/delta
   bins[Math.round((hue+6)*4)%24]+=delta
  }
  if(!count)throw Error('图片完全透明，请重新选择。')
  const max=Math.max(...bins)
  return {file,hue:bins.indexOf(max)*15,sat:max/count<3?6:52}
 }
 function paint(obj){
  const {skin,cloth}=obj
  root.dataset.skin=skin
  vars.forEach(k=>root.style.removeProperty('--'+k))
  if(skin==='auto'&&cloth){
   const color=(l,s=cloth.sat)=>'hsl('+cloth.hue+' '+s+'% '+l+'%)'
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
 async function load(){
  try{
   db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('tutu.ui',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('local')
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
   })
   current=await store()||current
  }catch{db=null}
  paint(current)
 }
 const ready=load()
 const channel=new BroadcastChannel('tutu.appearance')
 channel.onmessage=async()=>{if(db){current=await store()||current;paint(current)}}
 function open(host){
  cleanup()
  let draft={...current},urls=[],disposed=false,revision=0
  host.innerHTML=`<section class="panel">
    <h2>软件皮肤</h2><p>主题和图片保存在本机。应用后可撤销上次更改。</p>
    <div class="choices">${Object.entries(names).map(([key,v],i)=>'<button data-skin-choice="'+key+'"><span class="swatch" style="background:'+['linear-gradient(120deg,#17171d 60%,#e7c487 60%)','linear-gradient(120deg,#81d8cf 60%,#f8f5d6 60%)','linear-gradient(120deg,#f9dbe5,#a3c4fa,#c8f5da)'][i]+'"></span>'+v+'</button>').join('')}</div>
    <div class="mini"><div id="heroPreview" class="artPreview"><img alt="首页主图预览" draggable="false"></div><b>天凤大厅</b><span>进入天凤</span></div>
    ${fitControls('hero','主图')}
    <div class="row" id="artChooser"><label class="tool">更换首页主图<input type="file" hidden data-file="hero" accept="image/jpeg,image/png,image/webp"></label><button id="unsetArt">移除主图</button></div>
    <p id="skinTips"></p><div class="row"><button class="primary" id="applySkin">应用主题</button><button id="cancelSkin">取消</button><button id="undoSkin">撤销</button></div>
    <p id="skinNote" role="status"></p></section>
   <section class="panel"><h2>外观与声音</h2>
    <p>预览桌布和牌背颜色，实际对局请在天凤内设置。</p>
    <div id="clothPreview" class="tableArt artPreview"><img alt="桌布预览" draggable="false"><div aria-hidden="true">${'<i></i>'.repeat(8)}</div></div>
    ${fitControls('cloth','桌布')}
    <div class="row"><label class="tool">选择桌布<input type="file" hidden data-file="cloth" accept="image/jpeg,image/png,image/webp"></label><span id="assets"></span></div>
    <details id="clothLink"><summary>使用桌布网址</summary><p>预览时会访问该图片地址。请使用可信的 HTTPS 直链。</p><div class="row"><input id="clothURL" aria-label="桌布地址" type="url" placeholder="https://…/table.jpg"><button id="readCloth">预览</button><button id="copyCloth">复制地址</button></div></details>
    <section class="backColor" aria-label="牌背颜色">
     <div class="row"><h4>牌背颜色</h4><input type="color" id="backPicker" aria-label="选择牌背颜色"><output id="backHex"></output><button id="resetBack" title="恢复默认牌背颜色">重置</button></div>
     ${channels.map(c=>`<div class="rgbLine">
      <label for="back${c}">${c}</label>
      <input type="range" min="0" max="255" id="back${c}" aria-label="牌背 ${c}">
      <input type="number" id="value${c}" min="0" max="255" step="1" aria-label="牌背 ${c} 数值">
     </div>`).join('')}
    </section>
    <h4>天凤语音包 · SE</h4>
    <div class="row"><input id="voiceURL" type="url" placeholder="https://…/se.json" aria-label="语音包配置地址"><button id="readVoice">读取</button><label class="tool">导入 JSON<input type="file" hidden id="voiceFile" accept=".json,application/json"></label></div>
    <div class="row" id="voiceButtons"></div><audio controls hidden preload="none" style="max-width:100%"></audio>
    <p id="voiceInfo"></p><div class="row"><button id="copyVoice">复制配置地址</button><button id="unsetVoice">移除语音包</button></div>
    <p>将配置地址填入天凤的 SE 设置，在音量设置或测试对局中确认。仅使用可信来源。读取和试听会连接对应站点。</p><p role="status" id="mediaNote"></p>
    <div class="row"><button id="saveArt" class="primary">保存素材</button><button id="clearMedia">清空预览</button></div></section>`
  const find=q=>host.querySelector(q),audio=find('audio')
  function stop(){audio.pause();audio.removeAttribute('src');audio.load();urls.forEach(u=>URL.revokeObjectURL(u));urls=[]}
  cleanup=()=>{disposed=true;stop();paint(current)}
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
    showFit(id)
    msg(id==='hero'?'点击「应用主题」保存主图。':'点击「保存素材」保存桌布。',id==='cloth')
   }
   controls.onclick=e=>{
    if(e.target.dataset.fit)adjust({fit:e.target.dataset.fit})
    if(e.target.classList.contains('centerArt'))adjust({x:50,y:50})
   }
   view.onpointerdown=e=>{
    if(!view.classList.contains('movable')||!image.naturalWidth||e.button!==0||!e.isPrimary)return
    const asset=draft[slot(id)]
    const scale=Math.max(view.clientWidth/image.naturalWidth,view.clientHeight/image.naturalHeight)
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
   view.onlostpointercapture=()=>{drag=null}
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
   find('.tableArt').style.setProperty('--back-color',color)
   const values=rgb()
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
   msg('点击「保存素材」保存牌背颜色。',true)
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
   find('#skinTips').textContent=draft.skin==='gold'?'内置主图与署名随月下黑金显示。':draft.skin==='auto'?'选择桌布自动取色。首页主图可单独选择。':'薄荷蓝绿与奶酪色，默认无主图。'
   updateFrame('hero',activeUrl)
   updateFrame('cloth',url(draft.cloth))
   displayBack()
   find('#assets').textContent=draft.cloth?.file.name||'支持 PNG、JPG、WebP 图片'
   find('#clothURL').value=draft.cloth?.address||''
   find('#copyCloth').disabled=!draft.cloth?.address
   if(draft.cloth?.address)find('#clothLink').open=true
   const pack=draft.voice
   find('#voiceURL').value=pack?.address||''
   find('#copyVoice').disabled=!pack?.address
   find('#unsetVoice').disabled=!pack
   find('#voiceInfo').textContent=pack?(pack.label+' · '+pack.clips.length+' 条语音'+(pack.address?'':' · 本地配置仅供试听')):'支持天凤官方 SE 配置，按动作试听男女声。'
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
  host.querySelectorAll('[data-file]').forEach(input=>input.onchange=async()=>{
   const file=input.files[0];input.value=''
   if(!file)return
   const key=input.dataset.file,slot=key==='hero'?draft.skin:key,ticket=++revision
   try{
    const value=await picture(file)
    if(disposed||ticket!==revision)return
    draft[slot]=value;render();msg('预览中，确认后保存。',key!=='hero')
   }catch(e){msg(e.name==='Error'?e.message:'图片无法读取，请重新选择。',key!=='hero')}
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
   msg('正在读取桌布…',true)
   try{
    const address=httpsURL(find('#clothURL').value.trim())
    const value=await picture(await remote(address,20*1024*1024))
    if(disposed||ticket!==revision)return
    draft.cloth={...value,address};render();msg('已载入桌布预览。保存后可复制地址到天凤。',true)
   }catch(e){if(!disposed&&ticket===revision)msg(e.name==='Error'?e.message:'图片不可用或网站限制跨域，请改选本地图片。',true)}
  }
  function copyAddress(button,field,success){
   find(button).onclick=async()=>{
    try{await navigator.clipboard.writeText(find(field).value);msg(success,true)}
    catch{find(field).select();msg('请按 Ctrl+C 复制地址。',true)}
   }
  }
  copyAddress('#copyCloth','#clothURL','已复制，请在天凤中设置桌布。')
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
    const pack=JSON.parse(await file.text()),clips=[]
    if(pack?.ver!==1||!pack.se)throw Error('请使用天凤 SE 1.0 配置。')
    for(let i=25;i<=36;i++){
     if(!Object.hasOwn(pack.se,i))continue
     const name=['碰','杠','吃','立直','荣和','自摸'][Math.floor((i-25)/2)]
     clips.push({name:name+(i%2?' · 男':' · 女'),url:httpsURL(pack.se[i]?.url)})
    }
    if(!clips.length)throw Error('未找到动作语音（25–36）。')
    if(disposed||ticket!==revision)return
    draft.voice={address,clips,label:file.name||new URL(address).hostname}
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
  find('#unsetVoice').onclick=()=>{revision++;delete draft.voice;render();msg('点击保存素材确认移除。',true)}
  async function save(next,media=false,restore=false){
   if(next.skin==='auto'&&!next.cloth)return msg('请先选择一张桌布。',media)
   try{
    await store(next)
    previous=current;current=next
    draft=restore?{...next}:media?{...draft,cloth:next.cloth,backColor:next.backColor,voice:next.voice}:{...next,cloth:draft.cloth,backColor:draft.backColor,voice:draft.voice}
    channel.postMessage('updated')
    if(disposed){paint(current);return}
    render();msg('已保存到本机。',media)
   }catch{msg('本机空间不足或存储不可用，未保存。',media)}
  }
  host.querySelectorAll('[data-skin-choice]').forEach(b=>b.onclick=()=>{draft.skin=b.dataset.skinChoice;render();msg('预览中，点击「应用主题」保存。')})
  find('#unsetArt').onclick=()=>{delete draft[draft.skin];render()}
  find('#cancelSkin').onclick=()=>{revision++;draft={...current};render();msg('已取消更改。')}
  find('#applySkin').onclick=()=>save({...draft,backColor:current.backColor,voice:current.voice,cloth:draft.skin==='auto'?draft.cloth:current.cloth})
  find('#saveArt').onclick=()=>save({...current,skin:current.skin==='auto'&&!draft.cloth?'gold':current.skin,cloth:draft.cloth,back:undefined,backColor:draft.backColor,voice:draft.voice},true)
  find('#clearMedia').onclick=()=>{revision++;delete draft.backColor;delete draft.cloth;delete draft.voice;if(draft.skin==='auto')draft.skin='gold';render();msg('已清空预览，点击保存素材确认。',true)}
  find('#undoSkin').onclick=()=>save({...previous},false,true)
  render()
 }
 return {ready,open,close(){cleanup();cleanup=()=>{}}}
})()
