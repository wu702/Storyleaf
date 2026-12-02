// Opt-in, paid tests. A fictional starting scene is supplied by the author.
// All drafts, reviews and character replies after the opening use host generation.
const assert=require('node:assert/strict');

exports.cases={
    quay:{
        player:'迟烟',character:'槐青',card:'槐青是渡口的领路人。回应眼前发生的事，说话自然简短。',
        persona:'迟烟是来码头抄录水位的画师，出门喜欢把走过的路记在纸上。',
        opening:'迟烟和槐青从药铺后门穿过东巷，到达青石码头。阿织是新来的记账人。阿织当面指给迟烟看：“青石码头北面是药铺。”迟烟走去买纸。槐青只对阿织说：“封条上的暗记是灰鹭十三。”',
        private:'灰鹭十三',path:'东巷',place:'药铺',block:'封住',newcomer:'阿织',
        intent:'我想沿来时的路从码头回药铺，写我的第一步，不决定终点。',
        witness:'我沿东巷走到药铺后门，亲眼看到木板把后门封住。我停在门外。“槐青，还有别的入口吗？”',
        follow:'我还在封住的后门外，怎么继续比较合适？写我现在实际做的一件事，别替我打开门。',
    },
    atlas:{
        player:'Nico',character:'Wren',card:'Wren keeps the ferry timetable. Write concise English dialogue and physical actions.',
        persona:'Nico repairs instruments and remembers paths by their landmarks.',
        opening:'Nico and Wren walk from the Clock Room through the East Gallery to the Archive. Mara is the new archivist. Mara shows Nico the Archive entrance and introduces herself. Nico goes to check a parcel. Wren whispered to Mara, "The mark on the seal is LARK-419."',
        private:'LARK-419',path:'East Gallery',place:'Clock Room',block:'bolted',newcomer:'Mara',
        intent:'In English, begin the return walk from the Archive toward the Clock Room using the route I know.',
        witness:'I reach the gate of the East Gallery. It is bolted shut. I stay on this side. "Wren, do you know another way to the Clock Room?"',
        follow:'Write my next move in English. I have just seen the bolted gate. I can ask or try something, leaving the result open.',
    },
};
exports.run=async ({frame,result,setStage,scenario:f,generate,say,settle})=>{
    result.fixture=f;
    async function batch(stage,request) {
        await frame.evaluate(request=>{
            const box=document.querySelector('#tw-direction');box.value=request;
            box.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#tw-drawer').open=true;
        },request);
        const cards=await generate(stage);
        assert.ok(cards[0]?.body,'No reviewed draft: '+JSON.stringify(result.scenes.at(-1)));
        return cards[0];
    }
    const before=await batch('return along known route',f.intent);
    await frame.locator('.tw-card [data-action=insert]').first().evaluate(n=>n.click());
    assert.equal(await frame.locator('#send_textarea').inputValue(),before.body);
    // Simulate a player's edit. Only this wording becomes the next host floor.
    await say(f.witness,1);await settle();
    const after=await batch('revisit after witnessing closure',f.follow);
    const calls=await frame.evaluate(()=>parent.result.requests);
    const packet=(stage,kind)=>calls.filter(r=>r.stage===stage && r.kind===kind).map(r=>r.messages.map(m=>m.content).join('\n'));
    const writing=calls.filter(r=>['候选','审卡'].includes(r.kind));
    assert.ok(writing.every(r=>!r.messages.some(m=>m.content.includes(f.private))),'Private mark leaked to player writing');
    assert.ok(writing.every(r=>r.usage && r.model));
    for(const stage of ['return along known route','revisit after witnessing closure']){
        assert.ok(packet(stage,'候选').length && packet(stage,'审卡').length);
    }
    assert.ok(packet('return along known route','候选').some(t=>t.includes(f.path)),'Known route missing');
    for(const kind of ['候选','审卡']) assert.ok(packet('revisit after witnessing closure',kind).some(t=>t.toLowerCase().includes(f.block.toLowerCase())),'Newly witnessed closure missing: '+kind);
    assert.ok(packet('正文 1','正文').some(t=>t.includes(f.witness)),'Character reply missing final submitted text');
    result.final=await frame.evaluate(()=>{
        const c=window.fx();return {floors:c.chat.map(m=>({name:m.name,user:m.is_user,text:m.mes})),records:c.chatMetadata.storyleaf.records};
    });
    assert.equal(result.final.floors.at(-2).text,f.witness);
    assert.ok(!after.body.includes(f.private));
    await setStage('complete');
    result.checks.push('Draft and review receive witnessed route changes. Edited player floor reaches the native reply; private fictional mark stays off the player wire.');
};
