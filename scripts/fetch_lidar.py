import json,urllib.request,numpy as np,laspy,io
from concurrent.futures import ThreadPoolExecutor
from pyproj import Transformer
T=Transformer.from_crs(26911,3857,always_xy=True); Ti=Transformer.from_crs(3857,26911,always_xy=True)
B="https://s3-us-west-2.amazonaws.com/usgs-lidar-public/"
def get(u): return urllib.request.urlopen(u,timeout=60).read()
xs,ys=T.transform([388450,389050],[3773550,3774150]); q=(xs[0],ys[0],xs[1],ys[1])
for ds in("CA_LosAngeles_1_B23","CA_LosAngeles_2_B23"):
    m=json.loads(get(B+ds+"/ept.json")); b=m["bounds"]; bc=m["boundsConforming"]
    print(ds,m["points"],m["dataType"],bc,m['srs'].get('horizontal'),m['srs'].get('vertical'))
    if not(bc[0]<q[0]<bc[3] and bc[1]<q[1]<bc[4]): print('outside');continue
    hier={}; todo=["0-0-0-0"]
    def load(k): return json.loads(get(f"{B}{ds}/ept-hierarchy/{k}.json"))
    def bb(k):
        d,x,y,z=map(int,k.split('-')); s=(b[3]-b[0])/2**d
        return b[0]+x*s,b[1]+y*s,b[0]+(x+1)*s,b[1]+(y+1)*s
    hit=lambda k:(lambda c:c[0]<q[2] and c[2]>q[0] and c[1]<q[3] and c[3]>q[1])(bb(k))
    while todo:
        k=todo.pop(); h=load(k)
        for kk,v in h.items():
            if hit(kk):
                if v==-1: todo.append(kk)
                elif v>0: hier[kk]=v
    print('nodes',len(hier),sum(hier.values()))
    def pts(k):
        l=laspy.read(io.BytesIO(get(f"{B}{ds}/ept-data/{k}.laz")))
        x,y=np.array(l.x),np.array(l.y); s=(x>q[0])&(x<q[2])&(y>q[1])&(y<q[3])
        return np.c_[x[s],y[s],np.array(l.z)[s],np.array(l.classification)[s],np.array(l.intensity)[s]]
    with ThreadPoolExecutor(12) as ex: P=np.vstack(list(ex.map(pts,hier)))
    e,n=Ti.transform(P[:,0],P[:,1]); P[:,0]=e;P[:,1]=n
    np.save(f"pc_{ds}.npy",P.astype('f8')); print(P.shape,P[:,2].min(),P[:,2].max(),np.unique(P[:,3],return_counts=True))
