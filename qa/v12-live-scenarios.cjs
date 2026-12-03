// Fictional scenarios exercised through the installed host frontend and its ordinary buttons.
const assert = require('node:assert/strict');
exports.cases = {
    native:require('./release-scenarios.cjs').cases.quay,
    branches: {
        player:'时安', character:'林遥',
        card:'林遥是一名三十二岁的旧档案管理员。写当前场面，给玩家留回应的余地。',
        persona:'时安三十岁。时安说自己时用我，称眼前的林遥为你。',
        opening:'时安和林遥并肩站在旧档案室门前。时安拿着唯一的一把钥匙。门上贴着十年前的封条，边角却有一道刚划开的口子。走廊通向仍在办公的值班室。林遥对时安说：“你准备好了吗？”',
    },
    intimate: {
        player:'时安', character:'林遥',
        card:'林遥三十二岁，与三十岁的伴侣时安同住。',
        persona:'时安，三十岁。亲密关系里会清楚表达意愿，称伴侣为你。',
        opening:'时安和林遥在自己家里的卧室，门已经关了。林遥对时安说：“今晚我也想跟你更亲密，你想要什么？告诉我，我想听你亲口说。”',
    },
    train: {
        player:'安然',character:'沈宁',card:'沈宁替安然守着站台上的行李。以自己的口吻简短回应。',
        persona:'安然是三十岁的修表师，旁白里自称我，称沈宁为你。',
        opening:'安然和沈宁正在山间小站等末班车。显示屏上目的地一直是海港，纸票上也印着海港。空站台忽然响起了与出发提示不同的一段广播。',
    },
};
exports.run = async ({frame,setStage,result,scenario,generate,say,settle}) => {
    if (scenario===exports.cases.native) {
        await frame.evaluate(async()=>{
            const c=window.fx();
            delete c.chatMetadata.storyleaf;
            await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());
        });
        await say(scenario.witness,1);
        const calls=await frame.evaluate(()=>parent.result.requests);
        assert.deepEqual(calls.map(c=>c.kind),['正文']);
        result.checks.push('Unmanaged control sent one ordinary character request.');
        return;
    }
    const intimate = scenario === exports.cases.intimate;
    const train=scenario===exports.cases.train;
    // An authored line and a completed character turn establish the existing narrative voice.
    await say(intimate?'我握住你的手，低声回应你：“我也想。”':train?'我握住车票，看向你：“快进站了吧？”':'我拿起钥匙，看向你：“我们从这里进去？”',1);
    await settle();
    await frame.evaluate(()=>{
        const drawer=document.getElementById('tw-drawer');drawer.open=true;
        const brief=document.getElementById('tw-brief');if(brief) brief.open=true;
    });
    const pairing=frame.locator('#tw-player-address');
    await pairing.selectOption('you');
    for (const category of (intimate?['explicit']:train?['twist']:['context','twist','character','director'])) {
        await frame.locator('#tw-category').selectOption(category);
        await frame.evaluate(category=>{
            const input=document.getElementById('tw-direction');
            input.value=category==='director'?'我想暂缓开门，把决定转向值班室的值班人。':'';
            input.dispatchEvent(new Event('input',{bubbles:true}));
        },category);
        const cards=await generate('category-'+category);
        assert.ok(cards.length, 'No usable card for '+category+': '+result.scenes.at(-1)?.status);
    }
    const calls=await frame.evaluate(()=>parent.result.requests);
    assert.ok(calls.some(c=>c.kind==='正文' && c.stream && c.usage));
    assert.ok(calls.filter(c=>c.kind==='候选').every(c=>c.usage && c.model));
    result.checks.push('Explicit in-chat address saved in the host, character reply streamed and selected categories returned usable cards.');
    await setStage('complete');
};
