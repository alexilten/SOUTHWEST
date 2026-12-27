import rasterio,numpy as np
from rasterio.windows import from_bounds
from pyproj import Transformer
import os
os.environ['GDAL_DISABLE_READDIR_ON_OPEN']='EMPTY_DIR'
B="https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/"
E0,N0,E1,N1=387900,3773000,389700,3774800
for k,p in {'2016':'CA_LosAngeles_2016/TIFF/USGS_one_meter_x38y378_CA_LosAngeles_2016.tif','B23':'CA_LosAngeles_B23/TIFF/USGS_1M_11_x38y378_CA_LosAngeles_B23.tif'}.items():
    with rasterio.open('/vsicurl/'+B+p) as d:
        print(k,d.crs,d.bounds,d.nodata,d.tags())
        w=from_bounds(E0,N0,E1,N1,d.transform); a=d.read(1,window=w).astype('f4')
        print(a.shape,a.min(),a.max()); np.save(f'dem_{k}.npy',a)
