import json
import time
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.chrome.options import Options

ROOT = Path(__file__).resolve().parent
BASE = 'http://127.0.0.1:8787'


def driver(width, height, mobile=False):
    options = Options()
    options.add_argument('--headless=new')
    options.add_argument('--no-sandbox')
    options.add_argument('--disable-gpu')
    options.add_argument('--hide-scrollbars')
    options.set_capability('goog:loggingPrefs', {'browser': 'ALL', 'performance': 'ALL'})
    browser = webdriver.Chrome(options=options)
    browser.execute_cdp_cmd('Emulation.setDeviceMetricsOverride', {
        'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile,
    })
    return browser


def metrics(browser):
    return browser.execute_script("""
      return {
        width: innerWidth,
        height: innerHeight,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        externalScripts: [...document.scripts].map(s => s.src).filter(Boolean).filter(s => new URL(s).origin !== location.origin),
        dataLayer: window.dataLayer || [],
        answerStorageKeys: Object.keys(localStorage).filter(k => /answer|result|draft/i.test(k)),
      };
    """)

results = {}
desktop = driver(1440, 900)
try:
    desktop.get(BASE + '/')
    results['desktop_default'] = metrics(desktop)
    desktop.save_screenshot(str(ROOT / 'desktop-1440-home-selenium.png'))
finally:
    desktop.quit()

mobile = driver(390, 844, True)
try:
    mobile.get(BASE + '/')
    results['mobile_default'] = metrics(mobile)
    mobile.find_element(By.XPATH, "//button[normalize-space()='Accept all']").click()
    time.sleep(0.5)
    results['mobile_consented_home'] = metrics(mobile)

    mobile.get(BASE + '/test')
    time.sleep(0.4)
    mobile.find_elements(By.CSS_SELECTOR, "input[type='radio']")[2].click()
    time.sleep(0.3)
    results['mobile_test'] = metrics(mobile)
    results['mobile_test']['safeFailureVisible'] = 'Progress was not saved' in mobile.find_element(By.TAG_NAME, 'main').text
    mobile.save_screenshot(str(ROOT / 'mobile-390x844-test-selenium.png'))

    mobile.get(BASE + '/checkout?status=success&plan=report')
    time.sleep(0.3)
    results['mobile_checkout'] = metrics(mobile)
    results['mobile_checkout']['queryNotTrusted'] = 'No paid state is assumed' in mobile.find_element(By.TAG_NAME, 'main').text
    mobile.save_screenshot(str(ROOT / 'mobile-390x844-checkout-selenium.png'))

    results['browser_console_severe'] = [entry for entry in mobile.get_log('browser') if entry['level'] == 'SEVERE']
finally:
    mobile.quit()

print(json.dumps(results, indent=2))
