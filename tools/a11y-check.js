/* Accessibility scan on every prospectus and the app (pros-a11y, December 12, 2026).

     node tools/a11y-check.js <sponsorship repo folder>

   Runs with the Playwright and axe-core the Sponsorship Portal's checks install (sponsorship/tests), in GitHub
   before anything is published (.github/workflows/checks.yml). Opens each page on practice data, at desktop and
   phone width, and fails on any WCAG 2.1 A or AA problem axe-core finds (labels, contrast, keyboard use, names).
   Nothing reaches a real address. */
const fs = require('fs');
const path = require('path');
const http = require('http');

const PROS = path.resolve(__dirname, '..');
const PORTAL = path.resolve(process.argv[2] || path.join(PROS, '..', 'sponsorship'));
const PAGES = [['2027 Series and Winter', ''], ['Spring 2027', 'spring-2027/'], ['Fall 2027', 'fall-2027/'],
  ['Spring & Fall 2027', 'spring-fall-2027/'], ['MyMISMO app', 'app/']];
const paths = { paths: [path.join(PORTAL, 'tests'), PROS] };
const { chromium } = require(require.resolve('playwright', paths));
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js', paths), 'utf8');

const ROOTS = { '/Sponsorship-Prospectus/': PROS + '/', '/sponsorship/': PORTAL + '/' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/assets/back.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end('window.MismoBack = window.MismoBack || {pages:{}};'); }
  if (p.endsWith('/')) p += 'index.html';
  let f = null;
  for (const k in ROOTS) if (p.startsWith(k)) f = ROOTS[k] + p.slice(k.length);
  if (!f || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  const t = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html' }[path.extname(f)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': t + '; charset=utf-8' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, r));
  const ORIGIN = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch();
  let bad = 0, n = 0;
  for (const [name, dir] of PAGES) {
    for (const [vname, vp] of [['desktop', { width: 1400, height: 900 }], ['phone', { width: 400, height: 860 }]]) {
      const ctx = await browser.newContext({ viewport: vp, reducedMotion: 'reduce' });
      await ctx.route(u => !u.href.startsWith(ORIGIN), r => r.abort());
      const page = await ctx.newPage();
      await page.goto(ORIGIN + '/Sponsorship-Prospectus/' + dir + '?practice', { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      await page.evaluate(AXE);
      const res = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] }));
      n++;
      if (res.violations.length) {
        bad++;
        console.log('  ✗ ' + name + ' (' + vname + ')');
        res.violations.forEach(v => console.log('      ' + v.id + ' (' + v.impact + '): ' + v.help + ' — ' + v.nodes.length + ' places, e.g. ' +
          v.nodes.slice(0, 3).map(x => x.target.join(' ')).join(' | ') + (v.nodes[0].any[0] ? '\n        ' + v.nodes[0].any[0].message : '')));
      } else console.log('  ✓ ' + name + ' (' + vname + '): no accessibility problems');
      await ctx.close();
    }
  }
  await browser.close();
  server.close();
  console.log('\n' + (n - bad) + ' passed, ' + bad + ' failed');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
