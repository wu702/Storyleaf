import test from 'node:test';
import assert from 'node:assert/strict';
import {candidates} from '../src/candidates.js';
import {addressInstruction,writingFrame,lastingAddress} from '../src/context.js';

const source='你愿意陪我走走吗？';
test('a persistent correction typed in the brief is distinct from a one-batch request',()=>{
    assert.equal(lastingAddress('以后旁白用我/你'),'you');
    assert.equal(lastingAddress('纠正：把他改成你'),'you');
    assert.equal(lastingAddress('这批候选用我/你'),'');
    assert.equal(lastingAddress('只在这一批纠正：把他改成你'),'');
});
const wrap=(quote=source)=>({player:'甲',character:'乙',current:[],playerWriting:{owner:'甲',narration:'first',address:'you'},latestExchange:[
    {floor:3,kind:'发言',author:'乙',speaker:'乙',target:'甲',whole:true,quote},
]});
test('an already checked first card remains available while its mixed batch is reviewed',async()=>{
    const delivered=[];
    const result=await candidates(async(_prompt,packet)=>{
        if(!packet.cards) return {cards:[{plan:'answer',title:'接受邀请',body:'“我愿意。”'},
            {plan:packet.actionPlans[1].id,title:'另约时间',body:'“我们能明天再走吗？”'}]};
        assert.equal(delivered.length,1);
        assert.equal(delivered[0][0].body,'“我愿意。”');
        return {decisions:packet.cards.map(c=>({id:c.id,quote:c.body,verdict:'保留',basis:'新选择',
            action:c.title,effect:c.id===1?'答应':'另约时间',sameAs:''}))};
    },wrap(),{category:'context',pov:'follow',writing:{count:'2'}},()=>{},cards=>delivered.push(cards));
    assert.equal(result.keep[0],delivered[0][0]);
    assert.equal(result.keep.length,2);
});
const player=(index,text,generated=false)=>({name:'甲',index,text,user:true,generated});
const actor=index=>({name:'乙',index,text:'我低头看着你。',user:false});
const make=(plan,body)=>({plan,body,title:plan});
async function simulate(category,ctx,batches,proof={},settings={}) {
    const stages=[];
    let batch=0;
    const result=await candidates(async(system,data)=>{
        stages.push({system,data});
        if (!data.cards) {
            const cards=batches[batch++]||[];
            return cards.length?{cards}:{cards:[],blockedReason:'样本结束'};
        }
        return {decisions:data.cards.map(card=>({id:card.id,verdict:'保留',quote:card.body,basis:'新选择',
            anchors:[],requires:[],action:card.title,effect:'回应'+card.title,sameAs:'',categoryEvidence:proof}))};
    },ctx,{category,pov:'follow',writing:{count:'1'},...settings},()=>{});
    return {result,stages};
}
test('人称识别保留第一人称里对谁称你，独立于引语和角色正文',()=>{
    const frame=text=>writingFrame([player(0,text),actor(1)],'甲','乙');
    assert.equal(frame('我握住你的手。').playerAddress,'you');
    assert.equal(frame('我握住他的手。').playerAddress,'third');
    assert.equal(frame('I took his hand.').playerAddress,'third');
    assert.equal(frame('“你的手怎么了？”').playerAddress,'');
    assert.match(frame('我握住他的手。').characterVoice,/乙.*称甲为“你”/u);
});
test('明确纠正跨楼保留，自动草稿及引语无权改写，手动改变后才换',()=>{
    const rows=[player(0,'我握住他的手。'),actor(1),player(2,'以后旁白里把他改成你。'),actor(3),
        player(4,'我看着他。',true),actor(5),player(6,'我问医生他的笔在哪里。'),actor(7)];
    assert.equal(writingFrame(rows,'甲','乙').playerAddress,'you');
    assert.equal(writingFrame([...rows,player(8,'以后叙述用我和他。'),actor(9)],'甲','乙').playerAddress,'third');
    assert.equal(addressInstruction('“以后用你我。”'),'');
    assert.equal(addressInstruction('别用我他，用你我。'),'you');
    assert.equal(addressInstruction('对方是他派来的向导。'),'');
    assert.equal(addressInstruction('别把他改成你。'),'');
});
test('候选聊天称谓保留到独立审卡；纠错拒绝我他，区分对白和第三人',async()=>{
    const invalid=make('answer','我握住他的手。');
    const good=make('answer','我握住你的手。');
    const r=await simulate('context',wrap(),[[invalid],[good]]);
    assert.deepEqual(r.result.keep.map(c=>c.body),[good.body]);
    assert.equal(r.stages.find(s=>s.data.cards).data.playerWriting.address,'you');
    for (const line of ['我从他的臂弯里抽回手。','I took his hand.']) {
        assert.equal((await simulate('context',wrap(),[[make('answer',line)]])).result.keep.length,0);
    }
    const dialogue=make('answer','我望向你。“他的手怎么了？”');
    const third=make('answer','我看向医生，握住他的手。');
    assert.equal((await simulate('context',wrap(),[[dialogue]])).result.keep.length,1);
    assert.equal((await simulate('context',{...wrap(),scenePeople:[{name:'医生',status:'在场'}]},[[third]])).result.keep.length,1);
    const override=await simulate('context',wrap(),[[invalid]],{},{playerAddress:'third'});
    assert.equal(override.result.keep.length,1);
    assert.equal(override.stages[0].data.playerWriting.address,'third');
});
test('同一现场为顺势、意外转折、新人、成人设计独立计划，无额外规划请求',async()=>{
    const all=[];
    for(const category of ['context','twist','character','explicit']) {
        const {stages}=await simulate(category,wrap(),[],{},{writing:{count:'4'}});
        assert.equal(stages.length,1);
        const ids=stages[0].data.actionPlans.map(p=>p.id);
        assert.equal(ids.length,4);
        assert.ok(all.every(other=>other.every(id=>!ids.includes(id))));
        all.push(ids);
    }
});
test('转折须有原楼预期、意外打破和可见的后果，拒绝普通问句或无依据的事故',async()=>{
    const ctx=wrap('大家都以为最后一个名额留给你。');
    const card=make('twist-cost','我却当场把名额让出。“你先上，我留下等下一班。”');
    const proof={expected:'最后一个名额留给你',turn:'当场把名额让出',result:'我留下等下一班'};
    assert.equal((await simulate('twist',ctx,[[card]],proof)).result.keep.length,1);
    assert.equal((await simulate('twist',ctx,[[card]],{...proof,expected:'船马上沉了'})).result.keep.length,0);
    assert.equal((await simulate('twist',ctx,[[make('twist-cost','“我们几点出发？”')]],proof)).result.keep.length,0);
    assert.equal((await simulate('twist',ctx,[[make('ask',card.body)]],proof)).result.keep.length,0);
});
test('成人方向落在具体意图，普通的挨近即使审卡放行也不能过',async()=>{
    const card=make('intimacy-invite','“今晚我想和你做爱。你愿意吗？”');
    const proof={intent:'今晚我想和你做爱'};
    assert.equal((await simulate('explicit',wrap(),[[card]],proof)).result.keep.length,1);
    const vague=make('intimacy-invite','“我想再靠近一点。”');
    assert.equal((await simulate('explicit',wrap(),[[vague]],{intent:'再靠近一点'})).result.keep.length,0);
});
test('新人物须可辨认并有出场途径，笼统期待一个人进来不够',async()=>{
    const card=make('cast-contact','听筒里传来守夜人的招呼，我也向他问好。');
    assert.equal((await simulate('character',wrap(),[[card]],{contact:'守夜人',entry:'听筒里传来守夜人的招呼'})).result.keep.length,1);
    assert.equal((await simulate('character',wrap(),[[card]],{contact:'守夜人',entry:'大门突然打开'})).result.keep.length,0);
    for(const [body,contact,entry] of [
        ['我去敲那扇门，先问值班室今晚谁值勤。','值班室','我去敲那扇门'],
        ['我去敲那扇门，问问陈师傅有没有空。','陈师傅','我去敲那扇门'],
        ['我守着手机等他接听，再问守夜人。','守夜人','等他接听'],
    ]) assert.equal((await simulate('character',wrap(),[[make('cast-contact',body)]],{contact,entry})).result.keep.length,0);
});
test('surprise can introduce an event now, while dating a former use requires evidence for that object',async()=>{
    const known='显示屏的目的地是海港。',turn='广播报出另一个站名',result='我收回车票';
    const sample=(detail,ref)=>simulate('twist',wrap(known+ref),[[make(/closed/iu.test(ref)?'twist-obstacle':'twist-clue',turn+'。'+detail+'。'+result+'。')]],{expected:known,turn,result});
    for(const detail of ['三年前就停用的旧站名','The old station closed three years ago']) {
        assert.equal((await sample(detail,'')).result.keep.length,0);
        assert.equal((await sample(detail,detail+'。')).result.keep.length,1);
    }
    assert.equal((await sample('旧站三年前停用','车库三年前停用。')).result.keep.length,0);
    assert.equal((await sample('广播里传出一个早已停用的旧站名','')).result.keep.length,0);
    assert.equal((await sample('广播里传出一个早已停用的旧站名','这正是早已停用的旧站名。')).result.keep.length,1);
    assert.equal((await sample('有人比我们早到，而且没走多久','')).result.keep.length,0);
    assert.equal((await sample('也许有人比我们早到，而且没走多久','')).result.keep.length,1);
    assert.equal((await sample('我侧耳再听','')).result.keep.length,1);
});
test('有出处的简短邀约可本地审卡，开放问句、历史、路线及未知计划保留模型审卡',async()=>{
    const simple=make('answer','“我愿意。”');
    const quick=await simulate('context',wrap(),[[simple]]);
    assert.equal(quick.stages.length,1);assert.equal(quick.result.localReview,true);
    for (const [ctx,card] of [
        [wrap('你知道钥匙是谁拿走的吗？'),simple],
        [wrap(),make('answer','“我昨天已经答应了。”')],
        [{...wrap(),travel:true},simple],
        [wrap(),make('made-up',simple.body)],
    ]) {
        const {stages}=await simulate('context',ctx,[[card]]);
        assert.ok(stages.some(s=>s.data.cards));
    }
});
test('审卡终版格式写明分类字段；缺字段只补审同一稿，最多一次',async()=>{
    for(const repaired of [false,true]) {
        const calls=[];
        const card=make('intimacy-invite','“今晚我想和你做爱。你愿意吗？”');
        const result=await candidates(async(system,data)=>{
            calls.push(data.cards?'review':'draft');
            if (!data.cards) return {cards:[card]};
            assert.match(system,/"categoryEvidence":\{"intent":/u);
            const proof=calls.length===3 && repaired?{categoryEvidence:{intent:'今晚我想和你做爱'}}:{};
            return {decisions:[{id:1,verdict:'保留',basis:'新选择',quote:card.body,action:card.title,effect:'等待答复',...proof}]};
        },wrap(),{category:'explicit',pov:'first',writing:{count:'1'}},()=>{});
        assert.deepEqual(calls,['draft','review','review']);
        assert.equal(result.keep.length,repaired?1:0);
        if (!repaired) assert.match(result.reason,/分类引据/u);
    }
});

test('方向依现场可信线索排位，同一分类的单卡可以选不同事件',async()=>{
    for (const [category,quote,expected] of [
        ['twist','回程的路已经堵住。','twist-obstacle'],
        ['twist','那枚印记的划痕方向相反。','twist-clue'],
        ['character','门口集市上很热闹。','cast-entry'],
        ['character','电台可以呼叫外地的联络人。','cast-contact'],
        ['explicit','我愿意，但今晚我想慢一点。','intimacy-pace'],
    ]) {
        const {stages}=await simulate(category,wrap(quote),[]);
        const [plan]=stages[0].data.actionPlans;
        assert.equal(plan.id,expected);
        assert.equal(plan.floor,3);
    }
});
