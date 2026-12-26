"""Rebuild the O*NET® 31.1 software dictionary offline. Python 3.9+.
CSV https://www.onetcenter.org/dl_files/database/db_31_1_csv/software_skills.csv
CC BY 4.0. See public/licenses/ats/notices.txt for attribution and changes.
"""
import argparse
import csv
import hashlib
import json
import re
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("csv", type=Path)
parser.add_argument("--check", action="store_true")
args = parser.parse_args()
root = Path(__file__).resolve().parents[1] / "src/lib"
if hashlib.sha256(args.csv.read_bytes()).hexdigest() != "74d3f02019cac94044b066a70c04acad15e051d8921516d78f63f5c4124d393a":
    raise SystemExit("Expected the unmodified 31.1 CSV. Review new versions and licensing before changing this pin.")
with args.csv.open(encoding="utf-8-sig", newline="") as f:
    rows = list(csv.DictReader(f))
site = {r["code"] for r in json.loads((root / "occupation-index.json").read_text("utf8"))}
if len(rows) != 31821 or len(site) != 878 or not site <= {r["O*NET-SOC Code"] for r in rows}:
    raise SystemExit("Check occupation coverage")
names = {r["Workplace Example"].lower() for r in rows
         if r["O*NET-SOC Code"] in site and "Y" in (r["Hot Technology"], r["In Demand"])}
terms = sorted(s for s in names if len(s) > 2 and re.fullmatch(r"[a-z0-9.+#]+(?: [a-z0-9.+#]+)*", s))
out = root / "server/ats-software.json"
content = json.dumps(terms, indent=2, ensure_ascii=False) + "\n"
if args.check:
    if content != out.read_text("utf8"):
        raise SystemExit("Mismatch in " + str(out))
else:
    out.write_bytes(content.encode("utf8"))
print(f"{len(rows)} records, {len(site)} occupations, {len(names)} candidates, {len(terms)} terms")
