// Validate the frame counts before joining the closed-GOP, silent reels.
// Copy the encoded pictures. Set Rec. 709 explicitly in both the SPS
// and the MP4 colour tag, as raw RGBA carries no transfer metadata.
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {scenes,length} from './timeline.mjs'
import {root,out,fps,rate} from './shots.mjs'
const probe=file=>JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
  'stream=index,codec_type,codec_name,profile,pix_fmt,width,height,sample_aspect_ratio,display_aspect_ratio,color_space,sample_rate,channels,nb_frames,r_frame_rate,avg_frame_rate,duration:format=duration,size',
  '-of','json',file],{encoding:'utf8'}))
function inspect(file,duration,count=1){
  const {streams,format}=probe(file)
  const [v,a]=streams
  assert.equal(streams.length,count)
  assert.deepEqual([v.codec_name,v.profile,v.pix_fmt,v.width,v.height,v.color_space,v.r_frame_rate,v.avg_frame_rate],
    ['h264','High','yuv420p',1920,1080,'bt709',fps+'/1',fps+'/1'])
  assert.equal(+v.nb_frames,duration*fps,file)
  assert.equal(+v.duration,duration,file)
  assert.ok(Math.abs(+format.duration-duration)<.002)
  if(count===2){
    assert.deepEqual([v.sample_aspect_ratio,v.display_aspect_ratio],['1:1','16:9'])
    assert.deepEqual([a.codec_name,a.channels,+a.sample_rate],['aac',2,rate])
    assert.ok(Math.abs(+a.duration-duration)<.002)
    console.log({streams,format})
  }
}
fs.mkdirSync(out,{recursive:true})
const list=['ffconcat version 1.0']
const intros=process.argv.includes('--intros')
for(const {start,key,duration} of scenes){
  const name=String(start).padStart(3,'0')+'-'+key+'.mp4'
  const reel='rolls/'+name,head='intros/'+name
  inspect(root+'/'+reel,duration)
  if(intros&&fs.existsSync(root+'/'+head)){
    inspect(root+'/'+head,2)
    const {packets}=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0',
      '-show_entries','packet=pts_time,flags','-of','json',root+'/'+reel],{encoding:'utf8'}))
    assert.ok(packets.some(p=>+p.pts_time===2&&p.flags.includes('K')),'Missing closed GOP at 2 s in '+name)
    list.push('file '+head,'duration 2','file '+reel,'inpoint 2','duration '+(duration-2))
  }else list.push('file '+reel,'duration '+duration)
}
const sequence=root+'/reels.ffconcat',mix=root+'/mix.f32'
fs.writeFileSync(sequence,list.join('\n')+'\n')
assert.equal(fs.statSync(mix).size,length*rate*2*4)
const title='How Endless Road draws the Southern Alps'
const credits=fs.readFileSync('public/CREDITS.txt','utf8')
const master=out+'/endless-road-realism.mp4'
const temp=root+'/master.tmp.mp4'
execFileSync('ffmpeg',['-y','-nostdin','-v','warning','-f','concat','-safe','1','-i',sequence,
  '-f','f32le','-ar',String(rate),'-ac','2','-i',mix,'-map','0:v:0','-map','1:a:0',
  '-map_metadata','-1','-map_chapters','-1','-metadata','title='+title,'-metadata','artist=Endless Road',
  // Raw Canvas frames have square pixels. Declare their display shape in MP4.
  '-metadata','comment='+credits,'-c:v','copy','-aspect:v','16:9',
  '-bsf:v','h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0',
  '-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709','-color_range','tv',
  '-c:a','aac','-profile:a','aac_low','-b:a','224k',
  '-ar',String(rate),'-ac','2','-movflags','+faststart+write_colr',temp],{stdio:'inherit'})
inspect(temp,length,2)
fs.renameSync(temp,master)
console.log('Master ready',path.resolve(master))
