import assert from 'node:assert/strict';
import test from 'node:test';
import {storyStore} from '../src/store.js';
import {perspective} from '../src/perspective.js';
import {candidateContext} from '../src/context.js';
import {extract,validateNotes} from '../src/memory.js';
import {msg,story,seed,cast} from './fixture.mjs';

function setup(lines) {
    const c={name1:'小禾',name2:'芦青',chat:lines,chatMetadata:{},maxContext:8192,getCurrentChatId:()=>'回放'};
    const store=storyStore(()=>c);store.begin();
    let injected='';
    const view=perspective(store,{context:()=>c,inject:t=>injected=t});
    const body=(submitted,replacing=false)=>view.begin().project(c.chat,submitted,replacing).map(m=>m.mes).join('\n')+'\n'+injected;
    return {c,store,body,packet:()=>candidateContext(c,store.snapshot(),false)};
}
test('opening and the preceding answered pair survive without a durable note on each floor',async()=>{
    const {c,store,body,packet}=setup([msg('芦青','候车室的门敞着。')]);
    assert.deepEqual((await packet()).current.map(r=>[r.floor,r.quote]),[[0,'候车室的门敞着。']]);
    const q=msg('小禾','铜钥匙什么时候还？',true);c.chat.push(q);store.reconcile(1);
    assert.match(body(q),/候车室的门敞着。/);
    c.chat.push(msg('芦青','芦青对小禾说：“明早还我。”（心声：紫藤七号。）'));store.reconcile(2);
    const p=await packet();
    assert.deepEqual(p.current.map(r=>[r.floor,r.quote]),[[2,'明早还我。'],[1,'铜钥匙什么时候还？'],[0,'候车室的门敞着。']]);
    assert.doesNotMatch(JSON.stringify(p),/紫藤七号/u);
    const next=msg('小禾','“记住了。”',true);c.chat.push(next);store.reconcile(3);
    const text=body(next);
    for(const line of ['候车室的门敞着。','铜钥匙什么时候还？','明早还我。','记住了。']) assert.ok(text.includes(line));
    assert.doesNotMatch(text,/紫藤七号/);
    assert.deepEqual(store.current().records,{});
    c.chat.push(msg('芦青','芦青对小禾说：“不应在重新生成时见到。”'));store.reconcile(4);
    assert.doesNotMatch(body(null,true),/不应在重新生成时见到/);
});
test('complex opener uses bounded exact spans, separates viewers and honors edits and hidden host positions',async()=>{
    const {c,store,packet}=setup([msg('芦青','渡口飘着雪。芦青对阿苇说：“寄存号九七。”（心声：雪线。）')]);
    let calls=0;
    const ask=async(_system,data)=>{
        calls++;
        assert.ok(!JSON.stringify(data).includes('雪线'));
        assert.ok(!JSON.stringify(data).includes('寄存号九七'));
        const part=data.sources[0].parts.find(p=>p.text.includes('渡口')).part;
        return {spans:[{part,kind:'地点',subject:'渡口'},{part,kind:'地点',subject:'渡口',quote:'凭空摘录'}]};
    };
    await store.prepareScene('小禾',Infinity,null,ask,()=>{});
    await store.prepareScene('小禾',Infinity,null,ask,()=>{});
    assert.equal(calls,1);assert.deepEqual((await packet()).current.map(n=>n.quote),['渡口飘着雪。']);
    c.chat[0].mes='渡口已放晴。';store.reconcile(0);
    assert.doesNotMatch(JSON.stringify(await packet()),/飘着雪/);
    c.chat.push({name:'系统',mes:'隐藏',is_system:true},msg('小禾','船什么时候到？',true));store.reconcile(1,true);
    assert.deepEqual((await packet()).exchangeTurns.map(t=>t.floor),[0,2]);
});
test('a withdrawn floor cannot re-enter the next batch through the live dialogue path',async()=>{
    const {store,packet}=setup([msg('芦青','站台。'),msg('小禾','“请问？”',true),msg('芦青','芦青对小禾说：“铜钥匙在左袋。”')]);
    const r=store.rows().at(-1);
    const [n]=validateNotes({notes:[{source:r.id,kind:'发言',mode:'event',subject:'芦青',speaker:'芦青',target:'小禾',
        quote:'铜钥匙在左袋。',value:'说了钥匙位置',known:['小禾','芦青'],dependsOn:[]}]},[r]);
    store.commit(store.token(r),{status:'done',notes:[n]});assert.ok((await packet()).current.some(n=>n.quote.includes('左袋')));
    store.toggleNote(r,n.id);
    assert.doesNotMatch(JSON.stringify(await packet()),/左袋/);
});
test('an offer alone cannot establish possession, a witnessed past transfer remains retrievable and retractable',async()=>{
    const r={id:'r',name:'芦青',user:false,rev:'v',text:'芦青对小禾说：“钥匙给你，明早还我。”'};
    const ask=async(_system,data)=>data.notes?{keep:data.notes.map(n=>n.checkId)}:{notes:[{source:'S1',kind:'物品',mode:'event',
        subject:'钥匙',slot:'持有人',value:'小禾持有钥匙',known:['小禾','芦青'],knowledge:'直接见闻',quote:'钥匙给你，明早还我。',dependsOn:[]}]};
    const result=await extract(ask,[],[r],[],()=>{});
    assert.ok(result.notes.some(n=>n.kind==='发言'));assert.ok(!result.notes.some(n=>n.kind==='物品'));
    const {store,ctx}=story(65);const ids=seed(store);
    ctx.chat.push(msg(cast.player,'旧柜的铜钥匙交给谁了？',true));store.reconcile(65);
    assert.ok((await candidateContext(ctx,store.snapshot(),false)).current.some(n=>n.floor===2 && n.quote.includes('接过铜钥匙')));
    store.toggleNote(store.rows()[2],ids[2].id);
    assert.ok(!(await candidateContext(ctx,store.snapshot(),false)).current.some(n=>n.floor===2 && n.quote.includes('接过铜钥匙')));
});
