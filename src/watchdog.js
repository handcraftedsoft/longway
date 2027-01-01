// Runtime graphics watchdog for frame stalls (e.g. mobile driver hangs with
// no webglcontextlost) and context/device losses. Steps down quality and
// shadows progressively before resorting to a safe single-sample reload.

const order=['low','medium','high']

export function nextLowerQuality(quality){
  const idx=order.indexOf(quality)
  return idx>0?order[idx-1]:'low'
}

export function safeWebGLRecoveryURL(href,station,{quality='low',disableShadows=true}={}){
  const url=new URL(href)
  if(Number.isFinite(station))url.searchParams.set('s',String(Math.round(station)))
  url.searchParams.set('renderer','webgl2')
  url.searchParams.set('quality',quality)
  url.searchParams.set('gpuRetry','1')
  if(disableShadows)url.searchParams.set('glSafe','1')
  url.searchParams.delete('gpuCut')
  return url
}

export function createWatchdog({
  initialQuality='high',
  shadowsEnabled=true,
  stallMs=2800,
  slowFrameMs=420,
  slowStreakLimit=4,
  heavyAvgMs=115,
  heavyWindow=20,
  onStepDown,
  onHardRecover
}={}){
  let quality=order.includes(initialQuality)?initialQuality:'low'
  let shadows=!!shadowsEnabled&&quality!=='low'
  let active=false
  let lastBeatAt=null
  let slowStreak=0
  let windowCount=0,windowSum=0
  let steppedInPlace=false
  let recovered=false
  let cooldownUntil=0

  function resetWindow(now=null){
    lastBeatAt=active?now:null
    slowStreak=0
    windowCount=0
    windowSum=0
  }

  function setActive(on,now=performance.now()){
    if(active===!!on){
      if(!active)lastBeatAt=null
      return
    }
    active=!!on
    resetWindow(now)
  }

  function syncState(nextQuality,nextShadows,now=performance.now()){
    if(order.includes(nextQuality))quality=nextQuality
    if(typeof nextShadows==='boolean')shadows=nextShadows&&quality!=='low'
    resetWindow(now)
  }

  function triggerStepDown(reason,severe,now){
    // On a severe stall (multi-second freeze or streak of 400ms+ frames),
    // immediately shed shadows and drop to low so a struggling driver recovers
    // right away instead of hanging on a smaller shadow map.
    if(severe&&(shadows||quality!=='low')){
      shadows=false
      quality='low'
      steppedInPlace=true
      cooldownUntil=now+stallMs
      resetWindow(now)
      onStepDown?.({quality,shadows,reason,severe:true})
      return 'stepped-down'
    }
    if(!severe&&(quality!=='low'||shadows)){
      const next=nextLowerQuality(quality)
      quality=next
      if(next==='low')shadows=false
      steppedInPlace=true
      cooldownUntil=now+1800
      resetWindow(now)
      onStepDown?.({quality,shadows,reason,severe:false})
      return 'stepped-down'
    }
    if(!recovered&&onHardRecover){
      recovered=true
      active=false
      resetWindow(null)
      onHardRecover({quality:'low',shadows:false,reason})
      return 'hard-recover'
    }
    return 'exhausted'
  }

  function heartbeat(now=performance.now(),frameMs=0){
    if(!active){
      lastBeatAt=null
      return null
    }
    const gap=lastBeatAt===null?frameMs:Math.max(frameMs,now-lastBeatAt)
    lastBeatAt=now
    if(now<cooldownUntil)return null

    if(gap>=stallMs){
      return triggerStepDown('frame-stall',true,now)
    }
    if(frameMs>=slowFrameMs){
      if(++slowStreak>=slowStreakLimit){
        return triggerStepDown('slow-frames',true,now)
      }
    }else{
      slowStreak=0
    }

    windowCount++
    windowSum+=Math.min(frameMs,stallMs)
    if(windowCount>=heavyWindow){
      const avg=windowSum/windowCount
      windowCount=0
      windowSum=0
      if(avg>=heavyAvgMs&&(quality!=='low'||shadows)){
        return triggerStepDown('sustained-load',false,now)
      }
    }
    return null
  }

  function poll(now=performance.now()){
    if(!active||lastBeatAt===null||now<cooldownUntil)return null
    if(now-lastBeatAt>=stallMs){
      return triggerStepDown('frame-timeout',true,now)
    }
    return null
  }

  function contextLost(reason='context-lost',now=performance.now()){
    // If we were running above baseline safe mode (shadows enabled or above Low),
    // recover automatically with shadows stepped down before showing a modal.
    if(!recovered&&(shadows||quality!=='low')&&onHardRecover){
      recovered=true
      shadows=false
      quality='low'
      active=false
      resetWindow(null)
      onHardRecover({quality:'low',shadows:false,reason})
      return 'hard-recover'
    }
    return 'manual-recover'
  }

  return {
    setActive,
    syncState,
    heartbeat,
    poll,
    contextLost,
    reset:(now=performance.now())=>resetWindow(now),
    get state(){
      return {quality,shadows,active,steppedInPlace,recovered}
    }
  }
}
