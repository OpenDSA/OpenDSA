/* Actual FileReader imports and downloaded JFF files in a clean Chrome context.
 * NODE_PATH=<playwright modules> BROWSER_CHANNEL=chrome node tools/regression/grammar-xml-roundtrip-ui.cjs
 * --baseline confirms the two original failures without changing production code.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright');
const {closeTestBrowser} = require('./grammar-unit-browser-cleanup.cjs');
const root = path.resolve(process.env.GRAMMAR_TEST_ROOT || path.join(__dirname, '../..'));
const baseline = process.argv.includes('--baseline');
const watchdog = setTimeout(() => { console.error('XML browser regression exceeded 120 seconds.'); process.exit(1); }, 120000);
const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/AV/OpenFLAP/xml-exercise-fixture.html') {
      // Exercise XML entry, using the actual page/controller without a parsing
      // activity auto-starting. No controller methods are replaced.
      const html = await fs.readFile(path.join(root, 'AV/OpenFLAP/grammarEditor.html'), 'utf8');
      res.setHeader('Content-Type', 'text/html');
      res.end(html.replace('<h1 id="editor">', '<h1 id="xmlfixture">'));
      return;
    }
    const file = path.resolve(root, '.' + decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
    const data = await fs.readFile(file);
    res.setHeader('Content-Type', ({'.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.json':'application/json'})[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch { res.writeHead(404); res.end('Not found'); }
});
const escape = text => text.replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'})[c]);
const documentXML = body => '<?xml version="1.0" encoding="UTF-8"?><structure><type>grammar</type>' + body + '</structure>';
const production = (left, right) => '<production><left>' + escape(left) + '</left>' +
  (right === null ? '<right/>' : '<right>' + escape(right) + '</right>') + '</production>';

(async () => {
  console.log('Preparing XML browser regression');
  let browserServer, browser, context;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'grammar-xml-'));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  console.log('Local test server ready');
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    console.log('Launching isolated Chrome');
    browserServer = await chromium.launchServer({channel:process.env.BROWSER_CHANNEL || 'chrome', headless:true, timeout:15000});
    browser = await chromium.connect(browserServer.wsEndpoint());
    console.log('Chrome connected');
    context = await browser.newContext({acceptDownloads:true, viewport:{width:1200, height:900}});
    await context.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    const errors = [], dialogs = [];
    async function page() {
      const p = await context.newPage();
      p.setDefaultTimeout(10000);
      p.on('pageerror', e => errors.push(e.message));
      p.on('dialog', async d => { dialogs.push(d.message()); await d.dismiss(); });
      await p.goto(base + '/AV/OpenFLAP/grammarEditor.html');
      await p.waitForSelector('.jsavmatrix');
      console.log('Editor ready');
      return p;
    }
    const rows = p => p.evaluate(() => arr.filter(r => r[0]).map(r => [r[0], r[2]]));
    async function importXML(p, xml, expected) {
      await p.locator('#loadfile').setInputFiles({name:'input.jff', mimeType:'text/xml', buffer:Buffer.from(xml)});
      await p.waitForFunction(wanted => JSON.stringify(arr.filter(r => r[0]).map(r => [r[0], r[2]])) === JSON.stringify(wanted), expected);
      assert.deepEqual(await rows(p), expected);
    }
    async function save(p, name) {
      await p.locator('.grammar-menu summary').filter({hasText:/^File$/}).click();
      const event = p.waitForEvent('download');
      await p.locator('#savefile').click();
      const download = await event;
      const file = path.join(dir, name);
      await download.saveAs(file);
      assert.equal(await download.failure(), null);
      return {file, xml:await fs.readFile(file, 'utf8')};
    }
    async function canonical(p, xml) {
      // Independent browser XML parser, rather than the editor's import helper.
      return p.evaluate(text => {
        const doc = new DOMParser().parseFromString(text, 'application/xml');
        if (doc.getElementsByTagName('parsererror').length) throw new Error('Downloaded file is invalid XML');
        return Array.from(doc.getElementsByTagName('production'), el =>
          ['left', 'right'].map(tag => el.getElementsByTagName(tag)[0].textContent));
      }, xml);
    }
    if (baseline) {
      const p = await page();
      await p.locator('#loadfile').setInputFiles({name:'empty.jff', mimeType:'text/xml', buffer:Buffer.from(documentXML(production('S', null)))});
      await p.waitForTimeout(100);
      assert.ok(errors.some(e => /nodeValue|undefined/.test(e)), 'Expected the empty-RHS exception');
      const q = await page();
      const special = [['S', 'a&b<>' + '"\'']];
      await importXML(q, documentXML(production(...special[0])), special);
      const saved = await save(q, 'baseline.jff');
      await assert.rejects(canonical(q, saved.xml), /invalid XML/);
      console.log('CONFIRMED baseline: empty RHS throws; special-character save produces invalid XML.');
      return;
    }

    const fixtures = [
      ['self-closing', documentXML(production('S', null)), [['S','λ']]],
      ['empty-pair', documentXML('<production><left>S</left><right></right></production>'), [['S','λ']]],
      ['empty-cdata', documentXML('<production><left>S</left><right><![CDATA[]]></right></production>'), [['S','λ']]],
      ['ordinary', documentXML(production('S','AB') + production('A','a') + production('B','b')), [['S','AB'],['A','a'],['B','b']]],
      ['mixed', documentXML(production('S','aS') + production('S',null)), [['S','aS'],['S','λ']]],
      ['special', documentXML(production('S','a&b<>"\' c') + production('A&B','x>y<z') + production('A','&lt; &amp; 😀')), [['S','a&b<>"\' c'],['A&B','x>y<z'],['A','&lt; &amp; 😀']]],
      ['split-text', documentXML('<production><left>S</left><right>a&amp;<![CDATA[<]]>b&gt;z</right></production>'), [['S','a&<b>z']]],
      ['non-S-unicode', documentXML(production('A','你😀ε') + production('AB','a&b')), [['A','你😀ε'],['AB','a&b']]],
      ['no-productions', documentXML(''), []]
    ];
    for (const [name, xml, expected] of fixtures) {
      const p = await page();
      if (name === 'no-productions') {
        await importXML(p, documentXML(production('S','a')), [['S','a']]);
      }
      await importXML(p, xml, expected);
      const first = await save(p, name + '.jff');
      assert.deepEqual(await canonical(p, first.xml), expected, name + ' downloaded rules');
      assert.ok(first.xml.includes('\n'), 'Keep readable line breaks');
      const reopened = await page();
      await reopened.locator('#loadfile').setInputFiles(first.file);
      await reopened.waitForFunction(wanted => JSON.stringify(arr.filter(r=>r[0]).map(r=>[r[0],r[2]])) === JSON.stringify(wanted), expected);
      assert.deepEqual(await rows(reopened), expected, name + ' reopened file');
      const second = await save(reopened, name + '-again.jff');
      assert.deepEqual(await canonical(reopened, second.xml), expected, name + ' second save');
      if (name === 'special') {
        // Editing a loaded quoted value must not truncate it at an HTML attribute boundary.
        await reopened.locator('.jsavmatrix .jsavarray').first().locator('li').nth(2).click();
        assert.equal(await reopened.locator('#firstinput').inputValue(), expected[0][1]);
        const edited = 'x & < > " \' with spaces';
        await reopened.locator('#firstinput').fill(edited);
        await reopened.locator('#firstinput').press('Tab');
        const third = await save(reopened, 'edited.jff');
        const editedRows = [[expected[0][0],edited], ...expected.slice(1)];
        assert.deepEqual(await canonical(reopened, third.xml), editedRows);
        await importXML(reopened, third.xml, editedRows);
      }
      await p.close(); await reopened.close();
      console.log('PASS ' + name + ': import, disk download, fresh-page reopen and repeat save');
    }

    const p = await page();
    const preserved = [['S','aS'],['S','λ']];
    await importXML(p, documentXML(production('S','aS') + production('S',null)), preserved);
    for (const xml of [
      '<structure><type>grammar</type><production>',
      '<structure><production><left>S</left><right>a</right></production></structure>',
      '<structure><type/></structure>',
      '<structure><type>fa</type></structure>',
      documentXML('<production><left>S</left></production>'),
      documentXML('<production><right>a</right></production>'),
      documentXML('<production><left/><right>a</right></production>'),
      documentXML(production('S','b') + '<production><left>A</left></production>')
    ]) {
      const before = dialogs.length;
      await p.locator('#loadfile').setInputFiles({name:'invalid.jff', mimeType:'text/xml', buffer:Buffer.from(xml)});
      await p.waitForFunction(() => document.querySelector('#loadfile').value === '');
      // The dialog is dismissed by our listener before waiting for the next file.
      assert.equal(dialogs.length, before + 1);
      assert.deepEqual(await rows(p), preserved, 'Bad input must not discard the working grammar');
    }
    console.log('PASS malformed/wrong-type/incomplete XML: one message, no exception, working grammar preserved');

    // The shared serializer/parser also supplies Multiple Grammars navigation.
    await p.locator('.grammar-menu summary').filter({hasText:/^File$/}).click();
    await p.locator('#multipleButton').click();
    await p.locator('.grammar-menu summary').filter({hasText:/^File$/}).click();
    await p.locator('#addExerciseButton').click();
    await p.locator('#exerciseLinks a').nth(1).click();
    await p.waitForFunction(() => !arr.some(r=>r[0]));
    await p.locator('#exerciseLinks a').nth(0).click();
    assert.deepEqual(await rows(p), preserved);
    const multiple = await save(p, 'multiple.jff');
    assert.deepEqual(await canonical(p, multiple.xml), preserved);
    assert.equal(await p.evaluate(xml => new DOMParser().parseFromString(xml,'text/xml').getElementsByTagName('grammar').length, multiple.xml), 2);
    assert.deepEqual(errors, []);
    console.log('PASS multiple grammar navigation and save; no page exceptions');

    await context.route('**/AV/OpenFLAP/exercises/grammarTests.xml', route => route.fulfill({
      contentType:'text/xml',
      body:documentXML('<grammar>' + production('S', null) + production('A','a&<>"\'') + '</grammar>')
    }));
    const exercise = await context.newPage();
    exercise.on('pageerror', e => errors.push(e.message));
    exercise.on('dialog', async d => { dialogs.push(d.message()); await d.dismiss(); });
    await exercise.goto(base + '/AV/OpenFLAP/xml-exercise-fixture.html');
    const exerciseRows = [['S','λ'], ['A','a&<>"\'']];
    await exercise.waitForFunction(wanted => JSON.stringify(arr.filter(r=>r[0]).map(r=>[r[0],r[2]])) === JSON.stringify(wanted), exerciseRows);
    assert.deepEqual(await rows(exercise), exerciseRows);
    assert.deepEqual(errors, []);
    console.log('PASS exercise XML initialization: empty RHS and special characters; no page exceptions');
  } finally {
    try { console.log('Browser cleanup: ' + await closeTestBrowser(context, browserServer, {client:browser})); }
    finally {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      await fs.rm(dir, {recursive:true, force:true});
      clearTimeout(watchdog);
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
