import json
import time
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.chrome.options import Options

root = Path(__file__).resolve().parent
options = Options()
for arg in ('--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars'):
    options.add_argument(arg)
browser = webdriver.Chrome(options=options)
browser.execute_cdp_cmd('Emulation.setDeviceMetricsOverride', {
    'width': 390, 'height': 844, 'deviceScaleFactor': 1, 'mobile': True,
})
try:
    browser.get('http://127.0.0.1:8787/')
    browser.find_element(By.XPATH, "//button[normalize-space()='Accept all']").click()
    browser.get('http://127.0.0.1:8787/test')
    for number in range(1, 41):
        radios = browser.find_elements(By.CSS_SELECTOR, "input[type='radio']")
        radios[(number - 1) % 5].click()
        time.sleep(0.03)
        button_text = 'See my results' if number == 40 else 'Next question'
        browser.find_element(By.XPATH, f"//button[normalize-space()='{button_text}']").click()
        time.sleep(0.03)
    time.sleep(0.3)
    main_text = browser.find_element(By.TAG_NAME, 'main').text
    result = browser.execute_script("""
      return {
        width: innerWidth,
        height: innerHeight,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        path: location.pathname,
        dataLayer: window.dataLayer || [],
        answerStorageKeys: Object.keys(localStorage).filter(k => /answer|result|draft/i.test(k)),
      };
    """)
    result.update({
        'question40Reached': 'Question 40 of 40' in main_text,
        'finalSafeFailureVisible': 'secure service is not configured' in main_text,
        'fakeResultNavigation': browser.current_url.endswith('/test') is False,
    })
    browser.save_screenshot(str(root / 'mobile-390x844-question40-safe-failure.png'))
    print(json.dumps(result, indent=2))
finally:
    browser.quit()
