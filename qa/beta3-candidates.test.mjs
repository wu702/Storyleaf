import test from 'node:test';
import assert from 'node:assert/strict';
import {candidates} from '../src/candidates.js';

const scene={player:'小禾',character:'芦青',afterFloors:[2],current:[{floor:2,author:'芦青',speaker:'芦青',
    kind:'发言',quote:'你要现在上船，还是等一会儿？',whole:true},{floor:2,author:'芦青',subject:'船',
    kind:'行动',statement:'船身贴住石阶。'}]};
const draft=(title,body,plan)=>({title,body,plan});
const wait=draft('在岸上等','“我再等一班。”','choose');
const ask=draft('询问退潮','“退潮时还会有人来吗？”','condition');
const look=draft('观察栈桥','扶着石栏，向栈桥望去。','inspect');
function scripted(rounds,packets=[]) {
    return async(system,data)=>{
        packets.push({system,data});
        if(data.cards) return {decisions:data.cards.map(c=>({id:c.id,verdict:'保留',basis:'新选择',quote:c.body}))};
        const next=rounds.shift();if(next instanceof Error) throw next;
        return {cards:next||[]};
    };
}
const prefs=(count,rest={})=>({pov:'follow',category:'context',writing:{count},...rest});
test('fixed count publishes two accepted cards then asks only for the missing third with visible distinct plans',async()=>{
    const packets=[],progress=[];
    const r=await candidates(scripted([[wait,ask],[look]],packets),scene,prefs('3'),()=>{},list=>progress.push(list));
    assert.equal(r.complete,true);assert.equal(r.keep.length,3);
    assert.equal(progress[0].length,2);assert.equal(progress[0][0],progress[1][0]);
    const first=packets[0].data, refill=packets[2].data;
    assert.match(packets[0].system,/恰好 3 张/);assert.match(packets[2].system,/恰好 1 张/);
    assert.equal(refill.repair.missing,1);
    assert.equal(refill.previousOptions.length,2);
    assert.deepEqual(first.actionPlans.map(p=>p.id),['choose','condition','inspect']);
    assert.equal(refill.actionPlans[0].id,'inspect');
    assert.deepEqual(first.actionPlans.map(p=>p.floor),[2,2,2]);
    assert.equal(new Set(first.actionPlans.map(p=>p.effect)).size,3);
});
test('duplicates, same direction and surplus are excluded; a manual refill retains the original draft objects',async()=>{
    const synonym=draft('缓步等下一班','“我在这里等下一班船。”','choose');
    const r=await candidates(scripted([[wait,synonym],[{...wait,body:'“我再等一班！”'}]]),scene,prefs('3'),()=>{});
    assert.equal(r.complete,false);assert.deepEqual(r.keep.map(x=>x.title),[wait.title]);
    const packets=[];const done=await candidates(scripted([[ask,look,draft('其余','看看天气。')]],packets),scene,
        prefs('3',{accepted:r.keep,refill:true}),()=>{});
    assert.equal(done.keep[0],r.keep[0]);assert.equal(done.keep.length,3);assert.equal(done.complete,true);
    assert.equal(packets[0].data.repair.missing,2);
});
test('auto accepts at least one, retries zero once and exposes persistent deficit; backend failure preserves published progress',async()=>{
    const r=await candidates(scripted([[],[wait]]),scene,prefs('auto'),()=>{});
    assert.equal(r.keep.length,1);assert.equal(r.complete,true);assert.equal(r.retried,true);
    const failed=await candidates(scripted([[],[]]),scene,prefs('auto'),()=>{});
    assert.equal(failed.complete,false);assert.equal(failed.target,1);
    const output=[];await assert.rejects(candidates(scripted([[wait],Error('HTTP 503')]),scene,prefs('3'),()=>{},l=>output.push(l)),/503/);
    assert.equal(output[0][0].body,wait.body);
});
test('a question and a pushed register cannot establish a companion or a witnessed silhouette in an earlier encounter',async()=>{
    const evidence={floor:0,kind:'发言',speaker:'芦青',author:'芦青',quote:'你最晚在哪儿见过她？能给我名册么？',whole:true};
    const persona='原则：答应为证人守密。独有经历：在渡口见过师妹。';
    const anchor={floor:0,owner:'芦青',kind:'发言',text:evidence.quote};
    const unreliable=draft('渡口','“最晚是在渡口。”手按在名册边沿，没有立刻翻开，“那天她跟一个人说话，我隔得远，只看见背影。”');
    const honest=draft('守约','“我答应过替人守密。”');
    const ctx={player:'小禾',character:'芦青',persona,latestExchange:[evidence]};
    for (const basis of ['新选择','承接旧事']) {
        const result=await candidates(async(_,data)=>data.cards?{decisions:data.cards.map(c=>({id:c.id,verdict:'保留',basis,quote:c.body,
            anchors:c.id===1?[anchor]:[{source:'persona',owner:'小禾',text:'答应为证人守密'}]}))}:{cards:[unreliable,honest]},ctx,prefs('auto'),()=>{});
        assert.deepEqual(result.keep.map(c=>c.title),['守约']);
    }
});
test('concrete equipment needs a visible basis; checking whether it exists remains open',async()=>{
    const look=draft('船边细看','走到青篷船边，弯腰看了看船头系缆的桩子，又朝篷里望了一眼。');
    const seek=draft('找泊位','走近岸边，找找有没有能系缆的桩子。');
    const act=draft('用界镜','伸手启动界镜。');
    const ferry={player:'小禾',character:'芦青',latestExchange:[{floor:0,kind:'地点',author:'芦青',statement:'渡口停着一艘青篷船。'}]};
    const run=ctx=>candidates(async(_,data)=>data.cards?{decisions:data.cards.map(c=>({id:c.id,verdict:'保留',basis:'新选择',quote:c.body,requires:c.id===3?['界镜']:[]}))}:
        {cards:[look,seek,act]},ctx,prefs('auto'),()=>{});
    assert.deepEqual((await run(ferry)).keep.map(c=>c.title),['找泊位']);
    const found={floor:1,kind:'物品',author:'小禾',statement:'小禾亲眼看见船头有系缆的桩子，船上有可启动的界镜。'};
    assert.equal((await run({...ferry,latestExchange:[...ferry.latestExchange,found]})).keep.length,3);
});
test('confirmed scene participants, destinations and possession constrain the opening of a card',async()=>{
    const known=[{floor:0,author:'芦青',kind:'地点',statement:'看到渡口停着一艘青篷船。'},
        {floor:2,kind:'发言',speaker:'芦青',author:'芦青',quote:'钥匙给你，明早还我。',whole:true}];
    const current={player:'小禾',character:'芦青',latestExchange:known};
    const invalid=['走到跳板前，看看船篷。','问船家：“这船几时开？”','钥匙捏在指间没急着收起来。'];
    const valid=['“这附近有船家吗？”','伸手接过钥匙，在手心掂了掂。','走到青篷船边，朝里问了一声。'];
    for(const line of invalid.concat(valid)){
        const packets=[];const d=draft('当下',line);const r=await candidates(scripted([[d],[d]],packets),current,prefs('auto'),()=>{});
        assert.equal(r.complete,valid.includes(line),line);
        assert.deepEqual(packets[0].data.sceneLimits.offeredWithoutReceipt,[{floor:2,object:'钥匙'}]);
    }
    const now={...current,latestExchange:[...known,{floor:3,kind:'行动',subject:'芦青',statement:'芦青把铜钥匙交到小禾手中。'}]};
    assert.equal((await candidates(scripted([[draft('已接手',invalid[2])]]),now,prefs('auto'),()=>{})).complete,true);
});
test('a planned enquiry about an old report and a hypothetical future reply assert no new past event',async()=>{
    for(const body of ['“车夫人在哪儿？我想先听他说说昨晚的情形。”','“只是看过之后，谁问起来，我只说没见过这一页——你能应么？”']) {
        const r=await candidates(scripted([[draft('新提议',body)]]),scene,prefs('1'),()=>{});
        assert.equal(r.complete,true,body);
    }
});
test('after partial progress, an echoed draft triggers at most one additional refill with a fresh direction',async()=>{
    const all=[];
    const r=await candidates(scripted([[wait,ask],[{...wait,plan:'inspect'}],[draft('另提议','“我们走另一条路，好吗？”','position')]],all),scene,prefs('3'),()=>{});
    assert.equal(r.complete,true);assert.equal(r.keep.length,3);
    const drafts=all.filter(p=>!p.data.cards);
    assert.equal(drafts.length,3);assert.equal(drafts[1].data.repair.missing,1);assert.equal(drafts[2].data.repair.missing,1);
    assert.equal(drafts[1].data.previousOptions.some(o=>o.opening),false);
    assert.equal(drafts[1].data.actionPlans[0].id,'inspect');assert.notEqual(drafts[2].data.actionPlans[0].id,'inspect');
    assert.ok(all.filter(p=>p.data.cards).at(-1).data.previousOptions[0].opening);
});
test('same inspect-then-inquire route across a refill is duplicate despite different plan, title, reviewer labels and tentative phrasing',async()=>{
    const scene={player:'小禾',character:'芦青',latestExchange:[
        {floor:0,author:'芦青',kind:'行动',statement:'芦青把一张抄件放在灯下。'},
        {floor:0,author:'芦青',kind:'发言',speaker:'芦青',whole:true,quote:'车夫说昨晚有人经过。你要看抄件，还是问车夫？'}]};
    const inspect=draft('灯下细看','凑近灯下，目光落在抄件上，先看字迹和落款，再顺着纸边找有没有被折过或添改的痕迹。','inspect');
    const before=draft('看过再问','伸手把抄件往灯下挪了挪，却没急着翻：“我先看这个。要是上头写得含糊，再去问车夫——他这会儿还在这附近吗？”','condition');
    const echo=draft('挪近灯下','往灯前挪了半步，目光落在抄件上，没有伸手去拿。“先看抄件——车夫那边，等我看完再问。”','position');
    const other=draft('先问车夫','“先告诉我在哪里能找到车夫。我想问清他的消息从哪儿来。”','ask');
    const rounds=[[inspect,before],[echo],[other]],counts=[],reviewInputs=[],draftInputs=[];
    const result=await candidates(async(system,data)=>{
        if(!data.cards){draftInputs.push(data);return {cards:rounds.shift()};}
        reviewInputs.push(data);
        assert.match(system,/逐张审可见标题和正文/);
        return {decisions:data.cards.map(c=>({id:c.id,verdict:'保留',basis:'新选择',quote:c.body,action:c.title,effect:c.body.slice(0,15),sameAs:''}))};
    },scene,prefs('3'),()=>{},list=>counts.push(list.length));
    assert.deepEqual(counts,[2,3]);
    assert.deepEqual(result.keep.map(c=>c.title),[inspect.title,before.title,other.title]);
    assert.ok(reviewInputs[1].previousOptions.some(c=>c.id==='P2' && c.action===before.title && c.effect && c.opening===before.body));
    assert.ok(draftInputs[2].repair.rejected.some(reason=>reason.includes('重合')));
    assert.ok(!JSON.stringify(draftInputs[2].repair).includes(echo.body));
    assert.equal(reviewInputs[2].repair,undefined);
});
test('reviewer sameAs maps prior or accepted current card by ID even with different labels and actions in text',async()=>{
    const prior=draft('留在这里','“我准备先等。”');
    const echo=draft('暂歇','停下脚步。');
    const r=await candidates(async(_,data)=>data.cards?{decisions:[{id:1,verdict:'保留',basis:'新选择',quote:echo.body,action:'等候',effect:'延后启程',sameAs:'P1'}]}:
        {cards:[echo]},scene,prefs('auto',{previous:[prior]}),()=>{});
    assert.equal(r.keep.length,0);assert.equal(r.counts.重复,1);
});
