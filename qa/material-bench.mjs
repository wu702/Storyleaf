// Run against either checkout with the same fixture, in separate Node processes.
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
const root=path.resolve(process.argv[2]||'.');
const load=file=>import(pathToFileURL(path.join(root,file)));
const {story,seed,cast,msg}=await load('qa/fixture.mjs');
const {storyPrompt,candidateContext}=await load('src/context.js');
const {ctx,store}=story(10001);
seed(store,{dense:true});
const views=['总览','人物关系','人物档案','摘要'];
const samples={repeat:[],pageSwitch:[],fresh:[],freshProfile:[]};
let bytes=0;
async function measure(group,run,i) {
    const t=performance.now();await run();const ms=performance.now()-t;
    if(i>=5) samples[group].push(ms);
}
async function material() {
    const snap=store.snapshot();
    const body=storyPrompt(snap,store.current(),cast.lead);
    const candidate=await candidateContext(ctx,snap,false);
    bytes=Buffer.byteLength(body)+Buffer.byteLength(JSON.stringify(candidate));
}
for(let i=0;i<40;i++){
    await measure('repeat',material,i);
    await measure('pageSwitch',()=>store.journal(views[i%4],cast.lead,cast.lead,cast.player,0),i);
}
for(let i=0;i<40;i++){
    const n=ctx.chat.length;
    ctx.chat.push(msg(cast.player,'核对新一班车的行程。'+i,true));store.reconcile(n);
    await measure('fresh',material,i);
    await measure('freshProfile',()=>store.journal('人物档案',cast.lead,cast.lead,cast.player,0),i);
}
const result={node:process.version,initialFloors:10001,samples:35,bodyPlusCandidateContextBytes:bytes};
for(const [name,runs] of Object.entries(samples)){
    runs.sort((a,b)=>a-b);
    result[name]={p50:runs[17],p95:runs[33]};
}
console.log(JSON.stringify(result));
