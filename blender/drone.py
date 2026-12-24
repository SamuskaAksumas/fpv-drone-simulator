import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from geo import *
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); A=os.path.join(ROOT,'game','assets')
bpy.ops.wm.read_factory_settings(use_empty=True); T=lambda x,y,z:Matrix.Translation((x,y,z)); RY=lambda a:Matrix.Rotation(a,4,'Y')
g=Geo(); bb=bevel_box; arm=[(.082,.074),(.082,-.074),(-.082,.074),(-.082,-.074)]
for x,z in arm:
    L=math.hypot(x,z); a=math.atan2(-z,x); g.mesh(bb((L,.006,.0165),.0012,1),'carbon',T(x/2,-.012,z/2)@RY(a)); g.cyl(V(x,-.015,z),V(x,-.009,z),.0165,.0165,20,'carbon')
    g.cyl(V(x,-.009,z),V(x,-.005,z),.0135,.0145,24,'motorbase'); g.sweep([V(x,-.004,z),V(x,.0085,z),V(x,.0115,z)],[.0143,.0143,.0095],28,'motorbell',seg=9,caps=True); g.cyl(V(x,-.0035,z),V(x,.0015,z),.0125,.0125,20,'copper',caps=False)
    for k in range(9): t=2*math.pi*k/9; g.beam(V(x+.004*math.cos(t),.0118,z+.004*math.sin(t)),V(x+.0125*math.cos(t),.0095,z+.0125*math.sin(t)),.0018,.002,'motorbell')
    g.cyl(V(x,.011,z),V(x,.0235,z),.0025,.0025,10,'steel'); g.cyl(V(x,.0165,z),V(x,.0215,z),.0055,.0042,6,'nut'); 
    for s in(-1,0,1): g.pipe([V(x*.86,-.0085,z*.86+s*.0022),V(x*.3,-.0085,z*.3+s*.0022)],.0011,'wire',n=5)
g.mesh(bb((.046,.0028,.125),.001,1),'carbon',T(0,-.0095,0)); g.mesh(bb((.044,.0024,.150),.001,1),'carbon',T(0,.0215,-.002))
for x in(-.0185,.0185):
    for z in(-.07,-.035,.03,.066): g.cyl(V(x,-.009,z),V(x,.021,z),.0026,.0026,8,'standoff'); g.cyl(V(x,.0225,z),V(x,.0245,z),.003,.003,8,'steel')
g.mesh(bb((.036,.0016,.036),.0003,1),'pcb',T(0,-.002,0)); g.mesh(bb((.034,.0016,.034),.0003,1),'pcb',T(0,.006,0)); 
for k in range(8): g.box(V(-.013+.0037*k,.0078,-.008 if k%2 else .007),(.0028,.0016,.0036),'chip',lm=False)
g.mesh(bb((.031,.008,.031),.001,1),'chip',T(0,.0015,.042)); 
for s in(-1,1): g.mesh(bb((.0022,.03,.026),.0008,1),'tpu',T(s*.0125,.006,-.071))
g.mesh(bb((.021,.021,.022),.002,2),'camera',T(0,.0085,-.074)@Matrix.Rotation(math.radians(28),4,'X')); d=nrm(V(0,math.sin(math.radians(28)),-math.cos(math.radians(28)))); c=V(0,.0085,-.074); g.cyl(c+d*.010,c+d*.019,.0085,.0092,20,'camera'); g.cyl(c+d*.0185,c+d*.0192,.0072,.0072,20,'lens')
g.mesh(bb((.036,.038,.078),.004,2),'lipo',T(0,.0435,.002)); g.mesh(bb((.0365,.012,.0785),.004,2),'lipolabel',T(0,.046,.002))
for z in(-.02,.026): g.mesh(bb((.0385,.0405,.014),.002,1),'strap',T(0,.0435,z))
g.pipe([V(.006,.05,.041),V(.006,.052,.056),V(.007,.03,.062),V(.006,.002,.055)],.0021,'redwire',n=6); g.pipe([V(-.002,.05,.041),V(-.002,.052,.058),V(-.003,.03,.064),V(-.002,.002,.055)],.0021,'wire',n=6); g.mesh(bb((.016,.016,.008),.001,1),'yellowplug',T(.002,.036,.064))
for s in(-1,1): g.pipe([V(s*.012,.016,.068),V(s*.022,.03,.085),V(s*.032,.052,.098)],.0014,'wire',n=6); g.cyl(V(s*.032,.052,.098),V(s*.036,.063,.103),.0065,.0065,14,'tpu')
g.pipe([V(0,-.004,.062),V(0,-.002,.078)],.0009,'wire',n=5); g.beam(V(-.02,-.001,.079),V(.02,-.001,.079),.002,.0015,'wire')
for x,z in arm: g.mesh(bb((.022,.012,.022),.004,1),'tpu',T(x*1.0,-.0205,z*1.0))
export(g,None,np.zeros((len(g.P),4,3)),None,os.path.join(A,'drone'),9,dict(name='drone')) if True else 0
p=Geo(); R=.0648
for b in range(3):
    a0=2*math.pi*b/3; N=14; rows=[]
    for i in range(N+1):
        t=.10+.90*i/N; r=R*t; th=math.atan(.110/(2*math.pi*max(r,.012))); ch=.0062+.0085*math.sin(min(1,t*1.25)*math.pi*.62)*(1-.45*max(0,t-.72)/.28); sw=.0025*math.sin(t*3.0); row=[]
        for k in range(5):
            u=k/4-.5; cam=.0011*(1-(2*u)**2); x=r; zz=u*ch+sw; y=-u*ch*math.sin(th)*1.0+cam; zz=u*ch*math.cos(th)+sw; ca,sa=math.cos(a0),math.sin(a0); row.append(V(x*ca-zz*sa,y,x*sa+zz*ca))
        rows.append(row)
    for i in range(N):
        for k in range(4):
            q=[rows[i][k],rows[i][k+1],rows[i+1][k+1],rows[i+1][k]]; p.quad(*q,'prop',lm=False); p.quad(*q[::-1],'prop',lm=False)
p.cyl(V(0,-.0032,0),V(0,.0032,0),.0068,.0065,20,'prop'); export(p,None,np.zeros((len(p.P),4,3)),None,os.path.join(A,'prop'),9,dict(name='prop'))
