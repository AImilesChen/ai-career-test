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
OUT = Path("artifacts/stage07-qa")
OUT.mkdir(parents=True, exist_ok=True)
fixture = OUT / "invalid-resume.txt"
fixture.write_text("not a supported resume format", encoding="utf-8")

options = Options()
options.add_argument("--headless=new")
options.add_argument("--no-sandbox")
options.add_argument("--disable-dev-shm-usage")
options.add_argument("--no-proxy-server")
options.add_experimental_option("mobileEmulation", {"deviceMetrics": {"width": 390, "height": 844, "pixelRatio": 1}})

driver = webdriver.Chrome(options=options)
driver.execute_cdp_cmd("Network.enable", {})
driver.execute_cdp_cmd("Network.setBlockedURLs", {"urls": ["*/v1/assessment-drafts*"]})
wait = WebDriverWait(driver, 15)
checks: list[dict[str, object]] = []

def check(name: str, condition: bool, evidence: str) -> None:
    checks.append({"name": name, "passed": bool(condition), "evidence": evidence})
    if not condition:
        raise AssertionError(f"{name}: {evidence}")

try:
    driver.get(BASE + "/")
    driver.execute_script("localStorage.removeItem('ai-career-test-consent-v1')")
    driver.refresh()
    reject = wait.until(lambda d: d.find_element(By.XPATH, "//button[contains(., 'Reject non-essential')]"))
    reject.click()
    wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".consent-card") == [])
    check("consent choice persists", '"decided":true' in driver.execute_script("return localStorage.getItem('ai-career-test-consent-v1') || ''"), "non-essential analytics rejected and dialog closed")
    menu = wait.until(lambda d: d.find_element(By.CSS_SELECTOR, ".mobile-menu-button"))
    menu.click()
    dialog = wait.until(lambda d: d.find_element(By.CSS_SELECTOR, "#mobile-nav"))
    check("mobile navigation opens", dialog.is_displayed() and menu.get_attribute("aria-expanded") == "true", "#mobile-nav visible; aria-expanded=true")
    menu.click()
    wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, "#mobile-nav") == [])
    check("mobile navigation closes", menu.get_attribute("aria-expanded") == "false", "toggle close restores collapsed state")

    driver.get(BASE + "/test")
    first = wait.until(lambda d: d.find_element(By.CSS_SELECTOR, ".choice"))
    first.click()
    next_button = driver.find_element(By.XPATH, "//button[contains(., 'Next')]")
    check("assessment answer enables next", next_button.is_enabled(), "first answer selected")
    before = driver.find_element(By.CSS_SELECTOR, ".progress-copy").text
    next_button.click()
    wait.until(lambda d: d.find_element(By.CSS_SELECTOR, ".progress-copy").text != before)
    check("assessment advances", "Question 2" in driver.find_element(By.CSS_SELECTOR, ".progress-copy").text, driver.find_element(By.CSS_SELECTOR, ".progress-copy").text)

    driver.get(BASE + "/ats-resume-checker")
    upload = wait.until(lambda d: d.find_element(By.ID, "resume-file"))
    upload.send_keys(str(fixture.resolve()))
    alert = wait.until(lambda d: d.find_element(By.CSS_SELECTOR, "[role=alert]"))
    check("resume validation rejects unsupported type", "PDF or DOCX" in alert.text, alert.text)

    driver.get(BASE + "/pricing")
    pack = wait.until(lambda d: d.find_element(By.LINK_TEXT, "Get the Resume Direction Pack"))
    pack_href = pack.get_attribute("href") or ""
    check("pricing CTA preserves frozen plan", pack_href.endswith("/test?plan=resume"), pack_href)
    driver.execute_script("arguments[0].click();", pack)
    wait.until(lambda d: "/test?plan=resume" in d.current_url)
    check("pricing CTA routes to assessment", "/test?plan=resume" in driver.current_url, driver.current_url)

    driver.get(BASE + "/workspace")
    sign_in = wait.until(lambda d: d.find_element(By.LINK_TEXT, "Sign in with Google"))
    sign_in_href = sign_in.get_attribute("href") or ""
    check("workspace uses Google OAuth recovery", "/v1/auth/google/start?return_to=%2Fworkspace" in sign_in_href, sign_in_href)
    cells = driver.find_elements(By.CSS_SELECTOR, ".workspace-mobile-nav > *")
    sizes = [(round(c.rect["width"]), round(c.rect["height"])) for c in cells]
    check("workspace bottom cells meet 44px target", len(cells) == 4 and all(w >= 44 and h >= 44 for w, h in sizes), str(sizes))

    driver.get(BASE + "/ai-policy")
    driver.execute_script("window.scrollTo(0, document.body.scrollHeight)")
    time.sleep(0.1)
    check("legal page reaches footer", driver.find_element(By.CSS_SELECTOR, ".footer-bottom").is_displayed(), "AI Policy scroll-end reached")
finally:
    driver.quit()

report = {"viewport": "390x844 mobile emulation", "checks": checks, "passed": sum(1 for c in checks if c["passed"]), "total": len(checks)}
(OUT / "user-path-qa.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps(report, indent=2))
