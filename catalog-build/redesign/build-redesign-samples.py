import json, os, re, urllib.request
from PIL import Image
from fpdf import FPDF
from pypdf import PdfReader, PdfWriter
from pypdf.generic import (DictionaryObject, ArrayObject, NameObject, TextStringObject, NumberObject, FloatObject, BooleanObject)

SP=os.path.dirname(os.path.abspath(__file__)); IMG=os.path.join(SP,"catimgs"); os.makedirs(IMG,exist_ok=True)
FD=os.path.join(SP,"fonts")
HERO=os.path.join(SP,"hero.webp")
if not os.path.exists(HERO): HERO=os.path.join(SP,"..","catalog-build","hero.webp") if os.path.exists(os.path.join(SP,"..","catalog-build","hero.webp")) else None
# palette
OLIVE=(70,85,54); MUTED=(129,147,79); CHAR=(37,37,37); IVORY=(250,248,243); LINE=(205,208,195)

_c={}
def fetch(url):
    if not url: return None
    if url in _c: return _c[url]
    if os.path.isabs(url) and os.path.exists(url):
        try:
            im=Image.open(url).convert("RGB"); p=os.path.join(IMG,"hero.jpg"); im.save(p,"JPEG",quality=85); _c[url]=p; return p
        except Exception: _c[url]=None; return None
    key=re.sub(r'[^a-zA-Z0-9]','_',url)[-60:]+".i"; dest=os.path.join(IMG,key)
    if not(os.path.exists(dest) and os.path.getsize(dest)>0):
        full=url if url.startswith("http") else ("https://lavagueimport.com"+url)
        try:
            d=urllib.request.urlopen(urllib.request.Request(full,headers={"User-Agent":"Mozilla/5.0"}),timeout=30).read()
            if len(d)<200: _c[url]=None; return None
            open(dest,"wb").write(d)
        except Exception: _c[url]=None; return None
    try:
        im=Image.open(dest).convert("RGBA"); bg=Image.new("RGBA",im.size,(255,255,255,255)); bg.alpha_composite(im)
        rgb=bg.convert("RGB"); m=560/max(rgb.size)
        if m<1: rgb=rgb.resize((int(rgb.width*m),int(rgb.height*m)))
        j=dest+".jpg"; rgb.save(j,"JPEG",quality=82); _c[url]=j; return j
    except Exception: _c[url]=None; return None

def s(t):
    if t is None: return ""
    r=str(t)
    for a,b in [("×","x"),("·"," - "),("–","-"),("—","-"),("’","'"),("“","\""),("”","\"")]:
        r=r.replace(a,b)
    return r
# (Inter/Playfair are unicode TTF, so most chars are fine; keep × -> x for tidiness)

FIELDS=[]
class Cat(FPDF):
    def header(self):
        self.set_fill_color(*IVORY); self.rect(0,0,self.w,self.h,"F")
    def footer(self):
        if self.page_no()<=1: return
        self.set_y(-11); self.set_font("Inter","",8); self.set_text_color(*MUTED)
        self.cell(self.w-28,6,f"La Vague Imports",align="L")
        self.set_x(-28); self.cell(16,6,str(self.page_no()-1),align="R")

pdf=Cat(orientation="P",unit="mm",format="Letter"); pdf.set_auto_page_break(False); pdf.set_margins(14,14,14)
for nm,st,fn in [("Playfair","B","Playfair-Bold.ttf"),("Playfair","","Playfair-SemiBold.ttf"),
                 ("Inter","","Inter-Regular.ttf"),("Inter","B","Inter-SemiBold.ttf"),("InterMed","","Inter-Medium.ttf")]:
    pdf.add_font(nm,st,os.path.join(FD,fn))
M=14; EPW=pdf.w-2*M

def casebox(x,y,w,h,sku,idx):
    pdf.set_draw_color(*MUTED); pdf.set_line_width(0.3); pdf.rect(x,y,w,h)
    FIELDS.append({"page":pdf.page_no(),"x":x,"y":y,"w":w,"h":h,"name":f"cases_{idx}_{re.sub(r'[^A-Za-z0-9]','',sku or 'x')[:16]}"})

def heading(kicker,title):
    pdf.set_xy(M,18); pdf.set_font("Inter","B",10); pdf.set_text_color(*MUTED); pdf.cell(EPW,5,kicker.upper(),new_x="LMARGIN",new_y="NEXT")
    pdf.set_x(M); pdf.set_font("Playfair","B",30); pdf.set_text_color(*OLIVE); pdf.cell(EPW,13,title,new_x="LMARGIN",new_y="NEXT")
    pdf.set_draw_color(*OLIVE); pdf.set_line_width(0.6); pdf.line(M,pdf.get_y()+1,M+38,pdf.get_y()+1); pdf.ln(7)

idx=[0]
def nid(): idx[0]+=1; return idx[0]

# ---------- COVER ----------
pdf.add_page()
pdf.set_font("Playfair","B",52); pdf.set_text_color(*OLIVE); pdf.set_xy(0,48); pdf.cell(pdf.w,22,"La Vague Imports",align="C")
pdf.set_font("Inter","",15); pdf.set_text_color(*CHAR); pdf.set_xy(0,74); pdf.cell(pdf.w,8,"Bringing Moroccan tastes to the States",align="C")
pdf.set_draw_color(*MUTED); pdf.set_line_width(0.5); pdf.line(pdf.w/2-28,92,pdf.w/2+28,92)
pdf.set_font("Inter","B",11); pdf.set_text_color(*MUTED); pdf.set_xy(0,99); pdf.cell(pdf.w,6,"WHOLESALE CATALOGUE  &  ORDER FORM",align="C")
h=fetch(HERO)
if h:
    im=Image.open(h); w=pdf.w; hh=w*im.height/im.width; pdf.image(h,x=0,y=pdf.h-hh-6,w=w)

# ---------- STANDARD GRID (Couscous & Pasta) ----------
cat=json.load(open(os.path.join(SP,"catalog-data.json"),encoding="utf-8"))["sections"]
pasta=next(s0 for s0 in cat if s0["key"]=="pasta")["grid"][:9]
pdf.add_page(); heading("Pantry","Couscous & Pasta")
COLS=3; cw=EPW/COLS; imgsz=50; rowh=78; col=0; top=pdf.get_y()
for p in pasta:
    if col==0: top=pdf.get_y()
    x=M+col*cw
    im=fetch(p.get("imageUrl"))
    if im:
        try:
            I=Image.open(im); ar=I.height/I.width; w=imgsz; hh=imgsz*ar
            if hh>imgsz: hh=imgsz; w=imgsz/ar
            pdf.image(im,x=x+(cw-w)/2,y=top,w=w,h=hh)
        except Exception: pass
    yy=top+imgsz+2
    pdf.set_xy(x,yy); pdf.set_font("Inter","B",8.5); pdf.set_text_color(*MUTED)
    pdf.cell(cw-4,4,(p.get("brand") or "").upper()[:26])
    yy+=4.2; pdf.set_xy(x,yy); pdf.set_font("Inter","B",11.5); pdf.set_text_color(*CHAR)
    nm=re.sub(r'\s+\d+.*$','',p["name"]).strip()
    pdf.multi_cell(cw-4,4.6,s(nm)[:46]); yy=pdf.get_y()+1
    v=p["variants"][0]
    spec=f"{v['name']}" + (f"  -  {v['upc']} per case" if v.get("upc") else "")
    pdf.set_xy(x,yy); pdf.set_font("Inter","",9.3); pdf.set_text_color(*CHAR); pdf.cell(cw-4,4.2,s(spec)); yy+=4.4
    pdf.set_xy(x,yy); pdf.set_font("Inter","",8.6); pdf.set_text_color(*MUTED); pdf.cell(cw-20,4.2,"SKU "+s(v["sku"]))
    pdf.set_font("Inter","B",8.6); pdf.set_text_color(*OLIVE); pdf.set_xy(x+cw-26,yy); pdf.cell(12,4.2,"Cases",align="R")
    casebox(x+cw-13,yy-0.5,11,5,v["sku"],nid())
    col+=1
    if col==COLS: col=0; pdf.set_y(top+rowh)
    else: pdf.set_y(top)

# ---------- SMALL FAMILY (El Ouazzania) ----------
oil=next(s0 for s0 in cat if s0["key"]=="oliveoil")["grid"]
ouaz=[p for p in oil if "ouazzania" in (p["name"]+" "+(p.get("brand") or "")).lower()]
pdf.add_page(); heading("Olive Oil","El Ouazzania")
pdf.set_x(M); pdf.set_font("InterMed","",11); pdf.set_text_color(*CHAR)
pdf.multi_cell(EPW,5,"Cold-pressed Moroccan olive oil. One family, multiple sizes - each its own SKU and case pack."); pdf.ln(3)
COLS=3; cw=EPW/COLS; imgsz=56; rowh=92; col=0; top=pdf.get_y()
for p in ouaz[:6]:
    if col==0: top=pdf.get_y()
    x=M+col*cw
    im=fetch(p.get("imageUrl"))
    if im:
        try:
            I=Image.open(im); ar=I.height/I.width; w=imgsz; hh=imgsz*ar
            if hh>imgsz: hh=imgsz; w=imgsz/ar
            pdf.image(im,x=x+(cw-w)/2,y=top,w=w,h=hh)
        except Exception: pass
    yy=top+imgsz+2
    pdf.set_xy(x,yy); pdf.set_font("Inter","B",11.5); pdf.set_text_color(*CHAR)
    nm=re.sub(r'(?i)\bel ouazzania\b','',p["name"]); nm=re.sub(r'\s+\d+l.*$','',nm).strip() or "Olive Oil"
    pdf.multi_cell(cw-4,4.6,s(nm)[:40]); yy=pdf.get_y()+1
    for v in p["variants"][:3]:
        spec=f"{v['name']}"+(f"  -  {v['upc']}/case" if v.get("upc") else "")
        pdf.set_xy(x,yy); pdf.set_font("Inter","",9.2); pdf.set_text_color(*CHAR); pdf.cell(cw-4,4.2,s(spec)); yy+=4.2
        pdf.set_xy(x,yy); pdf.set_font("Inter","",8.4); pdf.set_text_color(*MUTED); pdf.cell(cw-22,4.2,"SKU "+s(v["sku"]))
        pdf.set_font("Inter","B",8.2); pdf.set_text_color(*OLIVE); pdf.set_xy(x+cw-26,yy); pdf.cell(12,4.2,"Cases",align="R")
        casebox(x+cw-13,yy-0.5,11,4.6,v["sku"],nid()); yy+=5.4
    col+=1
    if col==COLS: col=0; pdf.set_y(top+rowh)
    else: pdf.set_y(top)

# ---------- LARGE FAMILY helper ----------
def big_family(kicker,title,repimg,groups,note=None):
    ITEM_H=8.6; SUB_H=9.0; PER_PAGE=22; cw=EPW/2
    blocks=[]
    for g in groups:
        blocks.append(("sub",g["sub"]))
        for it in g["items"]: blocks.append(("item",it))
    # paginate ~PER_PAGE items/page
    pages=[]; cur=[]; n=0
    for b in blocks:
        cur.append(b)
        if b[0]=="item":
            n+=1
            if n>=PER_PAGE: pages.append(cur); cur=[]; n=0
    if cur: pages.append(cur)
    # push a trailing subhead (orphan) to next page
    for i in range(len(pages)-1):
        while pages[i] and pages[i][-1][0]=="sub":
            pages[i+1].insert(0,pages[i].pop())
    def bh(b): return SUB_H if b[0]=="sub" else ITEM_H
    def draw_sub(x,y,text):
        pdf.set_xy(x,y+1); pdf.set_font("Playfair","",13); pdf.set_text_color(*OLIVE); pdf.cell(cw-4,6,text)
        pdf.set_draw_color(*LINE); pdf.set_line_width(0.3); pdf.line(x,y+7.6,x+cw-6,y+7.6)
    def draw_item(x,y,it):
        pdf.set_xy(x,y); pdf.set_font("Inter","B",10); pdf.set_text_color(*CHAR); pdf.cell(cw-34,5,s(it["label"])[:34])
        pdf.set_font("Inter","",8.2); pdf.set_text_color(*MUTED)
        spec=(it.get("size") or "")+(f" - {it['upc']}/cs" if it.get("upc") else "")
        pdf.set_xy(x,y+4.4); pdf.cell(cw-34,3.6,s(spec)[:28]+("   SKU "+s(it["sku"]) if it.get("sku") else ""))
        pdf.set_font("Inter","B",7.6); pdf.set_text_color(*OLIVE); pdf.set_xy(x+cw-24,y); pdf.cell(9,4,"Cases",align="R")
        casebox(x+cw-14,y+0.2,11,5,it.get("sku"),nid())
    for pi,pb in enumerate(pages):
        pdf.add_page(); heading(kicker, title if pi==0 else title+" (cont.)")
        colStart=pdf.get_y()
        if pi==0:
            ytop=colStart; himg=fetch(repimg)
            if himg:
                try:
                    I=Image.open(himg); w=38; hh=w*I.height/I.width
                    if hh>42: hh=42; w=hh*I.width/I.height
                    pdf.image(himg,x=M,y=ytop,w=w)
                except Exception: pass
            pdf.set_xy(M+46,ytop+2); pdf.set_font("InterMed","",10.5); pdf.set_text_color(*CHAR)
            if note: pdf.multi_cell(EPW-48,4.8,note)
            colStart=max(pdf.get_y(), ytop+44)+2
        # balance columns by height
        total=sum(bh(b) for b in pb); acc=0; split=len(pb)
        for i,b in enumerate(pb):
            if acc>=total/2: split=i; break
            acc+=bh(b)
        if split>0 and pb[split-1][0]=="sub": split-=1
        if split<=0: split=1
        for ci,colblocks in enumerate([pb[:split], pb[split:]]):
            x=M+ci*cw; y=colStart
            for b in colblocks:
                if b[0]=="sub": draw_sub(x,y,b[1]); y+=SUB_H
                else: draw_item(x,y,b[1]); y+=ITEM_H

# Morocolives
moro=json.load(open(os.path.join(SP,"cat-morocolives.json"),encoding="utf-8"))
def moro_sub(n):
    l=n.lower()
    if "kalamata" in l: return "Kalamata Olives"
    if "oil cured" in l or "black" in l: return "Black & Oil-Cured"
    if "harissa" in l or "preserved lemon" in l or "gherkin" in l or "giardiniera" in l or "pepper" in l or "stuffed" in l: return "Specialty & Condiments"
    if "mix" in l or "mediterranean" in l or "moroccan mix" in l: return "Mixed Olives"
    return "Green Olives"
mg={}
for v in moro["variants"]:
    mg.setdefault(moro_sub(v["name"]),[]).append(v)
order=["Green Olives","Kalamata Olives","Black & Oil-Cured","Mixed Olives","Specialty & Condiments"]
mgroups=[{"sub":k,"items":[{"label":re.sub(r'\s*-\s*Case of.*$','',re.sub(r'·.*$','',x["name"])).strip(),"size":None,"upc":None,"sku":x["sku"]} for x in mg[k]]} for k in order if k in mg]
big_family("Olives","Morocolives", moro.get("imageUrl"), mgroups,
           "Moroccan olives in 40+ varieties - green, Kalamata, black, mixed and specialty. Each variety has its own SKU; enter cases to order.")

# Marrakesh & Al Tayeb
sp=json.load(open(os.path.join(SP,"spice-redesign.json"),encoding="utf-8"))
def rep(coll):
    for g in coll["groups"]:
        for it in g["items"]:
            if it.get("imageUrl"): return it["imageUrl"]
    return None
def fixsize(sz):  # Marrakesh sizes stored as "12.8 oz" (case.unit) -> "8 oz"
    if sz is None: return None
    m=re.match(r'^12\.(\d+)\s*oz$', sz.strip());  return (m.group(1)+" oz") if m else sz
mk=sp["marrakech-natural-spices"]
for g in mk["groups"]:
    for it in g["items"]: it["size"]=fixsize(it["size"])
big_family("Spice & Herbs","Marrakesh Natural Spices", rep(mk), mk["groups"],
           "100+ natural spices, herbs and blends - whole, ground, peppers, blends, salts and specialty. 8 oz jars, 12 per case.")
ty=sp["al-tayyib"]
big_family("Spice & Herbs","Al Tayeb", rep(ty), ty["groups"],
           "Tayeb spices, herbs and blends from Tunisia. Each variety its own SKU and case pack.")

tmp=os.path.join(SP,"_redesign_tmp.pdf"); pdf.output(tmp)
# add Cases form fields
PT=72/25.4; PH=792.0
w=PdfWriter(clone_from=PdfReader(tmp)); root=w._root_object
helv=w._add_object(DictionaryObject({NameObject("/Type"):NameObject("/Font"),NameObject("/Subtype"):NameObject("/Type1"),NameObject("/BaseFont"):NameObject("/Helvetica")}))
acro=DictionaryObject({NameObject("/Fields"):ArrayObject(),NameObject("/NeedAppearances"):BooleanObject(True),
  NameObject("/DA"):TextStringObject("/Helv 9 Tf 0 g"),NameObject("/DR"):DictionaryObject({NameObject("/Font"):DictionaryObject({NameObject("/Helv"):helv})})})
root[NameObject("/AcroForm")]=w._add_object(acro); ar=root["/AcroForm"].get_object()
for f in FIELDS:
    pi=f["page"]-1
    if pi<0 or pi>=len(w.pages): continue
    pg=w.pages[pi]; x0=f["x"]*PT; x1=(f["x"]+f["w"])*PT; yt=PH-f["y"]*PT; yb=PH-(f["y"]+f["h"])*PT
    fld=DictionaryObject({NameObject("/FT"):NameObject("/Tx"),NameObject("/T"):TextStringObject(f["name"]),NameObject("/V"):TextStringObject(""),
      NameObject("/Ff"):NumberObject(0),NameObject("/Subtype"):NameObject("/Widget"),
      NameObject("/Rect"):ArrayObject([FloatObject(x0),FloatObject(yb),FloatObject(x1),FloatObject(yt)]),
      NameObject("/DA"):TextStringObject("/Helv 9 Tf 0 g"),NameObject("/F"):NumberObject(4),NameObject("/P"):pg.indirect_reference,NameObject("/Q"):NumberObject(1)})
    ref=w._add_object(fld)
    if "/Annots" in pg: pg[NameObject("/Annots")].append(ref)
    else: pg[NameObject("/Annots")]=ArrayObject([ref])
    ar[NameObject("/Fields")].append(ref)
out=r"C:\Users\La Vague\Desktop\La Vague Imports\La Vague Catalog REDESIGN SAMPLE.pdf"
with open(out,"wb") as fh: w.write(fh)
print("saved",out,os.path.getsize(out)//1024,"KB","pages",len(w.pages),"fields",len(FIELDS))
