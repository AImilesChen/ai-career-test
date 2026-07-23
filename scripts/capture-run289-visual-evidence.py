#!/usr/bin/env python3
"""Capture deterministic local dual-viewport evidence for Stage 07 Run 289."""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import urljoin

from selenium import webdriver
from selenium.webdriver.chrome.options import Options

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3000"
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else "evidence/run289")
ROUTES = [
    ("home", "/"),
    ("test", "/test"),
    ("pricing", "/pricing"),
    ("workspace", "/workspace"),
    ("privacy", "/privacy"),
    ("terms", "/terms"),
    ("cookie-policy", "/cookie-policy"),
    ("refund-policy", "/refund-policy"),
    ("disclaimer", "/disclaimer"),
    ("ai-policy", "/ai-policy"),
    ("ats-checker", "/ats-resume-checker"),
    ("scan-evidence", "/ats-resume-checker/scan/run289-scan"),
    ("tailoring", "/ats-resume-checker/scan/run289-scan/tailor"),
    ("version-export", "/ats-resume-checker/scan/run289-scan/versions/run289-version"),
    ("result-state", "/results/run289-result"),
    ("sample-report", "/report/sample"),
    ("checkout-state", "/checkout?plan=report"),
]
VIEWPORTS = [("desktop-1440", 1440, 1000), ("mobile-390", 390, 844)]


def make_driver(width: int, height: int) -> webdriver.Chrome:
    options = Options()
    options.add_argument("--headless=new")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    options.add_argument("--hide-scrollbars")
    options.add_argument("--force-device-scale-factor=1")
    options.add_argument(f"--window-size={width},{height}")
    options.set_capability("goog:loggingPrefs", {"browser": "ALL"})
    driver = webdriver.Chrome(options=options)
    driver.set_window_size(width, height)
    return driver


def safe_name(value: str) -> str:
    return re.sub(r"[^a-z0-9-]+", "-", value.lower()).strip("-")


def capture() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    records: list[dict[str, object]] = []
    failures: list[str] = []
    for viewport, width, height in VIEWPORTS:
        driver = make_driver(width, height)
        try:
            for route_index, (key, route) in enumerate(ROUTES):
                url = urljoin(BASE_URL.rstrip("/") + "/", route.lstrip("/"))
                driver.get(url)
                time.sleep(1.0)
                if route_index == 0:
                    consent = driver.find_elements("css selector", "[aria-label='Close cookie choices']")
                    if consent:
                        driver.save_screenshot(str(OUT / f"consent-banner__{viewport}.png"))
                        consent[0].click()
                        time.sleep(0.25)
                metrics = driver.execute_script(
                    "return {innerWidth: innerWidth, innerHeight: innerHeight, scrollWidth: document.documentElement.scrollWidth, "
                    "clientWidth: document.documentElement.clientWidth, title: document.title, h1: document.querySelector('h1')?.innerText || '', "
                    "shell: document.querySelector('.site-header') ? 'public' : document.querySelector('.flow-header') ? 'assessment' : document.querySelector('.workspace-header') ? 'workspace' : 'missing'}"
                )
                png = OUT / f"{safe_name(key)}__{viewport}.png"
                driver.save_screenshot(str(png))
                logs = [entry for entry in driver.get_log("browser") if entry.get("level") == "SEVERE" and "favicon" not in entry.get("message", "")]
                overflow = int(metrics["scrollWidth"]) > int(metrics["clientWidth"])
                if overflow:
                    failures.append(f"overflow:{key}:{viewport}:{metrics['scrollWidth']}>{metrics['clientWidth']}")
                records.append({
                    "key": key,
                    "route": route,
                    "viewport": viewport,
                    "requested_size": [width, height],
                    "metrics": metrics,
                    "horizontal_overflow": overflow,
                    "severe_console": logs,
                    "screenshot": str(png),
                })
        finally:
            driver.quit()
    manifest = {"base_url": BASE_URL, "captures": records, "failures": failures}
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps({"captures": len(records), "overflow_failures": failures, "manifest": str(OUT / 'manifest.json')}, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(capture())
