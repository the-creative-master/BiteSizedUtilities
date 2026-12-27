import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
const base=path.resolve(import.meta.dirname,'..');
const assets=process.env.CODE_TEST_ASSETS?path.resolve(process.env.CODE_TEST_ASSETS):base;
let server,browser,page,origin;
test.before(async()=>{
 server=http.createServer(async(req,res)=>{try{let p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(p==='/fixture'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><div id="root"></div>');return;}if(p==='/tools-code.js'&&assets!==base){const bundles=await fs.readdir(path.join(assets,'assets'));const entry=bundles.find(n=>/^tools-code-.*\.js$/.test(n));if(entry)p='/assets/'+entry;}const assetBase=assets;const full=path.resolve(assetBase,'.'+p);if(!full.startsWith(assetBase+path.sep))throw Error('path');const data=await fs.readFile(full);res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.json':'application/json','.html':'text/html'})[path.extname(full)]||'application/octet-stream');res.end(data);}catch{res.statusCode=404;res.end('not found');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=process.env.CODE_TEST_ORIGIN||`http://127.0.0.1:${server.address().port}`;browser=await chromium.launch({headless:true,args:['--no-sandbox']});page=await browser.newPage();if(process.env.CODE_TEST_ORIGIN)await page.route(origin+'/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><div id="root"></div>'}));await page.goto(origin+'/fixture');
});
test.after(async()=>{await browser?.close();await new Promise(r=>server?.close(r));});
async function worker(op,code,options={},input='') {return page.evaluate(({op,code,options,input})=>new Promise(resolve=>{const w=new Worker('/runtimes/'+(op==='python'?'python-worker.js':'worker.js'),op==='python'?{type:'module'}:undefined),logs=[];const timer=setTimeout(()=>{w.terminate();resolve({error:'TEST TIMEOUT',logs});},45000);w.onmessage=({data:d})=>{if(d.type==='log')logs.push(d.text);else{clearTimeout(timer);w.terminate();resolve({...d,logs});}};w.onerror=e=>{clearTimeout(timer);w.terminate();resolve({type:'error',text:e.message,logs});};w.postMessage({op,code,options,input});}),{op,code,options,input});}
const examples=[['javascript','console.log(6*7)','42'],['bash','echo \"hello bash\"; printf \"%s\\n\" \"$((6*7))\"','42'],['typescript','const n: number = 42; console.log(n)','42'],['coffeescript','square = (x) -> x * x\nconsole.log square(6)','36'],['lua','print(6*7)','42'],['sql','SELECT 6 * 7 AS answer;','42'],['json','{"a":42}','42'],['brainfuck','++++++++[>++++++++<-]>+.','A'],['boolfuck','+;+;+;+;+;+;+;+;','U'],['ook','Ook. Ook. Ook! Ook.','\u0001'],['whitespace','   \t\n\t\n \t\n\n\n','1'],['befunge','"!dlrow ,olleH">:#,_@','Hello, world!'],['basic','10 FOR I = 1 TO 3\n20 PRINT I * I\n30 NEXT I\n40 END','1\n4\n9'],['forth',': sq dup * ; 6 sq . 1 if 7 . else 9 . then','36 7'],['lisp','(define (square x) (* x x)) (print (square 6))','36'],['scheme','(define (f n) (if (= n 0) 1 (* n (f (- n 1))))) (display (f 6))','720'],['java','public class Main {\n  public static void main(String[] args) {\n    System.out.println(6 * 7);\n  }\n}','42'],['python','print(6*7)','42']];
for(const [op,code,expected]of examples)test(`actual ${op} runtime`,async()=>{const r=await worker(op,code);assert.equal(r.type,'done',JSON.stringify(r));assert.ok(r.logs.join('\n').includes(expected),JSON.stringify(r));});
test('formatters, CSS strings and regex empty matches',async()=>{
 for(const [op,code,expected]of [['js-format','let a={x:1}','let a = { x: 1 };'],['sql-format','select * from users where a=1','SELECT'],['css-minify','.x { content: "a  b"; margin: 0px; }','"a  b"']]){const r=await worker(op,code);assert.equal(r.type,'done',JSON.stringify(r));assert.ok(r.value.includes(expected),JSON.stringify(r));}
 const r=await worker('regex','😀a',{pattern:'(?:)',flags:'gu'});assert.equal(r.type,'done');assert.deepEqual(r.value.matches.map(m=>m.index),[0,2,3]);
});
test('errors are real errors',async()=>{for(const [op,code]of [['json','{'],['brainfuck','['],['basic','10 EXEC "bad"'],['forth','unknown-word'],['lisp','(unknown 1)'],['css-minify','a{color:"unterminated}'],['javascript','throw Error("oops")']]){const r=await worker(op,code);assert.equal(r.type,'error',`${op}: ${JSON.stringify(r)}`);}});
async function mount(id){return page.evaluate(async id=>{if(typeof window.cleanup==='function')window.cleanup();const {mountCode}=await import('/tools-code.js');window.cleanup=mountCode(id,document.querySelector('#root'));return typeof window.cleanup;},id);}
test('all IDs mount; unknown ID leaves root unchanged',async()=>{for(const id of ['codehub','json-validator','regex-tester','uuid-generator','timestamp','base-converter','html-entities','jwt-decoder','css-minifier','js-formatter','sql-formatter','hash-playground','color-tokens','git-cheatsheet','http-status']){const type=await mount(id);assert.equal(type,id==='codehub'?'function':'boolean');}const r=await page.evaluate(async()=>{const {mountCode}=await import('/tools-code.js');const root=document.querySelector('#root'),html=root.innerHTML;return [mountCode('nope',root),root.innerHTML===html];});assert.deepEqual(r,[false,true]);});
test('CodeHub catalogue and Shadow DOM preview are functional and clean up',async()=>{
 await mount('codehub');
 // Java stopped being editor-only in 1.4S3, so this pins what the catalogue really
 // renders now: `${l.name} (${tag})`, tag 'run', with the name carrying its own
 // parenthetical — the shape Racket has always had. This is the one test in the
 // suite that only CI can run, because no browser is installed here, and that is
 // exactly how a stale expectation shipped inside a locally green suite: all 26 of
 // its failures looked environmental and one of them was not. The editor-only
 // affordance still needs covering, so it moves to a language that really is
 // editor-only rather than being dropped.
 // The catalogue's own box, named by its placeholder rather than by being the
 // only text input CodeHub had: the 1.4.10 generator added a second one
 // (the ask box), and a bare input[type="text"] now resolves to two elements,
 // which Playwright's strict mode refuses.
 await page.locator('#root input[placeholder^="Filter all"]').fill('java');
 assert.ok(await page.getByRole('button',{name:'Java (subset) (run)',exact:true}).isVisible());
 await page.getByRole('button',{name:'Java (subset) (run)',exact:true}).click();
 assert.ok(await page.getByRole('button',{name:'▶ Run Java (subset)',exact:true}).isEnabled(),'a subset runs, so this is not the disabled editor-only button');
 await page.locator('#root input[placeholder^="Filter all"]').fill('perl');
 assert.ok(await page.getByRole('button',{name:'Perl (editor)',exact:true}).isVisible());
 await page.getByRole('button',{name:'Perl (editor)',exact:true}).click();
 assert.ok(await page.getByRole('button',{name:'📝 Editor Only',exact:true}).isDisabled());
 await page.getByRole('button',{name:'HTML / CSS / JS',exact:true}).click();
 await page.getByRole('button',{name:'▶ Run Web Preview',exact:true}).click();
 await page.waitForTimeout(300);
 assert.match(await page.locator('#root pre.output').textContent(),/Live Shadow DOM preview/);
 await page.locator('#root .web-preview-stage').evaluate(el=>el.shadowRoot.querySelector('#hello').click());
 const h1Text=await page.locator('#root .web-preview-stage').evaluate(el=>el.shadowRoot.querySelector('h1').textContent);
 assert.equal(h1Text,'It works!');
 assert.equal(await page.locator('iframe').count(),0);
 await page.evaluate(()=>window.cleanup());
 assert.equal(await page.locator('#root .web-preview-stage').count(),0);
});
test('utility roundtrips and secure digest',async()=>{
 await mount('base-converter');
 assert.match(await page.locator('#root').textContent(),/255/);
 await mount('hash-playground');
 await page.locator('#root textarea').fill('abc');
 await page.getByRole('button',{name:'🔐 Compute Hash',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#root pre.output')?.textContent?.length===64);
 assert.equal(await page.locator('#root pre.output').textContent(),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
 await mount('html-entities');
 await page.locator('#root textarea').fill('&lt;img src=x onerror=alert(1)&gt;&amp;😀');
 await page.getByRole('button',{name:'← Decode',exact:true}).click();
 assert.equal(await page.locator('#root pre.output').textContent(),'<img src=x onerror=alert(1)>&😀');
 assert.equal(await page.locator('#root img').count(),0);
});

test('CodeHub timeout and disposal terminate worker execution',async()=>{
 await mount('codehub');
 await page.locator('#root textarea.code-area').first().fill('while(true){}');
 await page.getByRole('button',{name:'▶ Run JavaScript',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#root pre.output')?.textContent?.includes('timed out'),{},{timeout:12000});
 await page.locator('#root textarea.code-area').first().fill('setInterval(()=>console.log("tick"),10); return new Promise(()=>{});');
 await page.getByRole('button',{name:'▶ Run JavaScript',exact:true}).click();
 await page.waitForTimeout(100);
 await page.evaluate(()=>window.cleanup());
 const before=await page.locator('#root pre.output').textContent();
 await page.waitForTimeout(200);
 assert.equal(await page.locator('#root pre.output').textContent(),before);
});
test('regex catastrophic backtracking is terminated',async()=>{
 await mount('regex-tester');
 await page.locator('#root input[type="text"]').first().fill('(a+)+$');
 await page.locator('#root textarea').fill('a'.repeat(100)+'!');
 await page.getByRole('button',{name:'🔍 Test Matches',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#root pre.output')?.textContent?.includes('timed out'),{},{timeout:6000});
});
