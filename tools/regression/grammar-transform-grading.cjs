const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const context = vm.createContext({console, emptystring:'λ', alert: message => { throw new Error(message); }});
vm.runInContext(fs.readFileSync(path.join(root, 'lib/underscore.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'AV/OpenFLAP/exercises/exerController/GrammarExerciseController.js'), 'utf8'), context);
const rows = pairs => pairs.map(([l,r]) => [l,'→',r]);
const plain = obj => JSON.parse(JSON.stringify(obj));
const original = rows([['S','A'],['S','C'],['A','aA'],['A','a'],['A','B'],['B','bB'],['B','b'],['C','cC'],['C','c'],['C','B']]);
const target = plain(context.buildTransformationTarget(original));
assert.equal(target[0][0], 'S');
assert.ok(target.some(r => r[0] === 'S' && r[2] === 'c'));
function validate(actual, cnf=true, expected=target) {
  return context.GrammarExerciseController.prototype.validateTransformationResult.call({
    transformationTarget: expected, transformationStart: 'S', testChomskey: cnf,
    grammar: {getProductions: () => actual},
    NoLambda: true, NoUnit: true, NoUseless: true, grammerInChomskey: true
  });
}
assert.match(validate(rows([['A','a'],['B','b']])), /original start/);
assert.match(validate(rows([['S','a']])), /do not match/);
assert.match(validate(rows([['S','abcd']])), /every production to CNF/);
assert.match(validate(rows([['S','A']])), /unit productions/);
assert.match(validate(rows([['S','λ']])), /nullable or unit/);
assert.equal(validate(target,false),null);
// Different D(n) numbering and expansion orders represent the same guided CNF.
const simple = rows([['S','abcd']]);
for (const helpers of [
  [['S','B(a)D(1)'],['D(1)','B(b)D(2)'],['D(2)','B(c)B(d)']],
  [['S','B(a)D(9)'],['D(7)','B(c)B(d)'],['D(9)','B(b)D(7)']]
]) {
  const converted = rows(helpers.concat(['a','b','c','d'].map(t => ['B('+t+')',t])));
  assert.equal(validate(converted,true,simple),null);
}
assert.match(validate(rows([['S','B(a)D(1)'],['B(a)','a'],['D(1)','D(1)D(1)']]),true,simple),/cyclic/);
const both = context.buildTransformationTarget(rows([['Q','A'],['Q','B'],['A','a'],['B','b']]));
assert.equal(both[0][0],'Q');
assert.ok(both.some(r => r[0] === 'Q' && r[2] === 'b'));
console.log('PASS reference target/start, actual final-table validation, missing branches, premature CNF, stale flags, non-S start and alternate helper numbering');
