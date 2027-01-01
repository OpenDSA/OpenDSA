const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || path.join(__dirname, '../..'));
const exists = file => fs.existsSync(path.join(root, file));
const retired = ['grammarEditor_dev.html', 'grammarEditor_dev.js',
  'grammarEditor_no_interactable_transform.html', 'grammarEditor_no_interactable_transform.js',
  'grammarEditor_matrix.html', 'GrammarMatrix_dev.js'];
for (const file of retired) {
  assert.equal(exists('AV/OpenFLAP/' + file), false, file + ' must leave the active directory');
  assert.ok(exists('Obsolete/OpenFLAP/' + file), file + ' must be preserved in the archive');
}
assert.ok(exists('AV/OpenFLAP/grammarEditor.html'));
assert.ok(exists('AV/OpenFLAP/grammarEditor.js'));
assert.ok(exists('DataStructures/FLA/GrammarMatrix.js'), 'Keep the active shared matrix');
assert.equal(exists('Obsolete/AV/FLA'), false);
assert.equal(exists('Obsolete/FLA'), false);
assert.ok(exists('Obsolete/OpenFLAP/FLA'));
assert.ok(exists('Obsolete/OpenFLAP/README.md'));
const home = fs.readFileSync(path.join(root, 'AV/OpenFLAP/OpenFLAP.html'), 'utf8');
const mealy = '/Obsolete/OpenFLAP/FLA/MartinTamayo/MealyMachine/MealyEditor.html';
assert.ok(home.includes('href="' + mealy + '"'));
assert.ok(exists(mealy.slice(1)));
function files(dir) {
  return fs.readdirSync(path.join(root, dir), {withFileTypes:true}).flatMap(entry =>
    entry.isDirectory() ? files(dir + '/' + entry.name) : [dir + '/' + entry.name]);
}
let checked = 0;
for (const dir of ['AV', 'Exercises', 'RST', 'config', 'DataStructures']) {
  for (const file of files(dir).filter(f => /\.(html?|js|json|rst)$/.test(f))) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    assert.ok(!text.includes('Obsolete/AV/FLA') && !text.includes('Obsolete/FLA'), file + ': stale FLA path');
    // Source provenance comments are allowed; executable/file links are not.
    for (const old of retired) {
      assert.ok(!new RegExp('(?:src|href)\\s*=\\s*["\x27][^"\x27]*' + old.replace(/\./g, '\\.') + '["\x27]').test(text),
        file + ': stale editor include/link');
    }
    checked++;
  }
}
console.log('PASS archived six retired editor files; kept canonical editor/shared matrix; moved FLA and updated Mealy link');
console.log('PASS no retired HTML/script links or old FLA paths across ' + checked + ' active source/config files');
