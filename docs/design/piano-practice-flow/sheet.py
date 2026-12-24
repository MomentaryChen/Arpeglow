# python sheet.py <round> <size> <dir> -> polish/round-N/sheet-<dir>-<size>.png, two shots per row at readable size
import sys, glob, os
from PIL import Image
r, s, d = sys.argv[1:4]
fs = sorted(glob.glob(f'polish/round-{r}/d{d}-{s}-*.png'), key=os.path.getmtime)
im = [Image.open(f) for f in fs]; w, h = im[0].size; c = 3 if s == 'port' else 2
rows = -(-len(im) // c); o = Image.new('RGB', (c * (w + 12), rows * (h + 12)), '#444')
for i, x in enumerate(im): o.paste(x, (i % c * (w + 12), i // c * (h + 12)))
o.save(f'polish/round-{r}/sheet-{d}-{s}.png')
