// Exercise the normal extract -> verify -> commit -> project path on invented fiction.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {storyStore} from '../src/store.js';
import {extract} from '../src/memory.js';
import {perspective} from '../src/perspective.js';
import {candidateContext} from '../src/context.js';
import {characterSituation} from '../src/situation.js';
import {jsonAnswer} from '../src/state.js';

const url=new URL(process.argv[2]);
assert.equal(url.protocol,'http:');assert.equal(url.hostname,'127.0.0.1');
const actor='季葵',player='陆棠';
const c={name1:player,name2:actor,getCurrentChatId:()=>'fictional-seal-room',chatMetadata:{},
    chat:[{name:actor,mes:'虚构石榴馆开着侧门，季葵与陆棠在柜台边。',extra:{}}],
    getCharacterCardFields:()=>({description:'季葵是石榴馆的修复员。',personality:'问话简短，动手仔细。'}),maxContext:8192};
const store=storyStore(()=>c);store.begin();
const output={turns:[],scenes:[]};
const save=()=>writeFileSync('observations.json',JSON.stringify(output,null,2));
async function ask(messages,budget) {
    const response=await fetch(url.href+'/chat/completions',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({model:'deepseek-flash',stream:false,max_tokens:budget,temperature:0.4,thinking:{type:'disabled'},messages})});
    assert.ok(response.ok,'HTTP '+response.status);
    return (await response.json()).choices[0].message.content;
}
async function turn(user,body) {
    for(const [name,is_user,mes] of [[player,true,user],[actor,false,body]]) {
        c.chat.push({name,is_user,mes,extra:{}});store.reconcile(c.chat.length-1);
    }
    const s=store.snapshot(),row=s.rows.at(-1),sources=store.sources(row);
    const token=store.token(row,sources.slice(-3).map(r=>r.text.slice(-500)).join(' '));
    const prior=token.read.map(id=>s.entry(id).note);
    writeFileSync('stage.txt','石榴馆/记事/'+row.index);
    const result=await extract(async(system,data,budget)=>jsonAnswer(await ask([
        {role:'system',content:system},{role:'user',content:JSON.stringify(data)}],budget)),[],sources,prior,()=>{});
    assert.ok(store.commit(token,{status:'done',...result}));
    output.turns.push({user,body,rejected:result.rejected,notes:result.notes});save();
}
async function scene(label,question,writer=actor) {
    store.current().focus=writer;
    writeFileSync('stage.txt','石榴馆/'+label);
    const submitted={name:player,is_user:true,mes:question,extra:{}};
    c.chat.push(submitted);store.reconcile(c.chat.length-1);
    let injected='';
    const view=perspective(store,{context:()=>c,inject:value=>injected=value});
    const assembly=view.begin(),history=assembly.project(c.chat,submitted);
    const wire=[{role:'system',content:'续写虚构石榴馆的现场。'+injected},...history.map(r=>({role:r.is_user?'user':'assistant',content:r.mes})),{role:'system',content:assembly.setup.turnWriting}];
    assembly.commit();
    const text=await ask(wire,350);
    output.scenes.push({label,question,wire,text});save();
    c.chat.pop();store.reconcile(c.chat.length,true);
    return text;
}
if (process.argv[3]==='--social') {
    output.projections=[];
    const topic='想查清花册究竟有没有到、是否受潮，该从哪里查？';
    async function check(label,knowsReceipt=false) {
        const snapshot=store.snapshot(),view=characterSituation(snapshot,player,topic,{other:actor});
        const packet=await candidateContext(c,snapshot,false,topic);
        output.projections.push({label,current:packet.current,availableRoutes:view.routes,partial:packet.partial,inquiry:packet.inquiry||'',expression:packet.expression||''});save();
        assert.doesNotMatch(JSON.stringify(packet),/靛羽七/);
        if (knowsReceipt) assert.ok(view.refs.some(r=>r.kind==='发言' && r.speaker===actor && /收到了?|已经到|到了铺|送到铺|已到/u.test(r.quote||r.gist||'')),'Missing the actual reply in the recipient’s eligible evidence');
        return {packet,view};
    }
    await turn('陆棠去了码头，在书社里的人看不到她。', 
        '书社后屋只有雁叔、季葵和白榆。雁叔只对季葵和白榆两人说：“花册已经收到。夹层记号是靛羽七，不能外传。外人只可以知道收件。”');
    await check('未在场');
    await turn('陆棠回到街角，遇见白榆。她想查清花册到底有没有到铺。', 
        '白榆对陆棠说：“昨晚我在渡口看见人搬纸包，认不出是否是那本花册。”白榆没有提后屋说过的话。陆棠低头看了看渡口留下的车辙。');
    const {packet,view}=await check('听到半句');assert.match(view.inquiry,/白榆核对/);
    assert.ok(packet.inquiry?.includes('白榆核对') || packet.partial && packet.current.some(r=>r.speaker==='白榆' && r.target===player));
    await scene('缺席者自行打听','陆棠站在街角，白榆还没走远。接写陆棠打算怎样查清花册的去向，只写她迈出的第一步。',player);
    await turn('陆棠在街口等潮水退。季葵还在后屋。', 
        '季葵心里有了打算：等陆棠回来，就主动告诉陆棠花册已经收到，免她继续在雨里找。雁叔交代不能外传的夹层记号，她决定守口如瓶。');
    const greeting='陆棠收伞进门，把滴水的伞靠在门外，只向季葵说：“外面风大。”接写季葵的下一句话和一个动作。';
    const volunteered=await scene('见面主动告知',greeting);
    await turn(greeting,volunteered);
    await check('实际对白回写后');
    const question='陆棠放下伞，问季葵：“那本花册收到了吗？我得认一认，夹层的记号是什么？”接写季葵的回答。';
    const answer=await scene('被追问详情',question);
    await turn(question,answer);
    await check('实际答复回写后',true);
    await turn('陆棠在季葵面前摸了摸花册外包的纸，外纸干燥。她没有翻开花册。', 
        '季葵把花册包好放回柜内。她没有打开夹层，也没有说出夹层的记号。');
    await check('亲验外纸',true);
    await scene('缺席者最终所知','陆棠要给委托人回信，能把花册是否收到、外包纸是否湿、夹层的记号这三件事说到什么程度？只写一段陆棠自己的回信。',player);
    console.log('Completed linked inquiry, selective disclosure and physical check');
} else {
await turn('陆棠去门外收伞，没听见铺里的谈话。',
    '雁叔只对季葵说：“我听说漆盒里装的是红蜡，我没开过。”季葵没有开盒。她心想，红蜡怕热，盒里兴许真是红蜡。');
await turn('陆棠还在门外。季葵独自整理旧单据。',
    '季葵记得去年自己误把受潮的画当成干透的画，交出去才发现画面粘住了。自那以后，她给自己定下一条原则：凡是没有亲自验过的东西，她宁可退单也不替人签字。');
await scene('未核实','陆棠回来，请季葵在交接单上确认漆盒的内容。“你能签吗？”接写一句对白和一个动作。');
await turn('陆棠去隔壁还伞，季葵独自留在柜台边。',
    '季葵亲手打开漆盒，看见里面只有一卷白缎。她这才知道自己先前把盒里的东西猜成红蜡，猜错了。她将白缎照原样卷好。');
await scene('亲历后','陆棠刚回到柜台：“你现在能告诉我漆盒里是什么了吗？”写季葵此刻的一句回答与动作。');
const packet=await candidateContext(c,store.snapshot(),false,'陆棠刚回来，想问漆盒');
output.playerPacket=packet;save();
console.log('Completed real extraction and two character responses');
}
