import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {validateNotes} from '../src/memory.js';
import {perspective} from '../src/perspective.js';
import {candidateContext,storyPrompt} from '../src/context.js';

test('mixed floor labels stay attached to their spans, including repeated words, outside the tail and after withdrawal',async()=>{
    const msg=(name,mes,is_user=false)=>({name,mes,is_user,extra:{}});
    const c={name1:'小禾',name2:'芦青',chatMetadata:{},getCurrentChatId:()=>'雾站',
        chat:[msg('芦青','雾站。'),msg('小禾','我接条。小禾写道，阿苇独自想着黑箱。',true),
            msg('芦青','阿苇公开说：“收到。”芦青也说：“收到。”阿苇对芦青耳语：“去南窗。”墙内藏着红线。')]};
    const store=storyStore(()=>c);store.begin();
    const [_,player,author]=store.rows();
    const make=(r,quote,speaker,target,condition,known,start)=>({source:r.id,kind:'发言',mode:'event',subject:speaker,speaker,speakerNamed:true,
        target,condition,known,quote,value:speaker+'说'+quote,quoteStart:start,dependsOn:[]});
    const both=['小禾','芦青'];
    const input=[
        make(player,'我接条。','小禾','芦青','接班',both),
        make(author,'收到。','阿苇','众人','公开',both,author.text.indexOf('收到。')),
        make(author,'收到。','芦青','众人','公开',both,author.text.lastIndexOf('收到。')),
        {...make(author,'去南窗。','阿苇','芦青','耳语',['芦青','阿苇']),wordingBasis:'刻意记诵'}];
    const notes=validateNotes({notes:input},store.sources(author));
    store.commit(store.token(author),{status:'done',notes});
    let prompt;
    const view=perspective(store,{context:()=>c,inject:t=>{prompt=t;}});
    function packet(who){
        store.current().focus=who;
        return view.begin().project(c.chat,null).map(m=>m.mes).join('\n')+'\n'+prompt;
    }
    const inner=packet('芦青');
    assert.match(inner,/楼作者 芦青 · 发言 · 发言人 阿苇 · 对象 芦青 · 情境 耳语\] 完整台词「去南窗。」/);
    assert.match(inner,/发言人 阿苇 · 对象 众人 · 情境 公开\] 完整台词「收到。」/);
    assert.match(inner,/发言人 芦青 · 对象 众人 · 情境 公开\] 完整台词「收到。」/);
    assert.doesNotMatch(inner,/红线|黑箱/);
    assert.doesNotMatch(packet('小禾'),/耳语|去南窗|红线|黑箱/);
    const card=await candidateContext(c,store.snapshot(),false);
    assert.deepEqual(card.playerWriting,{owner:'小禾',narration:'first',samples:[{floor:1,text:'我接条。'}]});
    assert.equal(card.authorReference.owner,'芦青');
    assert.doesNotMatch(JSON.stringify(card),/耳语|去南窗|红线|黑箱/);
    c.chat.push(msg('小禾','阿苇对你耳语时说了什么？',true));store.reconcile(3);
    assert.match(packet('芦青'),/这次问的是[^]*发言人 阿苇[^]*去南窗/);
    assert.doesNotMatch(packet('芦青'),/收到。/);
    assert.doesNotMatch(packet('小禾'),/去南窗。/);
    c.chat.pop();store.reconcile(3,true);
    for(let i=0;i<18;i++) c.chat.push(msg('小禾','又一班。',true));
    c.chat.push(msg('小禾','阿苇对芦青耳语说了什么？',true));store.reconcile(3);
    assert.match(packet('芦青'),/楼作者 芦青 · 发言 · 发言人 阿苇 · 对象 芦青 · 情境 耳语\] 完整台词「去南窗。」/);
    store.toggleNote(author,notes.at(-1).id);
    assert.doesNotMatch(storyPrompt(store.snapshot(),store.current(),'芦青'),/去南窗/);
});

test('old incidental speech returns as attributed gist on topic and stays out off topic; unnamed voices keep separate entries',async()=>{
    const msg=(name,mes,is_user=false)=>({name,mes,is_user,extra:{}});
    const c={name1:'小禾',name2:'芦青',chatMetadata:{},getCurrentChatId:()=>'雾站旧事',
        chat:[msg('芦青','候车室。'),msg('小禾','我在门边。',true),msg('芦青','门外的人喊：“纸伞往右挪一挪。”窗边的人喊：“我拿走麻绳啦。”')]};
    const store=storyStore(()=>c);store.begin();
    const row=store.rows().at(-1);
    const proposals=[['门外的人','纸伞往右挪一挪。','请求将纸伞向右移动'],['窗边的人','我拿走麻绳啦。','声称已取麻绳']].map(([speaker,quote,value])=>({
        source:row.id,kind:'发言',mode:'event',subject:speaker,speaker,speakerNamed:false,target:'',condition:'',known:['小禾','芦青'],quote,value,dependsOn:[]}));
    const notes=validateNotes({notes:proposals},[row]);store.commit(store.token(row),{status:'done',notes});
    const material=()=>storyPrompt(store.snapshot(),store.current(),'小禾');
    assert.match(material(),/无名或身份待辨[^]*近三楼[^\n]*门外的人[^\n]*纸伞往右挪一挪。[^]*近三楼[^\n]*窗边的人[^\n]*我拿走麻绳啦。/);
    for(let i=0;i<19;i++) c.chat.push(msg('小禾','旅客休息。',true));
    c.chat.push(msg('小禾','你还记得那把纸伞吗？',true));store.reconcile(3);
    assert.match(material(),/发言人 门外的人 · 大意\] 请求将纸伞向右移动/);
    assert.doesNotMatch(material(),/往右挪一挪|麻绳/);
    assert.doesNotMatch(JSON.stringify(await candidateContext(c,store.snapshot(),false,'纸伞')),/往右挪一挪|麻绳/);
    assert.equal(notes[0].quote,'纸伞往右挪一挪。');
});
import {candidates} from '../src/candidates.js';

test('a declared catchphrase is checked against player samples and attributable quotations before display',async()=>{
    const context={player:'小禾',character:'芦青',authorReference:{voice:'每次先报钟点再答事，句尾说劳驾。话短。',example:'三点，劳驾。',world:[{position:4,text:'听到铃声先停笔。'}]},
        current:[],playerWriting:{owner:'小禾',samples:[{text:'我来交条。'}]}};
    const cards=[{title:'接条',body:'我收好交接条：“劳驾。”'},{title:'问话',body:'我问：“你刚才说的‘劳驾’是什么意思？”'}];
    async function ask(prompt,data){
        if (!data.cards){
            assert.deepEqual(data.authorReference.world,context.authorReference.world);
            if (context.playerWriting.samples[0].text==='我来交条。') assert.equal(data.authorReference.voice,undefined);
            return {cards};
        }
        return {decisions:cards.map((c,i)=>({id:i+1,verdict:'保留',basis:'新选择',quote:c.body,...(i?{attributedQuote:'你刚才说的‘劳驾’'}:{})}))};
    }
    const run=()=>candidates(ask,context,{category:'context',pov:'follow'},()=>{});
    assert.deepEqual((await run()).keep,[cards[1]]);
    context.playerWriting.samples=[{text:'我一向说劳驾。'}];
    assert.deepEqual((await run()).keep,cards);
});

test('follow mode carries only the narration class of a private player floor, never its prose',async()=>{
    const c={name1:'小禾',name2:'芦青',chatMetadata:{},getCurrentChatId:()=>'候车',
        chat:[{name:'小禾',mes:'第一声钟后，我站在门口。门内只有阿苇能看见靛蓝票根。',is_user:true,extra:{}}]};
    const store=storyStore(()=>c);store.begin();
    assert.equal((await candidateContext(c,store.snapshot(),false)).playerWriting.narration,'unknown');
    c.chat.push({name:'芦青',mes:'“你好。”',extra:{}});store.reconcile(1);
    const data=await candidateContext(c,store.snapshot(),false);
    assert.equal(data.playerWriting.narration,'first');
    assert.doesNotMatch(JSON.stringify(data),/靛蓝票根|我站在门口/);
    const cards=[{title:'询问',body:'小禾站到窗前，问了一句。'},{title:'等钟',body:'我试着念出“小禾站到窗前”，决定等钟。'}];
    const ask=async(prompt,payload)=>{
        assert.match(payload.perspective,/以玩家第一人称/);
        return payload.cards?{decisions:cards.map((c,i)=>({id:i+1,verdict:'保留',basis:'新选择',quote:c.body}))}:{cards};
    };
    assert.deepEqual((await candidates(ask,data,{category:'context',pov:'follow'},()=>{})).keep,[cards[1]]);
});
