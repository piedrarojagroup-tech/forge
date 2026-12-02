#!/usr/bin/env python3
"""Check evidence completeness, not aesthetics or the truth of a review."""
import argparse,json,sys
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('manifest',type=Path);a=p.parse_args()
f=a.manifest.resolve(); d=json.loads(f.read_text()); root=f.parent; errors=[]
def check_file(key, suffixes=()):
    value=d.get(key)
    if not isinstance(value,str) or not value.strip(): errors.append('missing '+key);return
    x=(root/value).resolve()
    if not x.is_file() or not x.stat().st_size or (suffixes and x.suffix.lower() not in suffixes): errors.append('invalid '+key)
if d.get('stage')!='final': errors.append('manifest is not a final delivery')
check_file('blend',('.blend',)); check_file('geometry_report'); check_file('visual_review'); check_file('verification_report')
views=d.get('views',{})
for k in ('front','side','rear','three_quarter','detail','final'):
    v=views.get(k) if isinstance(views,dict) else None
    if not isinstance(v,str) or not (root/v).is_file() or not (root/v).stat().st_size: errors.append('missing view: '+k)
if d.get('critical_issues')!=[]: errors.append('unresolved or undeclared critical issues')
if d.get('visual_approved') is not True or d.get('technical_pass') is not True: errors.append('review/technical approval not declared')
if d.get('export_requested') is True:
    check_file('export'); check_file('reimport_report')
print(json.dumps({'evidence_complete':not errors,'errors':errors,'scope':'File and declared evidence completeness only; inspect actual Blender and review.'},indent=2))
sys.exit(bool(errors))
