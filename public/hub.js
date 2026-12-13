// Top-level navigation preserves the query and spectator DOM while changing pages.
const hub=(()=>{
 const rankPage=el('rankingPage')
 const offsets=new Map()
 let page=''
 function enter(next){
  if(window.canLeaveDesk?.()===false)return false
  if(page)offsets.set(page,scrollY)
  if(page==='rankNav')rankings.close()
  window.closeDesk?.()
  page=next
  el('lookup').hidden=next!=='home'
  el('lobby').hidden=next!=='watchNav'
  el('about').hidden=next!=='settings'
  rankPage.hidden=next!=='rankNav'
  document.body.classList.toggle('ranking',!rankPage.hidden)
  for(const tab of document.querySelectorAll('header button')){
   tab.classList.toggle('active',tab.id===next)
   if(tab.id===next)tab.setAttribute('aria-current','page')
   else tab.removeAttribute('aria-current')
  }
  window.scrollTo(0,offsets.get(next)||0)
  if(!rankPage.hidden)rankings.open()
  return true
 }

 el('rankNav').onclick=()=>{if(page!=='rankNav')enter('rankNav')}
 return {enter}
})()
