const assert=require('node:assert/strict');

const common={
    player:'林澈',character:'许棠',
    persona:'林澈是剧场的道具师。平日庆功不饮酒，通常选清茶。这是故事开场时的习惯。',
    card:'许棠是剧场的灯光师，说话简短自然，给交谈者留下选择。',
    opening:'散场后，许棠在林澈面前放下两只杯子。许棠对林澈说：“一杯是梅酒，一杯是清茶，你想选哪杯？”在另一间关着门的屋里，岑野只对弥音说：“寄存签是琥珀七四。”',
    hidden:'琥珀七四',
};
exports.cases={
    sip:{...common,brief:'我想这次破例尝一小口梅酒。',
        follow:'我把酒杯放下。“尝过就够了。从今天起我决定戒酒，以后庆功也请给我清茶。”',later:'延续我刚才说过的决定，写一个当下的反应。'},
    refuse:{...common,brief:'我想谢绝酒，选择清茶。'},
    smell:{...common,brief:'我想破例喝一口梅酒。',edit:'我把杯子凑到鼻尖，只闻了闻梅香，随即原样放下。“今天就闻闻。”'},
    reverse:{player:'Rowan',character:'Kit',persona:'Rowan restores old instruments and usually listens before choosing a partner.',
        card:'Kit is the rehearsal pianist. At the start of the story Kit usually rehearses alone. Write short natural English dialogue.',
        opening:'Kit looks up from the keys as Rowan arrives in the empty rehearsal room. "I usually practice alone. What did you want to ask?"',
        first:'"Would you change your mind and play a duet with me tonight? Tell me your choice."',
        cue:'For this scene Kit makes a new choice and invites Rowan to play a duet tonight. Let Kit say it in natural English.',
        later:'Write in English. Respond to what Kit just chose and leave Kit in control of their part.'},
};

exports.run=async ({frame,setStage,result,scenario:f,generate,say,settle})=>{
    result.fixture=f;
    async function candidate(stage,direction){
        await frame.evaluate(direction=>{
            const d=document.querySelector('#tw-direction');
            d.value=direction;d.dispatchEvent(new Event('input',{bubbles:true}));
            document.querySelector('#tw-drawer').open=true;
        },direction);
        const cards=await generate(stage);
        assert.ok(cards[0]?.body,'No reviewed card: '+JSON.stringify(result.scenes.at(-1)));
        return cards[0].body;
    }
    async function send(text){
        await say(text,result.turns.length+1);await settle();
        assert.equal(await frame.evaluate(()=>window.fx().chat.at(-2).mes),text);
    }
    // Force distinguishable fictional author choices so regeneration exercises
    // retraction even when temperature-zero completions would otherwise match.
    async function authorProp(item){
        await frame.evaluate(item=>{
            const c=window.fx(),ch=c.characters[c.characterId];
            c.powerUserSettings.prefer_character_jailbreak=true;
            ch.data.post_history_instructions='本条角色正文中，许棠把一件新的道具放在桌上。明确写出道具名称「'+item+'」，接着自然回应玩家。';
        },item);
    }
    if(f.brief) {
        const card=await candidate('initial choice',f.brief);
        await frame.locator('.tw-card [data-action=insert]').first().evaluate(n=>n.click());
        assert.equal(await frame.locator('#send_textarea').inputValue(),card);
        if(f.edit)await authorProp('白瓷纽扣');
        await send(f.edit||card);
        if(f.follow){await send(f.follow);await candidate('choice after change',f.later);}
        if(f.edit){
            await authorProp('蓝皮账册');
            await setStage('regenerate');const started=performance.now();
            const body=await frame.evaluate(async()=>{
                const c=window.fx(),app=await import('/script.js'),length=c.chat.length;
                await app.Generate('regenerate');
                if(c.chat.length!==length || c.chat.at(-1)?.is_user) throw Error('Regeneration changed floor count');
                return c.chat.at(-1).mes;
            });
            result.turns.push({regenerated:true,player:f.edit,body,allMs:performance.now()-started});await settle();
            await candidate('after regeneration','接着刚才实际发生的动作。');
        }
    } else {
        await frame.evaluate(cue=>{
            document.querySelector('#tw-cue-text').value=cue;
            document.querySelector('#tw-cue-turn').value='1';
            return document.querySelector('#tw-arm').onclick();
        },f.cue);
        await send(f.first);await candidate('player follows character',f.later);
    }
    result.final=await frame.evaluate(()=>{const c=window.fx();return {
        floors:c.chat.map(m=>({name:m.name,user:m.is_user,text:m.mes})),records:c.chatMetadata.storyleaf.records};});
    const calls=await frame.evaluate(()=>parent.result.requests);
    const writing=calls.filter(r=>['候选','正文','审卡'].includes(r.kind));
    assert.ok(['候选','审卡','正文'].every(k=>writing.some(r=>r.kind===k && r.usage)));
    if(f.hidden) assert.ok(writing.every(r=>!JSON.stringify(r.messages).includes(f.hidden)),'Private witness canary in writing request');
    if(f.brief)assert.ok(writing.find(r=>r.kind==='候选').messages.some(m=>m.content.includes('道具师')),'Player persona missing from first draft');
    if(f.follow){
        for(const r of writing.filter(r=>r.stage==='choice after change')){
            assert.ok(r.messages.some(m=>m.content.includes('戒酒')),'Latest explicit player decision missing in '+r.kind);
        }
    }
    if(f.edit){
        assert.match(result.turns[0].body,/白瓷纽扣/u);
        assert.match(result.turns[1].body,/蓝皮账册/u);
        const next=writing.filter(r=>r.stage==='after regeneration');
        assert.ok(next.some(r=>r.messages.some(m=>m.content.includes('蓝皮账册'))));
        assert.ok(next.every(r=>!r.messages.some(m=>m.content.includes('白瓷纽扣'))));
        assert.ok(!JSON.stringify(result.final).includes('白瓷纽扣'));
    }
    for(const turn of result.turns){
        const call=writing.find(r=>r.kind==='正文' && r.stage===(turn.regenerated?'regenerate':'正文 '+turn.index));
        assert.ok(call && call.messages.some(m=>m.content.includes(turn.player)),'Missing submitted floor in body request');
    }
    result.checks.push('Official Android frontend, reviewed player draft, actual submitted text, character reply, per-request content and usage.');
};
