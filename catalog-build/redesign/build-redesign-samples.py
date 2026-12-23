import json, os, re, urllib.request
from PIL import Image
from fpdf import FPDF
from pypdf import PdfReader, PdfWriter
from pypdf.generic import (DictionaryObject, ArrayObject, NameObject, TextStringObject, NumberObject, FloatObject, BooleanObject)

SP=os.path.dirname(os.path.abspath(__file__)); IMG=os.path.join(SP,"catimgs"); os.makedirs(IMG,exist_ok=True)
FD=os.path.join(SP,"fonts")
HERO=os.path.join(SP,"hero.webp")
if not os.path.exists(HERO):
    _alt=os.path.join(SP,"..","hero.webp")   # catalog-build/hero.webp
    HERO=_alt if os.path.exists(_alt) else None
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
        rgb=autocrop(bg.convert("RGB")); m=640/max(rgb.size)
        if m<1: rgb=rgb.resize((int(rgb.width*m),int(rgb.height*m)))
        j=dest+".jpg"; rgb.save(j,"JPEG",quality=84); _c[url]=j; return j
    except Exception: _c[url]=None; return None

def autocrop(im,thresh=243):
    # trim near-white border so the product fills the frame; keep a small pad
    try:
        g=im.convert("L"); mask=g.point(lambda p:255 if p<thresh else 0)
        bbox=mask.getbbox()
        if not bbox: return im
        pad=max(2,int(0.025*max(im.size)))
        x0=max(0,bbox[0]-pad); y0=max(0,bbox[1]-pad)
        x1=min(im.width,bbox[2]+pad); y1=min(im.height,bbox[3]+pad)
        if x1-x0<10 or y1-y0<10: return im
        return im.crop((x0,y0,x1,y1))
    except Exception: return im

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
# Spec 5 info block per SKU: BRAND / Product name / size - N/case / SKU / Cases box
cat=json.load(open(os.path.join(SP,"catalog-data.json"),encoding="utf-8"))["sections"]
pasta=next(s0 for s0 in cat if s0["key"]=="pasta")["grid"][:9]

def clean_name(nm,brand):
    x=nm or ""
    if brand: x=re.sub(re.escape(brand),"",x,flags=re.I)
    x=re.sub(r'\b\d+(\.\d+)?\s*(kg|g|l|ml|oz|lb)\b',"",x,flags=re.I)  # strip trailing size token
    x=re.sub(r'\b\d+\s*[x\u00d7]\s*\d+.*$',"",x,flags=re.I)
    x=re.sub(r'\s+'," ",x).strip(" -\u00b7")
    return x or (nm or "")

pdf.add_page(); heading("Pantry","Couscous & Pasta")
# fixed-offset cards: image box on top, text block at fixed y-offsets so rows never collide
COLS=3; cw=EPW/COLS; IMG_BOX=42; CARD_H=74; GUT=5; col=0; top=pdf.get_y()
def grid_card(x,top,p):
    im=fetch(p.get("imageUrl"))
    if im:
        try:
            I=Image.open(im); ar=I.height/I.width; w=IMG_BOX; hh=IMG_BOX*ar
            if hh>IMG_BOX: hh=IMG_BOX; w=IMG_BOX/ar
            pdf.image(im,x=x+(cw-GUT-w)/2,y=top+(IMG_BOX-hh)/2,w=w,h=hh)
        except Exception: pass
    tx=x; tw=cw-GUT
    brand=(p.get("brand") or "").strip()
    yb=top+IMG_BOX+3
    if brand:
        pdf.set_xy(tx,yb); pdf.set_font("Inter","B",7.8); pdf.set_text_color(*MUTED); pdf.cell(tw,3.6,brand.upper()[:28])
    # product name: fixed 2-line box starting just below brand slot
    pdf.set_xy(tx,yb+3.8); pdf.set_font("Inter","B",11); pdf.set_text_color(*CHAR)
    nm=s(clean_name(p["name"],brand))
    pdf.multi_cell(tw,4.5,(nm[:44]+("\u2026" if len(nm)>44 else "")),align="L")
    v=p["variants"][0]; size=s(v.get("name") or ""); pc=v.get("upc")
    pack=(f"{size}  \u00b7  {pc}/case" if pc else (f"{size}  \u00b7  case pack TBD" if size else "case pack TBD"))
    ys=top+IMG_BOX+18          # fixed, below the 2-line name box
    pdf.set_xy(tx,ys); pdf.set_font("InterMed","",9.2)
    (pdf.set_text_color(*CHAR) if pc else pdf.set_text_color(*MUTED)); pdf.cell(tw,4.2,pack)
    yk=ys+5.4
    pdf.set_xy(tx,yk); pdf.set_font("Inter","",8.2); pdf.set_text_color(*MUTED); pdf.cell(tw-18,4.4,"SKU "+s(v["sku"]))
    pdf.set_font("Inter","B",8); pdf.set_text_color(*OLIVE); pdf.set_xy(tx+tw-30,yk); pdf.cell(14,4.4,"Cases",align="R")
    casebox(tx+tw-15,yk-0.4,13,5.2,v["sku"],nid())
for p in pasta:
    if col==0: top=pdf.get_y()
    grid_card(M+col*cw, top, p)
    col+=1
    if col==COLS: col=0; pdf.set_y(top+CARD_H)
    else: pdf.set_y(top)

# ---------- SMALL FAMILY (El Ouazzania) ----------
# Curated lineup per owner (DB size fields are unreliable; SKU encodes the true size).
# Virgin: 1 L, 2 L   |   Extra Virgin: 2 L
oil=next(s0 for s0 in cat if s0["key"]=="oliveoil")["grid"]
def img_for_sku(sku):
    for p in oil:
        for v in p.get("variants",[]):
            if v.get("sku")==sku: return p.get("imageUrl")
    return None
OUAZ_FAM=[
    {"name":"Virgin Olive Oil","img":"HOV5","variants":[("1 L","HOV1"),("2 L","HOV2"),("5 L","HOV5")]},
    {"name":"Extra Virgin Olive Oil","img":"HOEV2","variants":[("2 L","HOEV2")]},
]
pdf.add_page(); heading("Olive Oil","El Ouazzania")
pdf.set_x(M); pdf.set_font("InterMed","",11); pdf.set_text_color(*CHAR)
pdf.multi_cell(EPW,5,"Cold-pressed Moroccan olive oil. One family, multiple sizes - each its own SKU and case pack."); pdf.ln(4)
COLS=3; cw=EPW/COLS; imgsz=58; col=0; top=pdf.get_y()
for p in OUAZ_FAM:
    x=M+col*cw
    im=fetch(img_for_sku(p["img"]))
    if im:
        try:
            I=Image.open(im); ar=I.height/I.width; w=imgsz; hh=imgsz*ar
            if hh>imgsz: hh=imgsz; w=imgsz/ar
            pdf.image(im,x=x+(cw-4-w)/2,y=top+(imgsz-hh)/2,w=w,h=hh)
        except Exception: pass
    yy=top+imgsz+3
    pdf.set_xy(x,yy); pdf.set_font("Inter","B",12); pdf.set_text_color(*CHAR)
    pdf.multi_cell(cw-4,5,s(p["name"])[:40]); yy=pdf.get_y()+1.5
    for size,sku in p["variants"]:
        pdf.set_xy(x,yy); pdf.set_font("InterMed","",10); pdf.set_text_color(*CHAR); pdf.cell(cw-4,4.4,f"{size}  \u00b7  case pack TBD"); yy+=4.6
        pdf.set_xy(x,yy); pdf.set_font("Inter","",8.4); pdf.set_text_color(*MUTED); pdf.cell(cw-24,4.4,"SKU "+s(sku))
        pdf.set_font("Inter","B",8.2); pdf.set_text_color(*OLIVE); pdf.set_xy(x+cw-28,yy); pdf.cell(13,4.4,"Cases",align="R")
        casebox(x+cw-14,yy-0.5,12,5,sku,nid()); yy+=6.4
    col+=1

# ---------- LARGE FAMILY helper (clean aligned-column table) ----------
# Columns: PRODUCT (name + SKU subline) | SIZE | PER CASE | CASES (fillable box, right)
def big_family(kicker,title,repimg,groups,note=None):
    NAME_W=108                 # product name column width
    SIZE_X=M+112               # size column
    CASE_X=M+146               # units-per-case column
    BOX_W=15; BOX_X=M+EPW-BOX_W # fillable Cases box, far right
    ROW_H=8.6; SUB_H=11.0; HDR_H=7.0
    BOTTOM=pdf.h-18            # keep clear of footer
    shade=[False]

    def col_header(y):
        pdf.set_font("Inter","B",7.5); pdf.set_text_color(*MUTED)
        pdf.set_xy(M,y);      pdf.cell(NAME_W,4,"PRODUCT")
        pdf.set_xy(SIZE_X,y); pdf.cell(32,4,"SIZE")
        pdf.set_xy(CASE_X,y); pdf.cell(30,4,"PER CASE")
        pdf.set_xy(BOX_X-18,y);pdf.cell(BOX_W+18,4,"CASES",align="R")
        pdf.set_draw_color(*OLIVE); pdf.set_line_width(0.5); pdf.line(M,y+5.4,M+EPW,y+5.4)

    def draw_sub(y,text):
        pdf.set_font("Playfair","",13.5); pdf.set_text_color(*OLIVE)
        pdf.set_xy(M,y+2.2); pdf.cell(EPW,6,text)
        pdf.set_draw_color(*LINE); pdf.set_line_width(0.3); pdf.line(M,y+9.2,M+EPW,y+9.2)

    def draw_item(y,it):
        if shade[0]:
            pdf.set_fill_color(244,242,233); pdf.rect(M-1.5,y-0.8,EPW+3,ROW_H,"F")
        shade[0]=not shade[0]
        # product name + SKU subline
        pdf.set_xy(M,y+0.3); pdf.set_font("Inter","B",10); pdf.set_text_color(*CHAR)
        pdf.cell(NAME_W,4.6,s(it["label"])[:60])
        if it.get("sku"):
            pdf.set_xy(M,y+4.6); pdf.set_font("Inter","",6.8); pdf.set_text_color(*MUTED)
            pdf.cell(NAME_W,3.4,"SKU "+s(it["sku"]))
        vy=y+2.0  # vertically center size/per-case against the two-line name
        pdf.set_font("InterMed","",9.5); pdf.set_text_color(*CHAR)
        pdf.set_xy(SIZE_X,vy); pdf.cell(32,4.6,s(it.get("size")) or "--")
        pc=it.get("upc"); pdf.set_xy(CASE_X,vy); pdf.cell(30,4.6,(str(pc) if pc else "--"))
        casebox(BOX_X,y+0.9,BOX_W,6,it.get("sku"),nid())

    # flatten groups into an ordered block stream, then flow across pages
    blocks=[]
    for g in groups:
        blocks.append(("sub",g["sub"]))
        for it in g["items"]: blocks.append(("item",it))

    y=[0.0]
    def start_page(cont):
        pdf.add_page(); heading(kicker, title if not cont else title+" (cont.)")
        yy=pdf.get_y()
        if not cont:
            himg=fetch(repimg)
            if himg:
                try:
                    I=Image.open(himg); w=38; hh=w*I.height/I.width
                    if hh>44: hh=44; w=hh*I.width/I.height
                    pdf.image(himg,x=M,y=yy,w=w)
                    pdf.set_xy(M+46,yy+2)
                except Exception: pdf.set_xy(M,yy)
            else: pdf.set_xy(M,yy)
            if note:
                pdf.set_font("InterMed","",10.5); pdf.set_text_color(*CHAR)
                pdf.multi_cell(EPW-48 if himg else EPW,4.8,note)
            yy=max(pdf.get_y(), (yy+46) if himg else pdf.get_y())+3
        col_header(yy); yy+=HDR_H+1.5
        y[0]=yy; shade[0]=False

    start_page(False)
    i=0
    while i<len(blocks):
        kind,payload=blocks[i]
        h=SUB_H if kind=="sub" else ROW_H
        # page break; never leave a subhead orphaned at the very bottom
        need=h+(ROW_H if kind=="sub" else 0)
        if y[0]+need>BOTTOM:
            start_page(True)
        if kind=="sub": draw_sub(y[0],payload); y[0]+=SUB_H
        else:           draw_item(y[0],payload); y[0]+=ROW_H
        i+=1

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
# Al Tayeb first; Marrakesh moved to the back of the catalog (owner request)
ty=sp["al-tayyib"]
big_family("Spice & Herbs","Al Tayeb", rep(ty), ty["groups"],
           "Tayeb spices, herbs and blends from Tunisia. Each variety its own SKU and case pack.")
big_family("Spice & Herbs","Marrakesh Natural Spices", rep(mk), mk["groups"],
           "100+ natural spices, herbs and blends - whole, ground, peppers, blends, salts and specialty. 8 oz jars, 12 per case.")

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
