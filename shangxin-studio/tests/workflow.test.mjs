import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
function setup(saved={}){
 const storage=new Map(Object.entries(saved));const nodes=new Map();
 const node=()=>({textContent:'',classList:{add(){},remove(){}},addEventListener(){},style:{}});
 const document={querySelector(s){if(!nodes.has(s))nodes.set(s,node());return nodes.get(s)},querySelectorAll(){return []},addEventListener(){}};
 const ctx=vm.createContext({document,window:{addEventListener(){}},location:{search:'',pathname:'/',hash:''},URLSearchParams,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},crypto,AbortController,setTimeout,clearTimeout,console,navigator:{clipboard:{writeText:async t=>{ctx.copied=t}}}});
 let code=readFileSync(new URL('../public/app.js',import.meta.url),'utf8').replace("render();if(!storageOK)toast('本地存储暂不可用，请及时导出你的结果。');",'').replace(/checkAI\(\);\s*$/,'');
 vm.runInContext(code+'\nrender=()=>{};captureForm=()=>{};toast=message=>{globalThis.lastToast=message;};',ctx);
 return {ctx,storage,run:code=>vm.runInContext(code,ctx)};
}
test('refresh restores only ordinary form text, excluding images and secrets',()=>{
 const {run,storage}=setup({'shangxin-studio-v1-form':JSON.stringify({name:'测试杯',selling:'350 mL',image:'private-image',OPENAI_API_KEY:'forbidden'})});
 assert.equal(run('form.name'),'测试杯');assert.equal(run('form.image'),undefined);assert.equal(run('form.OPENAI_API_KEY'),undefined);
 run("form.material='钢';form.reference='private';saveForm()");const actual=JSON.parse(storage.get('shangxin-studio-v1-form'));assert.equal(actual.material,'钢');assert.equal(actual.reference,undefined);
 run('form={};persist()');assert.deepEqual(JSON.parse(storage.get('shangxin-studio-v1-form')),{});
});
test('duplicate clicks issue one request; failure preserves input; retry saves editable result',async()=>{
 const {ctx,run}=setup();let calls=0,resolve;
 ctx.fetch=()=>{calls++;return new Promise(r=>{resolve=r})};
 run("state.products=[{id:'p',name:'测试杯',selling:'350 mL',selected:true}];form={name:'未提交的名称'}");
 const first=run('generate()');await run('generate()');assert.equal(calls,1);assert.equal(run('busy'),true);
 resolve({ok:false,json:async()=>({error:{message:'暂时不可用'}})});await first;
 assert.equal(run('busy'),false);assert.equal(run('form.name'),'未提交的名称');assert.equal(run('state.products.length'),1);assert.equal(run('state.drafts.length'),0);assert.equal(run('failedIds[0]'),'p');
 ctx.fetch=async()=>({ok:true,json:async()=>({title:'测试杯',summary:'350 mL',selling_points:['350 mL','测试杯','已确认规格'],meta:{source:'openai',generated_at:'2026-11-30T00:00:00Z'}})});
 await run('generate(failedIds)');assert.equal(run('state.drafts.length'),1);assert.equal(run('generationError'),'');
 await run('copyDraft(state.drafts[0].id)');assert.match(ctx.copied,/测试杯/);assert.match(ctx.copied,/350 mL/);
});
test('unsupported and oversize files do not replace the current image',async()=>{
 const {run}=setup();run("form.image='original'");await assert.rejects(run("readImage({type:'application/pdf',size:10})"),/仅支持/);await assert.rejects(run("readImage({type:'image/png',size:9*1024*1024})"),/超过/);assert.equal(run('form.image'),'original');
});
