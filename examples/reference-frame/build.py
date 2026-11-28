"""Build two editable glTF frame assemblies from the supplied front/elevation studies.

All sizes are metres. The 3 m absolute height and square post depth are assumptions.
The outer width, post and beam widths and diagonal endpoints follow the front image.
"""
import argparse
from io import BytesIO
import json
from pathlib import Path
import struct

import numpy as np
from PIL import Image

# glTF axes: X horizontal, Y up, Z toward the viewer.
WIDTH, HEIGHT, TIMBER = 3.40, 3.00, .27
BRACE_TOP = HEIGHT - TIMBER
BRACE_LEG, BRACE_BAND = .69, .27
FACES = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]


def prism(profile, depth):
    """profile is counterclockwise in the front elevation (XY)."""
    return np.array([(x,y,z) for z in (-depth/2,depth/2) for x,y in profile], dtype=float)


def section():
    return {
        'Post': prism([(0,0),(TIMBER,0),(TIMBER,HEIGHT),(0,HEIGHT)], TIMBER),
        'Lintel': prism([(0,0),(WIDTH-2*TIMBER,0),(WIDTH-2*TIMBER,TIMBER),(0,TIMBER)], TIMBER),
        'Brace': prism([(0,0),(BRACE_LEG,BRACE_LEG),(BRACE_LEG-BRACE_BAND,BRACE_LEG),(0,BRACE_BAND)], .20),
    }


def texture_from_study(path, kind):
    im = Image.open(path).convert('RGB')
    w,h=im.size
    # Samples inside the corresponding construct in the left front elevation.
    if kind == 'Timber':
        box=(.051,.18,.073,.87)
        return im.crop(tuple(round(v*(w if i%2==0 else h)) for i,v in enumerate(box))).resize((64,512))
    # The centre line of the right-hand brace. Resample along its diagonal.
    pixels=np.asarray(im)
    x,y=np.meshgrid(np.linspace(-.004,.004,48),np.linspace(0,1,160))
    xx=(.408+y*.045+x)*w
    yy=(.202+y*.089-x*2)*h
    return Image.fromarray(pixels[np.rint(yy).astype(int),np.rint(xx).astype(int)])


def master_primitives(name, verts):
    pos,norm,uv,idx=[],[],[],[]
    grain={'Post':(0,1,0),'Lintel':(1,0,0),'Brace':(.7071,.7071,0)}[name]
    for quad in FACES:
        corners=verts[list(quad)]
        normal=np.cross(corners[1]-corners[0],corners[2]-corners[0]); normal/=np.linalg.norm(normal)
        grain_vec=np.array(grain)-np.dot(grain,normal)*normal
        if np.linalg.norm(grain_vec)<.01:
            grain_vec=corners[1]-corners[0]
        grain_vec/=np.linalg.norm(grain_vec)
        cross=np.cross(normal,grain_vec)
        pos.extend(corners); norm.extend([normal]*4)
        uv.extend(np.stack((corners@cross/.20,corners@grain_vec/1.35),axis=-1))
        i=len(pos)-4
        idx.extend(i+k for k in (0,1,2,0,2,3))
    return np.asarray(pos),np.asarray(norm),np.asarray(uv),np.asarray(idx)


def instance_plan(metal):
    brace='IronBrace' if metal else 'TimberBrace'
    return [('Post_L','Post',(0,0,0),False),('Post_R','Post',(WIDTH-TIMBER,0,0),False),
            ('Lintel','Lintel',(TIMBER,BRACE_TOP,0),False),
            ('Brace_L',brace,(TIMBER,BRACE_TOP-BRACE_LEG,0),False),
            ('Brace_R',brace,(WIDTH-TIMBER,BRACE_TOP-BRACE_LEG,0),True)]


def glb(path, meshes, plan, timber, iron, metadata):
    binary=bytearray()
    gl={'asset':{'version':'2.0','generator':'FORGE reference-frame'},'scene':0,
        'scenes':[{'nodes':[0]}], 'nodes':[{'name':path.stem,'children':list(range(1,len(plan)+1))}],
        'bufferViews':[],'accessors':[],'meshes':[],'materials':[], 'images':[],
        'textures':[], 'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}],
        'extras':metadata}
    def view(data,target=None):
        binary.extend(b'\0'*(-len(binary)%4))
        desc={'buffer':0,'byteOffset':len(binary),'byteLength':len(data)}
        if target: desc['target']=target
        i=len(gl['bufferViews']);gl['bufferViews'].append(desc);binary.extend(data)
        return i
    def acc(data,kind,semantic):
        is_idx=kind=='SCALAR'
        d={'bufferView':view(data.astype('<u2' if is_idx else '<f4').tobytes(),34963 if is_idx else 34962),
           'componentType':5123 if is_idx else 5126,'count':len(data),'type':kind}
        if semantic=='POSITION': d.update(min=data.min(axis=0).tolist(),max=data.max(axis=0).tolist())
        i=len(gl['accessors']);gl['accessors'].append(d);return i
    used = list(dict.fromkeys(mesh for _,mesh,_,_ in plan))
    mats = ['Timber'] if 'IronBrace' not in used else (['Iron'] if len(used)==1 else ['Timber','Iron'])
    for name in mats:
        thumb=timber if name=='Timber' else iron
        b=BytesIO();thumb.save(b,format='PNG')
        i=len(gl['images'])
        gl['images'].append({'bufferView':view(b.getvalue()),'mimeType':'image/png','name':name+'Grain'})
        gl['textures'].append({'sampler':0,'source':i})
        gl['materials'].append({'name':name,'pbrMetallicRoughness':{'baseColorTexture':{'index':i},
             'metallicFactor':0 if name=='Timber' else .65,'roughnessFactor':.73 if name=='Timber' else .54}})
    for name in used:
        shape='Brace' if name.endswith('Brace') else name
        pos,norm,uv,idx=master_primitives(shape,meshes[shape])
        attrs={'POSITION':acc(pos,'VEC3','POSITION'),'NORMAL':acc(norm,'VEC3','NORMAL'),'TEXCOORD_0':acc(uv,'VEC2','TEXCOORD_0')}
        gl['meshes'].append({'name':name,'primitives':[{'attributes':attrs,'indices':acc(idx,'SCALAR','INDEX'),
              'material':mats.index('Iron' if name=='IronBrace' else 'Timber')}]})
    for label,name,offset,flipped in plan:
        node={'name':label,'mesh':used.index(name),'translation':list(offset)}
        if flipped: node['rotation']=[0,1,0,0]
        gl['nodes'].append(node)
    binary.extend(b'\0'*(-len(binary)%4));gl['buffers']=[{'byteLength':len(binary)}]
    j=json.dumps(gl,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
    path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(j)+len(binary))+struct.pack('<I4s',len(j),b'JSON')+j+
                     struct.pack('<I4s',len(binary),b'BIN\0')+binary)


def read_glb(path):
    data=path.read_bytes(); magic,version,total=struct.unpack_from('<4sII',data)
    assert (magic,version,total)==(b'glTF',2,len(data))
    n=struct.unpack_from('<I',data,12)[0]
    gl=json.loads(data[20:20+n]);binary=data[28+n:]
    assert len(binary)==gl['buffers'][0]['byteLength']
    def array(i):
        a=gl['accessors'][i]; v=gl['bufferViews'][a['bufferView']]; c={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]
        return np.frombuffer(binary,dtype={5123:'<u2',5126:'<f4'}[a['componentType']],count=a['count']*c,offset=v['byteOffset']).reshape(-1,c)
    return gl,binary,array


def render_glb(file, angle):
    """Software render of the decoded deliverable, including its embedded textures."""
    gl,buf,arr=read_glb(file)
    w,h=710,660; result=np.full((h,w,3),[244,239,228],dtype=np.uint8); depth=np.full((h,w),-1e5)
    direction=np.array([-.52,.36,1.0]) if angle else np.array([0.,0.,1.])
    direction/=np.linalg.norm(direction)
    right=np.cross([0,1,0],direction);right/=np.linalg.norm(right); up=np.cross(direction,right)
    texture=[]
    for im in gl['images']:
        view=gl['bufferViews'][im['bufferView']];o=view['byteOffset'];texture.append(np.asarray(Image.open(BytesIO(buf[o:o+view['byteLength']])).convert('RGB')))
    for node in gl['nodes'][1:]:
        prim=gl['meshes'][node['mesh']]['primitives'][0];a=prim['attributes'];mat=texture[prim['material']]
        pos=arr(a['POSITION']).copy();normal=arr(a['NORMAL']).copy()
        if 'rotation' in node:
            pos[:,[0,2]]*=-1;normal[:,[0,2]]*=-1
        pos+=node['translation']; uv=arr(a['TEXCOORD_0']); positions=pos-[WIDTH/2,HEIGHT/2,0]
        px=w/2+(positions@right)*187; py=h/2-(positions@up)*187;z=positions@direction
        for i,j,k in arr(prim['indices']).reshape(-1,3):
            if normal[i]@direction<.0001: continue
            x0,x1=max(0,int(min(px[[i,j,k]]))),min(w,int(max(px[[i,j,k]]))+1)
            y0,y1=max(0,int(min(py[[i,j,k]]))),min(h,int(max(py[[i,j,k]]))+1)
            if x0>=x1 or y0>=y1: continue
            y,x=np.mgrid[y0:y1,x0:x1]; x=x+.5;y=y+.5
            den=(py[j]-py[k])*(px[i]-px[k])+(px[k]-px[j])*(py[i]-py[k])
            if abs(den)<1e-7: continue
            a1=((py[j]-py[k])*(x-px[k])+(px[k]-px[j])*(y-py[k]))/den
            b1=((py[k]-py[i])*(x-px[k])+(px[i]-px[k])*(y-py[k]))/den
            c1=1-a1-b1; dist=a1*z[i]+b1*z[j]+c1*z[k]; region=depth[y0:y1,x0:x1]
            mask=(a1>=0)&(b1>=0)&(c1>=0)&(dist>region)
            coords=a1[:,:,None]*uv[i]+b1[:,:,None]*uv[j]+c1[:,:,None]*uv[k]
            tex=mat[(coords[:,:,1]*mat.shape[0]).astype(int)%mat.shape[0],(coords[:,:,0]*mat.shape[1]).astype(int)%mat.shape[1]]
            shade=.70+.30*max(0.,normal[i]@np.array([-.5,.65,.57]))
            region[mask]=dist[mask]; result[y0:y1,x0:x1][mask]=(tex*shade)[mask]
    return Image.fromarray(result)


def main():
    p=argparse.ArgumentParser();p.add_argument('--wood',required=True,type=Path);p.add_argument('--iron',required=True,type=Path);p.add_argument('--output',required=True,type=Path)
    a=p.parse_args();out=a.output;out.mkdir(parents=True,exist_ok=True)
    meshes=section();wood=texture_from_study(a.wood,'Timber');iron=texture_from_study(a.iron,'Iron')
    info={'assumedHeightMeters':HEIGHT,'profileSource':'Front elevation','assumptions':'Absolute scale and hidden surfaces inferred; units are metres.'}
    for name in ('Post','Lintel','TimberBrace','IronBrace'):
        glb(out/(name+'.glb'),meshes,[(name,name,(0,0,0),False)],wood,iron,info)
    pictures=[]
    for changed,name in ((False,'TimberBay'),(True,'IronBraceBay')):
        path=out/(name+'.glb');glb(path,meshes,instance_plan(changed),wood,iron,info)
        model,_,_=read_glb(path)
        assert len(model['meshes'])==3 and len(model['nodes'])==6
        for angle in (False,True): pictures.append(render_glb(path,angle))
    sheet=Image.new('RGB',(1420,1320),(244,239,228))
    for i,img in enumerate(pictures): sheet.paste(img,((i%2)*710,(i//2)*660))
    sheet.save(out/'MeshComparison.png')

if __name__=='__main__': main()
