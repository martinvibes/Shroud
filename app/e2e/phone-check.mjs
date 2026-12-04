import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await p.goto('http://localhost:5199/');
await p.getByText('On chain right now').waitFor({ timeout: 60000 });
await p.screenshot({ path: process.argv[2], clip: { x: 0, y: 0, width: 390, height: 844 } });
await b.close();
