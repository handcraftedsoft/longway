"""Hand tufted seats. The folded edge, beading and central flutes use
the same sewn boundary on the seat squab and backrest. Units in mm.
"""
from coach import box,roll,tube,patch,vec,pi,cos,sin,span,sm,np

def cushion(transform,normal,spine):
    # A U-shaped roll wraps three sides of each cushion. Radius in the
    # quarter-circles, height above the bottom and two side profiles.
    angle=span(-pi/2,0,9)
    def row(r,h):
        x=np.r_[np.full(4,-83-r),-83+r*sin(angle),-42,0]
        z=np.r_[434,384,282,185,126-r*cos(angle),126-r,126-r]
        # Advance the front corners very slightly under the knees.
        x=x*(1.-.038*sm(233,428,z))*(1-.043*sm(85,0,z))
        x,z=np.r_[x,-x[-2::-1]],np.r_[z,z[-2::-1]]
        side=sm(66,145,np.abs(x))
        rise=sm(358,432,h)*(9*side-6*sm(272,434,z))
        # The last three flutes in the hide pull at the curved binding.
        gathered=sm(413,448,h)*sm(128,156,r)*np.sin(x*.147+z*.182)
        return transform(x,h+rise+gathered,z)
    profile=[(52,382),(54,406),(59,421),(67,430),(89,439),
             (110,443),(127,442),(143,436),(151,426),(155,409),
             (156,384),(151,348),(136,314),(107,307),(56,307)]
    # The profile returns under the cushion. Its total projected area
    # is negative, so orient at the upper crown before turning the lip.
    patch('tan',np.stack([row(r,h) for r,h in profile]),spine)
    # The bead sits proud of both joined skins. A recessed cord along
    # the inside of the U had disappeared beneath the turned-up flutes.
    tube('welt',row(154,420),2.88,8)
    tube('welt',row(60,425),2.05,9)
    # Pressed pleats. Space the ribs on the curve rather than projecting
    # stripes through the leather. They tuck below the front of the roll.
    a=np.arange(51)/10
    x,z=np.meshgrid(58*(a-2.5),np.r_[43,63,77,98,139,197,263,327,384,423,450])
    line=np.abs((x/58)%1-.5)*2
    rise=(1.-.62*line**2-.38*line**6)*11.45
    dish=sm(108,291,z)*sm(445,345,z)
    y=418.6+rise-(8 if spine else 13)*dish
    y+=4.2*(x/147)**2-19*sm(78,43,z)-4*sm(400,448,z)
    y+=1.02*cos(x*.0173+z*.0634)+.61*cos(z*.0512)
    patch('tan',transform(x,y,z),normal)

def chairs(side):
    s=side
    c=vec(s*370,581,526)
    angle=.234
    B=np.array([[1,0,0],[0,cos(angle),sin(angle)],[0,-sin(angle),cos(angle)]])
    def upright(x,y,z):
        return c+vec(x,210-z,-.846*(y-387))@B
    def flat(x,y,z):
        return vec(s*370+x,y,z)
    # Underseat runners. The rolled leather returns to a recessed plinth.
    box('hide',[s*370,312,204],[445,54,418],25)
    box('tan',[s*370,335,211],[398,84,404],42)
    cushion(flat,[0,1,0],False)
    box('tan',c+vec(0,-4,51)@B,[475,481,98],50,basis=B,n=3)
    cushion(upright,[0,.221,-.975],True)
    # A pair of plated stays and a flattened oval bolster. The seam
    # follows the entire perimeter on the side facing the rear deck.
    for j in (-1,1):
        tube('rim',c+vec(j*81,span(211,308,2),20)@B,6.8,8)
        base=c+vec(j*223,-160,24)@B
        roll('chrome',base,[j,0,0],[(9,-10),(24,19),(24,26),(19,28),(0,28)],22)
        roll('leather',base,[j,0,0],[(13,26),(14,28),(13,32),(0,32)],20)
    box('tan',c+vec(0,305,18)@B,[271,124,108],50,basis=B,n=4)
    a=span(0,2*pi,49)
    edge=lambda x:np.sign(x)*np.abs(x)**.546
    tube('welt',c+vec(134*edge(cos(a)),305+61*edge(sin(a)),28)@B,2.3,6)

def door(s,rounded):
    # The trim panel sits proud of a recessed pleated insert. Tufts pull
    # inward toward their stitches, leaving a shadow under the rolled edge.
    box('leather',[s*780,522,286],[100,549,1152],43,n=3)
    box('tan',[s*740,555,280],[43,460,1059],20)
    def outline(x,w,h,r):
        z,y=rounded(w,h,r,6).T
        return vec(s*x,539+y,269+z)
    lip=[(715,553,173,12),(709,564,187,14),(701,571,197,16),
         (696,583,209,19),(694,604,224,19),(694,936,338,28),
         (697,956,349,28),(708,978,356,28),(725,988,359,28)]
    patch('tan',np.stack([outline(*k) for k in lip]),[-s,0,0])
    tube('welt',outline(705,571,194,16),1.75,6)
    z,y=np.meshgrid(span(-8,546,73),np.r_[442,453,476,549,613,629,636])
    dart=(1-np.abs(cos(pi*(z+8)*12/554))**4)
    x=714-5.8*dart*sm(441,462,y)*sm(636,614,y)+.97*sin(y*.047+z*.021)
    patch('tan',vec(x*s,y,z),[-s,0,0])
    # Top bolster, kick strip and door-lock pin.
    box('tan',[s*722,744,267],[69,102,1051],32,n=3)
    box('tan',[s*724,342,274],[58,87,1047],26)
    tube('welt',vec(s*700,697,[-183,714]),1.57,6)
    tube('welt',vec(s*702,378,[-202,729]),1.61,6)
    tube('leather',vec(s*736,795,[-167,839]),11.9,9)
    roll('black',[s*713,787,697],[0,1,0],[(5,-3),(7,7),(3,9),(3,33),(5,34),(5,39),(0,40)],12)
    # Lifted centre armrest curves around the fingers at its front end.
    u=span(0,1,21)
    z=44+420*u
    x=741-90*sm(0,.27,u)*sm(1,.72,u)
    y=507+21*sm(.12,.86,u)
    ring=span(0,2*pi,14)[:,None]
    reach=33*sm(0,.16,u)*sm(1,.83,u)
    patch('tan',vec(s*(x+(22+reach)*sin(ring)),y+22*cos(ring),z),s<0)
    tube('welt',vec(s*(x-21-reach),y-4,z),1.82,6)
    # Plated escutcheons with a separate spindle, lever and grip.
    for height,longitudinal,sign in [(690,-74,1),(406,209,-1)]:
        pivot=vec(s*698,height,longitudinal)
        axis=[-s,0,0]
        roll('black',pivot,axis,[(0,-4),(32,-4),(30,11),(0,11)],28)
        roll('chrome',pivot,axis,[(28,8),(29,12),(26,15),(18,19),(13,20),(0,20)],30)
        roll('leather',pivot,axis,[(11,19),(13,20),(12,24),(0,24)],24)
        roll('chrome',pivot,axis,[(8,21),(10,23),(9,41),(6,43),(0,43)],24)
        path=pivot+vec(-s*span(34,47,7),span(0,-4,7),sign*span(0,75,7))
        tube('chrome',path,6.7,8)
        grip=path[-1]
        if sign<0:
            roll('black',grip,axis,[(10,-4),(13,1),(12,25),(10,27),(0,27)],19)
            roll('chrome',grip,axis,[(7,26),(7,28),(0,28)],16)
        else:
            roll('chrome',path[2],[0,0,1],[(6,-7),(9,0),(10,42),(8,50),(0,53)],18)
