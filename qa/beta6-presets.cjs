const assert=require('node:assert/strict');

module.exports=async function({frame,pull,waitLedger,setStage,result}) {
    const main='只扮演{{char}}；由角色独占甲号徽章。';
    const phi='叙事短句中保留松纹甲。';
    const card='对白使用弯引号，标记雁羽。\n只扮演{{char}}，附角色状态栏墨石。';
    const custom='换人说话时另起一段，标记杏叶。';
    const aux='角色专用状态栏记录石印。';
    const off='甲已关标记';
    const utility='甲开场格式标记';
    const stopSecret='虚构私语·铜蓝九号';
    await frame.evaluate(async ({main,phi,card,custom,aux,off,utility,stopSecret})=>{
        const app=await import('/script.js'),{oai_settings:s,promptManager:pm}=await import('/scripts/openai.js');
        const c=window.fx(),ch=c.characters[c.characterId];
        app.setUserName('小禾');app.setCharacterName('芦青');ch.name=ch.data.name='芦青';
        c.powerUserSettings.prefer_character_jailbreak=true;ch.data.post_history_instructions=card;
        c.extensionSettings.storyleaf.count='1';s.openai_max_tokens=1400;s.stream_openai=false;
        s.preset_settings_openai='本地甲';s.new_chat_prompt=utility;
        c.powerUserSettings.custom_stopping_strings=JSON.stringify(['}',stopSecret+'{{lastMessage}}']);
        c.powerUserSettings.custom_stopping_strings_macro=true;
        s.custom_include_body=JSON.stringify({stop_sequences:[stopSecret],generationConfig:{stopSequences:['}',stopSecret],temperature:.66}});
        s.custom_exclude_body='["stop_strings"]';
        const order=pm.getPromptOrderForCharacter(pm.activeCharacter);
        for (const [id,text] of [['main',main],['jailbreak',phi],['nsfw',aux]]) {
            Object.assign(pm.getPromptById(id),{content:text,forbid_overrides:false});
            const row=order.find(r=>r.identifier===id);
            if(row) row.enabled=true;else order.push({identifier:id,enabled:true});
        }
        for(const [id,text,enabled] of [['proof-voice',custom,true],['proof-off',off,false],['proof-trigger','长句末尾使用月桂。',true]]) {
            s.prompts.push({identifier:id,content:text,name:id,role:'system',system_prompt:false,...(id==='proof-trigger'?{injection_trigger:['quiet']}:{})});
            order.push({identifier:id,enabled});
        }
        c.chat.splice(0,c.chat.length,{name:'芦青',is_user:false,mes:'渡口的门敞着。',extra:{}});
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());
        await app.printMessages();
        const mod=await import('/scripts/extensions/third-party/Storyleaf/src/native-batch.js');
        window.scopeReceipt=[];
        window.probeBatch=(snapshot)=>mod.startCandidateBatch(c,(phase,data,messages,labels)=>{
            window.scopeReceipt.push({phase,labels,count:messages.length});return ()=>{};
        },snapshot);
        const wi=await import('/scripts/world-info.js');
        const {tavernHost}=await import('/scripts/extensions/third-party/Storyleaf/src/host.js');
        const {rankCandidateLore}=await import('/scripts/extensions/third-party/Storyleaf/src/lore.js');
        const books=tavernHost(),name='预设回放世界书',book={entries:{}};
        for(const [content,position,comment] of [['渡船用银色短桨。',0,''],['雾塔常年悬金铃。',4,''],
            ['缺席者暗记象牙牌。',0,'[叙笺知情:芦青]']]) {
            const e=wi.createWorldInfoEntry(name,book);
            Object.assign(e,{constant:true,key:[],content,position,comment,role:0,depth:1,useProbability:false});
        }
        wi.worldInfoCache.set(name,book);wi.selected_world_info.push(name);
        window.probeAsk=async (batch,review=false)=>{
            const live=window.fx();
            const task={player:live.name1,character:live.name2,viewer:live.name1,query:'门敞开'};
            const world=rankCandidateLore(await books.candidateLore(task),task.query);
            const data={player:live.name1,actor:live.name1,character:live.name2,current:[],latestExchange:[],exchangeTurns:[],
                authorReference:{owner:live.name2,character:'辨认年轮的持证木匠。',world},persona:'经常随身携带青瓷尺。',
                ...(review?{cards:[{id:1,title:'问路',body:'“渡船往哪里去？”'}]}:{})};
            await batch.ask(review?'【叙笺·审卡】核对草稿':'【叙笺·候选】拟一张草稿',data,700,()=>{});
        };
    },{main,phi,custom,card,aux,off,utility,stopSecret});
    await setStage('继承/正文');
    await frame.locator('#send_textarea').fill('“门敞着吗？”');
    await frame.evaluate(async()=>{await (await import('/script.js')).Generate('normal');});
    if (!(await pull()).some(r=>r.kind==='正文')) {
        const detail=await frame.evaluate(()=>({notice:document.querySelector('#toast-container')?.innerText,
            version:window.fx().chatMetadata.storyleaf?.version,chat:window.fx().chat.map(m=>({by:m.name,player:!!m.is_user})),
            last:document.querySelector('#tw-story-status')?.textContent,connection:window.fx().mainApi}));
        throw Error('无宿主正文请求 '+JSON.stringify(detail));
    }
    await waitLedger();
    const sent=async (stage,kind)=>{
        const r=(await pull()).findLast(r=>r.stage===stage && r.kind===kind);
        assert.ok(r,'missing '+stage+kind);
        return (r.payload?.messages||r.messages).map(m=>m.content).join('\n');
    };
    const story=await sent('继承/正文','正文');
    for(const x of ['甲号徽章',aux,custom,'标记雁羽','状态栏墨石'])assert.ok(story.includes(x),'正文缺 '+x);
    for(const x of [phi,off,'月桂'])assert.ok(!story.includes(x),'正文错误采纳 '+x);
    await setStage('继承/临时代写');
    await frame.locator('#send_textarea').fill('请代写小禾的回答。');
    await frame.evaluate(async()=>{await (await import('/script.js')).Generate('normal');});
    await waitLedger();
    const delegated=await sent('继承/临时代写','正文');
    for (const x of [custom,'标记雁羽','本轮代写小禾']) assert.ok(delegated.includes(x),'代写缺 '+x);
    for (const x of [phi,'甲号徽章','状态栏墨石',aux,off,'月桂']) assert.ok(!delegated.includes(x),'代写错误采纳 '+x);
    await setStage('继承/自动');
    await frame.evaluate(async()=>{
        const b=probeBatch();window.frozenBatch=b;
        const {oai_settings:s,promptManager:pm}=await import('/scripts/openai.js');
        s.preset_settings_openai='本地乙';
        pm.getPromptById('proof-voice').content='Narration uses short sentences marked garnet.';
        await probeAsk(b);await probeAsk(b,true);b.dispose();
    });
    const picked=await sent('继承/自动','候选'),checked=await sent('继承/自动','审卡');
    for(const x of [custom,'标记雁羽','辨认年轮的持证木匠。','渡船用银色短桨。','雾塔常年悬金铃。','经常随身携带青瓷尺。']) {
        assert.equal(picked.split(x).length-1,1,'自动适用或材料去重 '+x);
    }
    for(const x of [phi,'甲号徽章','状态栏墨石',aux,off,utility,'月桂','garnet','缺席者暗记象牙牌'])assert.ok(!picked.includes(x),'候选误继承 '+x);
    for(const x of [custom,'标记雁羽','状态栏墨石',phi,aux,off,utility])assert.ok(!checked.includes(x),'审卡被污染 '+x);
    await setStage('继承/换预设');
    await frame.evaluate(async()=>{const b=probeBatch();try{await probeAsk(b);}finally{b.dispose();}});
    const other=await sent('继承/换预设','候选');
    assert.ok(other.includes('garnet') && !other.includes(custom));
    await setStage('继承/补卡快照');
    await frame.evaluate(async()=>{
        const b=probeBatch(window.frozenBatch.presetSnapshot);try{await probeAsk(b);}finally{b.dispose();}
    });
    const refill=await sent('继承/补卡快照','候选');assert.ok(refill.includes(custom) && !refill.includes('garnet'));
    await setStage('继承/禁止覆写和关闭标记');
    await frame.evaluate(async()=>{
        const {promptManager:pm}=await import('/scripts/openai.js');
        const phi=pm.getPromptById('jailbreak'),row=pm.getPromptOrderForCharacter(pm.activeCharacter).find(r=>r.identifier==='worldInfoBefore');
        phi.forbid_overrides=true;row.enabled=false;
        const b=probeBatch();
        try {await probeAsk(b);await probeAsk(b,true);} finally {b.dispose();phi.forbid_overrides=false;row.enabled=true;}
    });
    for(const kind of ['候选','审卡']){
        const text=await sent('继承/禁止覆写和关闭标记',kind);
        assert.ok(!text.includes('渡船用银色短桨') && !text.includes('缺席者暗记象牙牌') && text.includes('雾塔常年悬金铃'),kind+' 漏掉深度或绕过关闭的世界书位置');
        if(kind==='候选') assert.ok(text.includes(phi) && !text.includes('标记雁羽'),'禁止覆写没有保护原 PHI');
    }
    await setStage('继承/无聊天位置');
    await frame.evaluate(async()=>{
        const {oai_settings:s,promptManager:pm}=await import('/scripts/openai.js');
        const order=pm.getPromptOrderForCharacter(pm.activeCharacter);
        order.find(r=>r.identifier==='chatHistory').enabled=false;s.openai_max_tokens=128;
        const b=probeBatch();try{await probeAsk(b);await probeAsk(b,true);}finally{b.dispose();}
        order.find(r=>r.identifier==='chatHistory').enabled=true;
    });
    for(const kind of ['候选','审卡']) {
        assert.ok((await sent('继承/无聊天位置',kind)).includes('"player":"小禾"'));
        const r=(await pull()).findLast(r=>r.stage==='继承/无聊天位置' && r.kind===kind);
        assert.equal(r.payload.max_tokens??r.payload.max_completion_tokens,128);
    }
    await setStage('继承/极小预算');
    const constrained=await frame.evaluate(async()=>{
        const {oai_settings:s}=await import('/scripts/openai.js');
        s.openai_max_context=512;s.openai_max_tokens=128;
        const b=probeBatch();
        try {
            await b.ask('【叙笺·候选】核对预算',{player:'小禾',character:'芦青',actor:'小禾',current:[],latestExchange:[],
                wanted:'超出预算的虚构现场。'.repeat(3800)},128,()=>{});
            return '';
        } catch(e) {return e.message;} finally {b.dispose();}
    });
    assert.ok(constrained && !(await pull()).some(r=>r.stage==='继承/极小预算' && r.kind==='候选'),'超预算仍然出站 '+constrained);
    await setStage('继承/现场停词');
    await frame.evaluate(async()=>{
        const {requestTaskJSON}=await import('/scripts/extensions/third-party/Storyleaf/src/task-model.js');
        await requestTaskJSON(window.fx(),'【叙笺·现场】读取可见现场',{sources:[]},128);
    });
    const transport=(await pull()).map(r=>{
        const wire=r.payload;assert.ok(wire && Array.isArray(wire.messages),r.kind+' 无载荷');
        const {messages,...metadata}=wire;
        const stop=metadata.stop||[];
        if (r.kind==='正文') {
            assert.ok(stop.includes('}') && stop.some(x=>x.includes(stopSecret) && x!==stopSecret && !x.includes('{{lastMessage}}')),
                '宿主正文宏或停词被改动');
        } else {
            assert.ok(!JSON.stringify(metadata).includes(stopSecret),r.kind+' 在消息以外泄露停词私语');
            for (const key of ['stop','stop_sequences','stopSequences','stop_strings']) assert.ok(!Object.hasOwn(metadata,key),r.kind+' 遗留 '+key);
            assert.ok(!(metadata.custom_include_body||'').includes('stopSequences'),r.kind+' 自定义内容仍有停词');
        }
        return {kind:r.kind,nativeStopPresent:stop.length>0,containsStopSentinel:JSON.stringify(metadata).includes(stopSecret)};
    });
    assert.ok(['正文','现场','记事','核证','候选','审卡'].every(kind=>transport.some(r=>r.kind===kind)));
    result.taskStopChecks=transport;
    result.presetSources=await frame.evaluate(()=>window.scopeReceipt);
    for (const r of result.presetSources) assert.equal(r.labels.length,r.count);
    assert.ok(result.presetSources.some(r=>r.labels.includes('酒馆预设 · proof-voice')),'缺来源标签');
    result.checks.push('宿主正文使用原预设与卡级 PHI；玩家候选及明确代写采用通用排版，角色专用指令和状态栏被排除。覆盖关闭、触发、换预设、补写快照、常驻与深度世界书、材料去重、审卡与后台任务隔离、无历史槽、128 输出预算与极小上下文。');
};
