#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""2026-12-30 第十六轮：补画 2 枚用户可见但 MAP 缺失的站点图标（星屑软陶风格，96×96 RGBA 透明底）。
   icon-tool-honeypot.png  ← 站长工具「蜜罐看板」（原 🍯）
   icon-ui-index.png       ← 站长工具「卡片索引 / 用户管理」（原 🗂️ / 🗂 / 📇）
   依赖 Pillow；不引入新字体/图片/外部库。运行：python3 scripts/generate_icons_v16.py
"""
from PIL import Image, ImageDraw, ImageFilter
import math, os
S=4; W=96*S; OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','assets','icons')

def canvas(): return Image.new('RGBA',(W,W),(0,0,0,0))

def vgrad(size, top, bottom):
    w,h=size; im=Image.new('RGBA',(w,h)); px=im.load()
    for y in range(h):
        t=y/(h-1); r=round(top[0]+(bottom[0]-top[0])*t); g=round(top[1]+(bottom[1]-top[1])*t); b=round(top[2]+(bottom[2]-top[2])*t)
        for x in range(w): px[x,y]=(r,g,b,255)
    return im

def rounded_mask(size, box, radius):
    w,h=size; m=Image.new('L',(w,h),0); ImageDraw.Draw(m).rounded_rectangle(box, radius=radius, fill=255); return m

def tile(base_top=(164,137,234), base_bottom=(112,84,204)):
    im=canvas()
    box=[14*S,14*S,82*S,82*S]; rad=20*S
    mask=rounded_mask((W,W),box,rad)
    g=vgrad((W,W),base_top,base_bottom)
    im.paste(g,(0,0),mask)
    d=ImageDraw.Draw(im)
    # soft bottom inner shade + top highlight
    shade=canvas(); sd=ImageDraw.Draw(shade)
    sd.rounded_rectangle([14*S,14*S,82*S,82*S],radius=rad,fill=None,outline=(76,52,150,110),width=2*S)
    shade=shade.filter(ImageFilter.GaussianBlur(1.6*S)); im=Image.alpha_composite(im,Image.composite(shade,canvas(),mask))
    d=ImageDraw.Draw(im)
    # top-left glossy highlight
    gloss=canvas(); gd=ImageDraw.Draw(gloss)
    gd.ellipse([22*S,17*S,66*S,43*S],fill=(255,255,255,36))
    gloss=gloss.filter(ImageFilter.GaussianBlur(3*S)); im=Image.alpha_composite(im,Image.composite(gloss,canvas(),mask))
    d=ImageDraw.Draw(im)
    # rim light
    d.arc([17*S,15*S,79*S,80*S],start=196,end=256,fill=(255,255,255,72),width=2*S)
    return im

def sparkle(d, cx, cy, r, color=(255,250,220,235)):
    # 4-point star
    pts=[]
    for i in range(8):
        ang=math.pi/2*i - math.pi/2
        rr=r if i%2==0 else r*0.28
        pts.append((cx+rr*math.cos(ang), cy+rr*math.sin(ang)))
    d.polygon(pts,fill=color)

def shadow(base, drawfn, blur=3*S, alpha=80):
    sh=canvas(); d=ImageDraw.Draw(sh); drawfn(d,(58,34,104,alpha))
    sh=sh.filter(ImageFilter.GaussianBlur(blur)); return Image.alpha_composite(base,sh)

def hexc(h,a=255): h=h.lstrip('#'); return (int(h[0:2],16),int(h[2:4],16),int(h[4:6],16),a)

# ---------------- honeypot ----------------
def make_honeypot():
    im=tile()
    def body_shadow(d,c):
        d.ellipse([22*S,68*S,74*S,84*S],fill=c)
    im=shadow(im,body_shadow,3*S,95)
    d=ImageDraw.Draw(im)
    # jar body (cream ceramic with amber honey belly)
    def jar_mask(): 
        m=Image.new('L',(W,W),0); dm=ImageDraw.Draw(m)
        dm.rounded_rectangle([24*S,34*S,72*S,78*S],radius=18*S,fill=255)
        dm.rounded_rectangle([20*S,50*S,76*S,80*S],radius=20*S,fill=255)
        dm.rounded_rectangle([26*S,32*S,70*S,46*S],radius=8*S,fill=255)
        return m
    jm=jar_mask()
    # fill gradient
    jar=Image.new('RGBA',(W,W)); jd=ImageDraw.Draw(jar)
    # body cream
    jd.rectangle([0,0,W,W],fill=(255,247,231,255))
    # honey lower part gradient amber
    hg=vgrad((W,W),(255,205,105),(232,150,63)); jar.paste(hg,(0,0))
    # mask honey to lower jar area (y>50 with wavy top)
    hm=Image.new('L',(W,W),0); hd=ImageDraw.Draw(hm)
    hd.rectangle([0,51*S,W,W],fill=255)
    hd.ellipse([20*S,43*S,40*S,55*S],fill=255)
    hd.ellipse([36*S,46*S,58*S,58*S],fill=255)
    hd.ellipse([56*S,43*S,78*S,55*S],fill=255)
    # combine cream+Honey: start cream, paste honey where hm & jm
    full=Image.new('RGBA',(W,W),(255,246,228,255))
    honey=Image.new('RGBA',(W,W)); honey.paste(vgrad((W,W),(255,212,118),(234,158,70)),(0,0))
    full.paste(honey,(0,0),Image.composite(hm,Image.new('L',(W,W),0),jm))
    im.paste(full,(0,0),jm)
    d=ImageDraw.Draw(im)
    # outline jar
    d.rounded_rectangle([24*S,34*S,72*S,78*S],radius=18*S,outline=(74,48,122,255),width=3*S)
    d.rounded_rectangle([20*S,50*S,76*S,80*S],radius=20*S,outline=(74,48,122,255),width=3*S)
    # erase inner outline top? draw rim overlay instead
    # top rim / lid
    d.rounded_rectangle([24*S,24*S,72*S,38*S],radius=8*S,fill=(255,233,176,255),outline=(74,48,122,255),width=3*S)
    d.rounded_rectangle([30*S,20*S,66*S,29*S],radius=5*S,fill=(255,213,120,255),outline=(74,48,122,255),width=3*S)
    # highlight on lid and jar
    d.rounded_rectangle([31*S,25*S,50*S,28*S],radius=2*S,fill=(255,255,255,130))
    d.arc([29*S,58*S,52*S,74*S],start=120,end=210,fill=(255,255,255,160),width=3*S)
    # honey drip on rim
    d.rounded_rectangle([55*S,37*S,62*S,50*S],radius=4*S,fill=(255,194,84,255),outline=(154,96,38,255),width=2*S)
    d.ellipse([51*S,46*S,66*S,54*S],fill=(255,194,84,255))
    # tiny honeycomb hex mark? no text; add small amber drop beside jar and sparkle
    d.ellipse([74*S,60*S,80*S,68*S],fill=(255,215,120,255),outline=(74,48,122,200),width=2*S)
    sparkle(d, 77*S, 28*S, 6*S, (255,251,228,240)); sparkle(d, 21*S, 32*S, 4*S, (255,251,228,220))
    return im.resize((96,96),Image.LANCZOS)

# ---------------- index cards ----------------
def make_index():
    im=tile()
    def sh(d,c):
        d.rounded_rectangle([24*S,29*S,78*S,79*S],radius=10*S,fill=c)
    im=shadow(im,sh,3*S,95)
    d=ImageDraw.Draw(im)
    out=(74,48,122,255)
    # back card (lavender) tilted suggestion via offsets
    d.rounded_rectangle([25*S,21*S,70*S,68*S],radius=9*S,fill=(205,190,243,255),outline=out,width=3*S)
    # card tabs at top
    d.rounded_rectangle([29*S,16*S,42*S,26*S],radius=5*S,fill=(255,214,124,255),outline=out,width=3*S)
    d.rounded_rectangle([45*S,16*S,58*S,26*S],radius=5*S,fill=(255,238,198,255),outline=out,width=3*S)
    # middle card
    d.rounded_rectangle([31*S,30*S,75*S,75*S],radius=9*S,fill=(246,240,255,255),outline=out,width=3*S)
    # front card
    d.rounded_rectangle([20*S,41*S,69*S,84*S],radius=10*S,fill=(255,244,224,255),outline=out,width=3*S)
    # front card accent header
    d.rounded_rectangle([24*S,45*S,65*S,54*S],radius=4*S,fill=(255,213,120,255))
    # card lines
    for y,w in [(60,34),(66,28),(72,22)]:
        d.rounded_rectangle([26*S,y*S,(26+w)*S,(y+3)*S],radius=2*S,fill=(123,104,185,210))
    # small amber dot/bullet left of lines
    d.ellipse([23*S,60*S,27*S,64*S],fill=(240,169,90,255))
    # ring holes top
    d.ellipse([24*S,35*S,29*S,40*S],fill=(111,84,192,255),outline=out,width=2*S)
    d.ellipse([33*S,35*S,38*S,40*S],fill=(111,84,192,255),outline=out,width=2*S)
    # sparkle
    sparkle(d, 78*S, 24*S, 6*S, (255,251,228,240)); sparkle(d, 19*S, 31*S, 4*S, (255,251,228,220))
    return im.resize((96,96),Image.LANCZOS)

os.makedirs(OUT,exist_ok=True)
for name,fn in [('icon-tool-honeypot.png',make_honeypot),('icon-ui-index.png',make_index)]:
    im=fn(); im.save(os.path.join(OUT,name)); print(name, im.size, im.mode)
