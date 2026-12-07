// Real rebuilt-book regression. No PIFrames/JSAV methods are mocked.
// Build: python tools/configure.py tools/regression/grammar-textbook-graphs.json
//   --local --no-lms -b GrammarTextbookD3
// Override GRAMMAR_BOOK_PAGE if necessary. CDN GETs are allowed; POSTs are blocked.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {chromium} = require('playwright');
const {closeTestBrowser} = require('./grammar-unit-browser-cleanup.cjs');
const root = path.resolve(__dirname, '../..');
const book = process.env.GRAMMAR_BOOK_PAGE || '/Books/GrammarTextbookD3/html/CFGTransformations.html';
const output = process.env.GRAMMAR_TEST_OUTPUT || require('node:os').tmpdir();
const baseline = process.env.BASELINE_REF;
const records = [];
const originals = new Map();
if (baseline) for (const name of ['RemoveUselessFS', 'RemoveUnitFS']) {
  const file = '/AV/PIFLA/CFL/' + name + '.js';
  originals.set(file, execFileSync('git', ['show', baseline + ':' + file.slice(1)], {cwd: root}));
}
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(req.url.split('?')[0]);
  const file = path.resolve(root, '.' + pathname);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (error, data) => {
    if (error) { res.writeHead(404); return res.end('Not found'); }
    if (pathname === book) {
      let html = data.toString();
      if (req.headers['x-renderer'] === 'raphael') {
        html = html.replace('src="../../../lib/JSAVD3.js"',
          'src="../../../lib/raphael.js"></script><script src="../../../lib/JSAV.js"');
      }
      if (baseline) {
        html = html.replace(/(<script[^>]+src="[^\"]*RemoveUselessFS.js"[^>]*>)/,
          '<script src="../../../DataStructures/FLA/FA.js"></script>$1');
      }
      data = Buffer.from(html);
    } else if (originals.has(pathname)) data = originals.get(pathname);
    res.setHeader('Content-Type', ({'.html':'text/html', '.js':'application/javascript',
      '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png'})[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
});

async function graphState(panel) {
  return panel.locator('.jsavgraph').evaluateAll(graphs => graphs.map(graph => {
    const visible = el => {
      const style = getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0;
    };
    const shown = visible(graph);
    return {
      shown,
      nodes: [...graph.querySelectorAll('.jsavnode')].filter(visible).map(n => n.textContent.trim()).sort(),
      edges: [...graph.querySelectorAll('.jsavedge')].filter(visible).map(edge => {
        const box = edge.getBBox();
        return {
          from: document.getElementById(edge.dataset.startnode)?.textContent.trim(),
          to: document.getElementById(edge.dataset.endnode)?.textContent.trim(),
          arrow: edge.getAttribute('marker-end') || edge.style.markerEnd,
          size: box.width + box.height,
          finite: [box.x, box.y, box.width, box.height].every(Number.isFinite)
        };
      })
    };
  }));
}

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browserServer, browser;
  try {
    browserServer = await chromium.launchServer({channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true});
    browser = await chromium.connect(browserServer.wsEndpoint());
    for (const renderer of baseline ? ['d3'] : ['d3', 'raphael']) {
      const context = await browser.newContext({viewport: {width: 1500, height: 1050}, extraHTTPHeaders: {'x-renderer': renderer}});
      await context.route('**/*', r => ['GET','HEAD'].includes(r.request().method()) ? r.continue() : r.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      const errors = [], requested = [];
      page.on('pageerror', e => errors.push(e.stack));
      page.on('request', r => requested.push(r.url()));
      await page.goto(base + book, {waitUntil: 'domcontentloaded'});
      await page.waitForFunction(() => document.querySelector('#RemoveLambdaFS .jsavcounter')?.textContent.includes('/ 15'));
      if (baseline) {
        await page.waitForFunction(() => [...document.querySelectorAll('#RemoveUselessFS .jsavcounter, #RemoveUnitFS .jsavcounter')].every(e => e.textContent.includes('0 / 0')));
        assert.ok(errors.some(e => e.includes('rObj.attr')), errors.join('\n'));
        records.push({renderer, baseline, expectedFailure: true, errors});
        console.log('PASS baseline reproduces old FA/D3 error and 0/0 frame sets');
        await context.close();
        continue;
      }
      assert.ok(!requested.some(url => url.endsWith('/DataStructures/FLA/FA.js')), 'Book must not load the old FA dependency');
      for (const [name, total, graphStart, edgesAt] of [
        ['RemoveUselessFS', 27, 19, {20:['S','B'],21:['B','S'],22:['C','B'],23:['D','C']}],
        ['RemoveUnitFS', 28, 9, {10:['A','B'],11:['B','C'],12:['C','A'],13:['D','A']}]
      ]) {
        const panel = page.locator('#' + name);
        await page.waitForFunction(({name,total}) => document.querySelector('#'+name+' .jsavcounter')?.textContent.trim() === '1 / '+total, {name,total});
        const snapshots = [], answered = [];
        let gatingChecked = false;
        for (let frame = 1; frame <= total; frame++) {
          const counter = panel.locator('.jsavcounter');
          await counter.waitFor();
          assert.equal((await counter.innerText()).trim(), frame + ' / ' + total);
          await panel.locator('.jsavshutter').waitFor({state: 'hidden'});
          if (frame >= graphStart && (name === 'RemoveUnitFS' || frame <= 23)) {
            await page.waitForFunction(name => [...document.querySelectorAll('#'+name+' .jsavgraph')].some(g =>
              getComputedStyle(g).display !== 'none' && Number(getComputedStyle(g).opacity) > 0), name);
            const graph = (await graphState(panel)).find(g => g.shown);
            assert.ok(graph, name + ' frame ' + frame + ' missing graph');
            assert.deepEqual(graph.nodes, name === 'RemoveUnitFS' ? ['A','B','C','D','S'] : ['B','C','D','E','S']);
            const expected = Object.entries(edgesAt).filter(([step]) => Number(step) <= frame).map(([,edge]) => edge.join('→')).sort();
            assert.deepEqual(graph.edges.map(e => e.from+'→'+e.to).sort(), expected);
            for (const edge of graph.edges) {
              assert.ok(edge.finite && edge.size > 0, 'Invalid edge geometry');
              assert.ok(edge.arrow && edge.arrow !== 'none', 'Missing arrowhead');
            }
            snapshots.push({frame, graph});
            if (frame === (name === 'RemoveUnitFS' ? 13 : 23)) {
              await panel.scrollIntoViewIfNeeded();
              await panel.screenshot({path: path.join(output, name+'-'+renderer+'-graph.png')});
            }
          }
          if (frame === total) break;
          const form = page.locator('form.'+name);
          if (await form.isVisible()) {
            const question = await page.evaluate(name => {
              const injector = PIFRAMES.table[name];
              const key = injector.queue.elements[injector.queue.current];
              const q = injector.getQuestion(key);
              return {key, type:q.type, answer:q.answer};
            }, name);
            if (!gatingChecked) {
              await form.locator('input[type=submit]').click();
              assert.equal(await panel.locator('.jsavforward').evaluate(e => getComputedStyle(e).pointerEvents), 'none');
              assert.equal((await counter.innerText()).trim(), frame+' / '+total);
              gatingChecked = true;
            }
            const checkboxes = form.locator('input[type=checkbox]');
            const radios = form.locator('input[type=radio]');
            const values = Array.isArray(question.answer) ? question.answer : [question.answer];
            if (await checkboxes.count()) {
              for (const input of await checkboxes.all()) await input.setChecked(values.includes(await input.getAttribute('value')));
            } else if (await radios.count()) {
              for (const input of await radios.all()) if (values.includes(await input.getAttribute('value'))) { await input.check(); break; }
            } else await form.locator('input[type=text]').fill(String(values[0]));
            await form.locator('input[type=submit]').click();
            await page.waitForFunction(name => getComputedStyle(document.querySelector('#'+name+' .jsavforward')).pointerEvents !== 'none', name);
            answered.push(question.key);
          }
          await panel.locator('.jsavforward').click();
        }
        assert.match(await panel.locator('.jsavoutput').innerText(), /Congratulations! Frameset completed/);
        await panel.screenshot({path: path.join(output, name+'-'+renderer+'-completed.png')});
        // Navigate backward and forward over the last edge addition to test undo/redo.
        for (let frame = total; frame > (name === 'RemoveUnitFS' ? 12 : 22); frame--) await panel.locator('.jsavbackward').click();
        await panel.locator('.jsavshutter').waitFor({state: 'hidden'});
        const before = (await graphState(panel)).find(g => g.shown);
        assert.equal(before.edges.length, 3);
        await panel.locator('.jsavforward').click();
        await panel.locator('.jsavshutter').waitFor({state: 'hidden'});
        const after = (await graphState(panel)).find(g => g.shown);
        assert.equal(after.edges.length, 4);
        records.push({renderer, name, total, answered: answered.length, gatingChecked, snapshots, undoRedo:true});
        console.log('PASS '+renderer+' '+name+': '+total+' frames, '+answered.length+' real answers, geometry/arrows and backward/forward');
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await closeTestBrowser(null, browserServer, {client: browser});
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    fs.writeFileSync(path.join(output, baseline ? 'grammar-textbook-baseline.json' : 'grammar-textbook-graphs.json'), JSON.stringify(records, null, 2));
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
