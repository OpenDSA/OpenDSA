const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||path.join(__dirname,'../..'));
const source=fs.readFileSync(path.join(root,'AV/OpenFLAP/grammarEditor.js'),'utf8');
const c=vm.createContext({arr:[],variables:'ABCDEFGHIJKLMNOPQRSTUVWXYZ',arrow:'→',emptystring:'λ',alert:()=>{},console});
vm.runInContext(fs.readFileSync(path.join(root,'lib/underscore.js'),'utf8'),c);
vm.runInContext(source.slice(source.indexOf('  var removeLambda = function'),source.indexOf('  // Transformations (interactive)')),c);
function transform(rules){
 const input=rules.map(([l,r])=>[l,'→',r]);c.arr=[['Z','→','unchanged']];const saved=c.arr;
 const result=c.computeAutomaticTransformation(input);
 assert.equal(c.arr,saved,'Computation must not replace the working grammar');
 assert.deepEqual(input,rules.map(([l,r])=>[l,'→',r]),'Input must not be mutated');
 return JSON.parse(JSON.stringify(result));
}
// Independent bounded enumeration; expands the leftmost variable and handles
// cycles/empty rules with a visited-form set. Bounds are only for this checker.
function language(rules,start,maxLength=6){
 const queue=[start],seen=new Set(),out=new Set();
 for(let i=0;i<queue.length;i++){
  assert.ok(i<100000,'Unexpected growth in test enumerator');
  const form=queue[i];if(seen.has(form))continue;seen.add(form);
  if(form.length>14||form.replace(/[A-Z]/g,'').length>maxLength)continue;
  const at=form.search(/[A-Z]/);
  if(at<0){out.add(form);continue;}
  for(const [lhs,rhs] of rules)if(lhs===form[at])queue.push(form.slice(0,at)+(rhs==='λ'?'':rhs)+form.slice(at+1));
 }
 return [...out].sort();
}
const cases=[
 [['S','AaA'],['A','λ'],['A','b']],
 [['S','AAA'],['A','λ'],['A','b']],
 [['S','AB'],['A','a'],['B','b']],
 [['A','a'],['B','b']],
 [['S','A'],['S','b']],
 [['S','A']],
 [['S','λ']],
 [['S','A'],['A','λ']],
 [['A','A'],['A','λ']],
 [['S','A'],['A','B'],['B','A'],['B','b']],
 [['S','aSb'],['S','λ']],
 [['S','SS'],['S','a'],['S','λ']],
 [['S','abcd']],
 [['S','a)b']],
 [['S','ABCD'],['A','a'],['B','b'],['C','c'],['D','d']]
];
for(const rules of cases){
 const result=transform(rules),out=result.rows.map(r=>[r[0],r[2]]);
 assert.deepEqual(language(out,result.start),language(rules,rules[0][0]),JSON.stringify(rules));
 assert.ok(out.every(([l,r])=>/^[A-Z]$/.test(l)&&(/^[A-Z]{2}$/.test(r)||(r.length===1&&!/[A-Zλ]/.test(r))||(l===result.start&&r==='λ'))));
 assert.ok(!out.some(([,r])=>r!=='λ'&&r.includes(result.start)),'CNF start must not occur on RHS');
 assert.equal(new Set(out.map(JSON.stringify)).size,out.length);
 console.log('PASS bounded language/CNF: '+JSON.stringify(rules));
}
const ready=[['S','AB'],['A','a'],['B','b']];
assert.deepEqual(transform(ready).rows.map(r=>[r[0],r[2]]),ready,'Already CNF must remain stable');
const fullAlphabet=[['A','AA'],['A','a'],...'BCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(v=>[v,'b'])];
for(const rules of [[],[['AB','a']],[['S','Aλ']],[['S','😀']],Array.from({length:129},()=>['S','a']),[['S','A'.repeat(20)],['A','λ'],['A','a']],[['S','a'.repeat(40)]],fullAlphabet]){
 c.arr=[['Z','→','unchanged']];const saved=c.arr;
 assert.throws(()=>c.computeAutomaticTransformation(rules.map(([l,r])=>[l,'→',r])));
 assert.equal(c.arr,saved,'Rejected conversion must keep working grammar');
}
console.log('PASS unsupported/oversized grammars, nullable expansion/naming limits and atomic failure');
