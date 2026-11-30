// The host runner invokes this module inside the Android-identity frontend.
import {story,seed,cast,msg} from './fixture.mjs';
import {storyStore} from '../src/store.js';
import {storyPrompt,candidateContext} from '../src/context.js';

export async function measure(personal=false) {
    const {ctx,store}=story(10001,personal);
    seed(store,{dense:true,personal});
    const other=storyStore(()=>ctx);
    const begin=performance.now();other.reset();
    const coldMs=performance.now()-begin, samples={cached:[],fresh:[],journal:[]};
    let sizes;
    async function material() {
        const snap=other.snapshot(),body=storyPrompt(snap,other.current(),cast.lead);
        const packet=await candidateContext(ctx,snap,false);
        if (!body.includes('小禾看见芦青接过铜钥匙') || !packet.current.some(n=>n.quote==='小禾看见芦青接过铜钥匙。'))
            throw Error('old visible evidence missing');
        const encode=text=>new TextEncoder().encode(text).length;
        sizes={bodyBytes:encode(body),candidateBytes:encode(JSON.stringify(packet))};
    }
    async function run(name,fn,i) {
        const start=performance.now();await fn();
        if (i>=4) samples[name].push(performance.now()-start);
    }
    for (let i=0;i<24;i++) {
        ctx.chat.push(msg(cast.player,'旧柜的铜钥匙交给谁了？'+i,true));
        other.reconcile(ctx.chat.length-1);
        await run('fresh',material,i);await run('cached',material,i);
        await run('journal',()=>other.journal('人物档案',cast.lead,cast.lead,cast.player,0),i);
    }
    const stats=Object.fromEntries(Object.entries(samples).map(([name,values])=>{
        values.sort((a,b)=>a-b);
        return [name,{samples:values.length,p50Ms:values[9],p95Ms:values[18]}];
    }));
    return {fixture:personal?'人物情绪、目标和关系':'物品与站务',floors:10001,notes:Object.values(other.current().records).reduce((n,r)=>n+r.notes.length,0),coldMs,...sizes,...stats};
}
