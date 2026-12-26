"""Build the local, offline index from pinned O*NET 31.1 Database CSVs (see docs/career-data.md)."""
import csv
import hashlib
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from urllib.request import urlopen

BASE = "https://www.onetcenter.org/dl_files/database/db_31_1_csv/"
DIGEST = {
    "occupation_data": "A09EAE1D6609686E44E05B7290993A1C8B523D8CA224BC0EEDC194C855C3EE02",
    "career_interest_types": "19F452D51B81A4D59389B500F85BAF252563858F596124FE446DD436A9F41206",
    "essential_skills": "68C4D31D8C55077238395DCA40CC4E6D32E6A608B5474BB8264B1F98AE415BD7",
    "transferable_skills": "F17D0419E818A3BF2F55076510C76C4AEF01CC8F5AEE2670D2F44F6F44AC60F7",
    "work_styles": "A3E5331DF515DBC9EDE284667E72189A4F24C8A8AF80F61BAE908596EA48C926",
}
cache = Path(sys.argv[1])
cache.mkdir(exist_ok=True, parents=True)

def rows(name):
    path = cache / (name + ".csv")
    raw = path.read_bytes() if path.exists() else urlopen(BASE + path.name, timeout=180).read()
    if hashlib.sha256(raw).hexdigest().upper() != DIGEST[name]:
        raise ValueError("Unexpected file contents: " + name)
    if not path.exists():
        path.write_bytes(raw)
    with path.open(encoding="utf-8-sig", newline="") as f:
        yield from csv.DictReader(f)

source = {r["O*NET-SOC Code"]: r for r in rows("occupation_data")}
titles = {code: row["Title"] for code, row in source.items()}
data = defaultdict(dict)
for file, scale in [("career_interest_types","OI"), ("work_styles","WI"),
                    ("essential_skills","IM"), ("transferable_skills","IM")]:
    for row in rows(file):
        if row["Scale ID"] != scale or row.get("Recommend Suppress") == "Y":
            continue
        code, key = row["O*NET-SOC Code"], row["Element Name"]
        if key in data[code] or row["Title"] != titles[code]:
            raise ValueError((code, key))
        data[code][key] = float(row["Data Value"])

interest = ["Realistic","Investigative","Artistic","Social","Enterprising","Conventional"]
style = ["Innovation","Attention to Detail","Social Orientation","Empathy","Stress Tolerance"]
skills = ["Speaking","Critical Thinking","Programming","Time Management","Active Learning"]
required = set(interest + style + skills)
codes = sorted(code for code, record in data.items() if required <= record.keys())
# Occupational impact/importance and individual responses use different scales.
# Use empirical midranks within each attribute, never a percentile of a person.
ranks = {}
for key in style + skills:
    counts = Counter(data[c][key] for c in codes)
    n = 0
    for value, freq in sorted(counts.items()):
        ranks[key, value] = round(100 * (n + freq / 2) / len(codes))
        n += freq

def profile(code):
    r = data[code]
    oi = [round((r[k] - 1) * 100 / 6) for k in interest]
    if not all(0 <= x <= 100 for x in oi):
        raise ValueError(code)
    return {"code":code, "title":titles[code], "summary":source[code]["Description"], "interests":oi,
            "style":[ranks[k,r[k]] for k in style], "skills":[ranks[k,r[k]] for k in skills]}

result = [profile(code) for code in codes]
target = Path(__file__).resolve().parents[1] / "src/lib/occupation-index.json"
target.write_bytes(("[\n" + ",\n".join(json.dumps(p, ensure_ascii=False, separators=(",",":")) for p in result) + "\n]\n").encode())
print(len(result), "occupations", Counter(interest[p["interests"].index(max(p["interests"]))] for p in result))
