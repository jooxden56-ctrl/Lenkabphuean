#!/bin/sh
# สร้างภาพทั้งหมดใหม่ลง public/art (ต้องมี g++ และ Python ที่มี Pillow)
# ยกเว้น hos runner tower และ fruit ซึ่งถ่ายจากฉากในเกมจริง ขนาด 800x560
set -e
cd "$(dirname "$0")"
T=$(mktemp -d)
g++ -Ofast -march=native -fopenmp -w render.cpp -o "$T/render"
"$T/render" hero 2000 800 3 "$T/hero.pam"
"$T/render" hero 1000 800 3 "$T/hero-m.pam" 4.4
"$T/render" hero 1100 1000 3 "$T/hero-l.pam" 4.7 1.42 1.75
for i in 0 1 2 3 4 5; do "$T/render" av$i 288 288 4 "$T/av$i.pam"; done
for s in ludo quiz racing xo; do "$T/render" $s 800 560 3 "$T/$s.pam"; done
python3 - "$T" <<'P'
import glob, os, sys
import numpy as np
from PIL import Image
out = '../public/art'
os.makedirs(out, exist_ok=True)
for f in glob.glob(sys.argv[1] + '/*.pam'):
    b = open(f, 'rb').read()
    head, data = b.split(b'ENDHDR\n', 1)
    w, h = [int(l.split()[1]) for l in head.split(b'\n') if l[:5] in (b'WIDTH', b'HEIGH')]
    im = Image.fromarray(np.frombuffer(data, np.uint8).reshape(h, w, 4))
    name = os.path.basename(f)[:-4]
    if not name.startswith('av'): im = im.convert('RGB')
    im.save(f'{out}/{name}.webp', quality=88, method=6)
P
rm -r "$T"
