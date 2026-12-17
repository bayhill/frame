import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME_PATH') or None,args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg=b.new_page(); pg.goto('http://localhost:8765/test/webgl_probe.html')
    pg.wait_for_function('window.done',timeout=15000); print(pg.evaluate('window.done'))
    b.close()
