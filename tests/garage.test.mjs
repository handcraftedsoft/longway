import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Vector3,BufferGeometry,Float32BufferAttribute} from 'three/webgpu'
import {readFileSync} from 'node:fs'
import {chooseCar,garageLink} from '../src/garage.js'
import {spec,fitDriver,linkHeadlamps} from '../src/spyder.js'
import {Visits} from '../src/encounters/visits.js'
import {openingModels,coachTextures} from '../src/assets.js'
import {Drive} from '../src/drive.js'
import {drivetrain,shaftRPM} from '../src/gearbox.js'
import {knobPosition,pivot,length} from '../src/selector.js'
import {curvature,wheelAngle,gripLimit} from '../src/steering.js'
import {unmarked} from '../tools/brand-assets.mjs'
import tracks from '../src/eight-cuts.json' with {type:'json'}
import stock from '../src/engine-cuts.json' with {type:'json'}

test('Garage accepts two IDs, respects shared links and never shares a recovery ticket',()=>{
  const p=s=>new URLSearchParams(s)
  assert.equal(chooseCar(p('')).id,'targa')
  assert.equal(chooseCar(p(''),{car:'spyder'}).id,'spyder')
  assert.equal(chooseCar(p('car=targa'),{car:'spyder'}).id,'targa')
  assert.equal(chooseCar(p('car=unknown')).id,'targa')
  const link=new URL(garageLink('https://road.invalid/?gpuRetry=low&gpuCut=1&intro=1','spyder',{s:38029.62},2,'low',true))
  assert.deepEqual(Object.fromEntries(link.searchParams),{car:'spyder',s:'38029.62',view:'2',quality:'low',rolling:'1',paused:'1'})
  assert.equal(garageLink(link,'bad'),undefined)
  assert.ok(!openingModels(false).includes('valdora'))
  assert.deepEqual(coachTextures(false),[])
  assert.deepEqual(coachTextures(true),['valdora-walnut','valdora-saddle'])
  for(const id of ['honey','claret','targa'])assert.ok(!openingModels(true).includes(id))
})

test('Both shells are unmarked and share four working wheel and wiper assemblies',()=>{
  for(const name of ['valdora','targa']){
    const path='public/models/'+name+'.glb'
    const bytes=readFileSync(path)
    unmarked(path,bytes)
    const {nodes}=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
    for(const id of ['wheelLF','wheelLB','wheelRF','wheelRB','mirrorGlass','bladeL','bladeR','springL','springR'])
      assert.ok(nodes.some(n=>n.name===id),name+' '+id)
    if(name==='valdora'){
      assert.ok(!nodes.some(n=>n.name==='panel'))
      for(const id of ['eyelids','reflectors_headlamp','reflectors_bowl'])
        assert.ok(nodes.some(n=>n.name===id),id)
      assert.ok(bytes.length<3100000)
    }
  }
})

test('The GT raises flush lids before a flash and holds them open across a tunnel',()=>{
  const car=new Group(),doors=new Group(),units=new Group()
  doors.name='eyelids';units.name='reflectors'
  car.add(doors,units)
  const motion=linkHeadlamps(car)
  assert.equal(motion.units,units)
  const drive=new Drive(0,spec).state
  const visits=new Visits(0,false)
  visits.flash(drive)
  const fixed=new Vector3(0,spec.headlamps.y,spec.headlamps.z)
  for(const [t,level,on,raised] of [[0,0,false,false],[.09,0,false,true],
    [.3,0,true,true],[.62,0,false,true],[.97,0,false,false],[4,1,false,true],[8,0,false,false]]){
    drive.time=t
    visits.advance(drive,{lamps:level},0,.01)
    motion(level,t,visits.flashed)
    assert.equal(visits.beam>0,on)
    assert.equal(units.visible,raised)
    assert.equal(doors.rotation.x,units.rotation.x)
    if(on||level)assert.equal(doors.rotation.x,spec.headlamps.travel)
    if(!raised)assert.equal(doors.rotation.x,0)
    assert.ok(doors.localToWorld(fixed.clone()).distanceTo(fixed)<1e-8)
    assert.ok(units.localToWorld(fixed.clone()).distanceTo(fixed)<1e-8)
  }
})

test('The GT driveline has 43:13 final drive, H selector and Ackermann angles at 2.55 m centres',()=>{
  assert.equal(spec.wheelbase,2.55)
  assert.ok(Math.abs(shaftRPM(4,18,spec)-1701)<2)
  assert.deepEqual(spec.ratios,[0,2.97,1.92,1.34,1,.9])
  const slots=spec.ratios.map((_,gear)=>knobPosition({gear,chassis:spec},new Vector3()))
  for(const p of slots)assert.ok(Math.abs(p.distanceTo(pivot)-length)<1e-6)
  const [neutral,a,b,c,d,e]=slots
  assert.equal(a.x,b.x)
  assert.equal(c.x,d.x)
  assert.ok(a.x<c.x&&c.x<e.x&&c.z<neutral.z&&a.z<b.z&&e.z===c.z)
  assert.ok(curvature(gripLimit,spec)>1/33)
  for(const angle of [-.94,.43,1.12]){
    for(const x of [-.72,.72]){
      const wheel=wheelAngle(angle,x,spec)
      assert.ok(Math.abs(spec.wheelbase/Math.tan(wheel)-x-1/curvature(angle,spec))<1e-8)
    }
  }
})

test('A roadster stays roofless across seeks and downshifts within its own redline',()=>{
  const gt=new Drive(400,spec)
  gt.ignite()
  for(let i=0;i<240;i++)gt.tick(1/24)
  assert.ok(gt.state.speed>6)
  gt.seek(1008)
  assert.ok(gt.state.open)
  assert.equal(gt.state.chassis,spec)
  const d=gt.state
  gt.pilot(false)
  Object.assign(d,drivetrain(26,5,spec),{speed:26})
  assert.equal(gt.select(1),false)
  assert.equal(gt.select(3),true)
  for(let i=0;i<40;i++)gt.tick(1/24)
  assert.equal(gt.gear,3)
  assert.ok(Math.abs(d.rpm-shaftRPM(3,d.speed,spec))<20)
})

test('Shoes land above the roadster floor without moving sleeves or wrists',()=>{
  const geometry=new BufferGeometry()
  const p=new Float32BufferAttribute([1,.171,1,0,.59,0,0,.783,0],3)
  geometry.setAttribute('position',p)
  const wrist=p.getY(2)
  fitDriver({geometry,scale:{y:1},position:{y:0}})
  assert.ok(p.getY(0)+spec.cell[1]>=.268)
  assert.equal(p.getY(2),wrist)
})

test('The V8 FLAC is phase-looped in complete crank cycles and smaller than the four',()=>{
  const bank=readFileSync('public/sound/otto.flac')
  assert.equal(bank.toString('ascii',0,4),'fLaC')
  assert.ok(bank.length<readFileSync('public/sound/flat-four.flac').length)
  assert.deepEqual(Object.keys(tracks).sort(),Object.keys(stock).sort())
  assert.equal(tracks.idle[2],spec.idle)
  let end=0
  for(const [at,duration,rpm] of Object.values(tracks)){
    assert.ok(at-end>=.0499)
    if(rpm)assert.ok(Number.isInteger(duration*rpm/120))
    end=at+duration
  }
  assert.ok(end<=stock.road[0]+stock.road[1])
})
