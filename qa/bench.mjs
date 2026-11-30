import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {story,seed,cast,msg,raw} from './fixture.mjs';
import {validateNotes} from '../src/memory.js';
import {storyStore} from '../src/store.js';
import {storyPrompt,candidateContext} from '../src/context.js';

const size=Number(process.argv[2]||10001);
const {ctx,store}=story(size);
for(const m of ctx.chat.slice(13))m.mes+='。站内的工作人员在楼梯边核对下一班列车的时刻，候车厅的人继续排队。'.repeat(6);
store.reconcile();
seed(store,{dense:true});
ctx.chat.push(msg('小禾','旧柜的铜钥匙交给了谁？',true));store.reconcile(ctx.chat.length-1);
global.gc?.();
const persisted=JSON.stringify(ctx.chatMetadata);
const baseline=process.memoryUsage().heapUsed;
const other=storyStore(()=>ctx);const t=performance.now();other.reset();const cold=performance.now()-t;
global.gc?.();const indexBytes=process.memoryUsage().heapUsed-baseline;
const timing=async fn=>{
    const samples=[];
    for(let i=0;i<40;i++){const a=performance.now();await fn(i);if(i>=5)samples.push(performance.now()-a);}
    samples.sort((a,b)=>a-b);return {n:samples.length,p50:samples[17],p95:samples[33],max:samples.at(-1)};
};
const material=await timing(async()=>{
    const s=other.snapshot(),context=storyPrompt(s,other.current(),cast.lead);
    assert.ok(context.includes('小禾看见芦青接过铜钥匙'));
    assert.ok((await candidateContext(ctx,s,false)).current.some(n=>n.quote==='小禾看见芦青接过铜钥匙。'));
});
const append=await timing(i=>{
    ctx.chat.push(msg(cast.player,'铜钥匙交给谁了？'+i,true));other.reconcile(ctx.chat.length-1);
    ctx.chat.push(msg(cast.lead,'当班员点过封条。'));other.reconcile(ctx.chat.length-1);
    const r=other.next();assert.ok(r);other.commit(other.token(r),{status:'done',notes:[]});
    storyPrompt(other.snapshot(),other.current(),cast.lead);
});
const edit=await timing(i=>{
    ctx.chat[2].mes='小禾看见芦青接过铜钥匙。'+'。'.repeat(i%2+1);other.reconcile(2);
    const r=other.next();assert.equal(r.index,2);other.commit(other.token(r),{status:'done',notes:validateNotes({notes:[raw(r,{slot:'铜钥匙/持有人',value:'芦青接过铜钥匙'})]},[r])});
});
console.log(JSON.stringify({node:process.version,size,meanMessageBytes:Math.round(ctx.chat.slice(0,size).reduce((a,m)=>a+Buffer.byteLength(m.mes),0)/size),metadataMiB:Buffer.byteLength(persisted)/1048576,secondIndexMiB:indexBytes/1048576,
    coldIndexMs:cold,material,append,edit,excludes:'host IO, real model, Android OS, host history assembly'},null,2));
