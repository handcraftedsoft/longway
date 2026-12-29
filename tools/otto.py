"""Valdora V8 bank. Run from the repo root with two original Sound
masters, otto.wav (start to pull) and tour.wav (steady small throttle).
The master mixer, resampling guard format and asphalt field are shared
with flat_four.py. The live game loads one or the other bank, never both.
"""
import json
from pathlib import Path
import subprocess
import sys
import numpy as np
from scipy import signal
from scipy.io import wavfile
from scipy.ndimage import uniform_filter1d
from flat_four import rate,tau,master,slices,filtered,ease,level,splice,store

rng=np.random.default_rng(1969)
work=Path(sys.argv[1] if len(sys.argv)>1 else '.cache/v3/audio')

def master_take(file):
    fs,x=wavfile.read(work/file)
    return signal.resample_poly(x.mean(axis=1)/32768,rate,fs)

otto=master_take('otto.wav')
tour=master_take('tour.wav')
data=subprocess.run(['ffmpeg','-loglevel','error','-i','public/sound/flat-four.flac',
    '-ar',str(rate),'-ac','1','-f','s16le','-'],stdout=subprocess.PIPE,check=True)
ambience=np.frombuffer(data.stdout,dtype='<i2')/32768
cues=json.loads(Path('src/engine-cuts.json').read_text())
def old(name):
    a,b=cues[name][:2]
    return ambience[round(rate*a):round(rate*(a+b))]

def sound(x,rms):
    # Soft saturation on the transient tips only.
    y=1.31*np.tanh(level(x,rms)/1.31)
    return y*min(1,.965/max(np.abs(y)))

def rotary(x,hz,rpm,seconds):
    # Estimate crank speed by heterodyning the fourth engine order.
    # Map each intake, leakage and tappet back onto the angular grid.
    t=np.arange(len(x))/rate
    advance=hz*t
    envelope=filtered(x*np.exp(-1j*tau*advance),6,order=4)
    angle=np.unwrap(np.angle(envelope))/tau+advance
    assert np.min(np.diff(angle))>0
    n=round(rate*seconds)
    z=np.arange(n+round(rate*.25))*rpm/(15*rate)
    z+=np.ceil(angle[0])+2
    assert z[-1]<angle[-1]
    take=np.interp(z,angle,x)
    return splice(take,n)

def crank():
    # Brushes, ring gear and 4 uneven compression resistances per turn.
    n=int(rate*5.2)
    t=np.arange(n)/rate
    rpm=np.interp(t,[0,.04,.11,.18,1.06,1.31,1.45],[0,0,83,165,203,289,800])
    rot=np.cumsum(rpm/60/rate)
    stress=np.sin(tau*4*rot)
    shaft=rot+.009*stress
    starter=np.sin(tau*shaft*102)+.38*np.sin(tau*shaft*204)
    starter+=filtered(rng.standard_normal(n),[1100,3900],'bandpass')*2.5
    starter=starter*(.81+.21*stress)+1.74*np.sin(tau*(36*rot+.023*stress))
    solenoid=filtered(rng.standard_normal(n),[210,2600],'bandpass')*np.exp(-t*57)
    envelope=np.interp(t,[0,.012,.083,1.168,1.25,1.379],[0,0,1,.88,.51,0])
    y=level(starter,.054)*envelope+solenoid*.59
    cough=otto[:n].copy()
    cough*=np.interp(t,[0,1.17,1.284,1.56,1.97,2.45,5.12,5.2],[0,0,1.9,1.2,3.5,4.35,4.11,0])
    y+=filtered(cough,29,'highpass')
    y[:96]*=ease(96)
    y[-4096:]*=ease(4096)[::-1]
    return sound(y,.137)

def gear(i):
    # Roller and ball locks, the first short rub on the brass cone and
    # the heavier stop when the sleeve engages. Seat it at 115 ms.
    time=np.arange(round(.395*rate))/rate
    y=np.zeros_like(time)
    for at,body,gain in [(.006,231,.09),(.027,709,.07),(.115,110,.77),(.126,75,.58),(.152,267,.19)]:
        t=np.maximum(0,time-at)
        freq=body*(.92+.044*i)
        pause=1-np.exp(-t*1193)
        click=np.sin(tau*freq*t)*np.exp(-t*36)
        for ratio in [2.07,3.3,6.81]:
            click+=np.sin(tau*ratio*freq*t)*np.exp(-t*71)/np.sqrt(ratio)
        click+=rng.normal(0,.76,len(t))*np.exp(-t*149)
        y+=gain*click*pause
    y+=filtered(rng.standard_normal(len(time)),813)*np.exp(-((time-.06)/.058)**2)*.51
    y[:96]*=ease(96)
    y[-456:]*=ease(456)[::-1]
    return .79*y/max(abs(y))

def crossplane(rpm,seconds,throttle):
    # Four cylinders share each collector. The uneven pulses on each
    # bank combine into four pressure maxima per revolution at the tips.
    n=round(rate*seconds)
    cycles=round(rpm*seconds/120)
    assert abs(cycles-rpm*seconds/120)<1.e-7
    crank_order=(1,8,4,2,7,3,6,5)
    pipes=np.array([570,720,810,608,833,660,764,598])*.001
    speed=483+84*throttle
    result=np.zeros(n)
    for bank in range(2):
        impulses=np.zeros(n)
        for i in range(cycles):
            for j,cyl in enumerate(crank_order):
                if (cyl>4)!=bank:continue
                at=(i+j/8)*n/cycles
                at+=rate*((pipes[cyl-1]+bank*.16)/speed+rng.normal(0,.00012))
                k=int(at)
                gain=(.96+.074*np.sin(26*cyl)+rng.normal(0,.059))*(.86 if bank else 1)
                impulses[k%n]+=gain*(1+k-at)
                impulses[(k+1)%n]+=gain*(at-k)
        # Circular impulse response avoids a step at the loop splice.
        h=np.arange(rate//3)/rate
        chamber=(np.exp(-h*421)-.41*np.exp(-h*132))
        for hz,decay,weight in [(79,48,.41),(122,67,.39),(217,105,.36),(305,161,.196),
                                  (525,232,.116),(955,431,.132*throttle)]:
            chamber+=weight*np.sin(h*tau*hz*(1+.013*bank))*np.exp(-h*decay)
        end=chamber+.21*np.roll(chamber,round(rate*1.8/speed))
        e=np.fft.irfft(np.fft.rfft(impulses)*np.fft.rfft(end,n),n)
        result+=e*(1.+throttle*filtered(rng.standard_normal(n),2570)*.41)
    return filtered(result,[32,2200+throttle*3200],'bandpass')

def loop(name,rpm,seconds,throttle,base=None):
    n=round(seconds*rate)
    synth=crossplane(rpm,seconds,throttle)
    if base is None:
        # Induction turbulence from the open throttles. Strip the donor's
        # changing engine orders before exciting it with this firing rate.
        x=otto[round(16.31*rate):round(24*rate)]
        if name=='coast':x=otto[round(24.21*rate):]
        body=filtered(x,515 if name!='inlet' else 784,'highpass')
        avg=np.sqrt(uniform_filter1d(body*body,rate//8))
        body=splice((body/avg)[:n+rate//3],n)
        modulation=np.abs(synth)/np.max(abs(synth))
        add=body*(.25+.985*modulation)
        y=level(synth,.118)+level(add,.028+throttle*.021)
        if name=='inlet':y=filtered(y,225,'highpass')+level(add,.049)
    else:
        x,hz=base
        y=rotary(x,hz,rpm,seconds)
        if name=='valves':y=filtered(y,510,'highpass')
        else:y=level(filtered(y,30,'highpass'),.107)+level(synth,.066)
    count=round(seconds*rpm/15)
    assert count%8==0
    off=np.angle(np.fft.rfft(y)[count])/tau
    y=np.roll(y,round(off*n/count))
    store(name,sound(y,.096 if name=='valves' else .135),rpm)

store('starter',crank())
for cue in ['pedal','release','slide','click','pop','puff']:
    x=old(cue)
    t=np.linspace(0,1,len(x))
    y=np.interp(t**(1.12 if cue not in ('puff','pop') else 1.23),t,x)
    store(cue,.87*y+.12*np.roll(y,458))
for i in range(1,6):store('gear'+str(i),gear(i))
idle=otto[rate*3:rate*10],69
loop('idle',780,4,.21,idle)
loop('valves',900,3.2,.145,idle)
loop('low',1440,3,.37,(tour[rate:rate*8],120))
loop('cruise',1800,7,.27,(tour[rate:rate*10],120))
loop('pulling',2760,4,.76)
loop('high',4800,3,1.)
loop('inlet',3120,3,.94)
loop('coast',2400,2,.12)
store('road',old('road'),loop=True)
master=np.round(np.concatenate(master)*32767).astype('<i2')
subprocess.run(['ffmpeg','-loglevel','error','-y','-f','s16le','-ar',str(rate),
                '-ac','1','-i','pipe:0','-compression_level','10',
                'public/sound/otto.flac'],input=master.tobytes(),check=True)
rows=[f'  "{name}": {json.dumps(meta)}' for name,meta in slices.items()]
Path('src/eight-cuts.json').write_text('{\n'+',\n'.join(rows)+'\n}\n')
