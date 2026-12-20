import json, os, re, urllib.request
from PIL import Image
from fpdf import FPDF

SP = os.path.dirname(os.path.abspath(__file__))
IMGDIR = os.path.join(SP, "catimgs")  # image cache; os.makedirs(IMGDIR, exist_ok=True)
HERO = os.path.join(SP, "hero.webp")
GREEN=(122,142,74); DARK=(45,70,0); GREY=(90,90,90)
DATA=json.load(open(os.path.join(SP,"catalog-data.json"),encoding="utf-8"))["sections"]

_imgcache={}
def fetch(url):
    if not url: return None
    if url in _imgcache: return _imgcache[url]
    if os.path.isabs(url) and os.path.exists(url):
        try:
            im=Image.open(url).convert("RGBA"); bg=Image.new("RGBA",im.size,(255,255,255,255)); bg.alpha_composite(im)
            png=os.path.join(IMGDIR,"hero.png"); bg.convert("RGB").save(png,"PNG"); _imgcache[url]=png; return png
        except Exception: _imgcache[url]=None; return None
    key=re.sub(r'[^a-zA-Z0-9]','_',url)[-60:]+".img"; dest=os.path.join(IMGDIR,key)
    if not (os.path.exists(dest) and os.path.getsize(dest)>0):
        full=url if url.startswith("http") else ("https://lavagueimport.com"+url)
        try:
            req=urllib.request.Request(full,headers={"User-Agent":"Mozilla/5.0"}); data=urllib.request.urlopen(req,timeout=30).read()
            if len(data)<200: _imgcache[url]=None; return None
            open(dest,"wb").write(data)
        except Exception: _imgcache[url]=None; return None
    try:
        im=Image.open(dest).convert("RGBA"); bg=Image.new("RGBA",im.size,(255,255,255,255)); bg.alpha_composite(im)
        rgb=bg.convert("RGB"); m=360/max(rgb.size)
        if m<1: rgb=rgb.resize((max(1,int(rgb.width*m)),max(1,int(rgb.height*m))))
        jpg=dest+".jpg"; rgb.save(jpg,"JPEG",quality=78); _imgcache[url]=jpg; return jpg
    except Exception: _imgcache[url]=None; return None

def s(t):
    if t is None: return ""
    r=str(t)
    for a,b in [("×","x"),("·","-"),("–","-"),("—","-"),("’","'"),("“","\""),("”","\""),("ё","e"),("é","e"),("è","e"),("ï","i"),("ô","o"),("â","a"),("ç","c")]:
        r=r.replace(a,b)
    return r.encode("latin-1","replace").decode("latin-1")

def clean_name(n):
    n=re.sub(r'\s*\d+l\*\d+.*$','',n,flags=re.I); n=re.sub(r'\s+\d+(\.\d+)?\s*(l|ml|kg|g)\s*$','',n,flags=re.I)
    return n.strip()

class Cat(FPDF):
    def footer(self):
        if self.page_no()<=2: return
        self.set_y(-12); self.set_fill_color(*GREEN); self.set_text_color(255,255,255); self.set_font("Helvetica","B",10)
        self.set_x(0); self.cell(26,8,f"  {self.page_no()-2:02d}",align="L",fill=True)
    def banner(self,text):
        self.set_fill_color(*GREEN); self.set_text_color(255,255,255); self.set_font("Helvetica","B",18)
        self.set_xy(12,self.get_y()); self.cell(self.epw,12,s(text),align="C",fill=True,new_x="LMARGIN",new_y="NEXT"); self.ln(4)

def build(tocpages):
    pdf=Cat(orientation="P",unit="mm",format="Letter"); pdf.set_auto_page_break(False); pdf.set_margins(12,12,12)
    startpage={}
    # cover
    pdf.add_page()
    pdf.set_text_color(*DARK); pdf.set_font("Times","B",46); pdf.set_xy(0,55); pdf.cell(pdf.w,20,"La Vague Imports",align="C")
    pdf.set_font("Times","I",17); pdf.set_xy(0,80); pdf.set_text_color(*GREY); pdf.cell(pdf.w,10,"Bringing Moroccan tastes to the States",align="C")
    pdf.set_draw_color(*GREEN); pdf.set_line_width(1.2); pdf.line(60,100,pdf.w-60,100)
    h=fetch(HERO)
    if h:
        im=Image.open(h); w=pdf.w; hh=w*im.height/im.width; pdf.image(h,x=0,y=pdf.h-hh-8,w=w)
    # TOC
    pdf.add_page(); pdf.set_text_color(*DARK); pdf.set_font("Times","",22); pdf.set_xy(0,20); pdf.cell(pdf.w,10,"TABLE OF CONTENTS",align="C"); pdf.ln(16)
    pdf.set_x(26)
    for sec in DATA:
        pg=tocpages.get(sec["key"])
        pdf.set_font("Helvetica","",12); pdf.set_text_color(60,60,60); pdf.set_x(28)
        pdf.cell(pdf.epw-44,8,s(sec["title"]))
        pdf.set_font("Helvetica","B",11); pdf.set_text_color(*DARK)
        pdf.cell(16,8,(str(pg) if pg else ""),align="R",new_x="LMARGIN",new_y="NEXT")
    # sections
    for sec in DATA:
        pdf.add_page(); pdf.banner(sec["title"]); startpage[sec["key"]]=pdf.page_no()-2
        # grid
        COLS=3; cellw=pdf.epw/COLS; imgsz=34; rowh=56; col=0; rowtop=pdf.get_y()
        for p in sec["grid"]:
            if col==0:
                rowtop=pdf.get_y()
                if rowtop+rowh>pdf.h-16:
                    pdf.add_page(); pdf.banner(sec["title"]); rowtop=pdf.get_y()
            x=12+col*cellw
            img=fetch(p.get("imageUrl"))
            if img:
                try:
                    im=Image.open(img); ar=im.height/im.width; w=imgsz; hh=imgsz*ar
                    if hh>imgsz: hh=imgsz; w=imgsz/ar
                    pdf.image(img,x=x+(cellw-w)/2,y=rowtop,w=w,h=hh)
                except Exception: pass
            pdf.set_xy(x,rowtop+imgsz+2); pdf.set_font("Helvetica","B",8.3); pdf.set_text_color(*DARK)
            pdf.multi_cell(cellw-4,3.9,s(clean_name(p["name"]))[:70],align="C")
            pdf.set_x(x); skus=", ".join(v["sku"] for v in p["variants"][:5] if v["sku"])
            pdf.set_font("Helvetica","B",7.3); pdf.set_text_color(*GREEN); pdf.multi_cell(cellw-4,3.4,"SKU: "+s(skus),align="C")
            pdf.set_x(x)
            caps=[]
            for v in p["variants"][:5]:
                caps.append(s(v["name"])+(f" x{v['unitsPerCase']}" if v.get("unitsPerCase") else ""))
            pdf.set_font("Helvetica","",6.8); pdf.set_text_color(*GREY); pdf.multi_cell(cellw-4,3.2," | ".join(caps),align="C")
            col+=1
            if col==COLS: col=0; pdf.set_y(rowtop+rowh)
            else: pdf.set_y(rowtop)
        # big-lists
        for big in sec["big"]:
            if sec["grid"] or sec["big"].index(big)>0: pdf.add_page(); pdf.banner(sec["title"])
            img=fetch(big.get("imageUrl"))
            if img:
                try:
                    im=Image.open(img); w=52; hh=w*im.height/im.width
                    if hh>62: hh=62; w=hh*im.width/im.height
                    pdf.image(img,x=(pdf.w-w)/2,y=pdf.get_y(),w=w); pdf.set_y(pdf.get_y()+hh+2)
                except Exception: pass
            pdf.set_font("Helvetica","B",15); pdf.set_text_color(*DARK); pdf.cell(pdf.epw,8,s(big["name"]),align="C",new_x="LMARGIN",new_y="NEXT")
            if big.get("note"):
                pdf.set_font("Helvetica","B",11); pdf.set_text_color(*GREEN); pdf.cell(pdf.epw,6,s(big["note"]),align="C",new_x="LMARGIN",new_y="NEXT")
            pdf.ln(3)
            vs=big["variations"]; n=len(vs); C=3; per=(n+C-1)//C; colw=pdf.epw/C; listtop=pdf.get_y()
            for c in range(C):
                y=listtop
                for i in range(c*per,min((c+1)*per,n)):
                    v=vs[i]; pdf.set_xy(12+c*colw,y)
                    pdf.set_font("Helvetica","",6.6); pdf.set_text_color(40,40,40)
                    pdf.cell(6,4.0,f"{i+1}.")
                    pdf.cell(colw-26,4.0,s(v["name"])[:40])
                    pdf.set_font("Helvetica","B",6.2); pdf.set_text_color(*GREEN); pdf.cell(20,4.0,s(v["sku"]),align="R")
                    y+=4.0
    return pdf,startpage

# two-pass for TOC page numbers
_,pages=build({})
pdf,_=build(pages)
out=os.path.join(SP,"..","La Vague Catalog.pdf")
pdf.output(out); print("saved",out,os.path.getsize(out)//1024//1024,"MB","pages",pdf.page_no())
