"""Prepara as imagens oficiais para a web SEM redesenhar nada.
- Escudo: ampliação do arquivo original + remoção do fundo preto externo. Geometria, proporção e cores mantidas.
- Arena: a foto original vai inteira; a camada "frente" é um recorte da mesma foto, usada para dar profundidade.
Uso: python3 scripts/preparar-imagens.py   (requer pillow, numpy, scipy)"""
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
R = Path(__file__).resolve().parent.parent; O = R/'marca-original'; P = R/'web/src/marca'

K = 10
src = Image.open(O/'escudo-original.png').convert('RGB').crop((56, 102, 184, 298))
up = np.asarray(src.resize((src.width*K, src.height*K), Image.BICUBIC).filter(ImageFilter.GaussianBlur(K*.28))).astype(float)/255
def degrau(v, a=.40, b=.60):
    t = np.clip((v-a)/(b-a), 0, 1); return t*t*(3-2*t)
branco = degrau(up[..., 2])                       # canal azul: só o branco aparece
corte = int((148-102)*K)                          # a estrela fica acima desta linha
estrela = degrau(up[..., 0]/(214/255*1.1)); estrela[corte:] = 0
branco[:corte] = 0
rot, _ = nd.label(branco < .5); fora = rot == rot[0, 0]
rgb = np.zeros(up.shape); a = np.ones(branco.shape)
rgb[...] = branco[..., None]; rgb[fora] = 1; a[fora] = branco[fora]
amarelo = np.median(up[:corte][up[:corte, :, 0] > .9], axis=0); print('amarelo original', (amarelo*255).round())
rgb[:corte] = amarelo; a[:corte] = estrela[:corte]
im = Image.fromarray((np.dstack([rgb, a])*255).round().astype('uint8'), 'RGBA')
im = im.crop(im.getbbox()); print('escudo', im.size)
im.save(P/'escudo.png', optimize=True)
im.resize((im.width//4, im.height//4), Image.LANCZOS).save(P/'escudo-p.png', optimize=True)
f = Image.new('RGBA', (128, 128), (0, 0, 0, 0)); q = im.copy(); q.thumbnail((124, 124), Image.LANCZOS); f.paste(q, ((128-q.width)//2, 2)); f.save(P/'favicon.png')

arena = Image.open(O/'arena-mrv-original.webp').convert('RGB'); W, H = arena.size
arena.save(P/'arena.webp', quality=84, method=6)
topo = [(358,430),(358,400),(359,378),(366,360),(380,346),(400,332),(430,322),(470,314),(530,306),(630,301),(700,297),(760,293),(880,289),(1000,284),(1060,281),(1120,278),(1210,275),(1260,276),(1310,280),(1400,289),(1450,293),(1560,301),(1640,309),(1700,314),(1760,321),(1820,330),(1856,336),(1880,346),(1905,362),(1920,378),(1935,405),(1942,440),(1942,470)]
S = 3; m = Image.new('L', (W*S, H*S), 0)
ImageDraw.Draw(m).polygon([(x*S, (y+1)*S) for x, y in [(0,H),(0,480),(358,480)]+topo+[(W,500),(W,H)]], fill=255)
m = m.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(.8))
c = arena.convert('RGBA'); c.putalpha(m); c.save(P/'arena-frente.webp', quality=82, method=6)
