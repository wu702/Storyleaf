import assert from 'node:assert/strict';
import test from 'node:test';
import {candidates} from '../src/candidates.js';
import {normalizeCandidateReview} from '../src/candidate-review.js';

const offer={floor:2,author:'芦青',kind:'发言',speaker:'芦青',target:'小禾',whole:true,quote:'钥匙给你，明早还我。'};
const scene={player:'小禾',character:'芦青',latestExchange:[
    {floor:0,author:'芦青',kind:'地点',statement:'候车室的门敞着。'},offer]};
const accept={plan:'answer',title:'接过钥匙',body:'伸手接过钥匙，掂了掂，揣进口袋。“明早还你——在哪儿等？”'};
const echo={plan:'boundary',title:'挪到门边',body:'往敞着的门边挪了两步，侧身让出过道，才回头朝芦青摊开手。“明早还你——在哪儿等？”'};
const hold={plan:'boundary',title:'先问再决定',body:'没急着接。“明早还你——在哪儿等？”'};
const decline={plan:'decline',title:'请她留存',body:'“先留在你那里。我想通了再来取，好吗？”'};
function simulation(batches) {
    const packets=[];
    return {packets,async ask(system,data){
        packets.push({system,data});
        if (!data.cards) return {cards:batches.shift()||[]};
        return {decisions:data.cards.map(c=>({id:c.id,verdict:'保留',quote:c.body,basis:'新选择',
            action:c.title,effect:'等待答复：'+c.title,sameAs:''}))};
    }};
}
const settings=(count,extra={})=>({category:'context',pov:'follow',writing:{count},...extra});
const titles=list=>list.map(c=>c.title);

test('交付提议在执笔前分配接手、待条件、另议保管；仅补未给的行动',async()=>{
    const mock=simulation([[accept,hold],[decline]]);
    const progress=[];
    const result=await candidates(mock.ask,scene,settings('3'),()=>{},k=>progress.push(k.length));
    assert.deepEqual(titles(result.keep),titles([accept,hold,decline]));
    assert.deepEqual(progress,[2,3]);
    const [draft,review,refill]=mock.packets.map(p=>p.data);
    assert.deepEqual(draft.actionPlans.map(p=>p.id),['answer','boundary','decline']);
    assert.deepEqual(draft.actionPlans.map(p=>p.floor),[2,2,2]);
    assert.deepEqual(refill.actionPlans.map(p=>p.id),['decline']);
    assert.equal(refill.repair.missing,1);assert.equal(review.actionPlans,undefined);
    assert.equal(review.repair,undefined);assert.deepEqual(review.latestExchange,draft.latestExchange);
});
test('同一归还问题藏在不同起手动作里仍判重复；明确待答后再接保留',async()=>{
    const mock=simulation([[accept,echo],[hold]]);
    const r=await candidates(mock.ask,scene,settings('2'),()=>{});
    assert.deepEqual(titles(r.keep),titles([accept,hold]));
    assert.equal(mock.packets[2].data.repair.missing,1);
    assert.match(mock.packets[2].data.repair.rejected[0],/重合/);
});
test('对两个不同已知物品分别询问归还地点，不因同为地点问句判重',async()=>{
    const names=['星盘','封印'];
    const ctx={...scene,latestExchange:names.map(subject=>({floor:2,author:'小禾',subject,kind:'物品',statement:subject+'由小禾保管。'}))};
    const cards=names.map(subject=>({title:'问'+subject,body:'“'+subject+'明天在哪里归还？”'}));
    const r=await candidates(simulation([cards]).ask,ctx,settings('2'),()=>{});
    assert.deepEqual(titles(r.keep),titles(cards));
});
test('旧卡原样回声整批免审；真正新增的卡仍需独立审卡',async()=>{
    const mock=simulation([[accept],[hold]]);
    const r=await candidates(mock.ask,scene,settings('1',{previous:[accept]}),()=>{});
    assert.deepEqual(titles(r.keep),titles([hold]));
    assert.deepEqual(mock.packets.map(({data})=>data.cards?'审卡':data.repair?'补写':'起草'),['起草','补写','审卡']);
});
test('导演的共同意图支配各条计划；给第三人的邀约不当作玩家的交付提议',async()=>{
    const directed=simulation([[hold]]);
    await candidates(directed.ask,scene,settings('1',{category:'director',direction:'都设法邀请芦青留下'}),()=>{});
    assert.equal(directed.packets[0].data.actionPlans[0].id,'direct');
    assert.equal(directed.packets[0].data.request,'都设法邀请芦青留下');
    const third=simulation([[hold]]);
    await candidates(third.ask,{...scene,latestExchange:[{...offer,target:'阿苇'}]},settings('3'),()=>{});
    assert.ok(!third.packets[0].data.sceneLimits.offeredWithoutReceipt);
    assert.ok(third.packets[0].data.actionPlans.every(p=>!['answer','boundary','decline'].includes(p.id)));
});
test('导演指定都要约见时，明示承担的不同代价允许收在同一问句',async()=>{
    const cards=[{plan:'direct',title:'主动领路',body:'“我愿意自己领路。明天在哪里见面？”'},
        {plan:'stake',title:'代守一班',body:'“我负责替你守晚班。明天在哪里见面？”'}];
    const r=await candidates(simulation([cards]).ask,scene,settings('2',{category:'director',direction:'都要约定见面地点'}),()=>{});
    assert.deepEqual(titles(r.keep),titles(cards));
});
test('渡口实测里的“看清船头缆绳的位置”预设存在；想看看有没有或已有观察可用',async()=>{
    const move={title:'近前一步',body:'往渡口石阶下走了几步，站到能看清船头缆绳的位置。'};
    const seek={title:'找一找',body:'朝船头看去，想找找有没有缆绳。'};
    const latestExchange=[{floor:0,author:'小禾',kind:'地点',quote:'渡口停着一艘青篷船。'}];
    const ctx={player:'小禾',character:'芦青',latestExchange};
    assert.deepEqual(titles((await candidates(simulation([[move,seek]]).ask,ctx,settings('auto'),()=>{})).keep),[seek.title]);
    latestExchange.push({floor:1,author:'小禾',kind:'行动',statement:'小禾看见船头系着缆绳。'});
    assert.equal((await candidates(simulation([[move],[move]]).ask,ctx,settings('1'),()=>{})).complete,false);
    latestExchange.push({floor:2,author:'小禾',kind:'地点',statement:'渡口石阶已经露出。'});
    assert.equal((await candidates(simulation([[move]]).ask,ctx,settings('1'),()=>{})).complete,true);
});
test('试跑中省略空重复指向、附解释的依据可按卡核证，缺字段及非法指向不拖累合格卡',()=>{
    const ids=[1,2,3,4,5,6,7];
    const good={id:1,verdict:'保留',quote:'先问车夫吧。人在哪儿？',basis:'新选择：先当面问车夫，暂不看抄件',
        action:'决定先问车夫',effect:'芦青需回答车夫在哪儿并安排当面询问'};
    const reply=normalizeCandidateReview({decisions:[good,{...good,id:2,sameAs:'p1'},{...good,id:3,sameAs:'C9'},
        {...good,id:4,effect:''},{id:5,verdict:'重复'},{...good,id:6},{...good,id:6}]},
        ids.map(id=>({id})),[{id:'P1'}]);
    assert.deepEqual(reply.decisions.map(d=>d.verdict),['保留','保留','核证不足','核证不足','重复','核证不足','核证不足']);
    assert.equal(reply.decisions[0].basis,'新选择');assert.equal(reply.decisions[0].sameAs,'');
    assert.equal(reply.decisions[1].sameAs,'P1');
    assert.equal(normalizeCandidateReview({decisions:[{...good,basis:'承接旧事，回忆见过此人',sameAs:'无'}]},[{id:1}]).decisions[0].basis,'承接旧事');
});
test('向证人询问已被转述的事件不会变成亲历，提问中夹入的新细节仍被拒绝',async()=>{
    const known={floor:0,kind:'发言',speaker:'芦青',target:'小禾',whole:true,
        quote:'车夫说昨晚有人经过。你想先看抄件，还是直接问车夫？猜那个人穿红衣服吗？'};
    const scene={player:'小禾',character:'芦青',latestExchange:[known]};
    const card={title:'直接问车夫',body:'没去碰那张抄件，抬眼看向门外。“车夫人在哪儿？我直接问他，昨晚经过的是个什么样的人。”'};
    const action={floor:0,kind:'行动',author:'芦青',subject:'芦青',statement:'芦青把一张抄件放在灯下。'};
    const more={...scene,latestExchange:[action,known]};
    const ungrounded={title:'打听红衣人',body:'“我直接问他，昨晚穿红衣服经过的是谁？”'};
    const sim=simulation([[card,ungrounded]]);
    const r=await candidates(sim.ask,more,settings('auto'),()=>{});
    assert.deepEqual(titles(r.keep),[card.title]);
    const inspect=sim.packets[0].data.actionPlans.find(p=>p.id==='inspect');
    assert.ok(inspect.act.includes('抄件') && !inspect.act.includes('楼'));
});
test('真实短场景：审卡自由说明由独立核对原句恢复，物件索引中明确的实际交付人可作为行动归属',()=>{
    const material={player:'小禾',character:'芦青',latestExchange:[
        {floor:0,author:'芦青',kind:'行动',subject:'铜钥匙',fact:'芦青把铜钥匙交到小禾手里'},
        {floor:0,author:'芦青',kind:'发言',speaker:'芦青',utterance:'明早在值班台还我。'}]};
    const body='把铜钥匙收进掌心，掂了掂，抬头应道：“行，明早值班台见。”';
    const d={id:1,verdict:'保留',quote:body,basis:'承接芦青交钥匙并约定明早归还，直接应下',
        anchors:[{floor:0,owner:'芦青',kind:'行动',text:material.latestExchange[0].fact},
            {floor:0,owner:'芦青',kind:'发言',text:'明早在值班台还我。'}],
        action:'收下钥匙并答应归还',effect:'小禾承担约定',sameAs:''};
    const one=(v,m=material)=>normalizeCandidateReview({decisions:[v]},[{id:1,body}],[],m).decisions[0];
    assert.equal(one(d).basis,'承接旧事');
    assert.equal(one({...d,anchors:[]}).verdict,'核证不足');
    assert.equal(one({...d,anchors:[{...d.anchors[0],owner:'阿苇'}]}).verdict,'核证不足');
    assert.equal(one({...d,quote:'纸伞'}).verdict,'核证不足');
    assert.equal(one(d,{...material,latestExchange:[{...material.latestExchange[0],fact:'芦青想把铜钥匙交到小禾手里'},material.latestExchange[1]]}).verdict,'核证不足');
});
test('verified-clear-1 原卡：同一明早时刻的不同问法不能占用两张，跨自动补写带入已问变量',async()=>{
    const scene={player:'小禾',character:'芦青',latestExchange:[
        {floor:0,author:'芦青',kind:'行动',knowledge:'直接见闻',subject:'铜钥匙',statement:'芦青把铜钥匙交到小禾手里'},
        {floor:0,author:'芦青',kind:'发言',speaker:'芦青',target:'小禾',whole:true,quote:'明早在值班台还我。'}]};
    const time={plan:'clarify',title:'问清值班时间',body:'捏着钥匙没急着收，先问一句：“明早几点前值班台有人？我怕起晚了赶不上。”'};
    const echo={plan:'propose',title:'先问清还钥匙的时辰',body:'把铜钥匙在掌心掂了掂，抬头问：“明早几点？我别睡过头，误了你的班。”'};
    const answer={plan:'answer',title:'应下',body:'“行，明早值班台见。”'};
    const choice={plan:'offer',title:'提出核对',body:'“交回来时我们当面核对一下，成吗？”'};
    const sim=simulation([[time,answer],[echo],[choice]]);
    const r=await candidates(sim.ask,scene,settings('3'),()=>{});
    assert.deepEqual(titles(r.keep),titles([time,answer,choice]));
    assert.deepEqual(sim.packets[0].data.actionPlans.map(p=>p.id),['answer','clarify','propose']);
    assert.equal(sim.packets[2].data.previousOptions[0].alreadyAsked,'明早的具体时刻');
    assert.match(sim.packets[4].data.repair.rejected.join(' '),/明早/);

    for (const different of [
        {title:'另有责任',body:'“我负责替你守晚班。明早几点？”'},
        {title:'押付费用',body:'先垫付约好的费用，抬头问：“明早几点？”'},
        {title:'另议迟到',body:'“明早几点？要是车晚点，我就另派人送去。”'},
    ]) {
        assert.deepEqual(titles((await candidates(simulation([[time,different]]).ask,scene,settings('2'),()=>{})).keep),
            titles([time,different]));
    }
});
test('两个机构同在明早开门时不据日期一项合并不同对象的时间；无明确对象的同词问句留给审卡',async()=>{
    const scene={player:'小禾',character:'芦青',latestExchange:[{floor:1,kind:'发言',speaker:'芦青',whole:true,
        quote:'明早出发。明早还书。'}]};
    for(const pair of [
        ['“明早几点还书？”','“明早几点出发？”'],
        ['翻开值班记录。“明早几点？”','理好出发的行李。“明早几点？”'],
    ]) {
        const cards=pair.map((body,i)=>({title:'不同选择'+i,body}));
        const r=await candidates(simulation([cards]).ask,scene,settings('2'),()=>{});
        assert.deepEqual(titles(r.keep),titles(cards));
    }
});
