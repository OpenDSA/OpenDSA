// Real editor/exercise controls and local JSON fixtures; no parser/grader stubs.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {closeTestBrowser} = require('./grammar-unit-browser-cleanup.cjs');
const root = path.resolve(process.env.GRAMMAR_TEST_ROOT || path.join(__dirname, '../..'));
const output = process.env.GRAMMAR_TEST_OUTPUT || require('node:os').tmpdir();
const cases = {
  self: {rules:[['S','S'],['S','b']], expected:[['S','b']]},
  selfEmpty: {rules:[['S','S']], expected:[]},
  mixed: {rules:[['S','S'],['S','A'],['A','a']], expected:[['S','a']]},
  selfDependencies: {rules:[['S','SS'],['S','a'],['U','u']], expected:[['S','SS'],['S','a']]},
  empty: {rules:[['S','SS']], expected:[]},
  emptyAfterUnit: {rules:[['S','A'],['A','A']], expected:[]},
  emptyStart: {rules:[['S','SS'],['U','u']], expected:[]},
  normalEdges: {rules:[['S','AB'],['A','a'],['B','b'],['U','u']], expected:[['S','AB'],['A','a'],['B','b']]}
};
const results = [];
const server = http.createServer((req,res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url.endsWith('/CFGTransEx1.json') && cases[req.headers['x-case']]) {
    const c = cases[req.headers['x-case']];
    res.setHeader('Content-Type','application/json');
    return res.end(JSON.stringify([{description:'Transformation boundary regression',
      testCases:[{No_Lambda:true},{No_Unit:true},{No_Useless:true}],
      grammar:c.rules.map(([left,right]) => ({left,right}))}]));
  }
  const file = path.resolve(root, '.'+url);
  if (!file.startsWith(root+path.sep)) {res.writeHead(403);return res.end();}
  fs.readFile(file,(error,data) => {
    if (error) {res.writeHead(404);return res.end();}
    res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript',
      '.json':'application/json','.css':'text/css'})[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
});
const canonical = rules => rules.map(r=>JSON.stringify(r)).sort();
(async () => {
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base = 'http://127.0.0.1:'+server.address().port;
  let bs,browser,context;
  try {
    bs = await chromium.launchServer({channel:process.env.BROWSER_CHANNEL || 'chrome',headless:true});
    browser = await chromium.connect(bs.wsEndpoint());
    context = await browser.newContext({viewport:{width:1350,height:1050},acceptDownloads:true});
    await context.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    for (const mode of ['editor','exercise']) for (const [name,c] of Object.entries(cases)) {
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const errors=[],dialogs=[],answers=[],popups=[];
      page.on('pageerror',e=>errors.push(e.stack));
      page.on('dialog',async d=>{dialogs.push(d.message());await d.accept(d.type()==='prompt'?answers.shift():undefined);});
      page.on('popup',popup=>popups.push((async()=>{
        popup.on('pageerror',e=>errors.push(e.stack));
        await popup.waitForSelector('.jsavmatrix');
        const exported=await popup.evaluate(()=>arr.filter(r=>r[0]).map(r=>[r[0],r[2]]));
        if (name==='empty' && mode==='editor') {
          await popup.locator('.grammar-menu summary').filter({hasText:/^File$/}).click();
          const download=popup.waitForEvent('download');
          await popup.locator('#savefile').click();
          const chunks=[];
          for await (const chunk of await (await download).createReadStream()) chunks.push(chunk);
          await popup.locator('#loadfile').setInputFiles({name:'empty.jff',mimeType:'text/xml',buffer:Buffer.concat(chunks)});
          await popup.waitForFunction(()=>document.querySelector('#loadfile').files.length===0);
          assert.equal(await popup.evaluate(()=>arr.filter(r=>r[0]).length),0);
        }
        await popup.close();return exported;
      })()));
      const matrix = () => mode==='editor'?page.locator('.jsavmatrix').last():page.locator('#av .jsavmatrix').last();
      async function rows(first=false) {
        const m=first?page.locator(mode==='editor'?'.jsavmatrix':'#av .jsavmatrix').first():matrix();
        return m.locator('.jsavarray').evaluateAll(rs=>rs.map(r=>[...r.querySelectorAll('.jsavvalue')].map(c=>c.textContent)));
      }
      async function row(left,right=null,first=false) {
        const all=await rows(first),i=all.findIndex(r=>r[0]===left&&(right===null||r[2]===right));
        assert.ok(i>=0,JSON.stringify({left,right,all}));
        const m=first?page.locator(mode==='editor'?'.jsavmatrix':'#av .jsavmatrix').first():matrix();
        await m.locator('.jsavarray').nth(i).locator('li').first().click();
      }
      async function edge(a,b) {
        const nodes=page.locator('.jsavgraph:visible').last().locator('.jsavnode');
        await nodes.filter({hasText:new RegExp('^'+a+'$')}).click({position:{x:6,y:6}});
        await nodes.filter({hasText:new RegExp('^'+b+'$')}).click({position:{x:6,y:6}});
      }
      async function add(left,right) {answers.push(left,right);await row('','');}
      async function grade(percent) {
        await page.locator('input[name=grade]').click();
        assert.equal(dialogs.at(-1),'Your score: '+percent+'.00%');
      }
      try {
        if (mode==='editor') {
          await page.goto(base+'/AV/OpenFLAP/grammarEditor.html',{waitUntil:'domcontentloaded'});
          await page.waitForSelector('.jsavmatrix');
          const xml='<structure><type>grammar</type>'+c.rules.map(([l,r])=>'<production><left>'+l+'</left><right>'+r+'</right></production>').join('')+'</structure>';
          await page.locator('#loadfile').setInputFiles({name:'fixture.jff',mimeType:'text/xml',buffer:Buffer.from(xml)});
          await page.waitForFunction(expected=>JSON.stringify(arr.filter(r=>r[0]).map(r=>[r[0],r[2]]))===JSON.stringify(expected),c.rules);
          await page.locator('.grammar-menu summary').filter({hasText:/^Convert$/}).click();
          await page.locator('#transformbutton').click();
        } else {
          await page.setExtraHTTPHeaders({'x-case':name});
          await page.goto(base+'/AV/OpenFLAP/exercises/FLAssignments/CFL/CFGTransEx1.html',{waitUntil:'domcontentloaded'});
          await page.locator('input[name=grade]').waitFor();
          await page.locator('#nextStep').click();
        }
        if (name==='self' || name==='selfEmpty') {
          assert.match(await page.locator('.jsavoutput').innerText(),/Modify the grammar to remove unit/);
          await row('S','S');
        } else if (name==='mixed') {
          await edge('S','A');
          await add('S','a');await row('S','S');await row('S','A');
          await row('S','a',true);await row('A','a',true);await row('A','a');
        } else if (name==='selfDependencies') {
          await row('S','a',true);await row('U','u',true);
          assert.match(await page.locator('.jsavoutput').innerText(),/Modify the grammar to remove useless/);
          await row('U','u');
        } else if (name==='empty') {
          if (mode==='exercise') {
            assert.equal(await page.locator('#finishEmptyGrammar').isVisible(),true);
            await grade('0');
            await page.locator('input[name=reset]').click();
            assert.equal(await page.locator('#finishEmptyGrammar').count(),0);
            await page.locator('#nextStep').click();
            await page.locator('#finishEmptyGrammar').click();
          } else await page.locator('#emptyGrammarExport').click();
        } else if (name==='emptyAfterUnit') {
          await edge('S','A');await row('A','A');await row('S','A');
        } else if (name==='emptyStart') {
          await row('U','u',true);await row('U','u');
        } else if (name==='normalEdges') {
          for (const v of ['S','A','B','U']) await row(v,null,true);
          assert.match(await page.locator('.jsavoutput').innerText(),/Complete dependency graph/);
          await edge('S','A');await edge('S','B');await row('U','u');
        }
        const final=(await rows()).filter(r=>r[0]).map(r=>[r[0],r[2]]);
        assert.deepEqual(canonical(final),canonical(c.expected));
        if (!c.expected.length) assert.match(await page.locator('.jsavoutput').innerText(),/language is empty/);
        if (mode==='exercise') {
          await grade('100');
          const steps=await page.evaluate(()=>exerciseLog.numberOfSteps);
          assert.ok(steps>0);
          await grade('100');
          assert.equal(await page.evaluate(()=>exerciseLog.numberOfSteps),steps,'Grade must not award repeated points');
          await page.screenshot({path:path.join(output,'edge-'+name+'-exercise.png'),fullPage:true});
          await page.locator('input[name=reset]').click();
          assert.equal(await page.locator('#finishEmptyGrammar').count(),0);
          assert.equal(await page.evaluate(()=>exerciseController.transformationEmptyComplete),false);
          assert.equal(await page.locator('#nextStep').isEnabled(),true);
          await grade('0');
        } else {
          const exported=await Promise.all(popups);
          assert.ok(exported.length,'Completion must support export');
          assert.deepEqual(canonical(exported.at(-1)),canonical(c.expected));
          await page.locator('#backbutton').click();
          assert.deepEqual(await page.evaluate(()=>arr.filter(r=>r[0]).map(r=>[r[0],r[2]])),c.rules);
          assert.equal(await page.locator('#emptyGrammarExport').count(),0);
        }
        assert.deepEqual(errors,[]);
        results.push({mode,name,pass:true,final,dialogs});
        console.log('PASS '+mode+' '+name);
      } catch (error) {
        await page.screenshot({path:path.join(output,'edge-'+name+'-'+mode+'-failure.png'),fullPage:true});
        results.push({mode,name,pass:false,error:error.message,errors,dialogs,text:await page.locator('body').innerText()});
        console.error('FAIL '+mode+' '+name+': '+error.message);
      } finally {await page.close();}
    }
  } finally {
    await closeTestBrowser(context,bs,{client:browser});server.closeAllConnections();await new Promise(r=>server.close(r));
    fs.writeFileSync(path.join(output,'grammar-transform-edge-cases.json'),JSON.stringify(results,null,2));
  }
  assert.ok(results.length===Object.keys(cases).length*2&&results.every(r=>r.pass),'Some transformation boundary checks failed');
})().catch(error=>{console.error(error);process.exitCode=1;});
