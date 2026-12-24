import { chromium } from 'playwright';
const EXECUTABLE = process.env.CHROMIUM_PATH;
const browser = await chromium.launch({ executablePath: EXECUTABLE, args:['--no-sandbox'] });
const page = await browser.newPage();
await page.goto('https://www.cnblogs.com/SilverGo', { waitUntil:'networkidle', timeout:45000 });
const links = await page.evaluate(()=>[...document.querySelectorAll('link[rel=stylesheet]')].map(l=>l.href));
console.log(links.join('\n'));
await browser.close();
