"""Builds the topic scenes of the new design (GPT's module art, 1 January 2027, with more motion and two new scenes).
Run: python3 scenes.py   Writes one .riv file per topic next to this file. Python's own library only."""
from pathlib import Path
from struct import pack
import math, os
os.chdir(Path(__file__).parent)
def u(n):
    return bytes([n]) if n<128 else bytes([128+n%128])+u(n//128)
def enc(k,v):
    if isinstance(v,str):return u(len(v.encode()))+v.encode()
    if k==37:return pack('<I',v)
    if k in (7,8,13,14,15,16,17,18,20,21,24,25,31,47,58,70,157):return pack('<f',v)
    return u(v)
def obj(t,*args):
    global count
    data.extend(u(t)+b''.join(u(k)+enc(k,v) for k,v in zip(args[::2],args[1::2]))+b'\0')
    count+=1
    return count
def group(name,x,y,p=0,alpha=1):
    n=obj(2,4,name,5,p,13,x,14,y,18,alpha)
    ids[name]=n
    return n
def paint(p,c):
    fill=obj(20,5,p)
    obj(18,5,fill,37,0xff000000+int(c,16))
def rect(p,x,y,w,h,c,r=0,a=0,o=1):
    n=obj(3,5,p,13,x,14,y,15,a,18,o)
    if r==-1:obj(4,5,n,20,w,21,h)
    else:obj(7,5,n,20,w,21,h,31,r)
    paint(n,c)
def dot(p,x,y,d,c):rect(p,x,y,d,d,c,-1)
def line(p,x,y,X,Y,w,c):
    rect(p,(x+X)/2,(y+Y)/2,math.hypot(X-x,Y-y)+w,w,c,w/2,math.atan2(Y-y,X-x))
def poly(p,c,*points):
    n=obj(3,5,p)
    path=obj(16,5,n,32,1)
    for x,y in points:obj(5,5,path,24,x,25,y)
    paint(n,c)
def track(name,k,frames):
    if name not in ids:return
    obj(25,51,ids[name]);obj(26,53,k)
    for t,v in frames:obj(30,67,t,68,1,70,v)
white='fbfcff'; ink='111835';red='ff6578';gold='ffce60';mint='61f4c9'

LEN=360  # 6 seconds, then it starts again without a jump
def smooth(name,k,points):
    """Key frames with a soft start and stop between the given points."""
    frames=[]
    for (t0,v0),(t1,v1) in zip(points,points[1:]):
        steps=max(1,int((t1-t0)//5)) if v0!=v1 else 1
        for s in range(steps):frames.append((round(t0+(t1-t0)*s/steps),v0+(v1-v0)*(1-math.cos(math.pi*s/steps))/2))
    track(name,k,frames+[points[-1]])
def wave(name,k,mid,size,turns=1,phase=0):
    track(name,k,[(t,mid+size*math.sin(t*2*math.pi*turns/LEN+phase)) for t in range(0,LEN+1,6)])
def show(name,a,b,fade=10,top=1,low=0):
    pts=[(0,low),(a,low),(a+fade,top),(b,top),(b+fade,low),(LEN,low)]
    track(name,18,[p for i,p in enumerate(pts) if i==0 or p[0]>pts[i-1][0]])
def hide(name,a,b,fade=10):show(name,a,b,fade,0,1)
def along(name,pts,a,b):
    """Moves on straight lines through pts from frame a to b, and is only seen meanwhile."""
    L=[0]
    for p,q in zip(pts,pts[1:]):L.append(L[-1]+math.dist(p,q))
    for k in (0,1):track(name,13+k,[(0,pts[0][k])]*(a>0)+[(round(a+(b-a)*l/L[-1]),p[k]) for l,p in zip(L,pts)]+[(LEN,pts[-1][k])])
    show(name,a-4 if a>4 else 1,b-4,6)
def star(p,x,y,r,c,inner=.5):
    poly(p,c,*[(x+math.sin(k*math.pi/5)*r*(inner if k%2 else 1),y-math.cos(k*math.pi/5)*r*(inner if k%2 else 1)) for k in range(10)])
def card(p,x,y,w,h,c):
    rect(p,x,y+5,w,h,ink,10);rect(p,x,y,w,h,white,10);rect(p,x,y-h/2+10,w-6,15,c,7)
    for i in range(3):dot(p,x-w/2+12+9*i,y-h/2+10,5,white)
def db(p,x,y,w,c,lamp=None):
    for i in (2,1,0):
        v=y+i*w*.29
        rect(p,x,v,w,w*.28,c);rect(p,x,v+w*.14,w,w*.28,c,-1)
        rect(p,x,v-w*.14,w,w*.28,white,-1);rect(p,x,v-w*.14,w*.87,w*.2,'b5a2ff',-1)
        dot(p,x-w*.21,v+w*.13,5,white)
        q=group(f'{lamp}{i}',x-w*.32,v+w*.09,p) if lamp else p
        dot(q,0 if lamp else x-w*.32,0 if lamp else v+w*.09,7,mint)
drawRect,drawPoly=rect,poly
def rect(*a): pending.append((drawRect,a))
def poly(*a): pending.append((drawPoly,a))
def start(title):
    global data,count,ids,pending
    data=bytearray(b'RIVE'+bytes([7,0,0,0]));count=0;obj(23);count=-1;ids={};pending=[]
    obj(1,4,title,7,460,8,300)
def finish(file,anims):
    for f,a in reversed(pending):f(*a)
    for name,f in anims:
        obj(31,55,name,56,60,57,LEN,58,1,59,1);f()
    Path(file+'.riv').write_bytes(data)

# ---------- DBMS: an island under a sky
def island(i,c):
    s=group('sun',322,105);dot(s,0,0,150,['ffe8a0','fff5b1','fff6ca','f8eaff','ffde92'][i])
    for n,(x,y) in enumerate([(85,95),(375,146),(245,39)]):
        g=group(f'cloud{n}',x,y)
        for a,b,d in [(-18,2,23),(0,-6,36),(20,1,25)]:dot(g,a,b,d,white)
        rect(g,0,6,56,15,white,7)
    for n,(x,y) in enumerate([(155,47),(390,70),(75,155),(328,34),(110,245),(350,256)]):
        g=group(f'spark{n}',x,y);poly(g,white,(0,-10),(3,-2),(9,0),(3,2),(0,10),(-3,2),(-9,0),(-3,-2))
    g=group('island',230,205)
    poly(g,c,(-159,0),(-109,49),(-57,38),(-24,83),(30,52),(76,63),(159,0))
    poly(g,'494191',(-110,9),(-24,83),(-63,12),(15,10),(30,52),(76,63),(113,11))
    rect(g,0,9,320,75,'177d89',-1);rect(g,0,0,320,75,'51d7ae',-1);rect(g,0,-6,294,62,'92edbf',-1)
    for n,(x,h) in enumerate([(-131,51),(-103,84),(116,80),(141,41)]):
        t=group(f'tree{n}',x,6,g);rect(t,0,-19,5,39,ink)
        for j in (0,15):
            poly(t,'155c77',(-19,-18-j),(0,-6-h-j),(19,-18-j));poly(t,'12aa92',(-19,-18-j),(0,-6-h-j),(0,-25-j))
    rect(g,0,3,180,33,'35b496',-1)
    return group('float',0,0,g)
def sky():
    for n,d in enumerate((16,-13,20)):wave(f'cloud{n}',13,[85,375,245][n],d,1,n)
    for n in range(6):wave(f'spark{n}',18,.6,.4,2,n*1.9)
    for n in range(4):wave(f'tree{n}',15,0,.05,2,n*.9)
    for k in (16,17):wave('sun',k,1,.05)
    wave('island',14,208,4);wave('float',14,-4,4,1,2)

def dbms0():
    c='6643d6';start('Databases');a=island(0,c)
    for n,x in enumerate((-85,85)):
        line(a,x,-57,x*.5,-57,6,ink);q=group(f'user{n}',x,-57,a);dot(q,0,0,36,white);dot(q,0,0,26,gold);dot(q,0,-4,9,ink);rect(q,0,6,14,8,ink,4)
    db(a,0,-106,104,c,'lamp')
    for n in range(4):
        q=group(f'pack{n}',0,0,a);rect(q,0,0,19,13,white,3);rect(q,0,0,13,3,[gold,'f28e38'][n%2],1)
    def go():
        sky()
        for n in range(4):
            s=-1 if n%2==0 else 1;t=10+n*80;along(f'pack{n}',[(s*85,-82),(s*85,-142),(0,-142),(0,-122)],t,t+70)
            smooth(f'user{n%2}',17,[(0,1),(LEN,1)]) if n>1 else None
        for i in range(3):track(f'lamp{i}',18,[(t,.25 if (t//40)%3!=i else 1) for t in range(0,LEN+1,40)])
    finish('dbms1',[('Drift',go)])

def dbms1():
    c='157b8a';start('Relational model');a=island(1,c)
    for x in (-58,58):
        card(a,x,-73,91,108,c)
        for y in (-90,-65,-40):rect(a,x,y,73,16,'dcdff8',4);dot(a,x-24,y,8,c)
    for n,(l,r) in enumerate([(-90,-40),(-65,-90),(-40,-65)]):
        q=group(f'pair{n}',0,0,a)
        for x,y in ((-58,l),(58,r)):rect(q,x,y,73,16,['8fe0ce','ffd98a','c9b8ff'][n],4);dot(q,x-24,y,8,c)
        line(q,-20,l,20,r,5,'f28e38');dot(q,-21,l,12,gold);dot(q,21,r,12,gold)
    def go():
        sky()
        for n in range(3):show(f'pair{n}',8+n*116,8+n*116+92,12)
    finish('dbms2',[('Drift',go)])

def dbms2():
    c='6040da';start('SQL');a=island(2,c);card(a,0,-77,188,132,c)
    for j,h in enumerate((29,46,34,70,57)):
        q=group(f'bar{j}',-60+30*j,-26,a);rect(q,0,-h/2,20,h,[c,'14b28e','ffac39'][j%3],6)
    q=group('lens',52,-57,a);line(q,11,14,42,45,14,ink);dot(q,0,0,57,ink);dot(q,0,0,46,'b2f6ff');dot(q,-7,-8,13,white)
    def go():
        sky()
        for j in range(5):smooth(f'bar{j}',17,[(0,1),(20+j*14,1),(60+j*14,.35+.1*j),(130+j*14,1.12-.06*j),(190+j*10,1),(LEN,1)])
        smooth('lens',13,[(0,52),(80,-52),(170,-20),(260,52),(LEN,52)]);smooth('lens',14,[(0,-57),(80,-50),(170,-84),(260,-57),(LEN,-57)])
    finish('dbms3',[('Drift',go)])

def dbms3():
    # One wide table with repeated facts becomes two tables that are joined by a key.
    c='2356b7';start('Normalization');a=island(3,c)
    link=group('link',0,-70,a);line(link,-34,0,34,0,6,'f28e38');dot(link,-32,0,13,gold);dot(link,32,0,13,gold)
    for s,n in ((-1,'left'),(1,'right')):
        q=group(n,s*46,-74,a);rect(q,0,5,90,112,ink,9);rect(q,0,0,90,112,white,9);rect(q,0,-46,86,15,c,7)
        for r in range(4):
            for k in (-1,1):rect(q,k*20,-25+r*22,34,14,'dcdff8',4)
        if s>0:
            for r in (1,2):
                x=group(f'copy{r}',0,-25+r*22,q)
                for k in (-1,1):rect(x,k*20,0,34,14,'ff9aa5',4)
                line(x,-36,0,36,0,3,'c3324a')
    def go():
        sky();smooth('left',13,[(0,-46),(90,-46),(150,-74),(300,-74),(350,-46),(LEN,-46)]);smooth('right',13,[(0,46),(90,46),(150,74),(300,74),(350,46),(LEN,46)])
        show('link',150,290,14)
        for r in (1,2):show(f'copy{r}',20+r*10,118,12)
    finish('dbms4',[('Drift',go)])

def dbms4():
    c='b74063';start('Transactions');a=island(4,c)
    for s in (-1,1):db(a,s*77,-74,66,c,'lamp'+'LR'[s>0])
    line(a,-30,-40,30,-40,7,'d9b0bd')
    rect(a,0,-40,30,26,c,7);rect(a,0,-56,20,16,c,8);rect(a,0,-53,10,14,'ffde92',5);rect(a,0,-38,5,10,white,2)
    q=group('coin',-77,-120,a);dot(q,0,0,42,gold);dot(q,0,0,29,'ffac39');rect(q,0,0,6,18,white,3)
    q=group('ok',77,-132,a);dot(q,0,0,38,'12aa92');line(q,-8,1,-2,7,5,white);line(q,-2,7,9,-6,5,white)
    q=group('ok2',-77,-132,a);dot(q,0,0,38,'12aa92');line(q,-8,1,-2,7,5,white);line(q,-2,7,9,-6,5,white)
    def go():
        sky();a0,b0=40,150;T=range(a0,b0+1,5);f=lambda t:(1-math.cos(math.pi*(t-a0)/(b0-a0)))/2
        track('coin',13,[(0,-77)]+[(t,-77+154*f(t)) for t in T]+[(LEN,77)]);track('coin',14,[(0,-112)]+[(t,-112-62*math.sin(math.pi*f(t))) for t in T]+[(LEN,-112)])
        show('coin',8,146,10);track('coin',15,[(0,0),(a0,0),(b0,math.pi*2),(LEN,math.pi*2)])
        for n in ('ok','ok2'):
            show(n,168,310,10)
            for k in (16,17):smooth(n,k,[(0,.3),(166,.3),(186,1.15),(200,1),(LEN,1)])
        for s in 'LR':
            for i in range(3):wave(f'lamp{s}{i}',18,.6,.4,3,i*2+(s=='R'))
    finish('dbms5',[('Drift',go)])

# ---------- AI: a round stage at night
dark='192950';blue='26d6ec';peach='ff9052'
def stage(c):
    dot(0,230,141,248,c);dot(0,230,141,226,dark)
    for j,(x,y,r) in enumerate([(94,68,10),(70,139,6),(143,22,5),(371,111,8),(332,34,12),(370,218,7),(110,241,9)]):star(group(f'spark{j}',x,y),0,0,r,gold if j%2==0 else white)
    rect(0,230,259,271,32,c,-1);rect(0,230,250,271,32,dark,-1);rect(0,230,249,242,23,blue,-1);rect(0,230,249,220,18,c,-1)
    return group('unit',230,140)
def night():
    for j in range(7):
        wave(f'spark{j}',18,.62,.38,2,j*2.1);wave(f'spark{j}',15,0,.3,1,j)

def ai0():
    c='1554a0';start('Agents');g=stage(c)
    for n in (0,1,2):
        q=group(f'ring{n}',0,-86,g)
        for s in (-1,1):
            for k in range(3):
                t=(-.5+.5*k)*.9;u=t+.45;R=24
                if k<2:line(q,s*R*math.cos(t),R*math.sin(t),s*R*math.cos(u),R*math.sin(u),4,mint)
    line(g,0,-54,0,-85,7,white);q=group('tip',0,-86,g);dot(q,0,0,20,peach)
    rect(g,0,49,83,63,'a8c9fa',22);rect(g,0,42,81,58,white,22);rect(g,0,46,40,17,c,7);dot(g,-9,46,8,mint);dot(g,6,46,8,gold)
    for d in (-1,1):
        rect(g,77*d,-22,24,46,blue,10);q=group(f'arm{d}',46*d,30,g);rect(q,10*d,13,19,41,'b1dafa',10,-d*.35);dot(q,18*d,34,23,blue)
    rect(g,0,-22,148,95,'b3c3f2',30);rect(g,0,-28,148,91,white,30);rect(g,0,-28,126,70,ink,25)
    f=group('face',0,-32,g)
    for d in (-1,1):q=group(f'eye{d}',d*29,0,f);rect(q,0,0,15,25,mint,7);dot(q,-2,-6,6,white)
    line(f,-8,18,0,22,3,blue);line(f,0,22,8,18,3,blue)
    def go():
        night();wave('unit',14,138,6);smooth('face',13,[(0,0),(40,0),(70,-13),(140,-13),(180,13),(250,13),(280,0),(LEN,0)])
        for d in (-1,1):track(f'eye{d}',17,[(0,1),(100,1),(106,.1),(113,1),(228,1),(234,.1),(241,1),(LEN,1)])
        smooth('arm-1',15,[(0,0),(LEN,0)]);smooth('arm1',15,[(0,0),(150,0),(180,-2.1),(200,-1.7),(220,-2.1),(240,-1.7),(260,-2.1),(300,0),(LEN,0)])
        for n in range(3):
            t=n*40+10
            for k in (16,17):track(f'ring{n}',k,[(0,.7),(t,.7),(t+70,1.9),(LEN,1.9)])
            show(f'ring{n}',t,t+40,24)
        for k in (16,17):wave('tip',k,1,.15,4)
    finish('ai1',[('Drift',go)])

def ai1():
    c='007078';start('Tree search');g=stage(c);pts=[(0,-79),(-60,-9),(60,-9),(-94,58),(-30,58),(30,58),(94,58)]
    for j in range(1,7):
        line(g,*pts[(j-1)//2],*pts[j],7,'4f7c94');q=group(f'edge{j}',0,0,g,0);line(q,*pts[(j-1)//2],*pts[j],8,gold)
    for j,(x,y) in enumerate(pts):
        dot(g,x,y,43,white);dot(g,x,y,35,c);q=group(f'visit{j}',x,y,g,0);dot(q,0,0,50,peach);dot(q,0,0,39,gold);star(q,0,0,13,dark)
    def go(seq):
        def f():
            night()
            for k,j in enumerate(seq):
                t=8+k*42;track(f'visit{j}',18,[(0,0),(t,0),(t+6,1),(330,1),(352,0),(LEN,0)])
                for s in (16,17):smooth(f'visit{j}',s,[(0,.5),(t,.5),(t+14,1.25),(t+26,1),(LEN,1)])
                if j:track(f'edge{j}',18,[(0,0),(t-14,0),(t,1),(330,1),(352,0),(LEN,0)])
        return f
    finish('ai2',[('Drift',go(range(7))),('Depth',go([0,1,3,4,2,5,6]))])

def ai2():
    c='5739b2';start('Informed search');g=stage(c);pts=[(-110,32),(-53,-50),(27,-70),(104,-9),(55,62),(-25,59)]
    for j in range(6):line(g,*pts[j],*pts[(j+1)%6],7,'6d70a8')
    line(g,*pts[1],*pts[5],6,'6d70a8')
    for j in range(3):q=group(f'way{j}',0,0,g,0);line(q,*pts[j],*pts[j+1],8,blue)
    for x,y in pts:dot(g,x,y,25,white);dot(g,x,y,15,c)
    q=group('halo',104,-9,g);dot(q,0,0,56,'6b52c9');q=group('goal',104,-9,g);star(q,0,0,24,gold)
    for n,p in enumerate((1,5)):
        q=group(f'look{n}',*pts[p],g,0);line(q,0,0,(104-pts[p][0])*.45,(-9-pts[p][1])*.45,4,mint)
    q=group('runner',*pts[0],g);dot(q,0,0,31,peach);dot(q,0,0,18,gold)
    def go():
        night();T=[20,60,110,150,200,250]
        for k in (0,1):smooth('runner',13+k,[(0,pts[0][k]),(60,pts[0][k]),(110,pts[1][k]),(150,pts[1][k]),(200,pts[2][k]),(250,pts[3][k]),(LEN,pts[3][k])])
        track('runner',18,[(0,0),(10,1),(300,1),(330,0),(LEN,0)]);show('look0',16,54,8);show('look1',16,54,8,.45)
        for j,t in enumerate((62,152,202)):track(f'way{j}',18,[(0,0),(t,0),(t+40,1),(320,1),(345,0),(LEN,0)])
        for k in (16,17):smooth('goal',k,[(0,1),(245,1),(262,1.45),(285,1),(LEN,1)]);wave('halo',k,1,.2,3)
        smooth('goal',15,[(0,0),(245,0),(300,math.pi*2/5),(LEN,math.pi*2/5)])
    finish('ai3',[('Drift',go)])

def ai3():
    c='a34367';start('Logic');g=stage(c)
    for d in (-1,1):line(g,-97,44*d,-19,44*d,7,'5f7f95');line(g,-20,44*d,-20,0,7,'5f7f95');dot(g,-94,44*d,39,white);q=group(f'in{d}',-94,44*d,g);dot(q,0,0,27,mint)
    for d in (-1,1):q=group(f'sig{d}',0,0,g);dot(q,0,0,15,mint)
    line(g,0,0,85,0,8,'7d7757');q=group('out',0,0,g,0);line(q,30,0,70,0,8,gold)
    rect(g,-9,0,79,82,white,19);rect(g,-9,0,65,68,c,15);line(g,-25,8,-9,-14,7,mint);line(g,-9,-14,7,8,7,mint)
    dot(g,86,0,57,'6a6550');q=group('light',86,0,g)
    dot(q,0,0,57,gold);dot(q,-7,-7,17,white)
    for k in range(8):
        t=k*math.pi/4
        if k!=4:line(q,36*math.cos(t),36*math.sin(t),45*math.cos(t),45*math.sin(t),5,gold)
    def go():
        # first only one input is true: the lamp stays dark. Then both are true: it lights.
        night();track('in-1',18,[(0,0),(15,0),(22,1),(325,1),(340,0),(LEN,0)]);track('in1',18,[(0,0),(140,0),(147,1),(325,1),(340,0),(LEN,0)])
        for d,t in ((-1,25),(1,150)):along(f'sig{d}',[(-94,44*d),(-20,44*d),(-20,20*d)],t,t+60)
        for n in ('out','light'):track(n,18,[(0,0),(215,0),(228,1),(320,1),(338,0),(LEN,0)])
        for k in (16,17):smooth('light',k,[(0,.9),(215,.9),(236,1.15),(252,1),(285,1.06),(LEN,1)])
    finish('ai4',[('Drift',go)])

def ai4():
    # A die rolls. With every roll the belief bars move.
    c='8a4b00';start('Uncertainty');g=stage(c);q=group('die',-46,20,g);rect(q,0,0,80,80,'c9d2f5',18);rect(q,0,-3,76,74,white,16)
    for n,d in enumerate([[(0,0)],[(-18,-18),(0,0),(18,18)],[(-18,-20),(18,-20),(-18,0),(18,0),(-18,20),(18,20)]]):
        f=group(f'dots{n}',0,-3,q)
        for x,y in d:dot(f,x,y,15,c)
    rect(g,58,52,84,6,white,3)
    for n in range(3):
        rect(g,32+n*26,4,18,90,'2b3e70',6);b=group(f'bar{n}',32+n*26,48,g);rect(b,0,-44,18,88,[mint,gold,peach][n],6)
    def go():
        night();H=[(.3,.5,.9),(.9,.35,.45),(.25,.95,.4)]
        smooth('die',15,sum([[(t,k*math.pi/2),(t+20,k*math.pi/2),(t+70,(k+1)*math.pi/2)] for k,t in enumerate((0,120,240))],[])+[(LEN,3*math.pi/2)])
        track('die',14,[(t,20-58*math.sin(math.pi*min(1,max(0,(t%120-20)/50)))) for t in range(0,LEN+1,5)])
        for n in range(3):
            a=120*n;on=[(t,1 if ((t-45)//120)%3==n else 0) for t in range(0,LEN+1)];keep=[on[0]]+[y for x,y,z in zip(on,on[1:],on[2:]) if y[1]!=x[1] or y[1]!=z[1]]+[on[-1]]
            track(f'dots{n}',18,keep)
            smooth(f'bar{n}',17,[(0,H[n][2]),(60,H[n][2]),(105,H[n][0]),(180,H[n][0]),(225,H[n][1]),(300,H[n][1]),(345,H[n][2]),(LEN,H[n][2])])
    finish('ai5',[('Drift',go)])

def ai5():
    c='1d5091';start('Machine learning');g=stage(c);L=[[(-95,y) for y in (-60,0,60)],[(0,y) for y in (-84,-28,28,84)],[(95,y) for y in (-36,36)]];sig=[]
    for a,(l,r) in enumerate(zip(L,L[1:])):
        for i,p in enumerate(l):
            for j,q in enumerate(r):line(g,*p,*q,3,'43699a');sig.append((a,i,j,p,q))
    for a,i,j,p,q in sig:
        if (i+j)%2==0:n=group(f's{a}{i}{j}',*p,g);dot(n,0,0,9,[blue,mint][a])
    for j,M in enumerate(L):
        for k,(x,y) in enumerate(M):dot(g,x,y,36,white);dot(g,x,y,29,c);dot(group(f'n{j}{k}',x,y,g),0,0,26,[blue,mint,gold][j])
    def go():
        night()
        for a,i,j,p,q in sig:
            if (i+j)%2==0:along(f's{a}{i}{j}',[p,q],45+a*100+i*6,105+a*100+i*6)
        for j,M in enumerate(L):
            for k in range(len(M)):
                t=10+j*100+k*6;v=.35 if j==2 and k==0 else 1;track(f'n{j}{k}',18,[(0,.12),(t,.12),(t+20,v),(t+70+(30 if j==2 else 0),v),(min(LEN-1,t+100+(25 if j==2 else 0)),.12),(LEN,.12)])
                for s in (16,17):smooth(f'n{j}{k}',s,[(0,.8),(t,.8),(t+20,1.12),(t+45,1),(LEN,1)])
    finish('ai6',[('Drift',go)])

for scene in (dbms0,dbms1,dbms2,dbms3,dbms4,ai0,ai1,ai2,ai3,ai4,ai5):scene()
