export function createDropZoneAudio(sound){
  const audio={
    context:sound?.ctx||null,
    effects:null,
    voice:null,
    capture:null,
    muted:!!sound&&!sound.enabled
  }
  function ensure(){
    const ctx=sound?.ctx
    if(!ctx)return audio
    if(audio.context!==ctx||!audio.effects){
      audio.context=ctx
      audio.effects=ctx.createGain()
      audio.voice=ctx.createGain()
      audio.effects.gain.value=.9
      audio.voice.gain.value=1
      const dest=sound.master||ctx.destination
      audio.effects.connect(dest)
      audio.voice.connect(dest)
    }
    audio.muted=!sound.enabled
    return audio
  }
  return {audio,ensure}
}
