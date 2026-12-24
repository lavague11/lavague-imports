#!/usr/bin/env python
# Full La Vague Imports wholesale catalogue + order form (redesigned).
# Reads live-DB dumps (catalog-data.json, spice-redesign.json, cat-morocolives.json)
# produced by scripts/dump-catalog-full.mjs / dump-spice-redesign.mjs / dump-morocolives.mjs.
# Renders: cover, clickable TOC + PDF bookmarks, order-form page, all grid sections
# (one card per sellable SKU), El Ouazzania small family, Morocolives / Al Tayeb big
# families, Marrakesh moved to the back, back cover. Every SKU gets a live Cases field.
import json, os, re, urllib.request
from PIL import Image
from fpdf import FPDF
from pypdf import PdfReader, PdfWriter
from pypdf.generic import (DictionaryObject, ArrayObject, NameObject, TextStringObject,
                           NumberObject, FloatObject, BooleanObject)

SP=os.path.dirname(os.path.abspath(__file__)); IMG=os.path.join(SP,"catimgs"); os.makedirs(IMG,exist_ok=True)
FD=os.path.join(SP,"fonts")
HERO=os.path.join(SP,"hero.webp")
if not os.path.exists(HERO):
    _alt=os.path.join(SP,"..","hero.webp")
    HERO=_alt if os.path.exists(_alt) else None
OLIVE=(70,85,54); MUTED=(129,147,79); CHAR=(37,37,37); IVORY=(250,248,243); LINE=(205,208,195)

SITE={"name":"La Vague Imports","email":"Sales@lavagueimport.com","phone":"646-396-0775",
      "web":"lavagueimport.com","addr":"120 Industrial Ave, Little Ferry, NJ 07643",
      "ig":"@lavagueimports","tagline":"Specialty food importer - New York & New Jersey"}

_c={}
def autocrop(im,thresh=243):
    try:
        g=im.convert("L"); mask=g.point(lambda p:255 if p<thresh else 0)
        bbox=mask.getbbox()
        if not bbox: return im
        pad=max(2,int(0.025*max(im.size)))
        x0=max(0,bbox[0]-pad); y0=max(0,bbox[1]-pad); x1=min(im.width,bbox[2]+pad); y1=min(im.height,bbox[3]+pad)
        if x1-x0<10 or y1-y0<10: return im
        return im.crop((x0,y0,x1,y1))
    except Exception: return im

def fetch(url,crop=True):
    if not url: return None
    ck=(url,crop)
    if ck in _c: return _c[ck]
    if os.path.isabs(url) and os.path.exists(url):
        try:
            im=Image.open(url).convert("RGB"); p=os.path.join(IMG,"hero.jpg"); im.save(p,"JPEG",quality=86); _c[ck]=p; return p
        except Exception: _c[ck]=None; return None
    key=re.sub(r'[^a-zA-Z0-9]','_',url)[-60:]+".i"; dest=os.path.join(IMG,key)
    if not(os.path.exists(dest) and os.path.getsize(dest)>0):
        full=url if url.startswith("http") else ("https://lavagueimport.com"+url)
        try:
            d=urllib.request.urlopen(urllib.request.Request(full,headers={"User-Agent":"Mozilla/5.0"}),timeout=30).read()
            if len(d)<200: _c[ck]=None; return None
            open(dest,"wb").write(d)
        except Exception: _c[ck]=None; return None
    try:
        im=Image.open(dest).convert("RGBA"); bg=Image.new("RGBA",im.size,(255,255,255,255)); bg.alpha_composite(im)
        rgb=bg.convert("RGB")
        if crop: rgb=autocrop(rgb)
        m=640/max(rgb.size)
        if m<1: rgb=rgb.resize((int(rgb.width*m),int(rgb.height*m)))
        j=dest+(".c.jpg" if crop else ".f.jpg"); rgb.save(j,"JPEG",quality=84); _c[ck]=j; return j
    except Exception: _c[ck]=None; return None

def s(t):
    if t is None: return ""
    r=str(t)
    for a,b in [("\u00d7","x"),("\u00b7"," - "),("\u2013","-"),("\u2014","-"),("\u2019","'"),("\u201c","\""),("\u201d","\"")]:
        r=r.replace(a,b)
    return r

def clean_name(nm,brand):
    x=nm or ""
    if brand: x=re.sub(re.escape(brand),"",x,flags=re.I)
    x=re.sub(r'\b\d+(\.\d+)?\s*(kg|g|l|ml|oz|lb)\b',"",x,flags=re.I)
    x=re.sub(r'\b\d+\s*[x\u00d7]\s*\d+.*$',"",x,flags=re.I)
    x=re.sub(r'\|.*?\|',"",x)
    x=re.sub(r'\s+'," ",x).strip(" -\u00b7")
    return x or (nm or "")

FIELDS=[]
NO_FOOTER=[False]
class Cat(FPDF):
    def header(self):
        self.set_fill_color(*IVORY); self.rect(0,0,self.w,self.h,"F")
    def footer(self):
        if self.page_no()<=1 or NO_FOOTER[0]: return
        self.set_y(-11); self.set_font("Inter","",8); self.set_text_color(*MUTED)
        self.cell(self.w-28,6,SITE["name"],align="L")
        self.set_x(-28); self.cell(16,6,str(self.page_no()),align="R")

pdf=Cat(orientation="P",unit="mm",format="Letter"); pdf.set_auto_page_break(False); pdf.set_margins(14,14,14)
pdf.set_title("La Vague Imports - Wholesale Catalogue & Order Form")
for nm,st,fn in [("Playfair","B","Playfair-Bold.ttf"),("Playfair","","Playfair-SemiBold.ttf"),
                 ("Inter","","Inter-Regular.ttf"),("Inter","B","Inter-SemiBold.ttf"),("InterMed","","Inter-Medium.ttf")]:
    pdf.add_font(nm,st,os.path.join(FD,fn))
M=14; EPW=pdf.w-2*M
idx=[0]
def nid(): idx[0]+=1; return idx[0]

def casebox(x,y,w,h,sku,idx,q=1,multiline=False):
    pdf.set_draw_color(*MUTED); pdf.set_line_width(0.3); pdf.rect(x,y,w,h)
    FIELDS.append({"page":pdf.page_no(),"x":x,"y":y,"w":w,"h":h,
                   "name":f"cases_{idx}_{re.sub(r'[^A-Za-z0-9]','',sku or 'x')[:16]}","q":q,"ml":multiline})

def textfield(x,y,w,h,name,q=0,multiline=False):
    pdf.set_draw_color(*MUTED); pdf.set_line_width(0.3); pdf.rect(x,y,w,h)
    FIELDS.append({"page":pdf.page_no(),"x":x,"y":y,"w":w,"h":h,"name":name,"q":q,"ml":multiline})

def heading(kicker,title):
    pdf.set_xy(M,18); pdf.set_font("Inter","B",10); pdf.set_text_color(*MUTED); pdf.cell(EPW,5,kicker.upper(),new_x="LMARGIN",new_y="NEXT")
    pdf.set_x(M); pdf.set_font("Playfair","B",30); pdf.set_text_color(*OLIVE); pdf.cell(EPW,13,title,new_x="LMARGIN",new_y="NEXT")
    pdf.set_draw_color(*OLIVE); pdf.set_line_width(0.6); pdf.line(M,pdf.get_y()+1,M+38,pdf.get_y()+1); pdf.ln(7)

SKUS=[]  # for QA: every rendered SKU
TOC=[]   # (level, title, page_no) recorded at each section start
def bookmark(title,level=0):
    pdf.start_section(title,level)          # PDF outline / bookmark
    TOC.append((level,title,pdf.page_no())) # clickable table of contents

# ---------------- COVER ----------------
pdf.add_page()
pdf.set_font("Playfair","B",52); pdf.set_text_color(*OLIVE); pdf.set_xy(0,48); pdf.cell(pdf.w,22,"La Vague Imports",align="C")
pdf.set_font("Inter","",15); pdf.set_text_color(*CHAR); pdf.set_xy(0,74); pdf.cell(pdf.w,8,"Bringing Moroccan tastes to the States",align="C")
pdf.set_draw_color(*MUTED); pdf.set_line_width(0.5); pdf.line(pdf.w/2-28,92,pdf.w/2+28,92)
pdf.set_font("Inter","B",11); pdf.set_text_color(*MUTED); pdf.set_xy(0,99); pdf.cell(pdf.w,6,"WHOLESALE CATALOGUE  &  ORDER FORM",align="C")
_h=fetch(HERO,crop=False)
if _h:
    im=Image.open(_h); w=pdf.w; hh=w*im.height/im.width; pdf.image(_h,x=0,y=pdf.h-hh-6,w=w)

# ---------------- TOC page (reserved here, drawn at the end) ----------------
pdf.add_page(); TOC_PAGE=pdf.page_no()

# ---------------- ORDER FORM (customer info) ----------------
def label(x,y,t):
    pdf.set_xy(x,y); pdf.set_font("Inter","B",8); pdf.set_text_color(*MUTED); pdf.cell(80,4,t.upper())
pdf.add_page(); bookmark("How to Order")
heading("Wholesale","Order Form")
pdf.set_x(M); pdf.set_font("InterMed","",10.5); pdf.set_text_color(*CHAR)
pdf.multi_cell(EPW,5.2,"Fill the Cases field beside each item you want throughout this catalogue. Complete your details below, then save and email this PDF to "+SITE["email"]+", or print and fax it. No account needed - prices are quoted per approved wholesale account.")
pdf.ln(3)
yy=pdf.get_y()+1
def field_row(y,lx,label_txt,fx,fw,name,multiline=False,h=7):
    label(lx,y,label_txt); textfield(fx,y+4,fw,h,name,multiline=multiline)
colw=(EPW-10)/2
rows=[("Business name","business"),("Contact name","contact"),("Email","email"),("Phone","phone")]
for i in range(0,len(rows),2):
    L=rows[i]; R=rows[i+1] if i+1<len(rows) else None
    field_row(yy,M,L[0],M,colw,L[1])
    if R: field_row(yy,M+colw+10,R[0],M+colw+10,colw,R[1])
    yy+=16
field_row(yy,M,"Delivery address",M,EPW,"address"); yy+=16
field_row(yy,M,"City",M,colw*0.5,"city")
field_row(yy,M+colw*0.5+6,"State",M+colw*0.5+6,colw*0.3,"state")
field_row(yy,M+colw*0.5+6+colw*0.3+6,"ZIP",M+colw*0.5+6+colw*0.3+6,colw*0.4,"zip")
field_row(yy,M+EPW-colw*0.6,"Requested date",M+EPW-colw*0.6,colw*0.6,"date"); yy+=16
label(M,yy,"Order notes"); textfield(M,yy+4,EPW,20,"notes",multiline=True); yy+=28
pdf.set_xy(M,yy); pdf.set_font("Inter","",8.6); pdf.set_text_color(*MUTED)
pdf.multi_cell(EPW,4.4,"Submit to  "+SITE["email"]+"   |   "+SITE["phone"]+"   |   "+SITE["web"])

# ---------------- GRID SECTION (one card per SKU) ----------------
COLS=3; cw=EPW/COLS; IMG_BOX=42; CARD_H=74; GUT=5
def grid_card(x,top,prod,v):
    im=fetch(prod.get("imageUrl"))
    if im:
        try:
            I=Image.open(im); ar=I.height/I.width; w=IMG_BOX; hh=IMG_BOX*ar
            if hh>IMG_BOX: hh=IMG_BOX; w=IMG_BOX/ar
            pdf.image(im,x=x+(cw-GUT-w)/2,y=top+(IMG_BOX-hh)/2,w=w,h=hh)
        except Exception: pass
    tx=x; tw=cw-GUT
    brand=(prod.get("brand") or "").strip()
    yb=top+IMG_BOX+3
    if brand:
        pdf.set_xy(tx,yb); pdf.set_font("Inter","B",7.8); pdf.set_text_color(*MUTED); pdf.cell(tw,3.6,brand.upper()[:28])
    pdf.set_xy(tx,yb+3.8); pdf.set_font("Inter","B",11); pdf.set_text_color(*CHAR)
    nm=s(clean_name(prod["name"],brand))
    pdf.multi_cell(tw,4.5,(nm[:44]+("\u2026" if len(nm)>44 else "")),align="L")
    size=s(v.get("name") or ""); pc=v.get("unitsPerCase")
    pack=(f"{size}  \u00b7  {pc}/case" if pc else (f"{size}  \u00b7  case pack TBD" if size else "case pack TBD"))
    ys=top+IMG_BOX+18
    pdf.set_xy(tx,ys); pdf.set_font("InterMed","",9.2)
    (pdf.set_text_color(*CHAR) if pc else pdf.set_text_color(*MUTED)); pdf.cell(tw,4.2,pack)
    yk=ys+5.4; sku=v.get("sku")
    pdf.set_xy(tx,yk); pdf.set_font("Inter","",8.2); pdf.set_text_color(*MUTED); pdf.cell(tw-18,4.4,"SKU "+s(sku))
    pdf.set_font("Inter","B",8); pdf.set_text_color(*OLIVE); pdf.set_xy(tx+tw-30,yk); pdf.cell(14,4.4,"Cases",align="R")
    casebox(tx+tw-15,yk-0.4,13,5.2,sku,nid())
    if sku: SKUS.append(sku)

def render_grid(kicker,title,products,bm=True):
    entries=[]
    for p in products:
        vs=p.get("variants") or [{}]
        for v in vs: entries.append((p,v))
    if not entries: return
    first=True
    for i in range(0,len(entries),9):
        pdf.add_page()
        if first and bm: bookmark(title)
        heading(kicker, title if first else title+" (cont.)")
        first=False
        col=0; top=pdf.get_y()
        for (p,v) in entries[i:i+9]:
            if col==0: top=pdf.get_y()
            grid_card(M+col*cw,top,p,v)
            col+=1
            if col==COLS: col=0; pdf.set_y(top+CARD_H)
            else: pdf.set_y(top)

# ---------------- EL OUAZZANIA (curated small family) ----------------
def render_ouazzania(oilgrid):
    def img_for_sku(sku):
        for p in oilgrid:
            for v in p.get("variants",[]):
                if v.get("sku")==sku: return p.get("imageUrl")
        return None
    FAM=[{"name":"Virgin Olive Oil","img":"HOV5","variants":[("1 L","HOV1"),("2 L","HOV2"),("5 L","HOV5")]},
         {"name":"Extra Virgin Olive Oil","img":"HOEV2","variants":[("2 L","HOEV2")]}]
    pdf.add_page(); bookmark("El Ouazzania Olive Oil",1)
    heading("Olive Oil","El Ouazzania")
    pdf.set_x(M); pdf.set_font("InterMed","",11); pdf.set_text_color(*CHAR)
    pdf.multi_cell(EPW,5,"Cold-pressed Moroccan olive oil. One family, multiple sizes - each its own SKU and case pack."); pdf.ln(4)
    cw3=EPW/3; imgsz=58; col=0; top=pdf.get_y()
    for p in FAM:
        x=M+col*cw3; im=fetch(img_for_sku(p["img"]))
        if im:
            try:
                I=Image.open(im); ar=I.height/I.width; w=imgsz; hh=imgsz*ar
                if hh>imgsz: hh=imgsz; w=imgsz/ar
                pdf.image(im,x=x+(cw3-4-w)/2,y=top+(imgsz-hh)/2,w=w,h=hh)
            except Exception: pass
        yy=top+imgsz+3
        pdf.set_xy(x,yy); pdf.set_font("Inter","B",12); pdf.set_text_color(*CHAR); pdf.multi_cell(cw3-4,5,s(p["name"])[:40]); yy=pdf.get_y()+1.5
        for size,sku in p["variants"]:
            pdf.set_xy(x,yy); pdf.set_font("InterMed","",10); pdf.set_text_color(*CHAR); pdf.cell(cw3-4,4.4,f"{size}  \u00b7  case pack TBD"); yy+=4.6
            pdf.set_xy(x,yy); pdf.set_font("Inter","",8.4); pdf.set_text_color(*MUTED); pdf.cell(cw3-24,4.4,"SKU "+s(sku))
            pdf.set_font("Inter","B",8.2); pdf.set_text_color(*OLIVE); pdf.set_xy(x+cw3-28,yy); pdf.cell(13,4.4,"Cases",align="R")
            casebox(x+cw3-14,yy-0.5,12,5,sku,nid()); SKUS.append(sku); yy+=6.4
        col+=1

# ---------------- LARGE FAMILY (clean aligned-column table) ----------------
def big_family(kicker,title,repimg,groups,note=None,bookmark_level=0):
    NAME_W=108; SIZE_X=M+112; CASE_X=M+146; BOX_W=15; BOX_X=M+EPW-BOX_W
    ROW_H=8.6; SUB_H=11.0; HDR_H=7.0; BOTTOM=pdf.h-18; shade=[False]
    def col_header(y):
        pdf.set_font("Inter","B",7.5); pdf.set_text_color(*MUTED)
        pdf.set_xy(M,y); pdf.cell(NAME_W,4,"PRODUCT")
        pdf.set_xy(SIZE_X,y); pdf.cell(32,4,"SIZE")
        pdf.set_xy(CASE_X,y); pdf.cell(30,4,"PER CASE")
        pdf.set_xy(BOX_X-18,y); pdf.cell(BOX_W+18,4,"CASES",align="R")
        pdf.set_draw_color(*OLIVE); pdf.set_line_width(0.5); pdf.line(M,y+5.4,M+EPW,y+5.4)
    def draw_sub(y,text):
        pdf.set_font("Playfair","",13.5); pdf.set_text_color(*OLIVE); pdf.set_xy(M,y+2.2); pdf.cell(EPW,6,text)
        pdf.set_draw_color(*LINE); pdf.set_line_width(0.3); pdf.line(M,y+9.2,M+EPW,y+9.2)
    def draw_item(y,it):
        if shade[0]:
            pdf.set_fill_color(244,242,233); pdf.rect(M-1.5,y-0.8,EPW+3,ROW_H,"F")
        shade[0]=not shade[0]
        pdf.set_xy(M,y+0.3); pdf.set_font("Inter","B",10); pdf.set_text_color(*CHAR)
        _lbl=s(it["label"]); _lbl=_lbl[:50]+("\u2026" if len(_lbl)>50 else "")
        pdf.cell(NAME_W,4.6,_lbl)
        if it.get("sku"):
            pdf.set_xy(M,y+4.6); pdf.set_font("Inter","",6.8); pdf.set_text_color(*MUTED); pdf.cell(NAME_W,3.4,"SKU "+s(it["sku"]))
        vy=y+2.0
        pdf.set_font("InterMed","",9.5); pdf.set_text_color(*CHAR)
        pdf.set_xy(SIZE_X,vy); pdf.cell(32,4.6,s(it.get("size")) or "--")
        pc=it.get("upc"); pdf.set_xy(CASE_X,vy); pdf.cell(30,4.6,(str(pc) if pc else "--"))
        casebox(BOX_X,y+0.9,BOX_W,6,it.get("sku"),nid())
        if it.get("sku"): SKUS.append(it["sku"])
    blocks=[]
    for g in groups:
        blocks.append(("sub",g["sub"]))
        for it in g["items"]: blocks.append(("item",it))
    y=[0.0]; started=[False]
    def start_page(cont):
        pdf.add_page()
        if not cont and not started[0]: bookmark(title,bookmark_level); started[0]=True
        heading(kicker, title if not cont else title+" (cont.)")
        yy=pdf.get_y()
        if not cont:
            himg=fetch(repimg)
            if himg:
                try:
                    I=Image.open(himg); w=38; hh=w*I.height/I.width
                    if hh>44: hh=44; w=hh*I.width/I.height
                    pdf.image(himg,x=M,y=yy,w=w); pdf.set_xy(M+46,yy+2)
                except Exception: pdf.set_xy(M,yy)
            else: pdf.set_xy(M,yy)
            if note:
                pdf.set_font("InterMed","",10.5); pdf.set_text_color(*CHAR)
                pdf.multi_cell(EPW-48 if himg else EPW,4.8,note)
            yy=max(pdf.get_y(),(yy+46) if himg else pdf.get_y())+3
        col_header(yy); yy+=HDR_H+1.5; y[0]=yy; shade[0]=False
    start_page(False)
    i=0
    while i<len(blocks):
        kind,payload=blocks[i]; h=SUB_H if kind=="sub" else ROW_H
        need=h+(ROW_H if kind=="sub" else 0)
        if y[0]+need>BOTTOM: start_page(True)
        if kind=="sub": draw_sub(y[0],payload); y[0]+=SUB_H
        else: draw_item(y[0],payload); y[0]+=ROW_H
        i+=1

# ---------------- DATA ----------------
cat=json.load(open(os.path.join(SP,"catalog-data.json"),encoding="utf-8"))["sections"]
bykey={s0["key"]:s0 for s0 in cat}
sp=json.load(open(os.path.join(SP,"spice-redesign.json"),encoding="utf-8"))
moro=json.load(open(os.path.join(SP,"cat-morocolives.json"),encoding="utf-8"))

KICK={"oliveoil":"Olive Oil","pasta":"Pantry","broth":"Pantry","olives":"Olives & Pickles",
      "sardines":"Seafood","tuna":"Seafood","tayebsauces":"Tayeb Brand","spices":"Spice & Herbs",
      "custards":"Desserts","pastry":"Bakery","jams":"Pantry","biscuits":"Sweets & Snacks",
      "teas":"Beverages","drinks":"Beverages","algerian":"Regional","kitchen":"Home & Kitchen",
      "bodycare":"Home & Kitchen","laundry":"Home & Kitchen","extras":"More","coconoura":"More"}

# Morocolives subcategory grouping
def moro_sub(n):
    l=n.lower()
    if "kalamata" in l: return "Kalamata Olives"
    if "oil cured" in l or "black" in l: return "Black & Oil-Cured"
    if "harissa" in l or "preserved lemon" in l or "gherkin" in l or "giardiniera" in l or "pepper" in l or "stuffed" in l: return "Specialty & Condiments"
    if "mix" in l or "mediterranean" in l or "moroccan mix" in l: return "Mixed Olives"
    return "Green Olives"
def moro_groups():
    mg={}
    for v in moro["variants"]: mg.setdefault(moro_sub(v["name"]),[]).append(v)
    order=["Green Olives","Kalamata Olives","Black & Oil-Cured","Mixed Olives","Specialty & Condiments"]
    return [{"sub":k,"items":[{"label":re.sub(r'\s*-\s*Case of.*$','',re.sub(r'\u00b7.*$','',x["name"])).strip(),
             "size":None,"upc":None,"sku":x["sku"]} for x in mg[k]]} for k in order if k in mg]

def fixsize(sz):
    if sz is None: return None
    m=re.match(r'^12\.(\d+)\s*oz$', sz.strip()); return (m.group(1)+" oz") if m else sz
def rep(coll):
    for g in coll["groups"]:
        for it in g["items"]:
            if it.get("imageUrl"): return it["imageUrl"]
    return None

# ---------------- RENDER SECTIONS ----------------
MORE_GROUPS=[]  # active products without a photo yet -> consolidated "Additional Items"
def collect_more(title,products):
    items=[]
    for p in products:
        brand=(p.get("brand") or "").strip()
        base=clean_name(p["name"],brand)
        lbl=(brand+" "+base).strip() if brand else base
        for v in (p.get("variants") or [{}]):
            items.append({"label":lbl,"size":v.get("name"),"upc":v.get("unitsPerCase"),"sku":v.get("sku")})
    if items: MORE_GROUPS.append({"sub":title,"items":items})

for s0 in cat:
    key=s0["key"]; title=s0["title"]; kick=KICK.get(key,"La Vague Imports")
    grid=s0.get("grid",[])
    if key=="oliveoil":
        render_grid(kick,title,grid); render_ouazzania(grid)
    elif key=="olives":
        render_grid(kick,title,grid)
        big_family("Olives","Morocolives", moro.get("imageUrl"), moro_groups(),
                   "Moroccan olives in 40+ varieties - green, Kalamata, black, mixed and specialty. Each variety has its own SKU; enter cases to order.",1)
    elif key=="spices":
        render_grid(kick,title,grid)
        ty=sp["al-tayyib"]
        big_family("Spice & Herbs","Al Tayeb", rep(ty), ty["groups"],
                   "Tayeb spices, herbs and blends. Each variety its own SKU and case pack.",1)
    else:
        render_grid(kick,title,grid)
    collect_more(title, s0.get("more",[]))

# Additional items (active, photo to follow) - grouped by section
if MORE_GROUPS:
    big_family("Catalogue","Additional Items", None, MORE_GROUPS,
               "More products we carry - fully orderable now; product photos are being added. Grouped by category.",0)

# Marrakesh at the very back
mk=sp["marrakech-natural-spices"]
for g in mk["groups"]:
    for it in g["items"]: it["size"]=fixsize(it["size"])
big_family("Spice & Herbs","Marrakesh Natural Spices", rep(mk), mk["groups"],
           "100+ natural spices, herbs and blends - whole, ground, peppers, blends, salts and specialty. Each variety its own SKU; 12 jars per case.",0)

# ---------------- BACK COVER ----------------
NO_FOOTER[0]=True
pdf.add_page()
pdf.set_fill_color(*OLIVE); pdf.rect(0,0,pdf.w,pdf.h,"F")
pdf.set_font("Playfair","B",34); pdf.set_text_color(*IVORY); pdf.set_xy(0,70); pdf.cell(pdf.w,16,"La Vague Imports",align="C")
pdf.set_font("Inter","",12); pdf.set_text_color(230,233,222); pdf.set_xy(0,92); pdf.cell(pdf.w,7,SITE["tagline"],align="C")
pdf.set_draw_color(*MUTED); pdf.set_line_width(0.5); pdf.line(pdf.w/2-26,112,pdf.w/2+26,112)
pdf.set_font("Inter","B",11); pdf.set_text_color(*IVORY); pdf.set_xy(0,122); pdf.cell(pdf.w,7,"HOW TO ORDER",align="C")
pdf.set_font("Inter","",11); pdf.set_text_color(235,238,228)
pdf.set_xy(M,132); pdf.multi_cell(EPW,6,
  "1.  Enter the number of cases beside each item you want.\n"
  "2.  Complete the Order Form page (business, contact, delivery address).\n"
  "3.  Save this PDF and email it to us, or print and fax it.\n"
  "No account required - we quote wholesale pricing per approved account.",align="C")
pdf.set_font("Inter","B",12); pdf.set_text_color(*IVORY)
pdf.set_xy(0,176); pdf.cell(pdf.w,7,SITE["email"],align="C")
pdf.set_xy(0,185); pdf.cell(pdf.w,7,SITE["phone"]+"      "+SITE["web"],align="C")
pdf.set_font("Inter","",10); pdf.set_text_color(230,233,222)
pdf.set_xy(0,196); pdf.cell(pdf.w,6,SITE["addr"],align="C")
pdf.set_xy(0,203); pdf.cell(pdf.w,6,SITE["ig"],align="C")

# ---------------- DRAW TOC on the reserved page ----------------
_cur=pdf.page; pdf.page=TOC_PAGE
pdf.set_xy(M,20); pdf.set_font("Inter","B",10); pdf.set_text_color(*MUTED); pdf.cell(EPW,5,"CONTENTS",new_x="LMARGIN",new_y="NEXT")
pdf.set_x(M); pdf.set_font("Playfair","B",30); pdf.set_text_color(*OLIVE); pdf.cell(EPW,13,"Catalogue",new_x="LMARGIN",new_y="NEXT")
pdf.set_draw_color(*OLIVE); pdf.set_line_width(0.6); pdf.line(M,pdf.get_y()+1,M+38,pdf.get_y()+1); pdf.ln(8)
for lvl,title,pg in TOC:
    if lvl==0:
        pdf.set_font("Inter","B",11); pdf.set_text_color(*CHAR); ind=0; lh=6.8
    else:
        pdf.set_font("Inter","",9.6); pdf.set_text_color(*MUTED); ind=7; lh=6.0
    link=pdf.add_link(); pdf.set_link(link,page=pg)
    y=pdf.get_y()
    pdf.set_xy(M+ind,y); pdf.cell(EPW-ind-14,6.0,s(title),link=link)
    pdf.set_xy(M,y); pdf.cell(EPW,6.0,str(pg),align="R",link=link)
    pdf.ln(lh)
pdf.page=_cur

# ---------------- OUTPUT + FORM FIELDS ----------------
tmp=os.path.join(SP,"_full_tmp.pdf"); pdf.output(tmp)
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
    ff=4096 if f.get("ml") else 0
    fld=DictionaryObject({NameObject("/FT"):NameObject("/Tx"),NameObject("/T"):TextStringObject(f["name"]),NameObject("/V"):TextStringObject(""),
      NameObject("/Ff"):NumberObject(ff),NameObject("/Subtype"):NameObject("/Widget"),
      NameObject("/Rect"):ArrayObject([FloatObject(x0),FloatObject(yb),FloatObject(x1),FloatObject(yt)]),
      NameObject("/DA"):TextStringObject("/Helv 9 Tf 0 g"),NameObject("/F"):NumberObject(4),
      NameObject("/P"):pg.indirect_reference,NameObject("/Q"):NumberObject(f.get("q",0))})
    ref=w._add_object(fld)
    if "/Annots" in pg: pg[NameObject("/Annots")].append(ref)
    else: pg[NameObject("/Annots")]=ArrayObject([ref])
    ar[NameObject("/Fields")].append(ref)
out=r"C:\Users\La Vague\Desktop\La Vague Imports\La Vague Catalog.pdf"
with open(out,"wb") as fh: w.write(fh)
# QA
dups={x for x in SKUS if SKUS.count(x)>1}
print("saved",out,os.path.getsize(out)//1024,"KB","pages",len(w.pages),"fields",len(FIELDS))
print("unique SKUs",len(set(SKUS)),"total SKU cards",len(SKUS),"duplicate SKUs",len(dups))
if dups: print("  DUP:",sorted(dups)[:40])
