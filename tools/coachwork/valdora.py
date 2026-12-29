"""Hand-lofted 1969 Valdora. World millimetres, -Z forward, road at y=0.
The skin, wings and shut lines share the same station and wheel aperture
functions. All metal, upholstery and glass use the game's relit AO bake.
"""
from coach import *
from greenhouse import wiper

spec=json.loads((ROOT/'src/valdora.json').read_text())
axle=spec['wheelbase']*500
hub=spec['hub']*1000
pos=np.array(spec['cell'])*1000
# Developed longitudinal sections. Last two fields give the swage line
# and lower return. The ends wrap forward under the rolled edge.
stations=[
 (-2195,535,570,494,300),(-2176,567,675,523,295),(-2130,590,743,550,286),
 (-2060,619,776,567,269),(-1940,664,803,590,242),(-1810,705,819,616,222),
 (-1640,746,835,631,212),(-1450,779,850,635,208),(-1275,792,861,637,206),
 (-975,814,878,639,204),(-655,833,888,642,201),(-451,834,894,641,200),
 (-245,829,895,639,199),(0,817,895,637,199),(390,812,889,639,199),
 (751,814,880,644,201),(920,834,875,649,204),(1260,862,865,658,209),
 (1530,853,850,656,217),(1850,817,826,642,227),(2120,789,789,625,245),
 (2315,762,744,611,269),(2373,750,704,602,286),(2405,740,642,593,298)]
tops,width,belt,floor=[spline(*[(p[0],p[i]) for p in stations],monotone=True) for i in range(1,5)]
def dz(x,z):
    return z+sm(-1780,-2195,z)*49*(x/800)**2-sm(1980,2405,z)*27*(x/800)**2
def wheel_well(z):
    # A nearly circular pressed edge with a drawn-out tail at the sill.
    d=abs(abs(z)-axle)
    q=sm(410,376,d)
    r=np.sqrt(np.maximum(0,390**2-np.minimum(d,386)**2))
    return lerp(floor(z),hub+r+sm(0,900,z)*10,q)
def crown(x,z):
    t=abs(x/width(z))
    flare=sm(620,1050,abs(z))*sm(2000,1610,abs(z))
    ridge=sm(.43,.83,t)
    # Modest dipped central bonnet and a long rear deck between the hips.
    arch=tops(z)-11*t*t+flare*(33*ridge-27)-16*sm(.865,.962,t)**2
    lip=54*sm(-1930,-1450,z)*sm(-516,-1110,z)
    ramp=sm(.222,.186,t)
    return arch+lip*ramp
def skin(x,z,raiseBy=0):return vec(x,crown(x,z)+raiseBy,dz(x,z))
def shoulder(z):
    # Blend the crisp fold upwards into the wheel eyebrows.
    return np.maximum(belt(z),wheel_well(z)+19.)
def flank(h,z):
    t=np.clip((shoulder(z)-h)/np.maximum(1,shoulder(z)-floor(z)),0,1)
    fold=sm(.0,.09,t)
    return width(z)-5*fold-19*t-57*t**3+12*sin(pi*t)
def sidept(s,h,z,extra=0):
    x=s*(flank(h,z)+extra)
    return vec(x,h,dz(x,z))
def cap(u,z):
    x=u*width(z)*.93
    return skin(x,z)
def overline(x,z,r=1.62,material='shut'):
    tube(material,skin(x,z,.37),r,7,up=[0,1,0])
# Longitudinal hinge axis shared with the electric lift in spyder.js.
# Keep the four cuts square in X even where the nose rolls in under them.
leading,trailing=-2140,-1911
doorIn,doorOut=310,635
def bonnet(t,z):
    w=width(z)
    fade=sm(-2192,leading,z)*sm(-1778,trailing,z)
    a,b=.439,.849
    f=abs(t)
    inner=doorIn-w*a
    edge=doorOut-w*b
    d=np.where(f<a,inner*np.clip((f-.244)/(a-.244),0.,1.),
               np.where(f<b,lerp(inner,edge,(f-a)/(b-a)),edge*np.clip((.93-f)/(.93-b),0.,1.)))
    return skin(t*w+np.sign(t)*fade*d,z)

def nose(p,z,u):
    # One derivative field across the closed lid and the wing. A cut in
    # the geometry must not introduce a corresponding kink in highlights.
    n=unit(np.cross(np.gradient(p,axis=0),np.gradient(p,axis=1)))
    start,end=np.searchsorted(z,[leading,trailing])
    lo,hi=np.searchsorted(u,[-.439,.439])
    def section(a,b,i,j,group='shell'):
        region=np.s_[a:b+1,i:j+1]
        patch('ivory',p[region],out=True,normal=n[region],group=group)
    section(0,start,0,len(u)-1)
    section(end,len(z)-1,0,len(u)-1)
    section(start,end,lo,hi)
    for sign,(i,j) in zip((-1,1),[(0,lo),(hi,len(u)-1)]):
        section(start,end,i,j,'eyelids')
        outline=np.vstack([p[start,i:j+1],p[start+1:end,j],p[end,i:j+1][::-1],p[start+1:end,i][::-1],p[start,i]])
        tube('shut',outline,1.43,7,up=[0,1,0])
        # The black returns line the cavity even partway through the lift.
        lower=outline.copy()
        lower[:,1]=453.
        patch('black',np.stack([outline-[0,1.,0],lower]),out=True)
        box('black',[sign*472.5,451,-2010],[329,5,253])

def paintwork():
    # One-half transverse station from the flat of the hood to the wheel
    # arch. Split at the cockpit boundary so the footwell is fully open.
    split=[-2195,-478,1105,2405]
    for lo,hi in zip(split,split[1:]):
        a=np.r_[span(lo,hi,int((hi-lo)/13.4)+1)]
        for mid in [-axle,axle]:
            for sign in (-1,1):
                b=mid+sign*np.r_[span(338,375,6),span(376,411,22),span(417,449,6)]
                for x in b[(b>lo)&(b<hi)]:
                    if np.min(abs(a-x))>1.05:a=np.r_[a,x]
        if lo==-2195:
            for end in (leading,trailing):a=np.r_[a[abs(a-end)>4],end]
        z=np.sort(a)
        # Deck boundaries are cut to the windscreen and the luggage well.
        if hi!=1105:
            u=np.r_[span(0,.169,10),span(.181,.244,9),span(.275,.849,22)]
            if lo==-2195:u[np.argmin(abs(u-.439))]=.439
            u=np.r_[-u[:0:-1],u]
            zz,t=np.meshgrid(z,u,indexing='ij')
            if lo==-2195:nose(bonnet(t,zz),z,u)
            else:patch('ivory',cap(t/.93,zz),[0,1,0])
        for s in (-1,1):
            edge=wheel_well(z)
            wing=shoulder(z)
            x=width(z)
            y=crown(.93*x,z)
            # Rounded upper wing, sharp shoulder and rolled hem.
            t=span(.849,.93,8)
            flat=bonnet(s*t,z[:,None])
            R=wing+(y-wing)*.56
            profile=np.stack([flat[:,-1],vec(s*x*.981,R+(.24*(y-R)),dz(x*.981,z)),
                              vec(s*x*.9992,wing+8,dz(x*.9992,z)),vec(s*x,wing,dz(x,z))])
            t=span(n=13)[1:,None,None]
            roll=(1-t)**3*profile[0]+3*t*(1-t)**2*profile[1]+3*t**2*(1-t)*profile[2]+t**3*profile[3]
            f=span(n=19)[1:]
            h=lerp(wing[:,None],edge[:,None],f)
            side=sidept(s,h,z[:,None])
            side[:,:,0]+=s*sm(.72,1.,f)*sm(0,82,h-floor(z[:,None]))*5.5
            section=np.concatenate([flat,roll.swapaxes(0,1),side],axis=1)
            patch('ivory',section,[s,1,0],shorter=True)
            lip=side[:,-1,:]
            fold=lip-[s*7,3.4,0]
            patch('ivory',np.stack([lip,fold,fold-[s*11,-3.,0]]),[-s,-1,0])
            lining=fold-[s*3.5,0,0]
            patch('rubber',np.stack([lining,lining-[s*275,4,0]]),[0,-1,0])
            # Keep a fixed-width turned face at the steep ends, where any
            # radial extrusion would fold over the wheel opening.
            patch('ivory',np.stack([lip,lip+[0,3.8,0]]),[s,0,0])
            # Distinct break at the top of each swept door.
            if hi==1105:
                top=flat[:,0,:]
                inner=top-[s*45,21,0]
                patch('ivory',np.stack([top,top-[s*23,3.5,0],inner]),[0,1,0])
                tube('chrome',top-[s*5,1,0],4.5,9)
                tube('rubber',top-[s*14,1,0],6,9)
    # Bridge the folded ends to the centre of the valance. Opening,
    # hardware and bumper sections lie on top of this pressing.
    for z,sgn in [(-2195,-1),(2405,1)]:
        a=span(-1,1,91)
        x=width(z)*a
        top=skin(x,z)
        shoulderLine=vec(x,belt(z),dz(x,z))
        patch('ivory',np.stack([top,shoulderLine]),[0,0,sgn])
        t=span(n=14)[:,None]
        xx=a*flank(lerp(belt(z),floor(z),t),z)
        patch('ivory',vec(xx,lerp(belt(z),floor(z),t),dz(xx,z)-sgn*69*t**4),[0,0,sgn])
    box('black',[0,191,36],[1070,55,3380],24)
    for s in (-1,1):
        box('black',[s*581,249,-4],[263,84,1850],23)
        for m in [-axle,axle]:
            g=np.linspace(0,pi,55)
            a=vec(s*550,hub+419*sin(g),m+421*cos(g))
            patch('black',np.stack([a,a+[s*252,0,0]]),[0,-1,0])
            patch('rubber',np.stack([a,vec(s*550,273,m+421*cos(g))]),[s,0,0])

def trim():
    for s in (-1,1):
        # Rocker, door gaps and recessed chrome handle.
        z=span(-850,846,63)
        for y,k,r,m in [(232,0,8,'black'),(235,8,4.1,'chrome'),(221,1,3,'rim')]:
            tube(m,sidept(s,y,z,k),r,9)
        z=span(-295,811,72)
        tube('shut',sidept(s,249,z,1),2.1,7)
        for z0,rake in [(-300,52),(810,24)]:
            h=span(251,638,36)
            z=z0+rake*sm(300,633,h)
            tube('shut',sidept(s,h,z,1.4),2.,8)
            g=span(0,1,19)
            z=z[-1]
            x=width(z)
            start=vec(s*x,belt(z),z)
            corner=skin(s*.848*x,z)
            tube('shut',curve(start,start+[0,55,0],skin(s*x*.968,z,-15),corner,n=24),2.13,8)
        for y,depth,length,r,mat in [(737,0,174,10,'black'),(748,1,157,7,'chrome')]:
            z=span(680-length/2,680+length/2,17)
            tube(mat,vec(s*(width(z)-12+depth),y,z),r,10)
        roll('rim',[s*(width(774)-16),703,774],[s,0,0],[(11,0),(10,22),(0,24)],24)
        box('shut',[s*(width(774)+8),703,774],[1.6,10,2.7])
        z=span(610,772,20)
        tube('chrome',vec(s*(width(z)+.4),752,z),4.7,9)
        for z0 in [615,760]:
            box('rim',[s*(width(z0)-9),748,z0],[33,13,21],5)
        # Locking fuel doors follow the arc of the two rear fenders.
        a,b=rounded(107,151,30).T
        overline(s*(a+693),b+1659,r=1.29)
        # Vent gills and fine trim behind each front wheel.
        for i in range(4):
            z=span(-851+i*7,-443-i*4,32)
            y=601-i*21+8*sm(-840,-447,z)
            tube('grille',sidept(s,y,z,.6),8.44,8)
            if i<3:tube('chrome',sidept(s,y-10.4,z,3.7),2.43,7)
        z=span(-1871,-527,76)
        overline(s*lerp(451,544,sm(-1911,-463,z)),z)
        for z0 in [-1864,-538]:
            x=span(0,451 if z0<-1000 else 544,52)
            overline(s*x,z0)
        x=span(0,629,43)
        overline(s*x,2284+8*sm(0,623,x))
        overline(s*x,1301-15*sm(0,623,x))
        z=span(1286,2292,61)
        overline(s*lerp(629,624,sm(1789,2288,z)),z)
        # Side repeater at the tip of the wing.
        roll('rim',[s*802,583,-1895],[s,0,0],[(12,-4),(14,3),(13,8),(1,9)],18)
        bead('amber',[s*811,583,-1895],None,[8,9.6,14.5],n=14)
    # Intake lip and recessed mouth.
    x=span(-151,151,42)
    lip=skin(x,-1437,0)
    patch('grille',np.stack([lip,lip-[0,27,2]]),[0,0,-1])
    tube('rim',lip,1.8,7)

def rounded(w,h,r,n=8):
    pts=[]
    for i,(sx,sy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
        a=span(i*pi/2.,(i+1)*pi/2.,n)
        pts.extend(zip(sx*(w/2-r)+r*cos(a),sy*(h/2-r)+r*sin(a)))
    return np.array(pts+[pts[0]])

def retractors():
    hinge=spec['headlamps']
    alpha=hinge['travel']
    centre=np.array([0,hinge['y'],hinge['z']])*1000
    turn=np.array([[1,0,0],[0,cos(alpha),-sin(alpha)],[0,sin(alpha),cos(alpha)]])
    def raised(points):return (points-centre)@turn.T+centre
    # Loft in the raised position. Return to the closed, flush pose to
    # bake occlusion so a raised lid casts no permanent shadow on the wing.
    g='reflectors'
    for sign in [-1,1]:
        x=sign*span(312,633,18)
        z=span(leading+2,trailing,19)
        lip=raised(skin(x,leading+2,-.9))
        tube('ivory',lip,1.59,7,g,up=[0,1,0])
        for px in (x[0],x[-1]):
            top=raised(skin(px,z,-1.1))
            bottom=top.copy()
            bottom[:,1]=538.
            patch('black',np.stack([top,bottom]),[np.sign(px)*(1 if px==x[-1] else -1),0,0],group=g)
            tube('ivory',top,1.41,6,g,up=[1,0,0])
        patch('black',np.stack([lip,lip-[0,8,-2]]),[0,0,-1],group=g)
        x,z=np.meshgrid(x,z)
        patch('black',raised(skin(x,z,-2.)),[0,-1,0],group=g)
        box('black',[sign*472,686,-2050],[315,150,7],3,g)
        box('rim',[sign*472,609,-2093],[319,4,17],1.5,g)
        for px in (393,551):
            c=np.array([px*sign,697-3*(px>500),-2074])
            axis=[0,0,-1]
            def optic(mat,shape,res=36):
                def planar(p):return np.clip(.5+(p-c)[:,:,:2]*[sign,1]/129,0,1)
                roll(mat,c,axis,shape,res,g,project=planar if mat in ('headlamp','bowl') else None)
            optic('black',[(74,-25),(75,-5),(74,8),(69.5,12),(64,11)])
            optic('chrome',[(70,7),(71,10),(70,13),(68,14.8),(65,14.8),(63,12),(62,8)],44)
            optic('bowl',[(64,11),(59,5),(51,-2),(42,-8),(32,-13),(19,-16),(0,-17)],40)
            optic('chrome',[(0,-18),(8,-16),(5,-4),(6,6),(5,8),(0,8)],16)
            optic('headlamp',[(64.5,11),(63,16),(52,20),(35,23.5),(15,25),(0,25.3)],44)
        for px in (323,472,622):
            roll('chrome',[px*sign,751,-2054],[0,0,-1],[(3,0),(3,1),(1.5,2),(0,2)],9,g)
    for (name,mat),parts in pool.items():
        if name!=g:continue
        for p,n,uv,idx in parts:
            p[:]=(p-centre)@turn+centre
            n[:]=n@turn
            # Invert the wing sweep, then check the parked housings
            # against the actual curved lid. Only the rolled paint edge
            # can project above the panel by a fraction of a millimetre.
            x,y,at=p.T
            z=at
            for _ in range(5):z=z+at-dz(x,z)
            assert np.max(y-crown(x,z))<(1 if mat=='ivory' else 0),mat
    def deployed(meshes):
        lifted=[]
        for group,mat,p,n,t,idx in meshes:
            if group in ('eyelids',g):
                p=np.ascontiguousarray(raised(p*1000)*.001,'f')
                n=np.ascontiguousarray(n@turn.T,'f')
            lifted.append((group,mat,p,n,t,idx))
        return g,lifted
    return deployed

def lights():
    # The one-piece chromed hoop surrounds a recessed intake. Sweep
    # each side back beneath the headlamp doors to meet the front wing.
    def bow(x):return -2205+54*(x/770)**2
    for mat,r,y in [('rubber',12,0),('chrome',8,-10),('black',2.7,-16)]:
        a,b=rounded(1428,151,36).T
        tube(mat,vec(a,b+442,bow(a)+y),r,10,up=[0,0,1])
    x=span(-708,708,69)
    xx,yy=np.meshgrid(x,span(-1,1,13))
    patch('grille',vec(xx,442+yy*(77-23*sm(675,714,np.abs(xx))),bow(xx)+3.2),[0,0,-1])
    for i in range(5):
        tube('disc',vec(x,384+i*29,bow(x)+.5),1.4,6)
    for i in range(-40,41):
        x=i*17
        tube('black',vec(x,[372,512],bow(x)-.6),1.85,5)
    # Wrap the ends of the rear bumper around each wing.
    a=curve((-804,446,1841),(-770,431,2250),(-709,428,2377),(-573,430,2428),
            (0,436,2453),(573,430,2428),(709,428,2377),(770,431,2250),(804,446,1841),n=130)
    for rise,r,m in [(0,20,'chrome'),(13,9,'chrome'),(-14,9,'rim'),(23,5,'rubber')]:
        tube(m,a+vec(0,rise,0),r,14,up=[0,1,0])
    # Polished divider and twin ridged lenses in a rolled black bezel.
    for s in (-1,1):
        box('chrome',[s*557,401,bow(557)-8],[184,53,30],9)
        box('amber',[s*588,401,bow(557)-25],[110,46,14],7)
        box('prism',[s*501,401,bow(557)-25],[58,46,14],6)
        for x in [477,638]:
            roll('rim',[s*x,402,bow(557)-32],[0,0,-1],[(3.,0),(2.6,1),(0,2)],10)
        def edge(x,z=0):return 2413-28*(x/800)**2+z
        for w,h,r,t,m in [(346,129,17,1,'rubber'),(330,116,16,5,'chrome'),(318,106,12,9,'black')]:
            x,y=rounded(w,h,r).T
            tube(m,vec(s*(x+530),578+y,edge(x+530,t)),5.1,9,up=[0,0,1])
        box('black',[s*530,578,2397],[330,110,29],13)
        for x,w,h,y,m in [(421,86,97,578,'prism'),(489,44,82,578,'reflector'),
                            (594,199,47,604,'ruby'),(594,199,49,553,'amber')]:
            # The thin chromium surround and the hammered-glass retro-
            # reflector divide the two chambers from the reversing light.
            box(m,[s*x,y,edge(x,13)],[w,h,25],8)
        for x in [465,514]:
            box('chrome',[s*x,578,edge(x,26)],[4,92,3],1)
        box('ruby',[s*588,578,edge(588,15)],[211,4,21],1)
        a,b=rounded(51,89,5).T
        tube('rim',vec(s*(a+489),b+578,edge(a+489,26)),1.8,6,up=[0,0,1])
        for x in [361,704]:
            roll('rim',[s*x,578,edge(x,14)],[0,0,1],[(3.,0),(2.7,1),(0,2)],11)
    for s in [-1,1]:
        box('rim',[s*169,665,2412],[20,30,22],7)
        box('prism',[s*166,654,2422],[13,12,6],1.8)
    # Fold the vertical tail into the belly.
    for z,sign,wi in [(-2195,-1,615),(2405,1,685)]:
        t=span(n=26)[:,None]
        x=wi*span(-1,1,57)
        patch('ivory',vec(x,lerp(floor(z)+7,175,t)+12*(x/wi)**2,
                            dz(x,z)-sign*(63+384*t**1.72)),[0,-1,sign*.27])
    for x in [-421,-347]:
        roll('chrome',[x,253,2100],[0,0,1],[(33,-226),(34,372),(33,405),(29,405),(28,379),(28,293)],32)
        roll('black',[x,253,2100],[0,0,1],[(29,391),(27,364),(27,158),(0,158)],27)
    box('disc',[-388,238,1820],[256,127,399],54,n=4)
    box('black',[0,320,-2154],[770,23,53],7)

def spokes():
    # Two lacing angles on each of two staggered rows. The opposing
    # cones and nipples on the rim are visible through the centre web.
    for s in (-1,1):
        for d in (-1,1):
            corner=('L' if s<0 else 'R')+('F' if d<0 else 'B')
            c=vec(s*spec['frontTrack' if d<0 else 'rearTrack']*500,hub,d*axle)
            group='wheel'+corner
            axis=vec(s,0,0)
            def spin(m,p,n=64,**params):roll(m,c,axis,p,n,group,**params)
            spin('tread',[(200,-79),(228,-91),(261,-103),(289,-108),(310,-105),(329,-97),
                    (340,-82),(346,-69),(349,-48),(349,48),(346,69),(340,82),(329,97),(310,105),
                    (289,108),(261,103),(228,91),(200,79)],84)
            spin('sidewall',[(233,94),(247,100),(270,105.8),(291,108.4),(301,107.7)],84,flip=True)
            for r,k in [(219,88),(229,92),(271,106),(300,108),(318,102)]:
                spin('tyre',[(r-1,k),(r,k+1),(r+1,k)],66,flip=True)
            spin('rim',[(213,81),(214,90),(212,93),(209,93),(203,90),(200,86),(198,53),
                        (184,51),(178,48),(173,38),(172,-27),(180,-33),(185,-35),
                        (194,-39),(195,-80),(200,-85),(205,-87),(212,-85)],70)
            spin('disc',[(158,-48),(158,-39),(153,-34),(86,-34),(64,-21),(.1,-21)],47)
            spin('steel',[(59,-35),(58,-18),(55,-15),(54,62),(61,67),(61,81),
                          (51,85),(34,94),(0,96)],38)
            for row in range(2):
                height=[-12,64][row]
                for j in range(38):
                    a=(j+row*.57)*2*pi/38
                    slope=(1 if j%2 else -1)*[.77,1.06][row]
                    p=c+axis*height+vec(0,52*cos(a+slope),52*sin(a+slope))
                    t=c+axis*[-23,39][row]+vec(0,178*cos(a),178*sin(a))
                    tube('rim',np.stack([p,t]),2.25,6,group=group)
                    tube('chrome',np.stack([lerp(p,t,.907),t]),4.53,6,group=group)
            spin('chrome',[(53,77),(56,83),(55,90),(44,102),(38,109),(32,110),(0,110)],44)
            spin('rim',[(24,108),(24,112),(22,112),(0,113)],32)
            for i in range(3):
                a=i*(2*pi/3)
                tube('chrome',c+vec(s*span(99,88,10),span(40,87,10)*cos(a),span(40,87,10)*sin(a)),9,10,group)
            box('disc',c+vec(-s*56,37,128),[57,131,59],21,'upright'+corner)

def screen(u,v):
    low=831-19*u**4
    high=1149-11*u*u-20*u**8
    return vec(u*lerp(770,614,v),lerp(low,high,v)+6*v*(1.-v),
               lerp(-465+175*u*u+157*u**6,142+96*u*u+22*u**6,v)-15*v*(1-v))

def scuttle():
    u,v=np.meshgrid(span(-1,1,70),span(n=26))
    p=screen(u,v)
    patch('windows',p,[0,.8,-1],uv=vec((u+1)/2,v))
    for line in (p[0],p[-1],p[:,0],p[:,-1]):
        tube('rubber',line,11.7,11,up=[0,1,-1])
        tube('chrome',line+[0,5,-7],10.4,12,up=[0,1,-1])
        tube('rim',line+[0,10,-12],4.1,8,up=[0,1,-1])
        tube('leather',line+[0,-9,6],10.,8,up=[0,1,-1])
    lip=skin(u[0]*.849*width(-478),-478)
    patch('ivory',np.stack([lip,p[0]]),[0,1,0])
    tube('black',p[0]-[0,11,0],11,8)
    for f in [.10,.86]:wiper(f,front=screen,deck=crown)
    # Return the scuttle into the side glass and close the cockpit
    # behind the folding roof well.
    for s in [-1,1]:
        X=width(-478)*.849
        z=span(-478,-134,30)
        x=s*width(z)*.849
        patch('ivory',np.stack([skin(x,z),skin(x*.965,z)]),[0,1,0])
        # Tiny quarter windows and their channels.
        path=screen(s,span(n=32))
        q=vec(s*lerp(759,716,span(n=32)),814,span(-133,273,32))
        t=span(.001,1.,10)[:,None,None]
        patch('windows',lerp(path[None],q[None],t),[s,0,0])
        tube('chrome',np.stack([path[-1],q[-1]]),6,9)
        tube('rubber',q,5,8)
    x=span(-.849*width(1105),.849*width(1105),83)
    patch('ivory',np.stack([skin(x,1105),skin(x*.984,908)]),[0,1,0])
    tube('chrome',skin(x*.984,909,1),4.4,9)
    for i in range(6):
        zz=span(923+i*19,940+i*19,5)
        xx,g=np.meshgrid(x*.983,zz)
        patch('leather',skin(xx,g,4.4+2.5*sin((g-923-i*19)/17*pi)),[0,1,0])
    # Frame centre and outside mirror.
    base=np.array(spec['wingMirror']['cup'])*1000
    axis=np.array(spec['wingMirror']['axis'])
    tube('chrome',curve([-847,787,-197],[-880,804,-208],base,n=12),9.6,10)
    roll('chrome',base,axis,[(1,-41),(27,-37),(49,-21),(52,-2),(51,9),(49.2,10),(48,3)],42)
    roll('mirror',base,axis,[(49,7.7),(0,7.7)],42,'mirrorGlass')
    tube('rim',curve([0,1140,140],[0,1101,128],[0,1060,88],n=12),4.4,8)
    box('leather',[0,1062,84],[197,56,18],8,'mirrorGlass')
    box('mirror',[0,1062,94],[189,49,2],.9,'mirrorGlass')
def cabin():
    # The centre of the steering shaft and the seat reference frames
    # translate together. Foam is built from a superellipse with rolled
    # edges and a separate piped seam. The upholstery is visible from above.
    box('black',[0,234,180],[1570,68,1790],32)
    box('leather',[0,525,982],[1490,579,160],46)
    box('hide',[0,797,862],[1490,71,177],34,n=4)
    for s in (-1,1):
        c=vec(s*370,581,526)
        a=.234
        B=np.array([[1,0,0],[0,cos(a),sin(a)],[0,-sin(a),cos(a)]])
        def seat(mat,centre,size,r,n=3):
            box(mat,c+centre@B,size,r,basis=B,n=n)
        seat('hide',[0,-10,39],[519,516,119],56,n=4)
        seat('tan',[0,8,-3],[431,476,77],35)
        for k in range(-3,4):
            seat('tan',[k*48,17,-25],[50,408,46],18,2)
        for j in (-1,1):
            seat('tan',[j*205,-7,-11],[119,496,148],56)
            p=curve([0,-250,45],[j*143,-248,47],[j*217,-219,37],[j*241,-174,32],
                    [j*241,186,32],[j*194,227,36],[j*117,244,42],[0,248,41],n=43)
            tube('welt',c+p@B,3.2,6)
            tube('rim',c+vec(j*81,span(240,330,2),47)@B,7.2)
            seat('hide',[j*250,-184,-17],[34,146,123],16)
        seat('tan',[0,316,42],[267,131,118],54,5)
        line=curve([-131,300,48],[-101,370,41],[0,382,46],[103,372,43],[132,295,43],n=36)
        tube('welt',c+line@B,2.3,7)
        box('tan',[s*370,356,226],[498,149,487],68,n=4)
        for j in (-1,1):
            box('tan',[s*370+j*190,375,201],[147,173,452],64,n=4)
        # Door leather folds, chrome latch, pull loop, speaker grille,
        # window winder and padded top rail.
        box('leather',[s*780,522,286],[100,549,1152],43,n=3)
        box('tan',[s*739,571,286],[49,431,1065],22)
        for k in range(8):
            box('tan',[s*713,557,35+k*69],[23,207,66],11)
        box('tan',[s*723,743,275],[68,98,1066],29)
        tube('welt',vec(s*696,758,[-214,737]),2.1,6)
        tube('chrome',vec(s*710,691,[-204,766]),4.4,7)
        box('tan',[s*690,524,294],[75,57,414],26)
        tube('tan',curve([s*697,523,121],[s*674,559,88],[s*691,640,85]),16,10)
        box('chrome',[s*686,654,80],[25,16,85],7)
        roll('black',[s*729,432,-108],[-s,0,0],[(70,4),(71,15),(0,16)],31)
        roll('rim',[s*729,432,-108],[-s,0,0],[(69,12),(70,16),(66,21),(64,19)],36)
        for k in range(-7,8):
            half=np.sqrt(58**2-(k*8)**2)
            tube('disc',vec(s*710,432+k*8,np.r_[-half,half]-108),1.7,5)
        # Top cap, rolled black edge to the front dash.
        tube('leather',vec(s*733,796,span(-167,839,32)),13,9)
    # Rear shelf and tonneau. Bright snap fasteners across its aft edge.
    for x in span(-693,693,13):
        roll('chrome',skin(x,1011),[0,1,0],[(5,0),(5.4,10),(0,11)],11)
    box('black',[0,632,-362],[1480,329,239],53)
    box('leather',[0,785,-329],[1489,69,271],31,n=3)
    box('tan',[0,368,225],[258,186,981],40)
    tube('chrome',vec([-728,728],775,-187),2.8,8)
    # Concealed fabric below the glass channel.
    for s in [-1,1]:
        box('hide',[s*615,653,850],[322,311,143],49,n=4)
    # The driver's working dials and wheel are mounted to this face at runtime.
    for s in (-1,1):
        box('tan',[s*640,549,-216],[184,295,164],29)
        tube('leather',curve([s*730,787,-157],[s*423,809,-183],[0,812,-182]),13,9)

if __name__=='__main__':
    paintwork()
    trim()
    lights()
    deployed=retractors()
    spokes()
    scuttle()
    cabin()
    finish('valdora','valdora-contact',deployed)
