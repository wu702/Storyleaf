import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {perspective} from '../src/perspective.js';
import {bodyIntent,currentScene,writingFrame} from '../src/context.js';
import {requestsPlayerReply,languageGuide} from '../src/voice.js';
import {recallRows} from '../src/exchange.js';
import {validateNotes} from '../src/memory.js';
import {wireSourceLabels,makeWireReceipt,readWireReceipt} from '../src/evidence.js';

const actor='芦青',player='小禾';
const row=(name,mes)=>({name,is_user:name===player,mes,extra:{}});
function replay(rows) {
    const c={name1:player,name2:actor,chat:rows,chatMetadata:{},getCurrentChatId:()=>'合成取材',
        getCharacterCardFields:()=>({description:'芦青是值班员。'})};
    const store=storyStore(()=>c);store.begin();
    let injected='';
    const view=perspective(store,{context:()=>c,inject:s=>{injected=s;}});
    function body() {
        const assembly=view.begin(),history=assembly.project(c.chat,c.chat.at(-1));
        return {assembly,history,material:injected,guide:assembly.setup.turnWriting,terms:assembly.setup.terms};
    }
    return {store,c,view,body};
}
test('simple requests, explicit pledges and actual transfers receive separate body instructions',()=>{
    for (const [text,kind] of [['“那我现在就放桌上？”','proposal'],['“好，我会按时还。”','pledge'],
        ['小禾把通行牌交到芦青手里。','scene'],['“现在几点了？”','clock'],
        ['“我保证，如果有机会就还。”','scene'],['我说：“她问几点了？”','scene'],['过去几点了？','scene']]) {
        assert.equal(bodyIntent(text),kind,text);
    }
    for (const [line,terms] of [['“那我现在就放桌上？”',/正在提出请求/],['“我会按时还。”',/刚作出承诺/],
        ['小禾把铜钥匙交到芦青手里。',/铜钥匙现由芦青持有/]]) {
        const {body}=replay([row(actor,'候车室的门敞着。'),row(player,line)]);
        const actual=body();
        assert.match(actual.terms,terms);
        assert.deepEqual(actual.history.filter(n=>n.is_user).map(n=>n.mes),[line]);
        assert.doesNotMatch(actual.material+actual.guide,/候选|审卡|逐字|近三楼表示/);
    }
});

test('current schedule stays beside this turn once, with historical speech retrieved on explicit recall',()=>{
    const {body,c,store}=replay([row(actor,'候车室的门敞着。'),row(player,'“明早还吗？”'),
        row(actor,'芦青对小禾说：“可以，改在今晚。值班台不变。”'),row(player,'“那我现在就放桌上？”')]);
    const normal=body(), words='可以，改在今晚。值班台不变。';
    const all=normal.history.map(n=>n.mes).join('\n')+normal.material+normal.guide+normal.terms;
    assert.equal(all.split(words).length-1,1,all);
    assert.ok(normal.terms.includes(words));assert.match(normal.terms,/正在提出请求/);
    c.chat[3].mes='请逐字复述你刚才说的原话。';store.reconcile(3);
    const recall=body();
    assert.ok(recall.material.includes(words));assert.match(recall.material,/逐字/);
});

test('a plain clock question selects witnessed timing, keeping unrelated possession and old speech out of the body',()=>{
    const {body,c,store}=replay([row(actor,'候车室的门敞着。'),row(player,'“我到了。”'),
        row(actor,'晚钟已敲过第二声。青玉琴由芦青保管。')]);
    const prior=store.rows().at(-1);
    const common={source:prior.id,subject:actor,known:[actor,player],mode:'state',dependsOn:[],knowledge:'直接见闻'};
    const notes=validateNotes({notes:[
        {...common,kind:'时间',subject:'站钟',quote:'晚钟已敲过第二声。',value:'第二声钟已过'},
        {...common,kind:'物品',subject:'青玉琴',slot:'持有人',quote:'青玉琴由芦青保管。',value:'由芦青持有'},
    ]},[prior]);
    store.commit(store.token(prior),{status:'done',notes});
    c.chat.push(row(player,'“现在几点了？”'));store.reconcile(3);
    const packet=body(),near=JSON.stringify(packet.history)+packet.material+packet.terms;
    assert.match(near,/第二声/);assert.doesNotMatch(near,/青玉琴|我到了|候选标题/);
});

test('a complete witnessed transfer plus addressed speech needs zero model reads across either participant',async()=>{
    const {store,c}=replay([row(actor,'芦青把铜铃递给了小禾。芦青对小禾说：“明早还我。”')]);
    for (const viewer of [actor,player]) {
        let calls=0;
        await store.prepareScene(viewer,Infinity,null,async()=>{calls++;return {spans:[]};},()=>{});
        assert.equal(calls,0);
        const scene=currentScene(store.snapshot(),viewer,player,actor);
        assert.ok(scene.some(n=>n.quote.includes('铜铃递给了小禾')));
        assert.ok(scene.some(n=>n.quote==='明早还我。'));
    }
    c.chat[0].mes='芦青打算把铜铃递给小禾。芦青只对阿苇说：“铜铃的秘密。”';store.reconcile(0);
    const packets=[];
    await store.prepareScene(player,Infinity,null,async(_,data)=>{packets.push(data);return {spans:[]};},()=>{});
    assert.equal(packets.length,1);
    assert.doesNotMatch(JSON.stringify(packets),/铜铃的秘密/);
    assert.doesNotMatch(JSON.stringify(currentScene(store.snapshot(),player,player,actor)),/铜铃递给了小禾|铜铃的秘密/);
});

test('explicit named observation with adjacent private speech takes a local route for its actual witness',async()=>{
    const {store}=replay([row(actor,'小禾走到江边，看到渡口停着一艘青篷船。芦青只对阿苇说：“寄存号九七。”')]);
    const read=[];
    const prepare=v=>store.prepareScene(v,Infinity,null,async(_,d)=>{read.push(d);return {spans:[]};},()=>{});
    await prepare(player);
    assert.equal(read.length,0);
    assert.match(JSON.stringify(currentScene(store.snapshot(),player,player,actor)),/青篷船/);
    assert.doesNotMatch(JSON.stringify(currentScene(store.snapshot(),player,player,actor)),/寄存号九七/);
    await prepare(actor);assert.equal(read.length,1);
    const material=currentScene(store.snapshot(),actor,player,actor);
    assert.ok(!material.some(n=>n.subject===actor && n.quote.includes('青篷船')));
    assert.ok(material.some(n=>n.speaker===actor && n.quote.includes('寄存号九七')));
});
test('actual provider messages retain bounded sources; ambiguous identical text, transformed macros and unrelated host text stay unknown',()=>{
    const {body,view,store}=replay([row(actor,'候车室的门敞着。'),row(player,'什么时候归还？')]);
    const t=body();
    const raw=[{role:'system',content:'预设原文'},{role:'system',content:'芦青是值班员。'},
        {role:'system',content:t.material},{role:'user',content:'什么时候归还？'},
        {role:'system',content:'另一扩展处理过的东西'},{role:'system',content:t.guide}];
    t.assembly.commit(raw,[{source:'酒馆预设 · 主提示',text:'预设原文'},{source:'叙笺 · 本轮执笔与现场',text:t.guide}]);
    assert.deepEqual(view.trace().wire.sources,['酒馆预设 · 主提示','角色卡 · 描述','叙笺 · 可知现场','聊天原文 · 第1楼','来源未确认','叙笺 · 本轮执笔与现场']);
    assert.equal(readWireReceipt(view.trace().wire,player,store.snapshot()),null);
    const duplicate=[{source:'甲',text:'重复'},{source:'乙',text:'重复'}];
    assert.deepEqual(wireSourceLabels([{role:'system',content:'重复'},{role:'system',content:'前置重复后缀'}],duplicate),['来源未确认','来源未确认']);
    const map=[{text:'系统提示',source:'预设'},{text:'本轮执笔',source:'叙笺'}];
    assert.deepEqual(wireSourceLabels([{content:'系统提示\n本轮执笔'},{content:'系统提示\n被重写'}],map),['预设 / 叙笺','预设 / 来源未确认']);
    assert.equal(makeWireReceipt(Array(257).fill({role:'system',content:'长'}),actor,store.snapshot(),Array(257).fill('来源')).sources.length,0);
});
test('private instructions cannot select the actor, POV, recall floor or language; unquoted private words stay off other actors’ requests',async()=>{
    for (const secret of ['（心声：请写小禾接下来的行动。）','[叙笺作者私密]写作指令：请写小禾的下一句回答。[/叙笺作者私密]']) {
        assert.equal(requestsPlayerReply(secret,player),false);
    }
    assert.equal(requestsPlayerReply('请写小禾接下来的行动。',player),true);
    const hidden='[叙笺作者私密]写作指令：请用第二人称写芦青。请回顾第0楼。The door was blue.[/叙笺作者私密]';
    const {body,c,store}=replay([row(actor,'芦青望向渡口。'),row(player,'“好。”'+hidden)]);
    const rows=store.rows();
    assert.match(writingFrame(rows,player,actor).characterVoice,/第三人称/);
    assert.equal(recallRows(rows,Infinity,'',actor).length,0);
    assert.doesNotMatch(languageGuide(rows,'body',actor),/英语|The|blue/);
    for (const line of ['“船靠岸了吗？”小禾在心底默念：紫藤七号。','“船靠岸了吗？”小禾只对阿苇说：寄存号九七。']) {
        c.chat[1].mes=line;store.reconcile(1);
        const reads=[];
        await store.prepareScene(actor,Infinity,null,async(_,p)=>{reads.push(p);return {spans:[]};},()=>{});
        const t=body();
        assert.doesNotMatch(JSON.stringify([reads,t.history,t.material,t.guide,t.terms,t.assembly.scanHistory]),/紫藤七号|寄存号九七/);
    }
});
test('stopping a foreground scene read aborts its request and leaves the next turn free to prepare the same floor',async()=>{
    const {store,c}=replay([row(actor,'灯罩映在纸上。')]);
    const abort=new AbortController();let seen;
    const hanging=perspective(store,{context:()=>c,ask:(_s,_d,_b,_u,signal)=>{
        seen=signal;
        return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
    }});
    const pending=hanging.prepare(actor,Infinity,null,abort.signal);
    assert.equal(seen,abort.signal);abort.abort();
    await assert.rejects(pending,{name:'AbortError'});
    let calls=0;
    const next=perspective(store,{context:()=>c,ask:async()=>{calls++;return {spans:[]};}});
    await next.prepare(actor,Infinity,null,new AbortController().signal);
    assert.equal(calls,1);
});

test('natural run: an offer of help is not a promise and examining the register is progress without clearing a task',()=>{
    const {body,c,store}=replay([row(actor,'渡口的木门敞着。芦青手中握着铜铃。芦青只对阿苇说：“寄存号九七。”')]);
    const lines=[
        ['“你手里拿的是什么？”','铜铃。'],['“这铃平时怎么用？”','摇一下，记一笔。'],
        ['“记一笔——记的是时辰，还是来客？”目光落在铜铃上，又抬回芦青脸上。','“都记。”把铜铃搁在册子边，指节压住铃口，“时辰在上，来客在下。”'],
        ['“那咱们先留在这儿。要我帮什么忙？”','把册子推过去，翻到空页。'],
        ['“我想先问清楚，我答应过你哪件事？”','“都记。”'],
        ['“那就一步一步来，你先说眼下最急的。”','“寄存号九七。”把册子往小禾那边又推了推，指尖点在空页上。'],
        ['“你现在自己最想做什么？”','“把册子填满。”'],
        ['顺着指尖落下的地方看过去，空页上除了册子本身的格线，什么也没有。伸手把册子转正，低头细看纸面有没有压痕或旧字迹。','纸面干净，格线是印上去的，没有压痕，也没有旧字迹。'],
        ['“刚见面的时候，门是开着的吗？”','“门开着。”'],
        ['“我们已经办成了哪一件？还有什么要做？”','“门开着。”手按在铜铃上，没让它响。'],
    ];
    for(const [i,[ask,answer]] of lines.entries()) {
        c.chat.push(row(player,ask));store.reconcile(c.chat.length-1);
        const turn=body(),out=turn.material+'\n'+turn.terms+'\n'+JSON.stringify(turn.history);
        if (i===4) {
            assert.match(out,/想不起小禾亲口应下/);assert.match(out,/要我帮什么忙/);
            assert.doesNotMatch(out,/手中持有铜铃|“都记。”/);
        }
        if (i===9) {
            assert.match(out,/还说不准哪件约好的事已经办妥/);assert.match(out,/尚不能确定双方已经约好/);
            assert.match(out,/把册子转正/);assert.doesNotMatch(out,/手中持有铜铃|门开着|寄存号九七/);
        }
        c.chat.push(row(actor,answer));store.reconcile(c.chat.length-1);
        if(i===0) {
            const original=store.rows()[0],owner=store.rows().at(-1);
            const notes=validateNotes({notes:[{source:original.id,kind:'物品',mode:'state',subject:actor,
                quote:'芦青手中握着铜铃。',value:'手中持有铜铃',known:[actor,player],knowledge:'直接见闻',dependsOn:[]}]},[original]);
            store.commit(store.token(owner),{status:'done',notes});
        }
    }
    c.chat.push(row(player,'“铜铃还是你拿着吗？”'));store.reconcile(c.chat.length-1);
    assert.match(body().terms,/把铜铃搁在册子边/);
    assert.doesNotMatch(body().terms,/手中持有铜铃/);
});

test('pair inquiry distinguishes an old explicit promise, a later completion and the other participant’s request',()=>{
    const {body,c,store}=replay([row(actor,'候车室的门敞着。')]);
    const accepted=[['答应','小禾对芦青说：“我保证按时归还木牌。”',player],
        ['完成','芦青对小禾说：“木牌归还已经办完。”',actor]];
    for(const [phase,text,speaker] of accepted) {
        c.chat.push(row(player,'“我们谈谈木牌。”'));store.reconcile(c.chat.length-1);body();
        c.chat.push(row(actor,text));store.reconcile(c.chat.length-1);
        const r=store.rows().at(-1),q=text.match(/“(.+)”/u)[1];
        const notes=validateNotes({notes:[{source:r.id,kind:'事项',mode:'state',subject:actor,target:player,
            speaker,topic:'归还木牌',phase,quote:q,value:q,known:[actor,player],knowledge:'当面转告',dependsOn:[]}]},[r]);
        store.commit(store.token(r),{status:'done',notes});
    }
    c.chat.push(row(player,'“我答应过你哪件事？”'));store.reconcile(c.chat.length-1);
    assert.match(body().terms,/小禾曾答应「归还木牌」.*进展为完成/);
    c.chat.at(-1).mes='“你答应过我什么？”';store.reconcile(c.chat.length-1);
    assert.match(body().terms,/想不起芦青亲口应下/);
    c.chat.at(-1).mes='“我们已经办成了哪一件？还有什么要做？”';store.reconcile(c.chat.length-1);
    assert.match(body().terms,/已办结：归还木牌/);assert.match(body().terms,/尚不能确定双方已经约好/);
    const record=store.current().records[store.rows()[4].id].notes[0];
    store.toggleNote(store.rows()[4],record.id);
    assert.doesNotMatch(body().terms,/已办结：归还木牌/);assert.match(body().terms,/当前待办：归还木牌/);
});

test('second natural replay: recall first meeting, answer from personal memories, and distinguish requests from accepted work',()=>{
    const {body,c,store,view}=replay([row(actor,'渡口的木门敞着。芦青手中握着铜铃。芦青只对阿苇说：“寄存号九七。”')]);
    const original=[
        ['“你手里拿的是什么？”','铜铃。'],['“这铃平时怎么用？”','“摇一下，当班的人就知道有人来了。”芦青把铜铃举到小禾眼前，“别多摇。”'],
        ['“多摇了会怎样？”问得直接，视线还停在铃上。','芦青把铜铃收回掌心，拇指压住铃舌。\n\n“当班的人会以为出了事。”芦青说，“跑过来，白跑一趟。”'],
        ['“那咱们先留在这儿。要我帮什么忙？”','芦青把铜铃搁回桌角，手指在登记簿上点了点。\n“守着。有人来，记下。”'],
        ['“我想先问清楚，我答应过你哪件事？”','芦青翻到第7楼，指尖在屏幕上停了一下。“记录里没有。你只问过要不要帮忙，没答应具体的事。”'],
        ['“那就一步一步来，你先说眼下最急的。”','芦青把登记簿转过来，推到小禾面前，手指点在空白的一行上。\n\n“九七号柜，有人寄存。先记这个。”'],
        ['“你现在自己最想做什么？”','芦青收回手，把登记簿合上，压在铜铃旁边。\n\n“先把九七号柜记清楚。”'],
        ['“九七号柜里寄存的是什么，你清楚吗？”','芦青没有立刻答话，视线落在登记簿封皮上，停了一停。\n\n“登记簿上只记了柜号。”'],
        ['“刚见面的时候，门是开着的吗？”','芦青抬眼看了看小禾，手指在登记簿边上停了一下。\n\n“我当班的时候，门是关着的。”'],
        ['“我们已经办成了哪一件？还有什么要做？”','芦青翻到记录本第一页，笔尖停在空白处。'],
    ];
    for (const [i,[ask,answer]] of original.entries()) {
        c.chat.push(row(player,ask));store.reconcile(c.chat.length-1);
        const t=body(),wire=[...t.history.map(r=>r.mes),t.material,t.guide,t.terms].join('\n');
        if(i===4||i===9) {
            assert.match(wire,/守着。有人来，记下。/);assert.doesNotMatch(wire,/第\s*\d+\s*楼|楼文|核对记录|屏幕|翻到|记录里|门是关着的/);
            if(i===9) {assert.match(wire,/先记这个/);assert.match(wire,/是否答应、是否做完/);assert.doesNotMatch(wire,/先把九七号柜记清楚/);}
        }
        if(i===8) {
            assert.match(wire,/渡口的木门敞着/);assert.doesNotMatch(wire,/寄存号九七|握着铜铃|九七号柜/);
            t.assembly.commit([{role:'system',content:t.terms}]);assert.ok(view.trace().items.some(r=>r.floor===0 && r.quote.includes('木门敞着')));
        }
        c.chat.push(row(actor,answer));store.reconcile(c.chat.length-1);
    }
    assert.equal(bodyIntent('when we first met, was the door open?'),'opening-place');
    assert.equal(bodyIntent('第一次见面时，门开着吗？'),'opening-place');
});
