"""지도 경계를 SVG 경로로 미리 만든다. 결과: functions/_lib/geo.json
입력(작업 폴더): kr.geojson(vuski/admdongkor ver20260201, CC BY 4.0, 통계청 SGIS),
japan.geojson(dataofjapan/land, 地球地図日本), reg_ko.json, reg_ja.json(GenRank /regions)
사용: python3 build-maps.py <입력 폴더> <mapshaper 실행 파일> <출력 파일>"""
import json, math, re, subprocess, sys, os

SRC, MS, OUT = sys.argv[1:4]
load = lambda n: json.load(open(os.path.join(SRC, n), encoding="utf-8"))

def mapshaper(features, key_args, simplify, name):
    a, b = os.path.join(SRC, name + ".in.json"), os.path.join(SRC, name + ".out.json")
    json.dump({"type": "FeatureCollection", "features": features}, open(a, "w", encoding="utf-8"), ensure_ascii=False)
    subprocess.run([MS, "-i", a, "-dissolve", *key_args, "-simplify", simplify, "keep-shapes", "-o", b, "format=geojson", "precision=0.0001"], check=True, capture_output=True)
    return json.load(open(b, encoding="utf-8"))["features"]

def rings(geom):
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    return [p[0] for p in polys]

def area(r):
    return abs(sum(r[i][0] * r[i - 1][1] - r[i - 1][0] * r[i][1] for i in range(len(r)))) / 2

def inside(pt, r):
    x, y, c = pt[0], pt[1], False
    for i in range(len(r)):
        (x1, y1), (x2, y2) = r[i - 1], r[i]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c

def edge(pt, r):
    px, py = pt
    best = 1e9
    for i in range(len(r)):
        (x1, y1), (x2, y2) = r[i - 1], r[i]
        dx, dy = x2 - x1, y2 - y1
        t = max(0, min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy or 1)))
        best = min(best, math.hypot(px - x1 - t * dx, py - y1 - t * dy))
    return best

def label_point(r):
    xs, ys = [p[0] for p in r], [p[1] for p in r]
    best, pt = -1, (sum(xs) / len(xs), sum(ys) / len(ys))
    for i in range(1, 30):
        for j in range(1, 30):
            c = (min(xs) + (max(xs) - min(xs)) * i / 30, min(ys) + (max(ys) - min(ys)) * j / 30)
            if inside(c, r):
                d = edge(c, r)
                if d > best:
                    best, pt = d, c
    return pt

def to_svg(items, width=600, move=None):
    """items: [(meta, geometry)] → viewBox와 도형. 경위도를 평면으로 옮긴다."""
    prepared = []
    for meta, g in items:
        rs = rings(g)
        big = max(area(r) for r in rs)
        rs = [r for r in rs if area(r) >= big * 0.02]
        if move:
            rs = move(meta, rs)
        prepared.append((meta, rs))
    pts = [p for _, rs in prepared for r in rs for p in r]
    k = math.cos(math.radians(sum(p[1] for p in pts) / len(pts)))
    x0, x1 = min(p[0] for p in pts) * k, max(p[0] for p in pts) * k
    y0, y1 = min(p[1] for p in pts), max(p[1] for p in pts)
    s = (width - 8) / max(x1 - x0, (y1 - y0) * 0.8)
    proj = lambda p: (round((p[0] * k - x0) * s + 4, 1), round((y1 - p[1]) * s + 4, 1))
    shapes = []
    for meta, rs in prepared:
        pr = [[proj(p) for p in r] for r in rs]
        d = "".join("M" + "L".join(f"{x:g} {y:g}" for x, y in r) + "Z" for r in pr)
        x, y = label_point(max(pr, key=area))
        shapes.append({**meta, "d": d, "x": round(x), "y": round(y)})
    return {"w": round((x1 - x0) * s + 8), "h": round((y1 - y0) * s + 8), "shapes": shapes}

# ---- 한국 ----
reg = load("reg_ko.json")["regions"]
sido_reg = {r["name_ko"]: r for r in reg if r["level"] == "sido"}
by_id = {r["id"]: r for r in reg}
sgg = {}  # (시도명, 시군구명 공백 없이) → 지역 슬러그
for r in reg:
    if r["level"] == "sigungu":
        sgg[(by_id[r["parent_id"]]["name_ko"], r["name_ko"].replace(" ", ""))] = (r["slug"], r["name_ko"])
kr = load("kr.geojson")["features"]
feats = []
for f in kr:
    p = f["properties"]
    sido, name = p["sidonm"], p["sggnm"] or p["sidonm"]
    if name in ("옹진군", "울릉군"):
        continue  # 먼 섬은 지도가 지나치게 작아지므로 뺀다
    m = re.match(r"^(.+시)(.+구)$", name)
    if m:
        city = m.group(1)
        has_district = any(k[0] == sido and k[1].startswith(city) and k[1] != city for k in sgg)
        if not has_district:
            name = city
    feats.append({"type": "Feature", "properties": {"sido": sido, "name": name}, "geometry": f["geometry"]})
assert set(x["properties"]["sido"] for x in feats) == set(sido_reg), "시도 이름 불일치"
SHORT = {"서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천", "광주광역시": "광주",
         "대전광역시": "대전", "울산광역시": "울산", "세종특별자치시": "세종", "경기도": "경기", "강원특별자치도": "강원",
         "충청북도": "충북", "충청남도": "충남", "전북특별자치도": "전북", "전라남도": "전남", "경상북도": "경북",
         "경상남도": "경남", "제주특별자치도": "제주"}
nat = mapshaper(feats, ["sido"], "1.5%", "kr_nat")
national = to_svg([({"name": SHORT[f["properties"]["sido"]], "slug": sido_reg[f["properties"]["sido"]]["slug"]}, f["geometry"]) for f in nat])
for s in national["shapes"]:  # 이름이 겹치는 곳은 조금 옮긴다
    dx, dy = {"경기": (14, 22), "인천": (-6, 4), "충남": (-12, -4), "충북": (6, -8), "세종": (0, 2)}.get(s["name"], (0, 0))
    s["x"] += dx; s["y"] += dy
units = mapshaper(feats, ["sido,name"], "6%", "kr_sgg")
matched, areas = set(), {}
for sido, r in sido_reg.items():
    items = []
    for f in units:
        p = f["properties"]
        if p["sido"] != sido:
            continue
        hit = sgg.get((sido, p["name"]))
        if hit:
            matched.add((sido, p["name"]))
        m = re.match(r"^(.+시)(.+구)$", p["name"])
        short = m.group(2) if m else p["name"]
        short = short[:-1] if len(short) > 2 else short
        items.append(({"name": short, "full": p["name"], "slug": hit[0] if hit else None}, f["geometry"]))
    areas[r["slug"]] = {"name": sido, **to_svg(items)}
missing = set(sgg) - matched
assert not missing, f"지도에서 못 찾은 지역: {missing}"

# ---- 일본 ----
PREF_KO = ("홋카이도 아오모리 이와테 미야기 아키타 야마가타 후쿠시마 이바라키 도치기 군마 사이타마 지바 도쿄 가나가와 니가타 도야마 "
           "이시카와 후쿠이 야마나시 나가노 기후 시즈오카 아이치 미에 시가 교토 오사카 효고 나라 와카야마 돗토리 시마네 오카야마 "
           "히로시마 야마구치 도쿠시마 가가와 에히메 고치 후쿠오카 사가 나가사키 구마모토 오이타 미야자키 가고시마 오키나와").split()
CITY_PREF = {1: "札幌 旭川 函館", 2: "青森", 3: "盛岡", 4: "仙台", 5: "秋田", 6: "山形", 7: "福島 郡山", 8: "水戸 つくば", 9: "宇都宮",
    10: "前橋 高崎", 11: "春日部 川越 川口 越谷 熊谷 大宮 草加 所沢 浦和", 12: "千葉 船橋 市川 柏 松戸 流山 津田沼 浦安", 13: "東京",
    14: "厚木 海老名 藤沢 平塚 川崎 小田原 相模原 横浜 横須賀", 15: "新潟", 16: "富山", 17: "金沢", 18: "福井", 19: "甲府", 20: "長野 松本",
    21: "岐阜", 22: "静岡 浜松", 23: "一宮 春日井 名古屋 岡崎 豊橋 豊田", 24: "津 四日市", 25: "大津", 26: "京都",
    27: "大阪 東大阪 枚方 茨木 堺 吹田 高槻 豊中", 28: "明石 尼崎 芦屋 姫路 神戸 西宮 宝塚", 29: "奈良", 30: "和歌山", 31: "鳥取",
    32: "松江", 33: "岡山 倉敷", 34: "広島 福山", 35: "山口", 36: "徳島", 37: "高松", 38: "松山", 39: "高知",
    40: "福岡 北九州 久留米", 41: "佐賀", 42: "長崎", 43: "熊本", 44: "大分", 45: "宮崎", 46: "鹿児島", 47: "那覇"}
city_pref = {c: n for n, s in CITY_PREF.items() for c in s.split()}
jreg = load("reg_ja.json")["regions"]
jby = {r["id"]: r for r in jreg}
jp_pref = {}
for r in jreg:
    top = r
    while top["parent_id"]:
        top = jby[top["parent_id"]]
    jp_pref[r["slug"]] = city_pref[top["name_ja"]]
jp = load("japan.geojson")["features"]
REGIONS = [("홋카이도", "hokkaido", range(1, 2)), ("도호쿠", "tohoku", range(2, 8)), ("간토", "kanto", range(8, 15)), ("주부", "chubu", range(15, 24)),
           ("간사이", "kansai", range(24, 31)), ("주고쿠", "chugoku", range(31, 36)), ("시코쿠", "shikoku", range(36, 40)), ("규슈·오키나와", "kyushu", range(40, 48))]
region_of = {i: key for _, key, ids in REGIONS for i in ids}
jfeats = [{"type": "Feature", "properties": {"id": f["properties"]["id"], "region": region_of[f["properties"]["id"]]}, "geometry": f["geometry"]} for f in jp]
prefs = {f["properties"]["id"]: f["geometry"] for f in mapshaper(jfeats, ["id"], "4%", "jp_pref")}
regs = {f["properties"]["region"]: f["geometry"] for f in mapshaper(jfeats, ["region"], "1.5%", "jp_reg")}
centre = lambda r: (sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r))

def trim(rs):
    """먼 섬을 빼고, 오키나와(위도 30도 아래)는 규슈 왼쪽 아래로 옮긴다"""
    out = []
    main_oki = [r for r in rs if 127 < centre(r)[0] < 128.6 and 26 < centre(r)[1] < 27]
    for r in rs:
        x, y = centre(r)
        if r in main_oki:
            out.append([[p[0] + 0.8, p[1] + 3.9] for p in r])
        elif y > 30.5 and x < 146.5 and not (x > 138.5 and y < 34.5):
            out.append(r)
    return out

japan = to_svg([({"name": name, "slug": key}, regs[key]) for name, key, _ in REGIONS], width=600, move=lambda m, rs: trim(rs))
for sh in japan["shapes"]:
    if sh["slug"] == "kyushu":
        sh["name"] = "규슈"
jp_areas = {}
for name, key, ids in REGIONS:
    items = [({"name": PREF_KO[i - 1], "id": i}, prefs[i]) for i in ids]
    jp_areas[key] = {"name": name, "ids": list(ids), **to_svg(items, move=lambda m, rs: trim(rs))}

json.dump({"kr": national, "krAreas": areas, "jp": japan, "jpAreas": jp_areas, "jpPref": jp_pref}, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("ok", os.path.getsize(OUT), "bytes; 일본 지역", len(jp_pref))
