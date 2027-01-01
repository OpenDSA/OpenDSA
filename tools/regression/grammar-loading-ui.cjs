// Build first: python tools/configure.py tools/regression/grammar-loading.json --local --no-lms -b GrammarLoading
// Real browser, JSAV, grading and PIFrames. Faults affect HTTP transport only.
// GRAMMAR_LOADING_RENDERER=raphael optionally checks the legacy book renderer.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {closeTestBrowser} = require('./grammar-unit-browser-cleanup.cjs');
const root = path.resolve(__dirname, '../..');
const output = process.env.GRAMMAR_TEST_OUTPUT || require('node:os').tmpdir();
fs.mkdirSync(output, {recursive:true});
const book = '/Books/GrammarLoading/html/';
const construction = '/AV/OpenFLAP/exercises/FLAssignments/Grammar/';
const derivation = construction + 'derivation/';
const results = [], assets = new Map(), states = new Map();
const wait = ms => new Promise(r => setTimeout(r, ms));
const server = http.createServer(async (req,res) => {
  const state = states.get(req.headers['x-loading-test']) || {};
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/slow-image.svg') {
    state.imagePending = true;
    await new Promise(resolve => { state.releaseImage = resolve; });
    state.imagePending = false;
    res.setHeader('Content-Type','image/svg+xml');
    return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
  }
  if (state.slowScript && url.endsWith(state.slowScript)) await wait(2000);
  if (state.slowQuestions && /^\/AV\/PIFLA\/CFL\/.*FS\.json$/.test(url)) await wait(700);
  if (state.failPath && url.endsWith(state.failPath) && !state.failed) {
    state.failed = true; res.writeHead(503); return res.end('Test-only temporary failure');
  }
  const file = path.resolve(root, '.'+url);
  if (!file.startsWith(root+path.sep)) {res.writeHead(403);return res.end();}
  fs.readFile(file, (error,data) => {
    if (error) {res.writeHead(404);return res.end('Not found');}
    if (process.env.GRAMMAR_LOADING_RENDERER === 'raphael' && url.startsWith(book) && url.endsWith('.html')) {
      data = Buffer.from(data.toString().replace('src="../../../lib/JSAVD3.js"',
        'src="../../../lib/raphael.js"></script><script src="../../../lib/JSAV.js"'));
    }
    if (state.slowImage && url === book+'CFG1.html') data = Buffer.from(data.toString().replace('</body>', '<img alt="" width="1" height="1" src="/slow-image.svg"></body>'));
    res.setHeader('Content-Type', ({'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
});
function instrument() {
  window.loadingTest = {xhr:[], ticks:0, loaded:false, contentReady:0};
  document.addEventListener('DOMContentLoaded', () => {
    if (window.jQuery) jQuery(document).on('odsa-content-ready', () => loadingTest.contentReady++);
  });
  setInterval(() => window.loadingTest.ticks++, 25);
  window.addEventListener('load', () => window.loadingTest.loaded = true);
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method,url,async=true) {
    window.loadingTest.xhr.push({method,url,async:async!==false});
    return open.apply(this,arguments);
  };
}
(async () => {
  await new Promise(r => server.listen(0,'127.0.0.1',r));
  const base = 'http://127.0.0.1:'+server.address().port;
  let bs,browser;
  try {
    bs = await chromium.launchServer({channel:process.env.BROWSER_CHANNEL || 'chrome',headless:true});
    browser = await chromium.connect(bs.wsEndpoint());
    async function run(name,state,fn) {
      if (process.env.GRAMMAR_LOADING_CASES && !process.env.GRAMMAR_LOADING_CASES.split(',').includes(name)) return;
      states.set(name,state);
      const ctx = await browser.newContext({viewport:{width:1450,height:1000},extraHTTPHeaders:{'x-loading-test':name}});
      await ctx.addInitScript(instrument);
      await ctx.route('**/*',async route => {
        const req=route.request();
        if (!['GET','HEAD'].includes(req.method())) return route.abort();
        if (req.url().startsWith(base)) return route.continue();
        // Cache real external GET bytes to keep repeated cold contexts deterministic.
        if (!assets.has(req.url())) assets.set(req.url(), (async () => {
          if (req.url()==='https://d3js.org/d3.v7.min.js' && process.env.D3_JS) return {body:fs.readFileSync(process.env.D3_JS),contentType:'application/javascript'};
          const response=await route.fetch();
          return {body:await response.body(),status:response.status(),headers:response.headers()};
        })());
        try {await route.fulfill(await assets.get(req.url()));} catch(e) {await route.abort();}
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(20000);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('dialog',d=>d.dismiss());
      const result={name};
      try {
        await fn(page,state,result);
        assert.deepEqual(errors,[],name+' page errors');
        result.pass=true;
        await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});
      } catch(e) {
        result.pass=false;result.error=e.stack;result.errors=errors;
        await page.screenshot({path:path.join(output,name+'-failed.png'),fullPage:true}).catch(()=>{});
        throw e;
      } finally {
        state.releaseImage?.();
        results.push(result);
        console.log(JSON.stringify(result));
        await ctx.close();
      }
    }
    await run('construction-delayed-script',{slowScript:'/jquery.ui.min.js'},async (p,s,r) => {
      await p.goto(base+construction+'GramIntro3str.html',{waitUntil:'domcontentloaded'});
      await p.getByRole('status').filter({hasText:'Loading grammar exercise'}).waitFor();
      const ticks=await p.evaluate(()=>loadingTest.ticks);
      await p.waitForTimeout(500);
      assert.ok(await p.evaluate(t=>loadingTest.ticks-t>10,ticks),'Timer must run during dependency loading');
      await p.locator('input[name=grade]').waitFor();
      const sync=await p.evaluate(()=>loadingTest.xhr.filter(x=>!x.async));
      assert.deepEqual(sync,[],'No synchronous scripts or exercise JSON');
      for (const [rules,score] of [[[['S','aA'],['S','b'],['S','bB'],['A','b'],['B','ab']],'7 / 7'],[[['S','aA'],['S','b'],['A','b']],'6 / 7']]) {
        await p.evaluate(rules=>window.arr=rules.map(([l,r])=>[l,'→',r]),rules);
        await p.locator('input[name=grade]').click();
        assert.match(await p.locator('#percentage').innerText(),new RegExp(score));
      }
      await p.locator('input[name=reset]').click();
      assert.equal(await p.evaluate(()=>arr.filter(r=>r[0]).length),0);
      r.grading='7/7, 6/7, Reset';r.syncRequests=sync;
    });
    for (const [name,failPath] of [['template-retry','/GrammarExTemplate.html'],['dependency-retry','/jquery.ui.min.js'],['construction-json-retry','/GramIntro3str.json']]) {
      await run(name,{failPath},async p=>{
        await p.goto(base+construction+'GramIntro3str.html',{waitUntil:'domcontentloaded'});
        await p.getByRole('alert').waitFor();
        assert.equal(await p.locator('input[name=grade]').count(),0);
        await p.getByRole('button',{name:'Retry',exact:true}).click();
        await p.locator('input[name=grade]').waitFor();
        assert.equal(await p.locator('input[name=grade]').count(),1);
        assert.equal(await p.getByRole('alert').count(),0);
      });
    }
    for (const name of ['GramIntroanb2n','GramIntroanbm','Palendrome','Parens']) await run(name,{},async p=>{
      await p.goto(base+construction+name+'.html',{waitUntil:'domcontentloaded'});
      await p.locator('input[name=grade]').waitFor();
      assert.deepEqual(await p.evaluate(()=>loadingTest.xhr.filter(x=>!x.async)),[]);
    });
    await run('book-slow-image',{slowImage:true},async (p,s,r)=>{
      await p.goto(base+book+'CFG1.html',{waitUntil:'domcontentloaded'});
      const frame=p.frameLocator('#DerivationPRO_iframe');
      await frame.locator('#current-form button').waitFor();
      assert.equal(await p.locator('.embedContainer').count(),5);
      assert.equal(await p.locator('.embedContainer iframe').count(),5);
      assert.equal(s.imagePending,true);
      assert.equal(await p.evaluate(()=>loadingTest.loaded),false);
      r.readyBeforeImage=true;
      s.releaseImage();
      await p.waitForLoadState('load');
      assert.equal(await p.locator('.embedContainer iframe').count(),5,'load must not duplicate embeds');
      assert.equal(await frame.locator('#json-import').count(),0,'Textbook student view must not import JSON');
      const forms=await frame.locator('#current-form button').count();assert.equal(forms,1);
      // Complete and reset a real student exercise inside the rebuilt textbook.
      for(const rule of [0,0,1]) {
        await frame.locator('#current-form button.variable').click();
        await frame.locator('#rule-'+rule).click();
      }
      assert.match(await frame.locator('.jsavscore').innerText(),/3 \/ 3/);
      assert.equal(await frame.locator('#current-form').textContent(),'aaabbb');
      const before=await frame.locator('.jsavscore').innerText();
      await frame.locator('input[name=grade]').click();
      assert.equal(await frame.locator('.jsavscore').innerText(),before);
      await frame.locator('input[name=reset]').click();
      assert.match(await frame.locator('.jsavscore').innerText(),/0 \/ 3/);
      r.studentGrading='3/3, Grade stable, Reset 0/3';
    });
    await run('framesets-delayed-json',{slowQuestions:true},async (p,s,r)=>{
      await p.goto(base+book+'CFGTransformations.html',{waitUntil:'domcontentloaded'});
      const ticks=await p.evaluate(()=>loadingTest.ticks);
      await p.waitForTimeout(300);
      assert.ok(await p.evaluate(t=>loadingTest.ticks-t>5,ticks));
      await p.waitForFunction(()=>[...document.querySelectorAll('.ffAV .jsavcounter')].length===6 && [...document.querySelectorAll('.ffAV .jsavcounter')].every(e=>/^1 \/ [1-9]/.test(e.textContent.trim())));
      const questions=await p.evaluate(()=>loadingTest.xhr.filter(x=>/FS\.json/.test(x.url)));
      assert.equal(questions.length,6);assert.ok(questions.every(x=>x.async));
      r.asyncQuestionRequests=questions.length;
      assert.equal(await p.evaluate(()=>loadingTest.contentReady),6,'Each async frameset reports its finished layout');
    });
    await run('frameset-json-retry',{failPath:'/RemoveUnitFS.json'},async p=>{
      await p.goto(base+book+'CFGTransformations.html',{waitUntil:'domcontentloaded'});
      await p.getByRole('alert').filter({hasText:'Unable to load questions'}).waitFor();
      assert.equal(await p.evaluate(()=>PIFRAMES.table.RemoveUnitFS),undefined);
      assert.equal(await p.locator('#RemoveUnitFS').getAttribute('inert'),'');
      await p.waitForFunction(()=>document.querySelector('#RemoveUselessFS .jsavcounter')?.textContent.trim()==='1 / 27');
      await p.getByRole('button',{name:'Retry',exact:true}).click();
      await p.waitForFunction(()=>document.querySelector('#RemoveUnitFS .jsavcounter')?.textContent.trim()==='1 / 28');
      assert.equal(await p.locator('#RemoveUnitFS .jsavcounter').count(),1);
      await p.locator('#RemoveUnitFS .jsavforward').click();
      await p.locator('form.RemoveUnitFS').waitFor();
      assert.equal(await p.locator('form.RemoveUnitFS').count(),1);
    });
    // Defer lets the static loading shell paint while parser-blocking D3 used to leave a blank body.
    await run('derivation-delayed-library',{},async(p,s,r)=>{
      let release;
      await p.route('https://d3js.org/d3.v7.min.js',async route=>{
        await new Promise(resolve=>release=resolve);
        await route.fulfill(await assets.get(route.request().url()) || {body:fs.readFileSync(process.env.D3_JS),contentType:'application/javascript'});
      });
      await p.goto(base+derivation+'DerivationPRO.html',{waitUntil:'commit'});
      await p.locator('#exercise-loading').waitFor();
      assert.match(await p.locator('#exercise-loading').innerText(),/Loading grammar/);
      await p.waitForFunction(()=>loadingTest.ticks>5);
      while(!release) await p.waitForTimeout(10);
      release();
      await p.locator('#current-form button').waitFor();
      await p.locator('#exercise-loading').waitFor({state:'hidden'});
      r.visibleLoading=true;
    });
    await run('derivation-library-retry',{},async p=>{
      let failed=false;
      await p.route('https://d3js.org/d3.v7.min.js',async route=>{if(!failed){failed=true;return route.abort();} await route.fulfill(await assets.get(route.request().url()));});
      await p.goto(base+derivation+'DerivationPRO.html',{waitUntil:'domcontentloaded'});
      await p.locator('#exercise-loading[role=alert]').waitFor();
      assert.equal(await p.locator('#current-form button').count(),0);
      await p.getByRole('button',{name:'Retry',exact:true}).click();
      await p.locator('#current-form button').waitFor();
    });
    await run('derivation-json-retry',{failPath:'/DerivationPRO.json'},async p=>{
      await p.goto(base+derivation+'DerivationPRO.html',{waitUntil:'domcontentloaded'});
      await p.locator('#exercise-loading[role=alert]').waitFor();
      await p.getByRole('button',{name:'Retry',exact:true}).click();
      await p.locator('#current-form button').waitFor();
    });
    await run('instructor-preview',{},async p=>{
      await p.goto(base+derivation+'DerivationPreview.html',{waitUntil:'domcontentloaded'});
      await p.getByRole('button',{name:'Choose JSON File'}).waitFor();
      await p.locator('#exercise-loading').waitFor({state:'hidden'});
      assert.equal(await p.locator('#derivation-pro').isVisible(),false);
    });
    await run('inline-grammar-ready',{},async (p,s,r)=>{
      const ready=[];
      for (const [module,names] of [['CFG1',['CFLFS','CFGDerivationsFS','DerivationTreesFS','MembershipFS']],['CFG2',['AmbiguityFS']]]) {
        await p.goto(base+book+module+'.html',{waitUntil:'domcontentloaded'});
        for(const name of names) {
          await p.waitForFunction(name=>!!window.PIFRAMES.table[name] && /^1 \/ [1-9]/.test(document.querySelector('#'+name+' .jsavcounter')?.textContent.trim()),name);
          ready.push(name);
        }
        assert.deepEqual(await p.evaluate(()=>loadingTest.xhr.filter(x=>!x.async && /FS\.json/.test(x.url))),[]);
      }
      r.framesets=ready;
    });
    await run('shared-tree-module',{},async (p,s,r)=>{
      await p.goto(base+book+'BinaryTreeTraversal.html',{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>/^1 \/ [1-9]/.test(document.querySelector('#preorderCON .jsavcounter')?.textContent.trim()));
      const original=await p.locator('#preorderCON .jsavcounter').textContent();
      await p.locator('#preorderCON .jsavforward').click();
      await p.waitForFunction(()=>/^2 \/ /.test(document.querySelector('#preorderCON .jsavcounter').textContent.trim()));
      await p.locator('#preorderCON .jsavbackward').click();
      assert.equal(await p.locator('#preorderCON .jsavcounter').textContent(),original);
      for(const name of ['btTravPreorderPRO','btTravPostorderPRO','btTravInorderPRO']) {
        const frame=p.frameLocator('#'+name+'_iframe');
        await frame.locator('.jsavbinarytree .jsavnode:visible').first().waitFor();
        await frame.locator('input[name=reset]').click();
        await frame.locator('.jsavbinarytree .jsavnode:visible').first().waitFor();
      }
      r.embeds=await p.locator('.embedContainer iframe').count();
      assert.equal(r.embeds,4);
    });
  } finally {
    for(const state of states.values()) state.releaseImage?.();
    await closeTestBrowser(null,bs,{client:browser});
    server.closeAllConnections();await new Promise(r=>server.close(r));
    fs.writeFileSync(path.join(output,process.env.GRAMMAR_LOADING_CASES ? 'grammar-loading-extra-results.json' : 'grammar-loading-results.json'),JSON.stringify(results,null,2));
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
