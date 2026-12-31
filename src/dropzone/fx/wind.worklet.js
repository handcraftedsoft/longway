class DropZoneWind extends AudioWorkletProcessor {
  constructor(){
    super()
    this.gain=0
    this.target=0
    this.brown=0
    this.port.onmessage=event=>{
      if(event.data&&typeof event.data.gain==='number')this.target=event.data.gain
    }
  }
  process(_inputs,outputs){
    const output=outputs[0]
    if(!output||!output[0])return true
    const frames=output[0].length
    for(let i=0;i<frames;i++){
      this.gain+=(this.target-this.gain)*0.0025
      let sample=0
      if(this.gain>1e-5){
        const white=Math.random()*2-1
        this.brown=(this.brown+0.02*white)/1.02
        sample=this.brown*3.5*this.gain
      }else{
        this.brown=0
      }
      for(let c=0;c<output.length;c++)output[c][i]=sample
    }
    return true
  }
}
registerProcessor('dz-fx-wind',DropZoneWind)
