import json, os, re, urllib.request
from PIL import Image
from fpdf import FPDF
from pypdf import PdfReader, PdfWriter
from pypdf.generic import (DictionaryObject, ArrayObject, NameObject, TextStringObject, NumberObject, FloatObject, BooleanObject)

SP = os.path.dirname(os.path.abspath(__file__))
IMGDIR = os.path.join(SP, "catimgs"); os.makedirs(IMGDIR, exist_ok=True)
HERO = os.path.join(SP, "hero.webp")
if not os.path.exists(HERO):
    HERO = r"C:\Users\La Vague\.claude\projects\C--Users-La-Vague-Desktop-La-Vague-Imports\f28188a3-78be-4bad-a37d-44a3a36c3290\tool-results\image-9b2028d0162210c28bf8b83c2cef5a527b0b5266256f8446ce9de64f03816585.webp"
GREEN=(122,142,74); DARK=(45,70,0); GREY=(90,90,90); BOX=(140,140,140)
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
        self.set_x(0); self.set_font("Helvetica","",7.5); self.cell(self.w,8,"Enter quantities in the boxes, then send back to order.    ",align="R")
    def banner(self,text):
        self.set_fill_color(*GREEN); self.set_text_color(255,255,255); self.set_font("Helvetica","B",18)
        self.set_xy(12,self.get_y()); self.cell(self.epw,12,s(text),align="C",fill=True,new_x="LMARGIN",new_y="NEXT"); self.ln(4)

def build(tocpages):
    fields=[]
    pdf=Cat(orientation="P",unit="mm",format="Letter"); pdf.set_auto_page_break(False); pdf.set_margins(12,12,12)
    def qtybox(x,y,w,h,name,**extra):
        pdf.set_draw_color(*BOX); pdf.set_line_width(0.3); pdf.rect(x,y,w,h)
        rec={"page":pdf.page_no(),"x":x,"y":y,"w":w,"h":h,"name":name}; rec.update(extra); fields.append(rec)
    startpage={}; fid=[0]
    def fname(sku): fid[0]+=1; return f"qty_{fid[0]}_{re.sub(r'[^A-Za-z0-9]','',sku or 'x')[:16]}"
    # cover
    pdf.add_page()
    pdf.set_text_color(*DARK); pdf.set_font("Times","B",46); pdf.set_xy(0,50); pdf.cell(pdf.w,20,"La Vague Imports",align="C")
    pdf.set_font("Times","I",17); pdf.set_xy(0,75); pdf.set_text_color(*GREY); pdf.cell(pdf.w,10,"Bringing Moroccan tastes to the States",align="C")
    pdf.set_draw_color(*GREEN); pdf.set_line_width(1.2); pdf.line(60,95,pdf.w-60,95)
    pdf.set_font("Helvetica","B",11); pdf.set_text_color(*DARK); pdf.set_xy(0,104); pdf.cell(pdf.w,6,"WHOLESALE ORDER FORM",align="C")
    h=fetch(HERO)
    if h:
        im=Image.open(h); w=pdf.w; hh=w*im.height/im.width; pdf.image(h,x=0,y=pdf.h-hh-8,w=w)
    # TOC + customer block
    pdf.add_page(); pdf.set_text_color(*DARK); pdf.set_font("Times","",22); pdf.set_xy(0,18); pdf.cell(pdf.w,10,"TABLE OF CONTENTS",align="C"); pdf.ln(12)
    pdf.set_x(26)
    for sec in DATA:
        pg=tocpages.get(sec["key"])
        pdf.set_font("Helvetica","",11.5); pdf.set_text_color(60,60,60); pdf.set_x(28)
        pdf.cell(pdf.epw-44,7.2,s(sec["title"]))
        pdf.set_font("Helvetica","B",10.5); pdf.set_text_color(*DARK)
        pdf.cell(16,7.2,(str(pg) if pg else ""),align="R",new_x="LMARGIN",new_y="NEXT")
    # customer info fillable block
    pdf.ln(6); pdf.set_x(28); pdf.set_draw_color(*GREEN); pdf.line(28,pdf.get_y(),pdf.w-28,pdf.get_y()); pdf.ln(3)
    pdf.set_font("Helvetica","B",12); pdf.set_text_color(*DARK); pdf.set_x(28); pdf.cell(pdf.epw,7,"Order placed by",new_x="LMARGIN",new_y="NEXT"); pdf.ln(1)
    for lab in ["Business name","Contact","Phone / Email","Date","Delivery address"]:
        y=pdf.get_y(); pdf.set_x(30); pdf.set_font("Helvetica","",10); pdf.set_text_color(70,70,70); pdf.cell(38,7,lab+":")
        qtybox(70, y+0.5, pdf.w-70-28, 6, "cust_"+re.sub(r'[^A-Za-z0-9]','',lab)); pdf.ln(8.5)
    # Auto-calculating grand total of all quantity boxes (read-only, recalcs in Acrobat)
    pdf.ln(3); yT=pdf.get_y(); pdf.set_x(30); pdf.set_font("Helvetica","B",12); pdf.set_text_color(*DARK); pdf.cell(60,8,"TOTAL ITEMS ORDERED:")
    TOTJS=("var t=0;for(var i=0;i<this.numFields;i++){var n=this.getNthFieldName(i);"
           "if(n!=null&&n.indexOf('qty_')==0){var x=parseFloat(this.getField(n).value);if(!isNaN(x))t+=x;}}event.value=t;")
    qtybox(92, yT+0.5, 34, 8, "order_total_qty", calc=True, js=TOTJS, readonly=True)
    pdf.set_y(yT+11); pdf.set_x(30); pdf.set_font("Helvetica","I",8.5); pdf.set_text_color(*GREY)
    pdf.cell(pdf.epw,5,"Total units across all items (auto-calculated). Pricing is quoted on your order.")
    # sections
    for sec in DATA:
        pdf.add_page(); pdf.banner(sec["title"]); startpage[sec["key"]]=pdf.page_no()-2
        COLS=3; cellw=pdf.epw/COLS; imgsz=30; rowh=60; col=0; rowtop=pdf.get_y()
        for p in sec["grid"]:
            if col==0:
                rowtop=pdf.get_y()
                if rowtop+rowh>pdf.h-16: pdf.add_page(); pdf.banner(sec["title"]); rowtop=pdf.get_y()
            x=12+col*cellw
            img=fetch(p.get("imageUrl"))
            if img:
                try:
                    im=Image.open(img); ar=im.height/im.width; w=imgsz; hh=imgsz*ar
                    if hh>imgsz: hh=imgsz; w=imgsz/ar
                    pdf.image(img,x=x+(cellw-w)/2,y=rowtop,w=w,h=hh)
                except Exception: pass
            pdf.set_xy(x,rowtop+imgsz+1); pdf.set_font("Helvetica","B",8); pdf.set_text_color(*DARK)
            pdf.multi_cell(cellw-3,3.6,s(clean_name(p["name"]))[:64],align="C")
            vy=pdf.get_y()+0.5
            for v in p["variants"][:3]:
                if vy+5>rowtop+rowh-1: break
                pdf.set_xy(x+1,vy); pdf.set_font("Helvetica","",6.6); pdf.set_text_color(70,70,70)
                pdf.cell(16,4.4,s(v["name"])[:12])
                pdf.set_font("Helvetica","B",6.4); pdf.set_text_color(*GREEN); pdf.cell(cellw-16-13,4.4,s(v["sku"])[:12])
                qtybox(x+cellw-12, vy+0.2, 10, 4.2, fname(v["sku"]))
                vy+=5.0
            col+=1
            if col==COLS: col=0; pdf.set_y(rowtop+rowh)
            else: pdf.set_y(rowtop)
        for big in sec["big"]:
            if sec["grid"] or sec["big"].index(big)>0: pdf.add_page(); pdf.banner(sec["title"])
            img=fetch(big.get("imageUrl"))
            if img:
                try:
                    im=Image.open(img); w=48; hh=w*im.height/im.width
                    if hh>58: hh=58; w=hh*im.width/im.height
                    pdf.image(img,x=(pdf.w-w)/2,y=pdf.get_y(),w=w); pdf.set_y(pdf.get_y()+hh+2)
                except Exception: pass
            pdf.set_font("Helvetica","B",15); pdf.set_text_color(*DARK); pdf.cell(pdf.epw,8,s(big["name"]),align="C",new_x="LMARGIN",new_y="NEXT")
            if big.get("note"):
                pdf.set_font("Helvetica","B",11); pdf.set_text_color(*GREEN); pdf.cell(pdf.epw,6,s(big["note"]),align="C",new_x="LMARGIN",new_y="NEXT")
            pdf.ln(2)
            vs=big["variations"]; n=len(vs); C=3; per=(n+C-1)//C; colw=pdf.epw/C; listtop=pdf.get_y()
            for c in range(C):
                y=listtop
                for i in range(c*per,min((c+1)*per,n)):
                    v=vs[i]; bx=12+c*colw
                    pdf.set_xy(bx,y); pdf.set_font("Helvetica","",6.4); pdf.set_text_color(40,40,40)
                    pdf.cell(5,4.4,f"{i+1}.")
                    pdf.cell(colw-5-16-11,4.4,s(v["name"])[:34])
                    pdf.set_font("Helvetica","B",6); pdf.set_text_color(*GREEN); pdf.cell(16,4.4,s(v["sku"])[:12],align="R")
                    qtybox(bx+colw-10.5, y+0.3, 9, 3.8, fname(v["sku"]))
                    y+=4.7
    return pdf,startpage,fields

# two-pass: first pass to learn section page numbers, second to fill the TOC
_,pages,_=build({})
pdf,_,fields=build(pages)
tmp=os.path.join(SP,"_cat_tmp.pdf"); pdf.output(tmp)

# add interactive fields
PT=72/25.4; PH=792.0
w=PdfWriter(clone_from=PdfReader(tmp))
root=w._root_object
helv=w._add_object(DictionaryObject({NameObject("/Type"):NameObject("/Font"),NameObject("/Subtype"):NameObject("/Type1"),NameObject("/BaseFont"):NameObject("/Helvetica")}))
acro=DictionaryObject({NameObject("/Fields"):ArrayObject(),NameObject("/NeedAppearances"):BooleanObject(True),
  NameObject("/DA"):TextStringObject("/Helv 8 Tf 0 g"),
  NameObject("/DR"):DictionaryObject({NameObject("/Font"):DictionaryObject({NameObject("/Helv"):helv})})})
root[NameObject("/AcroForm")]=w._add_object(acro); acroref=root["/AcroForm"].get_object()
co_refs=[]
for f in fields:
    pi=f["page"]-1
    if pi<0 or pi>=len(w.pages): continue
    page=w.pages[pi]
    x0=f["x"]*PT; x1=(f["x"]+f["w"])*PT; y_top=PH-f["y"]*PT; y_bot=PH-(f["y"]+f["h"])*PT
    ff=1 if f.get("readonly") else 0
    fld=DictionaryObject({NameObject("/FT"):NameObject("/Tx"),NameObject("/T"):TextStringObject(f["name"]),
      NameObject("/V"):TextStringObject("0" if f.get("calc") else ""),NameObject("/Ff"):NumberObject(ff),NameObject("/Subtype"):NameObject("/Widget"),
      NameObject("/Rect"):ArrayObject([FloatObject(x0),FloatObject(y_bot),FloatObject(x1),FloatObject(y_top)]),
      NameObject("/DA"):TextStringObject("/Helv 9 Tf 0 g" if f.get("calc") else "/Helv 8 Tf 0 g"),NameObject("/F"):NumberObject(4),
      NameObject("/P"):page.indirect_reference,
      NameObject("/Q"):NumberObject(1 if not f.get("calc") else 1)})
    if f.get("calc"):
        fld[NameObject("/AA")]=DictionaryObject({NameObject("/C"):DictionaryObject({
            NameObject("/S"):NameObject("/JavaScript"),NameObject("/JS"):TextStringObject(f["js"])})})
    ref=w._add_object(fld)
    if f.get("calc"): co_refs.append(ref)
    if "/Annots" in page: page[NameObject("/Annots")].append(ref)
    else: page[NameObject("/Annots")]=ArrayObject([ref])
    acroref[NameObject("/Fields")].append(ref)
if co_refs: acroref[NameObject("/CO")]=ArrayObject(co_refs)
out=r"C:\Users\La Vague\Desktop\La Vague Imports\La Vague Catalog.pdf"
with open(out,"wb") as fh: w.write(fh)
print("saved", os.path.abspath(out), os.path.getsize(out)//1024//1024,"MB","pages",len(w.pages),"fields",len(fields))
