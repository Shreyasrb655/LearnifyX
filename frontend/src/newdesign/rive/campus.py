"""Build the LearnifyX floating campus. GPT's campus with more life: birds, swaying trees, lit windows,
a shooting star, a rocking balloon, leaves and glowing steps. Run: python3 campus.py"""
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
data=bytearray(b'RIVE'+bytes([7,0,0,0]));count=0;obj(23)
count=-1;ids={}
obj(1,4,'Academy',7,800,8,650)
def anim(name,d=60,loop=0):obj(31,55,name,56,60,57,d,58,1,59,loop)
def point(i):return 95+i%8*90,77+i//8*90
def star(p,x,y,r,c):
    poly(p,c,*[(x+(r if i%2==0 else r*.53)*math.sin(i*math.pi/5),y-(r if i%2==0 else r*.53)*math.cos(i*math.pi/5)) for i in range(10)])
# Drawing order is front to back.
import random
random.seed(23)
def cloud(x,y,s,name):
 p=group(name,x,y)
 for a,b,d in [(-41,0,32),(38,0,32),(15,-13,48),(-14,-9,44)]:
  dot(p,a*s,b*s,d*s,'d4eaff')
 rect(p,0,4*s,90*s,24*s,'d4eaff',12*s)
TREES=[]
def tree(p,x,y,h):
 p=group(f'tree{len(TREES)}',x,y,p);TREES.append(h);x=y=0
 rect(p,x,y-h*.28,6,h*.58,'402e72',3)
 for i in range(3):
  Y=y-h*.19-i*h*.21
  w=h*(.29-.05*i)
  poly(p,'166671' if i==0 else '188788' if i==1 else '28c89c',(x-w,Y),(x,Y-h*.43),(x+w,Y))
WINS=[]
def house(p,x,y,w,h,a,b,roof):
 for j in range(int(w//32)):
  for i in range(int(h//40)):
   X=x+(j-(int(w//32)-1)/2)*29;Y=y-23-i*36
   g=group(f'win{len(WINS)}',X,Y,p);WINS.append(1);rect(g,0,0,10,16,'ffe190' if (i+j)%3 else 'a9effd',4)
   rect(p,X,Y,10,16,'8a78c9',4)
   rect(p,X,Y,16,23,'534785',7)
 rect(p,x,y-h/2,w,h,a,3)
 rect(p,x+w*.61,y-h/2,w*.24,h,b)
 poly(p,roof,(x-w*.57,y-h),(x-w*.27,y-h-w*.28),(x+w*.5,y-h-w*.28),(x+w*.8,y-h))
 rect(p,x,y-h-2,w*1.1,7,'fff1c8',3)
for n in range(4):
 b=group(f'bird{n}',-60,0)
 for sd in (-1,1):
  w=group(f'wing{n}{sd}',0,0,b);poly(w,'fffdf4',(0,-3),(sd*11,-9),(sd*22,-3),(sd*11,-4),(0,3))
 dot(b,0,0,7,'fffdf4')
for n in range(6):
 q=group(f'leaf{n}',0,0);rect(q,0,0,10,6,['ffb36b','ff8d7a','ffe08a'][n%3],3)
cloud(593,535,1.2,'near')
cloud(120,425,.88,'west')
p=group('isle',0,0)
for x,y,h in [(220,390,94),(260,399,65),(577,382,85),(625,374,117),(168,373,64),(523,407,45),(306,384,42)]:tree(p,x,y,h)
for x,y in [(270,418),(517,421),(560,400),(300,434),(450,452),(188,385)]:
 for i in range(4):dot(p,x+random.randrange(-15,16),y+random.randrange(-7,7),6,random.choice(['fff6bc','ff9b76','fe71ae']))
# Steps and academy entrance
for i in range(7):rect(p,400,378+9*i,86+i*9,10,'ffe8bb' if i%2 else 'e99771',2)
glow=group('glow',400,366,p);rect(glow,0,0,34,38,'ffd98a',15)
rect(p,400,356,44,57,'342e6b',17)
rect(p,400,351,58,70,'ffeab8',22)
for i in [-1,1]:
 rect(p,400+i*48,343,12,72,'fff3da',3)
 rect(p,400+i*48,377,20,8,'ffdaa2',2)
rect(p,400,308,132,10,'ffdfb6',3)
poly(p,'ffac69',(330,306),(400,259),(470,306))
rect(p,400,344,120,80,'eb705a')
# clock
dot(p,400,219,5,'382455')
hand=group('Minute',400,219,p)
line(hand,0,0,0,-15,3,'382455')
line(p,400,219,390,212,4,'382455')
for i in range(12):dot(p,400+17*math.sin(i*math.pi/6),219-17*math.cos(i*math.pi/6),2,'d98743')
dot(p,400,219,42,'fff6cb');dot(p,400,219,52,'694582')
line(p,400,122,400,70,5,'ffd984')
flag=group('Flag',401,72,p)
poly(flag,'ff735f',(0,0),(55,5),(41,16),(54,28),(0,23))
poly(p,'4a3c9e',(334,181),(400,99),(466,181))
poly(p,'9275fb',(334,181),(400,99),(413,181))
rect(p,400,179,134,10,'ffd69c',3)
rect(p,400,244,95,139,'ffbd77')
rect(p,445,244,23,134,'ee8466')
for x in [291,511]:
 house(p,x,365,85,103,'ffb179','e16a67','694bc7')
 house(p,x-16,311,56,101,'ffcd88','d66a72','604aba')
for x,y,h in [(205,337,120),(557,332,135),(477,312,153),(324,307,138),(591,352,94),(249,329,103)]:tree(p,x,y,h)
for j,(X,Y,W,H) in enumerate([(279,434,38,117),(513,435,28,78)]):

 for a in range(4):
  stream=group(f'Water{j}{a}',X+(a-1.6)*W*.19,Y+10,p)
  rect(stream,0,0,3,14,'d5fcff',1.5)
 poly(p,'58cef7',(X-W/2,Y),(X+W/2,Y),(X+W*.27,Y+H),(X-W*.29,Y+H))
 rect(p,X,Y-4,W+6,21,'58cef7',-1)
rect(p,400,374,508,162,'42ce9f',-1)
rect(p,400,387,508,166,'16828c',-1)
for i in range(19):
 x=177+i*25;H=random.randrange(52,118)+78-abs(x-400)*.41
 poly(p,random.choice(['51429b','403782','2e336e','7259b4']),(x-36,399),(x+36,399),(x+16,406+H*.73),(x-10,404+H))
rect(p,400,429,395,136,'383172',-1)
for x,y,d in [(186,498,17),(279,553,11),(488,572,20),(417,601,10),(562,522,12)]:
 rect(p,x,y,d,d,'7762d8',3,.41)
# balloon
q=group('balloon',652,169)
rect(q,0,63,26,20,'ffc068',6)
for i in [-1,1]:line(q,i*11,55,i*24,20,3,'ffdbb1')
rect(q,0,0,20,95,'ff8b62',-1);rect(q,0,0,55,93,'fff0b6',-1);rect(q,0,-5,85,87,'ff8069',-1)
cloud(614,274,1.45,'east')
cloud(222,171,.9,'north')
q=group('planet',121,231)
rect(q,0,0,122,10,'ffe8a7',5,-.31)
dot(q,0,0,72,'ffad5a')
dot(q,0,0,84,'ffdb86')
q=group('shoot',0,0)
poly(q,'ffffff',(0,-3),(-92,40),(0,3));star(q,0,0,10,'fff3b8')
for i in range(47):
 x=random.randrange(42,766);y=random.randrange(40,590)
 star(group('spark'+str(i),x,y),0,0,random.randrange(4,13),'f8d781' if i%3 else 'ffffff')
for d,c in [(508,'584ba2'),(570,'453e8e'),(621,'353477')]:dot(0,398,318,d,c)
anim('Drift',480,1)
track('Minute',15,[(0,0),(480,math.pi*2)])
track('Flag',16,[(t,.92+.1*math.cos(t*math.pi/40)) for t in range(0,481,5)])
for i in range(47):track('spark'+str(i),18,[(t,.6+.39*math.cos(t*math.pi/80+i*7.8)) for t in range(0,481,16)])
for j in range(2):
 for a in range(4):
  frames=[(t,((t+17*a)%60)/60) for t in range(0,481,2)]
  track(f'Water{j}{a}',14,[(t,445+u*(97 if j==0 else 58)) for t,u in frames])
  track(f'Water{j}{a}',18,[(t,math.sin(u*math.pi)**2) for t,u in frames])
for j,(name,x,y,dx,dy) in enumerate([('isle',0,0,0,10),('balloon',652,169,19,22),('planet',121,231,7,12),('near',593,535,35,2),('west',120,425,20,1),('east',614,274,31,2),('north',222,171,22,1)]):
 for prop,v,dist in [(13,x,dx),(14,y,dy)]:track(name,prop,[(t,v+dist*math.sin(t*math.pi/240+j)) for t in range(0,481,10)])
W=lambda t,n,p=0:math.sin(t*2*math.pi*n/480+p)
for n,h in enumerate(TREES):track(f'tree{n}',15,[(t,.035*W(t,2,n*.8)+.012*W(t,5,n)) for t in range(0,481,10)])
for n in range(len(WINS)):
 a=(n*97)%360+20;track(f'win{n}',18,[(0,1),(a,1),(a+8,.12 if n%2 else .5),(a+70,.12 if n%2 else .5),(a+80,1),(480,1)])
track('glow',18,[(t,.55+.35*W(t,3)) for t in range(0,481,10)])
track('balloon',15,[(t,.07*W(t,2)) for t in range(0,481,10)])
for n in range(4):
 a=n*26;x0,y0=-60-n*34,250-(n%2)*26-n*9
 f=[(0,x0),(40+a,x0),(330+a,870),(480,870)];track(f'bird{n}',13,f)
 track(f'bird{n}',14,[(t,y0-max(0,(t-40-a))*.34+9*W(t,4,n)) for t in range(0,481,8)])
 for sd in (-1,1):track(f'wing{n}{sd}',17,[(t,.1+.95*math.cos(t*2*math.pi*16/480+n)) for t in range(0,481,5)])
for n in range(6):
 a=n*72;x0=230+n*62;L=[t for t in range(0,481,8)]
 pr=lambda t:((t+a)%480)/480
 track(f'leaf{n}',13,[(t,x0+70*pr(t)+16*math.sin(pr(t)*18)) for t in L]);track(f'leaf{n}',14,[(t,330+170*pr(t)) for t in L]);track(f'leaf{n}',15,[(t,pr(t)*14) for t in L]);track(f'leaf{n}',18,[(t,math.sin(math.pi*pr(t))**.7) for t in L])
track('shoot',13,[(0,120),(250,120),(292,470),(480,470)]);track('shoot',14,[(0,215),(250,215),(292,60),(480,60)]);track('shoot',18,[(0,0),(249,0),(256,1),(282,1),(293,0),(480,0)])
Path('campus.riv').write_bytes(data)
