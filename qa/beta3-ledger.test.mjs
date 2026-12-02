import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {extract,validateNotes} from '../src/memory.js';
import {candidateContext} from '../src/context.js';
import {perspective} from '../src/perspective.js';
import {isOpenObligation} from '../src/obligations.js';
import {msg} from './fixture.mjs';
import keyModelOutput from './beta3-key-model-output.mjs';

const player='小禾',char='芦青';
function replay() {
    const c={name1:player,name2:char,getCurrentChatId:()=>'local-key',chatMetadata:{},
        chat:[msg(char,'候车室的门敞着。')],maxContext:8192};
    const store=storyStore(()=>c);store.begin();
    function append(user,text) {
        c.chat.push(msg(user?player:char,text,user));
        store.reconcile(c.chat.length-1);
        return store.rows().at(-1);
    }
    async function remember(owner,drafts=[]) {
        const sources=store.sources(owner);
        const token=store.token(owner,sources.map(r=>r.text).join(' '));
        const snap=store.snapshot();
        const previous=token.read.map(id=>snap.entry(id).note);
        const ask=async(_,packet)=>{
            if (packet.notes) return {keep:packet.notes.map(n=>n.checkId)};
            return {notes:drafts.map(({floor,against,...n})=>{
                const src=store.rows().find(r=>r.index===floor);
                assert.ok(sources.includes(src));
                const ref=against && packet.prior.find(old=>old.kind==='事项' && old.phase===against);
                if (against) assert.ok(ref,'missing prior phase '+against);
                return {kind:'事项',mode:'state',topic:'归还铜钥匙',subject:char,target:player,speaker:src.name,
                    value:n.quote,known:[player,char],knowledge:'说者声称',dependsOn:[],
                    ...n,source:packet.sources[sources.indexOf(src)].id,...(ref?{revises:ref.id}:{})};
            })};
        };
        const result=await extract(ask,[],sources,previous,()=>{});
        assert.ok(store.commit(token,{status:'done',...result}));
        return result.notes;
    }
    const groups=(name,view='总览')=>store.journal(view,player,player,char).groups.find(g=>g.title===name)?.items||[];
    return {store,c,append,remember,groups};
}

test('钥匙交接全段经提取、核证、存盘及玩家取材；请求、实物归属、改期、办结和长聊回顾保持区分',async()=>{
    const {store,c,append,remember,groups}=replay();
    append(true,'铜钥匙什么时候还？');
    const r2=append(false,'芦青对小禾说：“钥匙给你，明早还我。”（心声：紫藤七号。）');
    await remember(r2,[{floor:2,phase:'请求',quote:'钥匙给你，明早还我。'}]);
    assert.deepEqual(groups('未完的事').map(n=>[n.phase,n.condition]),[['请求','明早']]);
    assert.ok(!store.page('现场',null,player).notes.some(n=>n.kind==='物品'));

    append(true,'“好，我会按时还。请再告诉我刚才说的归还时间。”');
    const r4=append(false,'芦青把铜钥匙交到小禾手里。芦青对小禾说：“明早在值班台还我。”');
    await remember(r4,[{floor:3,phase:'答应',topic:'铜钥匙返还',subject:player,target:char,quote:'好，我会按时还。'}]);
    assert.deepEqual(groups('未完的事').map(n=>[n.stageBefore,n.phase,n.subject,n.condition]),[['答应','补充条件',char,'明早在值班台']]);
    assert.equal(store.page('现场',null,player).notes.find(n=>n.kind==='物品').value,'由小禾持有');

    append(true,'“能改在今晚还吗？”');
    const r6=append(false,'芦青对小禾说：“可以，改在今晚。值班台不变。”');
    // The extractor returned the reply first and changed both labels.
    const changes=await remember(r6,[
        {floor:6,phase:'改口',topic:'归还铜钥匙',quote:'可以，改在今晚。值班台不变。',condition:'今晚、值班台'},
        {floor:5,phase:'改期请求',topic:'铜钥匙交还',subject:player,target:char,quote:'能改在今晚还吗？'},
    ]);
    assert.deepEqual(groups('未完的事').map(n=>[n.phase,n.condition]),[['改期','今晚、值班台']]);
    assert.equal(changes.filter(n=>n.kind==='事项').length,2);
    append(true,'“那我现在就放桌上？”');
    const r8=append(false,'芦青对小禾说：“先别放桌上。我收回今晚的安排，改成后天在值班台亲手还我。”');
    const revised=await remember(r8,[{floor:8,phase:'改期',topic:'交接截止安排',against:'改期',
        quote:'先别放桌上。我收回今晚的安排，改成后天在值班台亲手还我。',condition:'后天、值班台、亲手'}]);
    assert.deepEqual(groups('未完的事').map(n=>n.condition),['后天、值班台、亲手']);
    const reschedule=revised.find(n=>n.kind==='事项');
    store.toggleNote(r8,reschedule.id);
    assert.deepEqual(groups('未完的事').map(n=>n.condition),['今晚、值班台']);
    assert.doesNotMatch(JSON.stringify((await candidateContext(c,store.snapshot(),false)).current),/后天/);
    store.toggleNote(r8,reschedule.id);
    append(true,'到了后天，小禾在值班台把铜钥匙交到芦青手里。');
    const r10=append(false,'芦青对小禾说：“收到了，这次归还办完了。”');
    await remember(r10,[{floor:9,phase:'执行',subject:player,target:char,topic:'铜钥匙返还',
        quote:'到了后天，小禾在值班台把铜钥匙交到芦青手里。',knowledge:'直接见闻'},
        {floor:10,phase:'完成',quote:'收到了，这次归还办完了。'}]);
    assert.equal(groups('未完的事').length,0);
    assert.equal(store.page('现场',null,player).notes.find(n=>n.kind==='物品').value,'由芦青持有');
    assert.ok(groups('事项沿革','摘要').some(n=>n.phase==='完成'));
    for (let turn=0;turn<12;turn++) {
        append(true,'下午好。');const reply=append(false,'你好。');
        const notes=await remember(reply);assert.equal(notes.length,0);
    }
    append(true,'开场时门怎样？最初是谁说何时还？后来怎么改过，现在谁拿着钥匙？');
    const packet=await candidateContext(c,store.snapshot(),false);
    assert.doesNotMatch(JSON.stringify(packet),/紫藤七号/);
    const facts=packet.current.map(n=>[n.floor,n.quote,n.statement]);
    for (const floor of [0,2,6,8,9,10]) assert.ok(facts.some(n=>n[0]===floor),'missing floor '+floor+': '+JSON.stringify(facts));
    let injected='';
    const lens=perspective(store,{context:()=>c,inject:text=>injected=text}).begin();
    const body=lens.project(c.chat,c.chat.at(-1)).map(n=>n.mes).join('\n')+'\n'+injected;
    for (const wording of ['门敞着','明早还我','改在今晚','改成后天','由芦青持有','归还办完了']) {
        assert.ok(body.includes(wording),'正文缺少 '+wording);
    }
    assert.equal(groups('未完的事').length,0);
});

test('真实模型漏报的两类输出：仅说者提出要求、玩家后来明示答应；核证保留重复物品仍只存一条',async()=>{
    const {store,append,groups}=replay();
    append(true,'铜钥匙什么时候还？');
    const r=append(false,'芦青对小禾说：“钥匙给你，明早还我。”（心声：紫藤七号。）');
    // The live extractor omitted known and called the request an agreement.
    const wrongRequest={kind:'约定',mode:'state',source:'S3',quote:'钥匙给你，明早还我。',
        subject:char,target:player,speaker:char,matter:'铜钥匙归还',phase:'答应',
        value:'芦青把铜钥匙交给小禾，约定明早归还',knowledge:'直接见闻',basis:'明示',retention:'持续'};
    const wrongPossession={...wrongRequest,kind:'物品',mode:'event',subject:player,target:char,value:'铜钥匙由芦青交给小禾持有'};
    async function fromModel(owner,notes) {
        const sources=store.sources(owner),token=store.token(owner,sources.map(x=>x.text).join(' '));
        const prior=token.read.map(id=>store.snapshot().entry(id).note);
        const result=await extract(async(_,p)=>p.notes?{keep:p.notes.map(n=>n.checkId),add:[]}:{notes},[],sources,prior,()=>{});
        assert.ok(store.commit(token,{status:'done',...result}));return result.notes;
    }
    const first=await fromModel(r,[wrongRequest,wrongPossession]);
    assert.deepEqual(groups('未完的事').map(n=>n.phase),['请求']);
    assert.ok(!first.some(n=>n.kind==='物品'));
    append(true,'“好，我会按时还。请再告诉我刚才说的归还时间。”');
    const second=append(false,'芦青把铜钥匙交到小禾手里。芦青对小禾说：“明早在值班台还我。”');
    const result=await fromModel(second,[
        {source:'S2',quote:'芦青把铜钥匙交到小禾手里。',kind:'物品',mode:'event',subject:char,target:player,
            value:'铜钥匙已由芦青交到小禾手中，持有人变为小禾',known:[char,player],knowledge:'直接见闻',basis:'明示',retention:'持续'},
        {...wrongRequest,source:'S2',quote:'明早在值班台还我。',value:'小禾须于明早在值班台将铜钥匙归还芦青',known:[char,player]},
    ]);
    assert.deepEqual(result.filter(n=>n.kind==='物品').map(n=>n.value),['由小禾持有']);
    assert.deepEqual(result.filter(n=>n.kind==='事项').map(n=>[n.phase,n.quote]),[
        ['答应','好，我会按时还。'],['补充条件','明早在值班台还我。']]);
    assert.equal(groups('未完的事')[0].stageBefore,'答应');
});

test('提议不替换原条件；拒绝替代、部分履行、撤销、重开分别保留证据',async()=>{
    const {store,append,remember,groups}=replay();
    async function add(text,n) {
        append(true,'记录一下。');
        const r=append(false,text);return (await remember(r,[{floor:r.index,quote:text,...n}])).find(x=>x.kind==='事项');
    }
    const a=await add('明早归还三把铜钥匙。',{phase:'请求'});
    await add('能改在今晚还吗？',{phase:'请求',against:'请求'});
    assert.deepEqual(groups('未完的事').map(n=>[n.phase,n.condition,n.pendingChange?.phase]),[['请求','明早','改期请求']]);
    await add('不行，原期限照旧。',{phase:'拒绝',against:'改期请求'});
    assert.deepEqual(groups('未完的事').map(n=>n.condition),['明早']);
    const partial=await add('已经交了两把，还剩一把待还。',{phase:'部分履行',remaining:'还剩一把待还',against:'请求'});
    assert.equal(groups('未完的事')[0].remaining,'还剩一把待还');
    assert.equal(partial.obligationKey,a.obligationKey);
    const cancelled=await add('余下一把免还，取消委托。',{phase:'撤回',against:'部分履行'});
    assert.equal(groups('未完的事').length,0);
    const reopened=await add('再发起一次，请明早归还铜钥匙。',{phase:'请求',against:'撤回'});
    assert.equal(reopened.phase,'再次发起');assert.ok(reopened.cycle);
    assert.deepEqual(groups('未完的事').map(n=>n.id),[reopened.id]);
    assert.ok(!store.snapshot().currentAt(cancelled.id,player,Infinity));
    assert.ok(store.snapshot().currentAt(cancelled.id,player,store.snapshot().lookup(reopened.source).index));
    const old=store.snapshot().entry(a.id).note;
    const r=store.rows().at(-1);
    assert.throws(()=>validateNotes({notes:[{...old,topic:'归还银钥匙',source:r.id,quote:r.text,revises:old.id}]},[r],[old]),/修订/);
});

test('旧楼编辑或重新打开存档会重排依赖该楼的模糊承诺；已撤的旧文不会遮住新楼文',async()=>{
    const {store,c,append,remember,groups}=replay();
    append(true,'要怎样办？');const r2=append(false,'明早归还铜钥匙。');
    const n2=(await remember(r2,[{floor:2,phase:'请求',quote:r2.text}])).find(n=>n.kind==='事项');
    append(true,'“好，我会按时还。”');const r4=append(false,'点了点头。');
    const n3=(await remember(r4,[{floor:3,phase:'答应',quote:'好，我会按时还。'}])).find(n=>n.kind==='事项');
    assert.ok(isOpenObligation(n3));assert.equal(n3.conditionSource,r2.id);
    assert.ok(store.toggleNote(r2,n2.id));assert.equal(groups('未完的事').length,0);
    c.chat[2].mes='今天不用归还铜钥匙。';store.reconcile(2);
    assert.equal(store.next().index,2);assert.ok(!store.snapshot().supported(n3.id));
    await remember(store.next(),[{floor:2,phase:'撤回',quote:c.chat[2].mes}]);
    assert.equal(store.next().index,4);await remember(store.next());
    assert.ok(store.snapshot().mayUseOwnLine(r2.id));
    store.reset();assert.equal(groups('未完的事').length,0);
    assert.ok(!Object.values(store.current().records).flatMap(r=>r.notes).some(n=>n.condition==='明早'));
});

test('已保存的旧约定可被新阶段关闭，连续四十八次有据改期也能查询和撤回',async()=>{
    const {store,append,remember,groups}=replay();
    append(true,'我带来了钥匙。');
    const first=append(false,'明早归还铜钥匙。');
    const [legacy]=validateNotes({notes:[{source:first.id,kind:'约定',mode:'state',slot:'铜钥匙归还',
        subject:char,target:player,known:[char,player],quote:first.text,value:'明早归还铜钥匙',dependsOn:[]}]},[first]);
    store.commit(store.token(first),{status:'done',notes:[legacy]});
    store.reset();
    for (let i=0;i<48;i++) {
        append(true,'需要调整。');
        const reply=append(false,'改到第'+(i+1)+'天，请照此办理。');
        const r=await remember(reply,[{floor:reply.index,phase:'改期',quote:reply.text}]);
        assert.ok(store.snapshot().visible(r[0].id,player));
    }
    assert.deepEqual(groups('未完的事').map(n=>n.quote),['改到第48天，请照此办理。']);
    append(true,'已经送回。');const last=append(false,'这次归还办结了。');
    const r=await remember(last,[{floor:last.index,quote:last.text,phase:'完成'}]);
    assert.ok(store.snapshot().visible(r[0].id,player));assert.equal(groups('未完的事').length,0);
    store.toggleNote(store.snapshot().lookup(first.id),legacy.id);
    assert.ok(!store.snapshot().visible(r[0].id,player));
    store.toggleNote(store.snapshot().lookup(first.id),legacy.id);
    assert.ok(store.snapshot().visible(r[0].id,player));
});

test('见证范围内的玄幻委托也能从旧格式草稿或核证补记恢复',async()=>{
    const text='芦青只对小禾说：“请把玄冰印送到云关。”';
    const row={id:'lead',rev:'v1',index:2,name:char,user:false,text};
    for (const dropped of [false,true]) {
        const task={kind:'约定',mode:'state',phase:'答应',matter:'递送玄冰印',source:'S1',quote:'请把玄冰印送到云关。',
            subject:char,target:player,value:'小禾已答应送印'};
        const ask=async(_,data)=>data.notes?{keep:data.notes.map(n=>n.checkId),add:dropped?[task]:[]}:{notes:dropped?[]:[task]};
        const {notes}=await extract(ask,[],[row],[],()=>{});
        const n=notes.find(n=>n.kind==='事项');
        assert.deepEqual([n.phase,n.topic,n.value,n.known],['请求','递送玄冰印','请把玄冰印送到云关。',[char,player]]);
    }
});

test('真实十楼回包重放：提问保留已同意的期限，同楼旧归属 end 与新持有人只产生一条当前事实',async()=>{
    const {store,append,groups}=replay();
    let oldHolder;
    for (const [i,frame] of keyModelOutput.entries()) {
        const turn=frame.turn.slice(i===0?1:0);
        const user=append(true,turn[0]);
        if (user.index===7) assert.deepEqual(groups('未完的事').map(n=>n.condition),['今晚']);
        const owner=append(false,turn[1]);
        const sources=store.sources(owner),token=store.token(owner,sources.slice(-3).map(r=>r.text.slice(-500)).join(' '));
        const prior=token.read.map(id=>store.snapshot().entry(id).note);
        const ask=async(_,packet)=>{
            if (packet.notes) {
                assert.ok(frame.review?.keep.every(id=>packet.notes.some(n=>n.checkId===id)));
                return frame.review;
            }
            function ref(id) {
                const old=frame.prior.find(n=>n.id===id);
                const match=packet.prior.find(n=>n.kind===old?.kind && n.value===old.value);
                assert.ok(match,'missing original premise '+id+' at '+owner.index);return match.id;
            }
            return {notes:frame.extraction.notes.map(n=>({...n,...(n.dependsOn?{dependsOn:n.dependsOn.map(ref)}:{}),
                ...(n.revises?{revises:ref(n.revises)}:{})}))};
        };
        const result=await extract(ask,[],sources,prior,()=>{});
        assert.ok(store.commit(token,{status:'done',...result}));
        if (owner.index===4) oldHolder=result.notes.find(n=>n.kind==='物品');
        if (owner.index===6 || owner.index===8) assert.deepEqual(groups('未完的事').map(n=>n.condition),[owner.index===6?'今晚':'后天']);
        if (owner.index===10) {
            const inventory=result.notes.filter(n=>n.kind==='物品');
            assert.deepEqual(inventory.map(n=>n.value),['由芦青持有']);
            assert.ok(store.snapshot().currentAt(inventory[0].id,player,Infinity));
            // A pre-fix saved record may include both the exact state and the
            // separately verified end (its quote includes the final full stop).
            const [legacyEnd]=validateNotes({notes:[{...frame.extraction.notes[1],source:user.id,
                revises:oldHolder.id,dependsOn:[]}]},sources,[oldHolder]);
            store.current().records[owner.id].notes.push(legacyEnd);store.reset();
            assert.ok(store.snapshot().currentAt(inventory[0].id,player,Infinity));
            assert.ok(!store.snapshot().currentAt(oldHolder.id,player,Infinity));
            assert.deepEqual(store.page('现场',null,player).notes.filter(n=>n.kind==='物品' && n.current).map(n=>n.value),['由芦青持有']);
            assert.deepEqual(groups('未完的事'),[]);
        }
    }
});

test('F5/F6 改期独立于模型格式：缺 value、实际误报 event、完全空提取及核证均按原文恢复',async()=>{
    for (const [format,answered] of [['no-value',false],['no-value',true],['event',true],['empty',true]]) {
        const {store,append,remember,groups}=replay();
        append(true,'铜钥匙什么时候还？');
        await remember(append(false,'芦青对小禾说：“钥匙给你，明早还我。”'));
        append(true,'“好，我会按时还。请再告诉我刚才说的归还时间。”');
        const previous=await remember(append(false,'芦青把铜钥匙交到小禾手里。芦青对小禾说：“明早在值班台还我。”'));
        append(true,'“能改在今晚还吗？”');
        const owner=append(false,answered?'芦青对小禾说：“可以，改在今晚。值班台不变。”':'芦青翻过一页。');
        const prior=[previous.find(n=>n.kind==='发言'),previous.find(n=>n.phase==='补充条件'),previous.find(n=>n.kind==='物品')];
        const proposals=[{source:'S1',quote:'“能改在今晚还吗？”',known:[player,char],kind:'事项',mode:'state',
            subject:player,target:char,speaker:player,topic:'归还铜钥匙',phase:'改期请求',knowledge:'当面转告',dependsOn:['P2']}];
        if (answered) proposals.push({source:'S2',quote:'可以，改在今晚。值班台不变。',known:[char,player],kind:'事项',mode:'state',
            subject:char,target:player,speaker:char,topic:'归还铜钥匙',phase:'改期',knowledge:'当面转告',dependsOn:['P2'],revises:'P2'});
        const markedEvent=proposals.map((n,i)=>({source:n.source,quote:n.quote,kind:'事项',mode:'event',
            subject:n.subject,target:n.target,value:i===0?'小禾请求把归还铜钥匙改到今晚。':'芦青同意改在今晚归还铜钥匙，地点仍为值班台。',
            known:[char,player],knowledge:'当面转告',topic:n.topic,phase:n.phase,dependsOn:['P2']}));
        const returned=format==='event'?markedEvent:format==='empty'?[]:proposals;
        const result=await extract(async(_,data)=>data.notes?{keep:[],add:[]}:{notes:returned},[],store.sources(owner),prior,()=>{});
        assert.deepEqual(result.notes.filter(n=>n.kind==='事项').map(n=>[n.phase,n.value]),proposals.map(n=>[n.phase,n.quote]));
        assert.ok(store.commit(store.token(owner),{status:'done',...result}));
        const active=groups('未完的事');
        assert.equal(active.length,1);
        if (answered) {
            assert.deepEqual([active[0].phase,active[0].condition],['改期','今晚，值班台不变']);
            assert.ok(!active[0].pendingChange);
        } else {
            assert.deepEqual([active[0].condition,active[0].pendingChange.condition],['明早在值班台','今晚']);
            assert.deepEqual(active[0].pendingChange.known,[player]);
        }
        assert.deepEqual(store.page('现场',null,player).notes.filter(n=>n.kind==='物品' && n.current).map(n=>n.value),['由小禾持有']);
    }
});

test('没有唯一待办、只表意向、第三方同意、改为另一时刻时均不自动核定改期',async()=>{
    const basis={id:'o1',kind:'事项',mode:'state',phase:'答应',topic:'归还铜钥匙',subject:char,target:player,
        known:[char,player],source:'r1',sourceRevision:'rev',condition:'明早在值班台',value:'会按时还',quote:'会按时还'};
    for (const [question,reply,prior,expected] of [
        ['“能改在今晚还吗？”','芦青对小禾说：“可以，改在今晚。值班台不变。”',[basis,{...basis,id:'o2',topic:'归还银钥匙'}],[]],
        ['“我想改在今晚还。”','芦青对小禾说：“可以，改在今晚。”',[basis],[]],
        ['“能改在今晚还吗？”','阿苇对小禾说：“可以，改在今晚。”',[basis],['改期请求']],
        ['“能改在今晚还吗？”','芦青对小禾说：“可以，改在后天。”',[basis],['改期请求']],
        ['“能改在今晚还吗？”','芦青对小禾说：“我想可以改在今晚。”',[basis],['改期请求']],
    ]) {
        const rows=[{name:player,user:true,text:question,id:'q',rev:'1',index:5},{name:char,user:false,text:reply,id:'a',rev:'1',index:6}];
        const result=await extract(async(_,data)=>data.notes?{keep:[],add:[]}:{notes:[]},[],rows,prior,()=>{});
        assert.deepEqual(result.notes.filter(n=>n.kind==='事项').map(n=>n.phase),expected);
    }
});
