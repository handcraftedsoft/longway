// Safari puts several tabs in the same small GPU process. Pausing the
// frame clock doesn't release a parked car's textures or Metal pipelines.
// A new, visible drive asks only *hidden drives on this origin* to yield.
// Backgrounding Safari, reading a message or using split view is harmless.
const request='start'
function channel(tab){
  try{return new tab.BroadcastChannel('endlessroad.mobile.driver')}catch{}
}

export function startingDrive(tab){
  if(tab.document.visibilityState!=='visible')return
  const bus=channel(tab)
  if(!bus)return
  bus.postMessage(request)
  bus.close()
}

export function watchParkedDrive(tab,signal,release){
  if(signal.aborted)return
  const bus=channel(tab)
  if(!bus)return
  bus.onmessage=({data})=>{
    if(!signal.aborted&&data===request&&tab.document.visibilityState==='hidden')release()
  }
  signal.addEventListener('abort',()=>bus.close(),{once:true})
}

// Paint the prompt on return. Some WebKit versions suspend a hidden
// document before it can show a modal. No unsolicited reload or replay.
export function parkedNotice(tab,href){
  const doc=tab.document
  function show(){
    if(doc.visibilityState!=='visible')return
    doc.removeEventListener('visibilitychange',show)
    const dialog=doc.getElementById('recover')
    dialog.oncancel=e=>e.preventDefault()
    dialog.querySelector('h2').textContent='Drive paused'
    dialog.querySelector('p').textContent='You opened Endless Road in another tab. Your car is parked here.'
    const button=dialog.querySelector('button')
    button.textContent='Continue here'
    button.onclick=()=>tab.location.replace(href)
    dialog.showModal()
  }
  doc.addEventListener('visibilitychange',show)
  show()
}
