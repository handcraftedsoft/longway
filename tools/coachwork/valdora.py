"""Hand-lofted 1969 Valdora. World millimetres, -Z forward, road at y=0.
The skin, wings and shut lines share the same station and wheel aperture
functions. All metal, upholstery and glass use the game's relit AO bake.
"""
from coach import *
from greenhouse import wiper
from saddle import chairs,door

spec=json.loads((ROOT/'src/valdora.json').read_text())
axle=spec['wheelbase']*500
hub=spec['hub']*1000
pos=np.array(spec['cell'])*1000
# Developed longitudinal sections. Last two fields give the swage line
# and lower return. The ends wrap forward under the rolled edge.
stations=[
 (-2195,549,688,475,278),(-2176,561,715,488,273),(-2130,590,744,516,263),
 (-2060,619,773,555,248),(-1940,664,803,584,224),(-1810,705,819,613,218),
 (-1640,746,835,631,212),(-1450,779,850,635,208),(-1275,792,861,637,206),
 (-975,814,878,639,204),(-655,833,888,642,201),(-451,834,894,641,200),
 (-245,829,895,639,199),(0,817,895,637,199),(390,812,889,639,199),
 (751,814,880,644,201),(920,834,875,649,204),(1260,862,865,658,209),
 (1530,853,850,656,217),(1850,817,826,642,242),(2120,789,789,625,281),
 (2315,765,762,613,341),(2373,756,745,612,379),(2405,743,709,611,404)]
tops,width,belt,floor=[spline(*[(p[0],p[i]) for p in stations],monotone=True) for i in range(1,5)]
def dz(x,z):
    return z+sm(-1780,-2195,z)*49*(x/800)**2-sm(1980,2405,z)*27*(x/800)**2
def wheel_well(z):
    # A nearly circular pressed edge with a drawn-out tail at the sill.
    d=abs(abs(z)-axle)
    # Behind the nose the rolled hem rounds the forward opening and
    # picks up the undertray, well ahead of the rubber tread.
    reach=410+68*sm(-1600,-1660,z)+21*sm(1600,1660,z)
    q=sm(reach,376,d)
    r=np.sqrt(np.maximum(0,390**2-np.minimum(d,386)**2))
    # The rear eyebrow covers a little more of the tread than the
    # steering arch. Keep the full fore-and-aft clearance at the sill.
    rise=r*(.99-.036*sm(0,900,z))
    return lerp(floor(z),hub+rise,q)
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
    # Broad pressed lower panel. The thin fold turns under at the
    # rocker but keeps a readable line even in grazing skylight.
    x=32*t+22*t*t+22*t**5
    return width(z)-x*sm(22,218,shoulder(z)-floor(z))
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

def rollOver(s,z,t):
    # Above the horizontal crease the last few centimetres of the wing
    # face obliquely upwards. Ease the break away over each wheel.
    x=width(z)
    p=skin(s*x*.915,z)
    h=shoulder(z)
    dy=p[...,1]-h
    first=vec(s*x*.952,h+.837*dy,dz(x*.952,z))
    end=.998-.016*sm(31,108,dy)
    second=vec(s*x*end,h+.294*dy,dz(x*end,z))
    last=vec(s*x,h,dz(x,z))
    u=t[...,None]
    return (1-u)**3*p+3*u*(1-u)**2*first+3*u*u*(1-u)*second+u**3*last

def pressing(z,wing,rings):
    # Close the whole perimeter, including the return underneath. Use
    # the *same* terminal section as the wing itself: an independent
    # flat valance leaves slivers of daylight under the two corners.
    end=np.sign(z)
    grid=span(0,.849,28)
    row=np.vstack([skin(width(z)*grid[:-1],z),wing])
    middle=np.array([-1,1,1])
    top=np.vstack([row[:0:-1]*middle,row])
    x,y,at=top.T
    # At the two poles the returned edge converges to a single
    # vertex. Continue the last good tangent across the corner.
    t=span(n=5)[:,None]
    b=belt(z)
    lift=.22 if z<0 else .33
    h=lerp(y,b,t)
    depth=at+end*lift*t*(1-t)*(y-b)
    face=vec(x,h,depth)
    normal=-end*unit(np.cross(np.gradient(face,axis=1),np.gradient(face,axis=0)))
    normal[:,0]=normal[:,1]
    normal[:,-1]=normal[:,-2]
    patch('ivory',face,[0,0,end],normal=normal)
    # Roll beneath the nose after the smaller lower air inlet. The last
    # strip is on the sill line from which the belly pan is lofted.
    u=(x/width(z))[None,:]
    t=np.r_[.0,.012,span(.042,1,17)][:,None]
    y=lerp(b,floor(z),t)
    xx=u*flank(y,z)
    if z>0:
        # A single drawn pressing from the boot seam to the spare-wheel
        # pan. Reuse the quarter's exact stations, even at the two lower
        # corners. A second overlapping hem here casts a black crescent.
        setback=(1.-u**4)*t**3*26
        return_face=vec(xx,y,dz(xx,z)-setback)
        run=rings[(rings>1727)&(rings<z)][::-1,None]
        across=u*flank(floor(run),run)
        flat=(1.-u**6)*(1.-exp(-(z-run)/92.))
        drop=flat*(floor(run)-226)*.784
        wrap=(1.-u**4)*(1.-sm(0,183.,z-run))*26
        pan=vec(across,floor(run)-drop,dz(across,run)-wrap)
        patch('ivory',np.concatenate([return_face,pan]),True)
        return
    setback=(1.-u**4)*t**3*31
    patch('ivory',vec(xx,y,dz(xx,z)-end*setback),[0,0,end])
    run=z-end*np.r_[0,13,33,58,94,132,189,238,336,406][:,None]
    across=u*flank(floor(run),run)
    flat=(1.-u**4)*sm(.0,107.,abs(run-z))
    drop=flat*(floor(run)-191)*.84
    back=(1.-u**4)*(1.-sm(0,144.,abs(run-z)))*31
    patch('ivory',vec(across,floor(run)-drop,dz(across,run)-end*back),[0,-1,0])

def paintwork():
    # One-half transverse station from the flat of the hood to the wheel
    # arch. Split at the cockpit boundary so the footwell is fully open.
    ends={}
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
            # Rounded upper wing, sharp shoulder and rolled hem.
            t=span(.849,.915,8)
            flat=bonnet(s*t,z[:,None])
            t=span(n=13)[1:,None]
            roll=rollOver(s,z,t)
            f=np.r_[.012,span(.042,1,17)]
            h=lerp(wing[:,None],edge[:,None],f)
            side=sidept(s,h,z[:,None])
            # Turn out only the wheel arch. A flare extended to the
            # extremities would pull the cheek off its closing panel.
            arch=sm(590,437,abs(abs(z)-axle))
            side[:,:,0]+=s*sm(.72,1.,f)*sm(0,82,h-floor(z[:,None]))*5.5*arch[:,None]
            section=np.concatenate([flat,roll.swapaxes(0,1),side],axis=1)
            if s>0 and lo==-2195:ends[lo]=(section[0,:20],z)
            if s>0 and hi==2405:ends[hi]=(section[-1,:20],z)
            patch('ivory',section,[s,1,0],shorter=True)
            lip=side[z<=1737,-1,:]
            fold=lip-[s*7,3.4,0]
            patch('ivory',np.stack([lip,fold,fold-[s*11,-3.,0]]),[-s,-1,0])
            lining=fold-[s*3.5,0,0]
            # There is a painted return where a wheel liner ends.
            depth=5+266*sm(587,411,abs(abs(z[z<=1737])-axle))
            inside=lining-vec(s*depth,4,0)
            patch('rubber',np.stack([lining,inside]),[0,-1,0])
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
    for z,(wing,rings) in ends.items():pressing(z,wing,rings)
    box('black',[0,191,36],[1070,55,3380],24)
    for s in (-1,1):
        box('black',[s*581,249,-4],[263,84,1850],23)
        for m in [-axle,axle]:
            g=np.linspace(0,pi,55)
            a=vec(s*550,hub+419*sin(g),m+421*cos(g))
            # At either end of the car the metal pulls inward enough
            # to expose a straight liner. Cut it to the actual pressing.
            outer=vec(s*np.minimum(802,flank(a[:,1],a[:,2])-8),a[:,1],a[:,2])
            patch('black',np.stack([a,outer]),[0,-1,0])
            patch('rubber',np.stack([a,vec(s*550,273,m+421*cos(g))]),[s,0,0])

def trim():
    for s in (-1,1):
        # Rocker, door gaps and recessed chrome handle.
        z=span(-850,846,63)
        for y,k,r,m in [(265,0,9,'black'),(272,6,6.1,'chrome'),(279,4,3.8,'rim')]:
            tube(m,sidept(s,y,z,k),r,10)
        zs,y=np.meshgrid(z,span(208,264,6))
        patch('rubber',sidept(s,y,zs,1.44),[s,0,0])
        z=span(-296,719,72)
        tube('shut',sidept(s,287,z,1),2.1,7)
        for z0,rake in [(-300,52),(719,115)]:
            h=span(288,638,36)
            z=z0+rake*sm(258,636,h)
            tube('shut',sidept(s,h,z,1.4),2.,8)
            z=z[-1]
            x=width(z)
            corner=np.vstack([skin(s*x*span(.849,.915,9),z),rollOver(s,z,span(n=18)[1:])])
            tube('shut',corner,1.88,8)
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
            z=span(-860+i*12,-428+i*14,32)
            y=604-i*21+1.34*sm(-840,-447,z)
            tube('grille',sidept(s,y,z,.6),8.44,8)
            if i<3:tube('chrome',sidept(s,y-10.4,z,3.7),2.43,7)
        z=span(-1871,-527,76)
        overline(s*lerp(451,544,sm(-1911,-463,z)),z)
        for z0 in [-1864,-538]:
            x=span(0,451 if z0<-1000 else 544,52)
            overline(s*x,z0)
        x=span(0,629,43)
        overline(s*x,1301-15*sm(0,623,x))
        z=span(1286,2405,67)
        overline(s*lerp(629,591,sm(1636,2405,z)),z)
        # Continue down the folded face, then follow the lower reveal
        # across the rear lid. Leave a dark seal under the pressed hem.
        def lid(x,h):
            y=crown(x,2405)
            t=(y-h)/(y-belt(2405))
            return vec(x,h,dz(x,2405)+.33*t*(1-t)*(y-belt(2405)))
        spanX=s*span(0,591,38)
        tube('shut',lid(s*591,span(crown(591,2405),682,11)),2.36,7,up=[1,0,0])
        tube('shut',lid(spanX,682)+[0,0,1.3],4.26,8)
        tube('ivory',lid(spanX,689)+[0,0,2.2],3.81,8)
        # Slim wing repeater in a rubber gasket. Form each rim against
        # the compound curve so that neither end disappears into the bow.
        for mat,w,h,stand in [('rubber',104,32,4),('rim',99,28,8),('amber',89,21,13)]:
            along,tall=rounded(w,h,7).T
            z=-1895+along
            y=558+tall+.141*along
            ring=np.stack([sidept(s,y,z,stand-6),sidept(s,y,z,stand),
                sidept(s,y-.157*tall,z-.051*along,stand+1.34),
                sidept(s,558+.092*along,z-.187*along,stand+1.71)])
            patch(mat,ring,[s,0,0])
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

def bumper():
    # The roll under the boot has a horizontal black seal, a broad
    # convex chrome section, then a turned-under lip. Taper the blade
    # over the final 130 mm along each quarter panel.
    a=curve((-826,489,1856),(-818,478,1964),(-803,469,2180),(-779,466,2349),
            (-741,465,2415),(-657,465,2438),(-384,466,2459),
            (0,467,2469),(384,466,2459),(657,465,2438),(741,465,2415),
            (779,466,2349),(803,469,2180),(818,478,1964),(826,489,1856),n=106)
    u=unit(np.cross(np.gradient(a,axis=0),[0,1,0]))
    def edge(depth,height):
        taper=.083+.917*sm(1856,2110,a[:,2])**.61
        return a+u*(taper*depth)[:,None]+vec(0,height*taper,0)
    shape=[(-45,6),(-25,8),(-6,8),(0,4),(3,-6),(3,-16),
           (-3,-29),(-12,-41),(-24,-49),(-36,-53),(-46,-53)]
    patch('chrome',np.stack([edge(d,h) for d,h in shape[::-1]]),[0,0,1])
    tube('rubber',edge(-27,13),6.4,8)
    tube('chrome',edge(-5,8),3.41,7)

def lights():
    # A shallow trapezoid. The chromed edge is narrower below the
    # lamps and follows the crown rather than lying on a flat plate.
    def bow(x):return -2205+49*(x/800)**2
    def lip(u,v):
        x=u*(644+23*v)
        return x,449+63*v-12*(x/645)**2
    for mat,r,z,w,h in [('rubber',9.,2,1246,144),('chrome',6.3,-7,1237,136),
                         ('rim',2.7,-11,1229,131),('black',3.8,-4,1212,121)]:
        a,b=rounded(w,h,29).T
        # Densify the span across the bow to keep the tube on the
        # surface. Rounded corners alone leave chordal leaks.
        pts=[]
        for j in range(len(a)-1):
            n=max(1,int(abs(a[j+1]-a[j])/41))
            for k in range(n):pts.append(lerp(np.array([a[j],b[j]]),np.array([a[j+1],b[j+1]]),k/n))
        a,b=np.array(pts+[pts[0]]).T
        x,y=lip(a/620,b/66)
        tube(mat,vec(x,y,bow(x)+z),r,10,up=[0,0,1])
    u,v=np.meshgrid(span(-1,1,47),span(-1,1,13))
    x,y=lip(u,v)
    patch('grilleSilver',vec(x,y,bow(x)+2),[0,0,-1])
    # Secondary aperture for the oil cooler, below a body-coloured
    # return. It rolls away under the opening at either end.
    def lower(u,v):
        x=u*(516+22*v)
        return vec(x,303+17*v+2*u*u,bow(x)+13-6*v)
    patch('grille',lower(u,v),[0,0,-1])
    x=span(-1,1,47)
    for y in [-1,1]:tube('rubber',lower(x,y),1.6,6)
    for i in range(3):tube('black',lower(x,i*.471-.518)-[0,0,.69],1.23,5)
    bumper()
    # Polished divider and twin ridged lenses in a rolled black bezel.
    for s in (-1,1):
        # Parking light and indicator in a shared slim casing. Centre
        # both chambers in the opening, clear of the lower edge.
        z=bow(536)
        box('chrome',[s*536,417,z-7],[164,49,21],6)
        box('amber',[s*570,417,z-18],[88,42,11],5)
        box('prism',[s*490,417,z-18],[61,42,11],5)
        for x in [461,611]:
            roll('rim',[s*x,418,z-24],[0,0,-1],[(3.,0),(2.6,1),(0,2)],10)
        start={key:len(group) for key,group in pool.items()}
        def edge(x,z=0):return 2413-28*(x/800)**2+z
        for w,h,r,t,m in [(346,129,22,1,'rubber'),(337,121,20,5,'rim'),(328,112,16,9,'rubber')]:
            x,y=rounded(w,h,r).T
            tube(m,vec(s*(x+530),578+y,edge(x+530,t)),5.1,9,up=[0,0,1])
        box('black',[s*530,578,2397],[330,110,29],13)
        # The flat amber and crimson panes start outside the raised
        # centre reflector. Never interpolate a recessed corner's baked
        # occlusion over the entire lens. Match the optical ribs in JS.
        box('prism',[s*421,578,edge(421,14)],[87,99,25],6)
        box('reflector',[s*489,578,edge(489,23)],[45,82,23],5.4,n=3)
        for x in [464,514]:
            box('rim',[s*x,578,edge(x,23)],[3,94,3],1)
        a,b=rounded(49,85,6).T
        tube('rim',vec(s*(a+489),b+578,edge(a+489,30)),1.57,7,up=[0,0,1])
        # Follow the bow of the lid with both chambers. Their moulded
        # lips meet along a shallow red seam instead of a black mullion.
        for y,h,m in [(603,50,'ruby'),(553,50,'amber')]:
            angle=s*.0524
            base=np.array([[cos(angle),0,-sin(angle)],[0,1,0],[sin(angle),0,cos(angle)]])
            box(m,[s*604,y,edge(604,14)],[183,h,25],4.1,basis=base,n=3)
        tube('ruby',vec(s*span(515,693,25),578,edge(span(515,693,25),24.62)),1.91,7)
        # Four small slotted screws seat directly in the pressed glass.
        for x in [420,665]:
            for y in [535,621]:
                z=edge(x,26.3)
                roll('rim',[s*x,y,z],[0,0,1],[(3.8,-.9),(3.2,1.3),(1.4,1.65),(0,1.7)],12)
                tube('black',np.array([[s*x-2,y-1,z+1.68],[s*x+2,y+1,z+1.68]]),.41,5)
        # The assembly leans outboard at the top, following the end
        # pressing. Shear the rolled lips, fasteners and chambers as
        # one assembly. Apply the inverse transpose to their normals.
        for key,group in pool.items():
            for p,n,_,__ in group[start.get(key,0):]:
                p[:,0]+=s*.083*(p[:,1]-578.)
                n[:,1]-=s*.083*n[:,0]
                n[:]=unit(n)
    for s in [-1,1]:
        box('rim',[s*169,665,2412],[20,30,22],7)
        box('prism',[s*166,654,2422],[13,12,6],1.8)
    # The slash-cut ends have concentric turned lips. Only the last
    # section of pipe is polished. The silencer hangs below the skirt.
    for x in [-569,-507]:
        bend=curve((x+138,222,2035),(x+104,223,2095),
                   (x+16,226,2142),(x,228,2182),(x,230,2202),n=21)
        tube('disc',bend,25.6,25,up=[0,1,0])
        for material,profile in [
            ('chrome',[(26,82),(28,86),(28,213),(28,343),(27.5,345),(25.9,345),(25.6,344)]),
            ('black',[(25.6,344),(25,307),(24,267),(0,256)])]:
            radius,z=np.array(profile).T
            angle=span(0,2*pi,37)[:,None]
            y=radius*sin(angle)
            slope=.51*y+.439*radius*cos(angle)
            tip=vec(x+radius*cos(angle),221+.083*z+y,2100+z+slope*sm(271,344,z))
            patch(material,tip.swapaxes(0,1))
    # Oval, drawn steel silencer with narrow folded seams at both ends.
    # The outlet elbows emerge through the end cap and kick outboard.
    r,z=np.array([(0,-119),(87,-119),(95,-115),(99,-108),(99,107),
                  (96,113),(90,117),(73,119),(47,120),(0,120)]).T[:,:,None]
    a=span(0,2*pi,45)
    patch('disc',vec(-400+r*cos(a),222+r*.616*sin(a),1943+z))
    for z in [1832,2054]:
        tube('steel',vec(-400+98.2*cos(a),222+60.8*sin(a),z),2.66,7,up=[0,0,1])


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
                for j in range(36):
                    a=(j+row*.57)*2*pi/36
                    slope=(1 if j%2 else -1)*[.77,1.06][row]
                    p=c+axis*height+vec(0,52*cos(a+slope),52*sin(a+slope))
                    t=c+axis*[-23,39][row]+vec(0,178*cos(a),178*sin(a))
                    tube('chrome',np.stack([p,t]),2.28,6,group=group)
                    tube('chrome',np.stack([lerp(p,t,.907),t]),4.53,6,group=group)
            spin('chrome',[(49,76),(52,78),(53,83),(52,91),(48,97),(41,101),(33,101),
                (31,103),(31,108),(28,112),(24,113),(20,112),(0,113)],48)
            spin('rim',[(46,93),(48,95),(46,98),(38,102),(33,102),(32,99)],48)
            spin('black',[(22,111),(22.6,112),(22,112.8),(21.3,112.4)],36)
            spin('chrome',[(20.4,111),(21.4,113),(19,114),(14,115),(0,115.2)],36)
            # Three swept ears on the knock-off hub, rolled at the tips.
            for i in range(3):
                a=i*(2*pi/3)+.143
                radius,offset,w,h,q=np.array([[33,0,25,6,89],[45,0,23,8,90],
                    [57,3,17,7,91],[72,8,13.7,6.8,91],[86,15,10.4,6.6,91],
                    [91,17,9,5.7,91],[93,18,6.9,4.7,91],[94,18,0,0,91]]).T[:,:,None]
                k=span(0,2*pi,13)
                oval=lambda x:np.sign(x)*abs(x)**.671
                across=offset+w*oval(sin(k))
                out=q+h*oval(cos(k))+across*.105
                blade=c+vec(s*out,radius*cos(a)-across*sin(a),radius*sin(a)+across*cos(a))
                patch('chrome',blade,s>0,group=group)
            # A recessed valve pokes through one of the spoke windows.
            stem=c+vec(s*51,52,-167)
            roll('black',stem,axis,[(5,-3),(6,1),(5,20),(4,21),(0,21)],10,group)
            box('disc',c+vec(-s*56,37,128),[57,131,59],21,'upright'+corner)

def screen(u,v):
    low=831-19*u**4
    high=1149-11*u*u-20*u**8
    return vec(u*lerp(770,614,v),lerp(low,high,v)+6*v*(1.-v),
               lerp(-465+175*u*u+157*u**6,142+40*u*u+22*u**6,v)-15*v*(1-v))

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
        q=vec(s*lerp(759,716,span(n=32)),814,span(-133,218,32))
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
    # Terminate the stalk in the cup, behind the silvering. The outer
    # rim of the slightly convex glass sits just under a rubber gasket.
    tube('chrome',curve([-847,787,-197],[-880,804,-211],base-19*axis,n=12),9.6,10)
    roll('chrome',base,axis,[(0,-41),(15,-40.2),(29,-36),(43,-27),(49,-17),(52,-2),
                            (52,6),(51,8.7),(50,9.8),(49,9.9),(48.2,9.4),(48,6)],54)
    roll('rubber',base,axis,[(49.7,4.4),(49,8.1),(47.8,8.3),(46,7.1),(46,5.4)],54)
    roll('mirror',base,axis,[(47.8,6.77),(44,6.95),(36,7.29),(25,7.61),
                            (14,7.85),(8,7.94),(0,7.99)],54,'mirrorGlass')
    # The stem terminates in the ball socket on the *back* of the
    # glass. This clears both the working tilted mirror and its shell.
    tube('rim',curve([0,1140,140],[0,1116,105],[0,1095,71],
                     [0,1075,53],[0,1066,62],n=19),4.31,10)
    bead('black',[0,1066,63],None,[7.8,7.8,7.8],n=14)
    roll('rim',[0,1066,69],[0,0,1],[(6,-4),(9,-2),(9,1),(12,6),(13,9)],18)
    # Both the exterior silver and the working cabin mirror share this
    # angle. A vertical plate here reflected sky to the entire chase view.
    mirror=spec['rearMirror']
    origin=np.array(mirror['mount'])*1000
    a,b=mirror['pitch'],mirror['yaw']
    B=np.array([[cos(b),0,-sin(b)],[sin(a)*sin(b),cos(a),sin(a)*cos(b)],
                [cos(a)*sin(b),-sin(a),cos(a)*cos(b)]])
    def outline(w,h,r,d):
        x,y=rounded(w,h,r).T
        x-=np.sign(x)*4*(y/h+.5)
        return origin+vec(x,y,d)@B
    box('leather',origin-12*B[2],[202,61,19],8,'mirrorGlass',basis=B,n=4)
    box('black',origin-3*B[2],[200,59,5],2,'mirrorGlass',basis=B)
    tube('chrome',outline(196,54,10,-.31),.77,7,'mirrorGlass')
    pane=outline(194,53,9,.04)
    patch('mirror',np.stack([pane,np.broadcast_to(origin+.04*B[2],pane.shape)]),B[2],group='mirrorGlass')
    box('black',origin+vec(2,-34,-9)@B,[32,12,16],4,'mirrorGlass',basis=B)
def cabin():
    # The centre of the steering shaft and the seat reference frames
    # translate together. Foam is built from a superellipse with rolled
    # edges and a separate piped seam. The upholstery is visible from above.
    box('black',[0,234,180],[1570,68,1790],32)
    box('leather',[0,525,982],[1490,579,160],46)
    box('hide',[0,797,862],[1490,71,177],34,n=4)
    for s in (-1,1):
        chairs(s)
        door(s,rounded)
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
