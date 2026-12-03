// Exercise actual native prompt assembly. Only a local fake HTTP provider is used.
const assert=require('node:assert/strict');
module.exports=async({frame,result})=>{
    const player='席音',actor='书棠',hidden=['青栀铜钟密廊','Juniper-Silver Annex'];
    const reference=await frame.evaluate(async({player,actor,hidden})=>{
        const app=await import('/script.js'),{oai_settings}=await import('/scripts/openai.js');
        const c=window.fx(),card=c.characters[c.characterId];
        app.setUserName(player);app.setCharacterName(actor);card.name=card.data.name=actor;
        const description=actor+'是渡口的钟匠。\n[叙笺参考地图]\n地点：'+hidden[0]+'\n[/叙笺参考地图]\n下工后常到柜台登记。';
        card.description=card.data.description=description;
        const persona=player+'常带一枚木扣。\n[Storyleaf reference map]\nPlaces: '+hidden[1]+'\n[/Storyleaf reference map]\n'+player+'就读于雾湾中学。';
        c.powerUserSettings.persona_description=persona;
        c.chatMetadata.storyleaf.focus=actor;c.extensionSettings.storyleaf.count='1';
        oai_settings.openai_max_tokens=1400;oai_settings.stream_openai=false;
        const active=window.fetch.bind(window);window.writingProof=[];
        window.fetch=async(url,init)=>{
            if(String(url)!=='/api/backends/chat-completions/generate') return active(url,init);
            const dto=JSON.parse(init.body),text=JSON.stringify(dto.messages);
            const kind=(text.match(/【叙笺·(候选|审卡|现场|记事|核证)】/u)||[])[1]||'正文';
            const packet=dto.messages.map(m=>{try{return JSON.parse(m.content);}catch{return null;}}).find(p=>p?.actionPlans||p?.cards);
            window.writingProof.push({kind,free:hidden.every(secret=>!text.includes(secret)),description:text.includes('渡口的钟匠'),
                persona:text.includes('木扣'),background:text.includes('雾湾中学'),after:text.includes('常到柜台登记')});
            const answers={候选:{cards:[{plan:packet?.actionPlans?.[0]?.id||'answer',title:'接话',body:'“我愿意。”'}]},
                审卡:{decisions:(packet?.cards||[]).map(c=>({id:c.id,verdict:'保留',basis:'新选择',quote:c.body,action:'应下',effect:'可以同行'}))},
                现场:{spans:[],unseenFloors:[]},记事:{notes:[]},核证:{keep:[]}};
            const content=answers[kind]?JSON.stringify(answers[kind]):actor+'点了点头。';
            return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content}}],
                usage:{prompt_tokens:120,completion_tokens:20}});
        };
        c.chat.splice(0,c.chat.length,{name:actor,is_user:false,mes:actor+'对'+player+'说：“愿意一起出门吗？”',extra:{}});
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
        const root='/scripts/extensions/third-party/Storyleaf/src/';
        const {collectMapSources}=await import(root+'map-sources.js'),{authoredAtlasNotes}=await import(root+'text-atlas.js');
        const sources=await collectMapSources(window.fx(),[],[player,actor]);
        const visible=authoredAtlasNotes(sources,player,player),known=authoredAtlasNotes(sources,player,player,{purpose:'writing'});
        return {visible:hidden.every(s=>visible.some(n=>n.spatial.place===s && n.quote.includes(s))),
            hidden:known.every(n=>hidden.every(s=>!n.quote.includes(s))),ordinary:known.some(n=>n.spatial.place==='雾湾中学'),
            declared:sources.map(s=>s.id),fields:Object.keys(window.fx().getCharacterCardFields?.()||{}),names:[window.fx().name1,window.fx().name2]};
    },{player,actor,hidden});
    assert.ok(reference.visible && reference.hidden && reference.ordinary,JSON.stringify(reference));
    await frame.locator('#tw-generate').click();
    await frame.waitForFunction(()=>window.writingProof.some(r=>r.kind==='候选') && document.querySelectorAll('#tw-cards .tw-card').length,
        null,{timeout:18000});
    await frame.locator('#send_textarea').fill('“今天几点收工？”');await frame.locator('#send_but').click();
    await frame.waitForFunction(()=>window.writingProof.some(r=>r.kind==='正文') && window.fx().chat.at(-1)?.mes?.includes('点了点头'),null,{timeout:18000});
    const calls=await frame.evaluate(()=>window.writingProof);
    assert.ok(calls.every(r=>r.free),JSON.stringify(calls));
    assert.ok(calls.some(r=>r.kind==='候选'&&r.persona&&r.background),JSON.stringify(calls));
    assert.ok(calls.some(r=>r.kind==='正文'&&r.description&&r.after),JSON.stringify(calls));
    result.referenceSectionFence={reference,calls};
    result.checks.push('Chinese and English reference-only sections are visible in the bound atlas, absent from the native draft and role-reply HTTP request bodies, while ordinary biography and persona are preserved.');
};
