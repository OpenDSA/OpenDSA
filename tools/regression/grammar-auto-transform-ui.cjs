// Local, isolated browser checks. Never contacts a grading backend.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {closeTestBrowser} = require('./grammar-unit-browser-cleanup.cjs');
const root = path.resolve(process.argv[2] || path.join(__dirname, '../..'));
const editorPath = '/AV/OpenFLAP/grammarEditor.html';
const exercisePath = '/AV/OpenFLAP/exercises/FLAssignments/Grammar/GramIntro3str.html';
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    // Fixture-only author configuration; no production query-string bypass.
    if ([editorPath, exercisePath].includes(url.pathname) && url.searchParams.has('policy')) {
      data = data.toString().replace(/<body\b/, '<body data-allow-automatic-transform="' +
        (url.searchParams.get('policy') === 'allow' ? 'true' : 'false') + '"');
    }
    res.setHeader('Content-Type', ({'.html':'text/html', '.js':'application/javascript',
      '.css':'text/css', '.json':'application/json'})[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
});
const watchdog = setTimeout(() => { console.error('Automatic conversion browser test exceeded 180s'); process.exit(1); }, 180000);
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browserServer, browser, context;
  try {
    browserServer = await chromium.launchServer({channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true});
    browser = await chromium.connect(browserServer.wsEndpoint());
    context = await browser.newContext({acceptDownloads: true, viewport: {width: 1200, height: 850}});
    context.setDefaultTimeout(15000);
    await context.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    const errors = [];
    context.on('page', page => {
      page.on('pageerror', error => errors.push(error.message));
      page.on('dialog', d => d.accept());
    });
    const page = await context.newPage();
    const rows = p => p.evaluate(() => arr.filter(r => r[0]).map(r => [r[0], r[2]]));
    async function load(rules) {
      await page.goto(base + editorPath, {waitUntil: 'domcontentloaded'});
      await page.waitForSelector('.jsavmatrix');
      const xml = '<structure><type>grammar</type>' + rules.map(([l,r]) =>
        '<production><left>' + l + '</left><right>' + r + '</right></production>').join('') + '</structure>';
      await page.locator('#loadfile').setInputFiles({name: 'test.jff', mimeType: 'text/xml', buffer: Buffer.from(xml)});
      await page.waitForFunction(expected => JSON.stringify(arr.filter(r => r[0]).map(r => [r[0],r[2]])) === JSON.stringify(expected), rules);
    }
    async function command(id) {
      await page.locator('.grammar-menu summary').filter({hasText: /^Convert$/}).click();
      await page.locator(id).click();
    }
    async function auto() {
      await command('#autoTransformButton');
      assert.match(await page.locator('.jsavoutput').innerText(), /Automatic conversion completed|already in Chomsky/);
    }
    const original = [['S','AaA'], ['A','λ'], ['A','b']];
    await load(original);
    await auto();
    const converted = await rows(page);
    assert.ok(converted.some(([l,r]) => l === 'S' && r === 'a'));
    assert.ok(converted.every(([,r]) => /^[A-Z]{2}$/.test(r) || (r.length === 1 && !/[A-Zλ]/.test(r))));
    await page.locator('#restoreAutomaticGrammar').click();
    assert.deepEqual(await rows(page), original);
    assert.equal(await page.locator('#restoreAutomaticGrammar').count(), 0);
    console.log('PASS menu conversion, repeated nullable grammar and exact restore');

    await load([['S','ab']]);
    await page.locator('.jsavmatrix .jsavarray').first().locator('li').nth(2).click();
    await page.locator('#firstinput').fill('abcd');
    await auto();
    const pendingResult = await rows(page);
    assert.ok(pendingResult.some(([,r]) => r === 'd'), 'Pending edit must be committed before conversion');
    await auto();
    assert.deepEqual(await rows(page), pendingResult);
    if (process.env.GRAMMAR_AUTO_SCREENSHOT) await page.screenshot({path: process.env.GRAMMAR_AUTO_SCREENSHOT, fullPage: true});
    await page.locator('#restoreAutomaticGrammar').click();
    assert.deepEqual(await rows(page), [['S','abcd']]);
    console.log('PASS pending cell input, repeated conversion and original restore');

    await load([['AB','a']]);
    await command('#autoTransformButton');
    assert.match(await page.locator('.jsavoutput').innerText(), /context-free grammar/);
    assert.deepEqual(await rows(page), [['AB','a']]);
    assert.equal(await page.locator('#restoreAutomaticGrammar').count(), 0);
    console.log('PASS unsupported input leaves original grammar editable');

    await load([['S','aSb'],['S','λ']]);
    await auto();
    const recursive = await rows(page);
    const start = recursive[0][0];
    assert.notEqual(start, 'S');
    assert.ok(recursive.some(([l,r]) => l === start && r === 'λ'));
    assert.ok(!recursive.some(([,r]) => r.includes(start)));
    await page.locator('.grammar-menu summary').filter({hasText: /^File$/}).click();
    const downloaded = page.waitForEvent('download');
    await page.locator('#savefile').click();
    const file = await downloaded;
    assert.equal(await file.failure(), null);
    const chunks = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    const saved = Buffer.concat(chunks);
    await page.goto(base + editorPath, {waitUntil: 'domcontentloaded'});
    await page.waitForSelector('.jsavmatrix');
    await page.locator('#loadfile').setInputFiles({name: 'converted.jff', mimeType: 'text/xml', buffer: saved});
    await page.waitForFunction(expected => JSON.stringify(arr.filter(r => r[0]).map(r => [r[0],r[2]])) === JSON.stringify(expected), recursive);
    await page.locator('.grammar-menu summary').filter({hasText: /^Input$/}).click();
    const popup = page.waitForEvent('popup');
    await page.locator('#cykbutton').click();
    const parser = await popup;
    await parser.waitForSelector('#parsebutton');
    assert.equal(await parser.locator('#parsebutton').isEnabled(), true);
    for (const [input, accepted] of [['aabb',true], ['',true], ['aa',false]]) {
      await parser.locator('#input').fill(input);
      await parser.locator('#parsebutton').click();
      assert.match(await parser.locator('#message').innerText(), accepted ? / accepted$/ : / rejected$/);
    }
    await parser.close();
    console.log('PASS recursive nullable start, real download/reopen and CYK acceptance/rejection/empty input');

    await page.goto(base + editorPath + '?policy=deny', {waitUntil: 'domcontentloaded'});
    await page.waitForSelector('.jsavmatrix');
    assert.equal(await page.locator('#autoTransformButton').isDisabled(), true);
    assert.equal(await page.locator('#autoTransformButton').isVisible(), false);
    await page.evaluate(() => { arr=[['S','→','ab']]; $('#autoTransformButton').trigger('click'); });
    assert.deepEqual(await rows(page), [['S','ab']]);
    assert.equal(await page.locator('#restoreAutomaticGrammar').count(), 0);
    await page.goto(base + exercisePath, {waitUntil: 'domcontentloaded'});
    await page.locator('input[name=grade]').waitFor();
    assert.equal(await page.locator('#autoTransformButton').count(), 0);
    console.log('PASS standalone explicit disable and default exercise exclusion');

    await page.goto(base + exercisePath + '?policy=allow', {waitUntil: 'domcontentloaded'});
    await page.locator('input[name=grade]').waitFor();
    // Existing grading controls/parser stay real; only supply the working rows.
    const answer = [['S','aA'],['S','b'],['S','bB'],['A','b'],['B','ab']];
    await page.evaluate(answer => { arr = answer.map(([l,r]) => [l,'→',r]); }, answer);
    await page.locator('#autoTransformButton').click();
    assert.match(await page.locator('.jsavoutput').innerText(), /Automatic conversion completed/);
    await page.locator('input[name=grade]').click();
    assert.match(await page.locator('#percentage').innerText(), /7 \/ 7/);
    await page.locator('#restoreAutomaticGrammar').click();
    assert.deepEqual(await rows(page), answer);
    await page.locator('#autoTransformButton').click();
    await page.locator('input[name=reset]').click();
    assert.deepEqual(await rows(page), []);
    assert.equal(await page.locator('#restoreAutomaticGrammar').count(), 0);
    assert.equal(await page.locator('#autoTransformButton').isVisible(), true);
    console.log('PASS opt-in construction exercise, real 7/7 grading, restore and Reset');

    for (const filename of ['CFGTransEx1', 'ChomskyEx']) {
      await page.goto(base + '/AV/OpenFLAP/exercises/FLAssignments/CFL/' + filename + '.html', {waitUntil: 'domcontentloaded'});
      await page.locator('input[name=grade]').waitFor();
      assert.equal(await page.locator('#autoTransformButton').count(), 0);
      assert.ok(await page.locator('.jsavmatrix').count());
    }
    assert.deepEqual(errors, []);
    console.log('PASS guided transformation/CNF exercises initialize unchanged; no page errors');
  } finally {
    try { console.log('Browser cleanup: ' + await closeTestBrowser(context, browserServer, {client: browser})); }
    finally { server.closeAllConnections(); await new Promise(r => server.close(r)); clearTimeout(watchdog); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
