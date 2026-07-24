from __future__ import annotations

import json
import os
import time
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

BASE = (os.environ.get("QA_BASE_URL") or "http://127.0.0.1:3000").rstrip("/")
OUT = Path("artifacts/stage07-qa/mobile-390x844")
OUT.mkdir(parents=True, exist_ok=True)

options = Options()
options.add_argument("--headless=new")
options.add_argument("--no-sandbox")
options.add_argument("--disable-dev-shm-usage")
options.add_argument("--no-proxy-server")
options.add_argument("--hide-scrollbars")
options.add_experimental_option("mobileEmulation", {"deviceMetrics": {"width": 390, "height": 844, "pixelRatio": 1}, "userAgent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/125 Mobile Safari/537.36"})

driver = webdriver.Chrome(options=options)
wait = WebDriverWait(driver, 15)
results = []
try:
    for name, route in [
        ("home", "/"), ("test", "/test"), ("pricing", "/pricing"),
        ("ats-checker", "/ats-resume-checker"), ("workspace", "/workspace"),
        ("privacy", "/privacy"), ("terms", "/terms"),
        ("cookie-policy", "/cookie-policy"), ("refund-policy", "/refund-policy"),
        ("disclaimer", "/disclaimer"), ("ai-policy", "/ai-policy"),
    ]:
        driver.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 1, "mobile": True})
        driver.get(BASE + route)
        wait.until(lambda d: d.execute_script("return document.readyState") == "complete")
        time.sleep(0.2)
        metrics = driver.execute_script("""
          const root=document.documentElement;
          const selectors='button,textarea,select,summary,a.btn,.mobile-menu-button,.workspace-mobile-nav>a,.workspace-mobile-nav>span,label:has(input[type=radio]),label:has(input[type=checkbox]),label:has(input[type=file])';
          const bad=[...new Set(document.querySelectorAll(selectors))].filter(e=>{
            const r=e.getBoundingClientRect(),s=getComputedStyle(e);
            return s.display!=='none' && s.visibility!=='hidden' && r.width>0 && r.height>0 && (r.width<44 || r.height<44);
          }).map(e=>({tag:e.tagName,text:(e.innerText||e.getAttribute('aria-label')||e.id||'').trim().slice(0,80),w:Math.round(e.getBoundingClientRect().width),h:Math.round(e.getBoundingClientRect().height)}));
          return {innerWidth,innerHeight,clientWidth:root.clientWidth,scrollWidth:root.scrollWidth,bodyScrollWidth:document.body.scrollWidth,overflow:Math.max(root.scrollWidth,document.body.scrollWidth)>root.clientWidth,badTargets:bad};
        """)
        driver.save_screenshot(str(OUT / f"{name}.png"))
        results.append({"route": route, **metrics})
finally:
    driver.quit()

report={"viewport":"390x844 mobile emulation","routes":results,"overflow_failures":[r["route"] for r in results if r["overflow"]],"target_failures":[{"route":r["route"],"targets":r["badTargets"]} for r in results if r["badTargets"]]}
(OUT.parent / "mobile-qa.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps(report, indent=2))
if report["overflow_failures"] or report["target_failures"]:
    raise SystemExit(1)
