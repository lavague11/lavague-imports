import json, re, unicodedata
from collections import defaultdict, Counter
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

data=json.load(open("audit.json",encoding="utf-8"))
act=[p for p in data if p["active"]]
shown=[p for p in act if p["hasImage"]]

BRANDS=["el ouazzania","ouazzania","al maghribya","maghribya","maghrib","morocolive","marrakesh","marrakech",
        "al tayeb","tayeb","dalia","dari","tria","sultan","el arosa","arosa","qualite","oualili","el baraka","baraka",
        "jeblia","belma","omega","anabel","saida","torku","ziko","pickers","genova","excelo","leader","ideal",
        "llan","shan","adonis","laziza","aicha","hamoud","selecto","poms","slim","koura","rasila","pikarome","siro med",
        "coco noura","niziere","bonal","oscar","aroma","boukhari","taragalte","chakour","grand lion"]
def norm(s):
    s=unicodedata.normalize("NFKD",s or "");s=''.join(c for c in s if not unicodedata.combining(c)).lower()
    return re.sub(r"\s+"," ",re.sub(r"[^a-z0-9 ]"," ",s)).strip()
def brand_of(p):
    b=norm(p.get("brand"))
    if b: return b.title()
    n=norm(p["name"])
    for br in BRANDS:
        if br in n: return br.title()
    return ((p["name"].split()+[""])[0]).title()
def base(name):
    n=norm(name)
    for br in BRANDS: n=n.replace(br,"")
    n=re.sub(r"\b\d+([.,]\d+)?\s*(g|kg|ml|l|cl|lb|lbs|oz|pieces?|pcs?|cm|mm|x)\b"," ",n)
    n=re.sub(r"\b(pitted|sliced|whole|cracked|hot|spicy|stuffed|ground|powder)\b","",n)
    return re.sub(r"\s+"," ",n).strip()

fam=defaultdict(list)
for p in shown:
    fam[(brand_of(p), base(p["name"]))].append(p)
multi={k:v for k,v in fam.items() if len(v)>1}

miss=[]
for p in act:
    for v in p["variants"]:
        if v["upc"] is None:
            miss.append((brand_of(p), p["name"], v["name"] or "", v["sku"], p["categoryName"] or "", "shown" if p["hasImage"] else "no photo"))

dup=[]
for (b,bs),v in fam.items():
    seen=defaultdict(list)
    for p in v:
        sizes="|".join(sorted(norm(x["name"]) for x in p["variants"]))
        seen[sizes].append(p)
    for sz,ps in seen.items():
        if len(ps)>1: dup.append((b," / ".join(x["name"] for x in ps), sz))

FONT="Arial";hf=PatternFill("solid",fgColor="465536");hfont=Font(FONT,bold=True,color="FFFFFF");sub=Font(FONT,size=10,italic=True,color="555555")
thin=Side(style="thin",color="DDDDDD");bd=Border(left=thin,right=thin,top=thin,bottom=thin);top=Alignment(vertical="top");wrap=Alignment(wrap_text=True,vertical="top")
wb=Workbook()
def sheet(name,headers,rows,widths,note):
    ws=wb.create_sheet(name[:31]);ws.cell(1,1,name).font=Font(FONT,bold=True,size=14);ws.cell(2,1,note).font=sub
    hr=4
    for c,h in enumerate(headers,1):
        cell=ws.cell(hr,c,h);cell.fill=hf;cell.font=hfont;cell.border=bd
    r=hr
    for row in rows:
        r+=1
        for c,v in enumerate(row,1):
            cell=ws.cell(r,c,v);cell.border=bd;cell.font=Font(FONT,size=10);cell.alignment=wrap if c==len(row) else top
    for c,w in enumerate(widths,1): ws.column_dimensions[chr(64+c)].width=w
    ws.freeze_panes=ws.cell(hr+1,1)

ws=wb.active;ws.title="Summary"
ws.cell(1,1,"La Vague - product database audit").font=Font(FONT,bold=True,size=15)
ws.cell(2,1,"For the parent-child / catalog redesign. Sellable = active; shown = active + photo.").font=sub
rows=[("Products (all / sellable / shown)",f"{len(data)} / {len(act)} / {len(shown)}"),
      ("Variants (sellable)",sum(len(p['variants']) for p in act)),
      ("Variants MISSING units/case (sellable)",len(miss)),
      ("Product families (shown)",len(fam)),
      ("  families with 2+ products (link parent-child)",len(multi)),
      ("Possible TRUE duplicates",len(dup)),
      ("Sellable products with NO photo",len([p for p in act if not p['hasImage']])),
      ("Sellable products with NO origin",len([p for p in act if not p['origin']]))]
r=4
for c,h in enumerate(["Metric","Value"],1):
    cell=ws.cell(r,c,h);cell.fill=hf;cell.font=hfont;cell.border=bd
for a,b in rows:
    r+=1;ws.cell(r,1,a).font=Font(FONT,size=10,bold=not a.startswith("  "));ws.cell(r,1).border=bd;ws.cell(r,2,b).border=bd;ws.cell(r,2).font=Font(FONT,size=10)
ws.column_dimensions["A"].width=48;ws.column_dimensions["B"].width=22

miss.sort(key=lambda x:(x[0],x[1]))
sheet("Missing case qty",["Brand","Product","Size / variant","SKU","Category","Status"],miss,[20,40,20,18,20,10],
      "Units-per-case blank for these SKUs. Fill from supplier info - do NOT guess.")
famrows=[]
for (b,bs),v in sorted(multi.items(), key=lambda kv:(kv[0][0], -len(kv[1]))):
    members=[f"{p['name']} ("+", ".join((x['name'] or '?')+((' ['+x['sku']+']') if x['sku'] else '') for x in p['variants'][:4])+")" for p in v]
    famrows.append((b, bs.title() or "(family)", len(v), "  -  ".join(members)))
sheet("Families (link parent-child)",["Brand","Family","# products","Member products (sizes - SKU)"],famrows,[18,26,10,90],
      "Separate records that look like one family - link as parent + child variations (each keeps SKU/photo/URL).")
sheet("Possible duplicates",["Brand","Products that look identical","Sizes"],dup,[18,60,40],
      "Same brand+base+sizes across records = likely true duplicates to merge (verify first).")
out=r"C:\Users\La Vague\Desktop\La Vague Imports\Product Database Audit.xlsx"
wb.save(out);print("saved",out,"| missing-upc",len(miss),"| families2+",len(multi),"| dups",len(dup))
print("top brands:",Counter(brand_of(p) for p in shown).most_common(12))
