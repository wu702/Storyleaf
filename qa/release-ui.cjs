// Disposable-host QA. All scenes are fictional; the in-page provider fixture
// returns scripted text through the normal host composition and review calls.
const assert=require('node:assert/strict'),path=require('node:path');

module.exports=async function({page,frame,result,outputDir}) {
    const $=s=>frame.locator(s),root=$('#tw-drawer');
    const mobile=await frame.evaluate(()=>window.__TAURITAVERN_HOST__?.platform==='android');
    const f=mobile?{
        player:'Rowan',character:'Mira',first:'The reading room is about to close.',
        sent:'I fold the map. “Which path takes us back to the archive?”',
        body:'Mira and Rowan arrive at the Archive. From the Clock Room to the Archive, the Lantern Passage is open in both directions.',
        notes:[{subject:'Mira',quote:'Mira and Rowan arrive at the Archive.',value:'At the Archive',slot:'Mira current location',spatial:{type:'position',place:'Archive'}},
            {subject:'Lantern Passage',quote:'From the Clock Room to the Archive, the Lantern Passage is open in both directions.',value:'Open between the Clock Room and the Archive',slot:'Lantern Passage access',spatial:{type:'route',from:'Clock Room',to:'Archive',via:'Lantern Passage',access:'open',way:'both'}}],
        cards:[{title:'Ask about the light',body:'“Will the lamps stay lit after closing time?”'},{title:'Wait by the door',body:'I step back to give Mira room. “I can wait here while you finish.”'}]
    }:{
        player:'知夏',character:'林舟',first:'钟楼落下最后一声钟响，阅览室快要关门。',
        sent:'我折起手中的地图。“从钟楼，走哪条路可以回到藏书阁？”',
        body:'林舟和知夏一同抵达藏书阁。从钟楼到藏书阁的灯廊已经开放，可以双向通行。',
        notes:[{subject:'林舟',quote:'林舟和知夏一同抵达藏书阁。',value:'现在位于藏书阁',slot:'林舟的当前位置',spatial:{type:'position',place:'藏书阁'}},
            {subject:'灯廊',quote:'从钟楼到藏书阁的灯廊已经开放，可以双向通行。',value:'连接钟楼与藏书阁，已经开放',slot:'灯廊通行状态',spatial:{type:'route',from:'钟楼',to:'藏书阁',via:'灯廊',access:'open',way:'both'}}],
        cards:[{title:'问问灯火',body:'“关门以后，灯廊还会亮着吗？”'},{title:'留在门边',body:'我侧身让开门口。“你先收好东西，我在这儿等你。”'}]
    };
    await page.setViewportSize(mobile?{width:390,height:844}:{width:1180,height:760});
    await frame.evaluate(async f=>{
        const app=await import('/script.js'),c=window.fx(),ch=c.characters[c.characterId];
        const settings=(await import('/scripts/openai.js')).oai_settings;
        Object.assign(settings,{openai_max_context:32768,openai_max_tokens:1600,stream_openai:false});
        app.setOnlineStatus('fictional');app.setUserName(f.player);app.setCharacterName(f.character);ch.name=ch.data.name=f.character;
        for(const k of ['description','personality','scenario','mes_example'])ch[k]=ch.data[k]='';
        Object.assign(c.extensionSettings.storyleaf,{count:'2',category:'context',uiLanguage:'auto'});
        c.chat.splice(0,c.chat.length,{name:f.character,is_user:false,mes:f.first,extra:{}});
        delete c.chatMetadata.storyleaf.focus;c.chatMetadata.storyleaf.playerPov='first';
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
        const old=window.fetch.bind(window);window.releaseStages=[];
        window.fetch=async(input,init)=>{
            if (String(input)!=='/api/backends/chat-completions/generate') return old(input,init);
            const {messages}=JSON.parse(init.body);
            const stage=messages.map(m=>m.content).join('\n').match(/【叙笺·(现场|记事|核证|候选|审卡)】/)?.[1]||'正文';
            const data=messages.map(m=>{try{return JSON.parse(m.content)}catch{return null}}).find(v=>v && (v.sources||v.notes||v.player||v.cards));
            window.releaseStages.push(stage);let payload;
            if(stage==='正文')payload=f.body;
            else if(stage==='现场')payload={spans:[]};
            else if(stage==='候选')payload={cards:f.cards};
            else if(stage==='审卡')payload={decisions:data.cards.map(c=>({id:c.id,verdict:'保留',basis:'新选择',quote:c.body,action:c.title,effect:c.body,sameAs:''}))};
            else if(stage==='核证')payload={keep:data.notes.map(n=>n.checkId)};
            else payload={notes:f.notes.flatMap(n=>{
                const source=data.sources.find(r=>r.text.includes(n.quote));
                return source?[{...n,source:source.id,kind:'地点',mode:'state',knowledge:'直接见闻',known:[f.player,f.character],dependsOn:[]}]:[];
            })};
            return Response.json({choices:[{message:{role:'assistant',content:typeof payload==='string'?payload:JSON.stringify(payload)},finish_reason:'stop'}],
                usage:{prompt_tokens:733,completion_tokens:96}});
        };
        window.toastr?.remove();document.querySelector('#tw-drawer').open=true;
    },f);
    const rootLang=()=>root.getAttribute('lang');
    const hostLang=await frame.evaluate(()=>document.documentElement.lang || navigator.language);
    assert.equal(await rootLang(),/^zh/i.test(hostLang)?'zh-CN':'en');
    await $('#send_textarea').fill(f.sent);await $('#send_but').click();
    await frame.waitForFunction(()=>Object.values(window.fx().chatMetadata.storyleaf.records).some(r=>r.notes?.length>=2),null,{timeout:18000}).catch(async error=>{
        const evidence=await frame.evaluate(()=>({calls:window.releaseStages,records:window.fx().chatMetadata.storyleaf.records,chat:window.fx().chat.map(m=>[m.name,m.mes]),
            status:document.querySelector('#tw-story-status').textContent,memory:document.querySelector('#tw-memory-status').textContent,toast:document.querySelector('#toast-container')?.innerText}));
        throw Error(error.message+' '+JSON.stringify(evidence));
    });
    await $('#tw-generate').click();
    await frame.waitForFunction(()=>document.querySelectorAll('.tw-card').length>=1 && document.querySelector('#tw-cancel').hidden);
    assert.deepEqual(await $('.tw-card > p').allTextContents(),f.cards.map(c=>c.body));
    await $('#send_textarea').fill(mobile?'My draft':'我的原稿');
    const setLang=async lang=>{
        await $('#tw-settings-entry').click();await $('#tw-language').selectOption(lang);await $('#tw-version').waitFor();
        assert.equal(await $('#tw-version').innerText(), (await frame.evaluate(async()=> (await (await fetch('/scripts/extensions/third-party/Storyleaf/manifest.json')).json()).display_name)));
        if(lang!=='auto') assert.equal(await rootLang(),lang==='zh'?'zh-CN':'en');
        await $('#tw-settings-back').click();
    };
    await setLang('en');
    assert.equal(await $('#tw-player-heading').innerText(),'Draft replies for '+f.player);
    const preference=await frame.evaluate(()=>{const p=window.fx().extensionSettings.storyleaf;return [p.uiLanguage,p.count,p.category];});
    assert.deepEqual(preference,['en','2','context']);
    assert.equal(await $('#send_textarea').inputValue(),mobile?'My draft':'我的原稿');
    assert.equal(await $('#tw-card-status').innerText(),'Drafts ready: 2');
    await $('#tw-settings-entry').click();await $('#tw-timing > summary').click();
    const labels=await $('#tw-batch-receipt').innerText();assert.match(labels,/First draft ready/);assert.match(labels,/Complete/);
    assert.doesNotMatch(await $('#tw-timing').innerText(),/[\u4e00-\u9fa5]/);
    await $('#tw-settings-back').click();await $('#tw-cue-entry').click();
    assert.equal(await $('#tw-cue-title').innerText(),'Reply cue');assert.equal(await $('#tw-cue-text').getAttribute('placeholder'),'For example, wait until after the handover to ask about her plans.');
    await $('#tw-cue-back').click();
    await $('.tw-card [data-action=full]').first().click();
    assert.equal(await $('#tw-full-body').innerText(),f.cards[0].body);assert.equal(await $('#tw-full [data-action=send]').innerText(),'Send this reply');
    await $('#tw-full-back').click();
    // Crop only actual Storyleaf and the host composer. All visible writing is fictional.
    if(mobile) {
        await $('#send_textarea').fill('');
        const a=await root.boundingBox(),b=await $('#send_form').boundingBox();
        await page.screenshot({path:path.join(outputDir,'storyleaf-1.2-en.png'),clip:{x:Math.ceil(a.x),y:Math.ceil(a.y),width:Math.floor(a.width),height:Math.floor(b.y+b.height-a.y)}});
    }
    await $('#tw-memory-entry').click();
    assert.deepEqual(await $('#tw-sections button').allTextContents(),['Scene','People','Map','Plans & dates']);
    for(const section of ['人物','约定与日程','地点与路线']){
        await $('#tw-sections [data-group="'+section+'"]').click();
        if(section==='人物') assert.equal(await $('#tw-view').inputValue(),'人物档案');
    }
    const spatial=$('#tw-records details').filter({hasText:f.notes[1].subject}).first();
    await spatial.locator('summary').click();assert.match(await spatial.innerText(),/Message 2/);
    assert.equal(await spatial.locator('blockquote').innerText(),f.notes[1].quote);
    assert.equal(await $('#tw-view-title').innerText(),'Map');
    await $('#tw-maintain').click();assert.equal(await $('#tw-view').inputValue(),'维护');
    assert.equal(await $('#tw-view-title').innerText(),'Memory maintenance');
    await $('#tw-maintain').click();assert.equal(await $('#tw-view-title').innerText(),'Map');
    await $('#tw-back').click();await setLang('zh');await $('#tw-memory-entry').click();
    assert.equal(await $('#tw-view-title').innerText(),'地图');
    assert.equal(await $('#tw-records details').filter({hasText:f.notes[1].subject}).count(),1);
    const cnRoute=$('#tw-records details').filter({hasText:f.notes[1].subject}).first();
    if(!await cnRoute.evaluate(d=>d.open))await cnRoute.locator('summary').click();
    if(!mobile) {
        await page.setViewportSize({width:1000,height:530});
        await frame.evaluate(()=>{
            const theme={'--SmartThemeBodyColor':'#252c30','--SmartThemeBlurTintColor':'#f5f2eb','--SmartThemeChatTintColor':'#f4f0e4','--SmartThemeBorderColor':'#bcbaaf'};
            for (const [name,v] of Object.entries(theme)) document.documentElement.style.setProperty(name,v);
        });
        await frame.waitForFunction(()=>document.querySelector('#tw-memory').dataset.tone==='light');
        await $('#toast-container .toast:visible').first().waitFor({state:'hidden',timeout:12000});
        await $('#tw-memory').screenshot({path:path.join(outputDir,'storyleaf-1.2-zh.png')});
    }
    await cnRoute.getByRole('button',{name:'第 2 楼',exact:true}).click();await $('#tw-memory').waitFor({state:'hidden'});
    assert.ok((await $('#chat .mes[mesid="2"] .mes_text').innerText()).includes(f.notes[1].quote));
    await setLang('auto');
    for(const [lang,expected] of [['zh-Hans','zh-CN'],['en-US','en']]){
        await frame.evaluate(lang=>document.documentElement.lang=lang,lang);
        await frame.waitForFunction(expected=>document.querySelector('#tw-drawer').lang===expected,expected);
    }
    await setLang('en');
    await frame.evaluate(()=>document.documentElement.lang='zh-CN');
    assert.equal(await rootLang(),'en');assert.deepEqual(await $('.tw-card > p').allTextContents(),f.cards.map(c=>c.body));
    await $('#tw-memory-entry').click();await $('#tw-sections [data-group="约定与日程"]').click();
    assert.equal(await $('#tw-records').innerText(),'No verified records in this section for this viewpoint.');
    await $('#tw-back').click();
    const widths=mobile?[320,390]:[520,1320];result.layout=[];
    for(const width of widths){
        await page.setViewportSize({width,height:820});
        const layout=await root.evaluate(n=>({width:n.clientWidth,scrollWidth:n.scrollWidth,columns:getComputedStyle(n.querySelector('#tw-cards')).gridTemplateColumns.split(' ').length}));
        assert.ok(layout.scrollWidth<=layout.width+1);assert.equal(layout.columns,layout.width>=620?2:1);
        await $('#tw-memory-entry').click();
        const overflow=await $('#tw-memory').evaluate(n=>n.scrollWidth-n.clientWidth);
        assert.ok(overflow<=1);await $('#tw-back').click();result.layout.push({...layout,memoryOverflow:overflow});
    }
    result.stages=await frame.evaluate(()=>window.releaseStages);
    result.checks.push('Auto follows actual host locale and subsequent lang changes. Explicit zh/en switches immediately and survives host language changes.',
        'Language switches preserve original textarea, selected cue controls and fictional candidate body. Live labels, recent-run timing, dialog controls and accessible placeholders translated.',
        'Four memory sections, secondary maintenance, route quote and source navigation checked in both languages. English layouts checked at two widths.');
};
