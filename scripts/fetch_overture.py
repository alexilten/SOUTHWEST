import re,urllib.request,json,io
from concurrent.futures import ThreadPoolExecutor
import pyarrow.parquet as pq, pyarrow.compute as pc, fsspec, shapely.wkb, shapely.geometry as g
B="https://overturemaps-us-west-2.s3.amazonaws.com/"
bb=(-118.2125,34.0955,-118.1985,34.1065)
fs=fsspec.filesystem('http',client_kwargs=dict(trust_env=True))
def ls(p):
    out=[];tok=''
    while 1:
        x=urllib.request.urlopen(B+f"?list-type=2&prefix={p}"+(f"&continuation-token={urllib.parse.quote(tok)}" if tok else '')).read().decode()
        out+=re.findall('<Key>([^<]+)',x);m=re.search('<NextContinuationToken>([^<]+)',x)
        if not m:return out
        tok=m[1]
import urllib.parse
def scan(k,cols):
    try:
        f=fs.open(B+k,block_size=2**20,cache_type='readahead');p=pq.ParquetFile(f);md=p.metadata
        idx={md.schema.column(i).path:i for i in range(md.num_columns)}
        gs=[]
        for r in range(md.num_row_groups):
            R=md.row_group(r);s=lambda n:R.column(idx['bbox.'+n]).statistics
            if s('xmin').min<=bb[2] and s('xmax').max>=bb[0] and s('ymin').min<=bb[3] and s('ymax').max>=bb[1]: gs.append(r)
        if not gs:return []
        out=[]
        for r in gs:
            t=p.read_row_group(r,columns=[c for c in cols if c in p.schema_arrow.names])
            b=t['bbox'].combine_chunks();m=pc.and_(pc.and_(pc.less(b.field('xmin'),bb[2]),pc.greater(b.field('xmax'),bb[0])),pc.and_(pc.less(b.field('ymin'),bb[3]),pc.greater(b.field('ymax'),bb[1])))
            out+=t.filter(m).to_pylist()
        return out
    except Exception as e: return [('ERR',k,str(e)[:200])]
for name,p,cols in [('building','theme=buildings/type=building/',['id','bbox','geometry','names','height','class','num_floors']),('segment','theme=transportation/type=segment/',['id','bbox','geometry','names','subtype','class'])]:
    ks=ls('release/2026-12-16.0/'+p);print(name,len(ks),flush=True)
    with ThreadPoolExecutor(32) as ex: rs=[x for l in ex.map(lambda k:scan(k,cols),ks) for x in l]
    er=[r for r in rs if isinstance(r,tuple)];print('err',len(er),er[:2]);rs=[r for r in rs if not isinstance(r,tuple)]
    json.dump([dict(id=r['id'],name=(r.get('names')or{}).get('primary'),h=r.get('height'),c=r.get('class'),s=r.get('subtype'),g=g.mapping(shapely.wkb.loads(r['geometry']))) for r in rs],open(f'/tmp/dem/ov_{name}.json','w'));print(name,len(rs),flush=True)
