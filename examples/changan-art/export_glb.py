"""Export the shared mesh library as standard glTF 2.0. Also render a CPU inspection view."""
import argparse
import json
import math
import struct
from pathlib import Path

import numpy as np
from PIL import Image

ROOT=Path(__file__).resolve().parent
args=argparse.ArgumentParser()
args.add_argument("--geometry",type=Path,default=ROOT/"geometry.json")
args.add_argument("--output",type=Path,default=ROOT)
opts=args.parse_args()
opts.output.mkdir(parents=True,exist_ok=True)
data=json.loads(opts.geometry.read_text())
colors=list(data["materials"])
payload={"asset":{"version":"2.0","generator":"FORGE geometry handoff"},"scene":0,
         "scenes":[{"name":data["title"],"nodes":[]}],"nodes":[],"meshes":[],
         "materials":[],"buffers":[],"bufferViews":[],"accessors":[]}
blob=bytearray()

def accessor(values,kind):
    pos=len(blob)
    array=np.asarray(values,dtype="<f4")
    raw=array.tobytes()
    blob.extend(raw)
    dims={"VEC3":3}[kind]
    view=len(payload["bufferViews"])
    payload["bufferViews"].append({"buffer":0,"byteOffset":pos,"byteLength":len(raw),"target":34962})
    entry={"bufferView":view,"componentType":5126,"count":int(array.size//dims),"type":kind}
    if kind=="VEC3":
        entry["min"]=array.min(axis=0).tolist();entry["max"]=array.max(axis=0).tolist()
    payload["accessors"].append(entry)
    return len(payload["accessors"])-1

for name,spec in data["materials"].items():
    payload["materials"].append({"name":name,"pbrMetallicRoughness":{
        "baseColorFactor":spec["color"],"metallicFactor":spec["metal"],"roughnessFactor":.72},
        "emissiveFactor":[v*spec["glow"] for v in spec["color"][:3]],"doubleSided":True})
mesh_ids={}
for name,mesh in data["meshes"].items():
    points=np.array(mesh["vertices"])[:,[0,2,1]]
    points[:,2]*=-1
    tris=np.array(mesh["triangles"])
    mids=np.array(mesh["materialIndices"])
    primitives=[]
    for index,mat in enumerate(mesh["materials"]):
        selected=points[tris[mids==index]]
        normals=np.cross(selected[:,1]-selected[:,0],selected[:,2]-selected[:,0])
        lengths=np.linalg.norm(normals,axis=1)
        keep=lengths>1e-12
        selected=selected[keep]
        unit=normals[keep]/lengths[keep,None]
        prim={"attributes":{"POSITION":accessor(selected.reshape((-1,3)),"VEC3"),
                            "NORMAL":accessor(np.repeat(unit,3,axis=0),"VEC3")},"material":colors.index(mat)}
        primitives.append(prim)
    mesh_ids[name]=len(payload["meshes"])
    payload["meshes"].append({"name":name,"primitives":primitives})
world_tris=[];face_colors=[];face_names=[]
for item in data["instances"]:
    x,y,z=item["position"];yaw=math.radians(item["yaw"])
    node={"name":item["name"],"mesh":mesh_ids[item["mesh"]],"translation":[x,z,-y],
          "rotation":[0,math.sin(yaw/2),0,math.cos(yaw/2)],"extras":{"group":item["group"]}}
    payload["scenes"][0]["nodes"].append(len(payload["nodes"]))
    payload["nodes"].append(node)
    mesh=data["meshes"][item["mesh"]]
    r=np.array([[math.cos(yaw),-math.sin(yaw),0],[math.sin(yaw),math.cos(yaw),0],[0,0,1]])
    vertices=np.array(mesh["vertices"])@r.T + np.array([x,y,z])
    tris=vertices[np.array(mesh["triangles"])]
    world_tris.append(tris)
    face_names.extend([item["name"]]*len(tris))
    palette=np.array([data["materials"][n]["color"][:3] for n in mesh["materials"]])
    face_colors.extend(palette[mesh["materialIndices"]])
payload["buffers"]=[{"byteLength":len(blob)}]
def chunk(tag,buf,pad):
    buf=bytes(buf)+pad*((-len(buf))%4)
    return struct.pack("<I4s",len(buf),tag)+buf
content=chunk(b"JSON",json.dumps(payload,separators=(",",":")).encode(),b" ")+chunk(b"BIN\0",blob,b"\0")
(opts.output/"changan.glb").write_bytes(struct.pack("<4sII",b"glTF",2,12+len(content))+content)
# Independent geometric check, against every rendered triangle.
tris=np.concatenate(world_tris)
eye=np.array((2,18,1.62));delta=np.array((5.3,20.3,1.62))-eye
ab=tris[:,1]-tris[:,0];ac=tris[:,2]-tris[:,0];hvec=np.cross(delta,ac)
det=(ab*hvec).sum(axis=1)
ok=abs(det)>1e-8
inv=np.divide(1,det,where=ok,out=np.zeros_like(det))
s=eye-tris[:,0];u=(s*hvec).sum(axis=1)*inv
q=np.cross(s,ab);v=(q*delta).sum(axis=1)*inv
t=(ac*q).sum(axis=1)*inv
hits=np.where(ok&(u>=0)&(v>=0)&(u+v<=1)&(t>1e-6)&(t<=1),t,np.inf)
idx=np.argmin(hits)
if not np.isfinite(hits[idx]) or face_names[idx]!="Occluding courtyard pillar":
    raise ValueError("Witness test failed: expected a column between witness and stable")
def unit(v): return v/np.linalg.norm(v)
light=unit(np.array([-1,-1,2.0]))
normals=np.cross(ab,ac)
normals/=np.maximum(np.linalg.norm(normals,axis=1)[:,None],1e-8)
brightness=np.clip(.64+np.maximum(0,normals@light)*.63,0,1.35)
rgb=(np.clip(np.array(face_colors)*brightness[:,None],0,1)**(1/2.2)*255).astype("uint8")
pos=np.array([21,-18,24]);look=np.array([0,9.5,.4])
forward=unit(look-pos);right=unit(np.cross(forward,[0,0,1]));up=unit(np.cross(right,forward))
width,height=1100,850
proj=np.stack((tris@right,-tris@up),axis=2)
lo=proj.min(axis=(0,1));hi=proj.max(axis=(0,1))
scale=min((width-100)/(hi[0]-lo[0]),(height-100)/(hi[1]-lo[1]))
canvas=(proj-(lo+hi)/2)*scale+[width/2,height/2]
# Orthographic depth buffer also handles long crossing ground and wall triangles.
depth=tris@forward
buffer=np.full((height,width),np.inf)
canvas_rgb=np.empty((height,width,3),dtype=np.uint8)
canvas_rgb[:]=[224,228,223]
for i,tri in enumerate(canvas):
    x0,y0=np.maximum(np.floor(tri.min(axis=0)).astype(int),[0,0])
    x1,y1=np.minimum(np.ceil(tri.max(axis=0)).astype(int),[width-1,height-1])
    if x1<x0 or y1<y0:
        continue
    (ax,ay),(bx,by),(cx,cy)=tri
    denom=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
    if abs(denom)<1e-7:
        continue
    yy,xx=np.ogrid[y0:y1+1,x0:x1+1]
    w0=((by-cy)*(xx+.5-cx)+(cx-bx)*(yy+.5-cy))/denom
    w1=((cy-ay)*(xx+.5-cx)+(ax-cx)*(yy+.5-cy))/denom
    w2=1-w0-w1
    zz=w0*depth[i,0]+w1*depth[i,1]+w2*depth[i,2]
    view=buffer[y0:y1+1,x0:x1+1]
    visible=(w0>=-1e-8)&(w1>=-1e-8)&(w2>=-1e-8)&(zz<view)
    view[visible]=zz[visible]
    canvas_rgb[y0:y1+1,x0:x1+1][visible]=rgb[i]
image=Image.fromarray(canvas_rgb)
image.save(opts.output/"changan-overview.jpg",quality=93)
print("GLB exported:",len(data["instances"]),"nodes;",len(tris),"triangles;",
      "witness first hit =",face_names[idx])
