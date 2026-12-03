from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import json,time
url='http://127.0.0.1:8765/Libsearch/'
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1280,'height':900})
 page.route('https://fonts.googleapis.com/**',lambda r:r.abort())
 page.set_default_timeout(7000)
 def get():
  page.goto(url,wait_until='domcontentloaded')
  expect(page.locator('#books article')).to_have_count(12)
 def check(id,fun):
  t=time.perf_counter()
  try: fun()
  except Exception as e: results.append([id,'FAIL',str(e).splitlines()[0],round(time.perf_counter()-t,2)])
  else: results.append([id,'PASS','Chromium · local static build',round(time.perf_counter()-t,2)])
 def search(text):
  get();page.locator('#search').fill(text);expect(page.locator('#books article')).to_have_count(1);expect(page.locator('#books')).to_contain_text('Абай жолы')
 def category():
  get();page.locator('[data-category="Роман"]').click();expect(page.locator('#books article')).to_have_count(5)
 def details():
  get();page.locator('button.secondary[data-action="details"][data-id="1"]').click();expect(page.locator('dialog')).to_be_visible();expect(page.locator('dialog')).to_contain_text('Мұхтар Әуезов');page.keyboard.press('Escape');expect(page.locator('dialog')).not_to_be_visible()
 def reserve():
  get();page.locator('[data-action="reserve"][data-id="1"]').click();page.locator('[data-action="commit-reserve"]').click();expect(page.locator('#badge')).to_have_text('1')
 def persistence():
  page.locator('#nav-reservations').click();page.reload(wait_until='domcontentloaded');expect(page.locator('#reservation-list')).to_contain_text('Абай жолы')
 def cancel():
  page.locator('[data-action="cancel"][data-id="1"]').click();page.locator('[data-action="commit-cancel"]').click();expect(page.locator('#no-reservations')).to_be_visible()
 def unavailable():
  get();expect(page.locator('[data-action="reserve"][data-id="4"]')).to_be_disabled()
 def mobile():
  page.set_viewport_size({'width':320,'height':720});get(); assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth');page.set_viewport_size({'width':1280,'height':900})
 for i,f in enumerate([lambda:search('Абай жолы'),lambda:search('Әуезов'),category,details,reserve,persistence,cancel,unavailable,mobile],1):check(f'UAT-{i:02}',f)
 b.close()
Path(__file__).with_name('browser-test.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
print(results)
