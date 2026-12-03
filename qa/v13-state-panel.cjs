const assert=require('node:assert/strict');
const path=require('node:path');

// The production controls and source adapter run in the released Android
// host frontend. Everything below is a fictional chat, atlas or model response.
module.exports=async function({page,frame,result,outputDir}) {
    const player='林澈',actor='檀青',world='晨光图鉴';
    const binding="const world = '晨光图鉴';\nconst enabled = () => currentCard()?.data?.extensions?.world === world;";
    const points=(list)=>list.map((name,i)=>({id:i+1,name,aliases:[]}));
    const houses=['前厅','中庭','书房','饭厅','楼梯','衣帽间','厨房','花园'];
    const town=['南门','钟楼','茶坊','邮局','河岸','老街','东桥','西桥','车站','码头','广场'];
    const data='export const layers = '+JSON.stringify({home:{name:'家宅',points:points(houses)},town:{name:'小镇',points:points(town)}})+';';
    result.atlasReads=[];
    await page.route('**/third-party/Horae-Scene-Map/index.js',r=>{result.atlasReads.push('binding');return r.fulfill({contentType:'text/plain',body:binding});});
    await page.route('**/third-party/Horae-Scene-Map/locations.mjs',r=>{result.atlasReads.push('layers');return r.fulfill({contentType:'text/plain',body:data});});
    await frame.evaluate(async({player,actor,world})=>{
        const app=await import('/script.js'),ext=await import('/scripts/extensions.js'),oai=await import('/scripts/openai.js');
        const c=window.fx(), ch=c.characters[c.characterId];
        if(!ext.extensionNames.includes('third-party/Horae-Scene-Map')) ext.extensionNames.push('third-party/Horae-Scene-Map');
        app.setUserName(player);app.setCharacterName(actor);ch.name=ch.data.name=actor;
        ch.data.extensions={...(ch.data.extensions||{}),world};
        for(const k of ['description','scenario','personality','mes_example'])ch[k]=ch.data[k]='';
        c.extensionSettings.storyleaf.uiLanguage='zh';c.extensionSettings.storyleaf.count='1';c.chatMetadata.storyleaf.focus=actor;
        oai.oai_settings.openai_max_tokens=1800;oai.oai_settings.stream_openai=false;
        const transport=window.fetch.bind(window);
        window.fetch=async(url,init)=>{
            if(String(url)!=='/api/backends/chat-completions/generate')return transport(url,init);
            const {messages}=JSON.parse(init.body),texts=messages.map(m=>String(m.content));
            const kind=texts.join(' ').match(/【叙笺·(候选|审卡|记事|核证|现场)】/u)?.[1]||'正文';
            const packet=texts.map(t=>{try{return JSON.parse(t);}catch{return null;}}).find(x=>x && (x.player||x.cards||x.sources));
            const bodies={候选:{cards:[{plan:packet?.actionPlans?.[0]?.id||'answer',title:'接受邀请',body:'“我愿意。”'}]},
                审卡:{decisions:(packet?.cards||[]).map(c=>({id:c.id,verdict:'保留',basis:'新选择',quote:c.body,action:'接受',effect:'同行'}))},
                现场:{spans:[],unseenFloors:[]},记事:{notes:[]},核证:{keep:[]}};
            parent.result.requests.push({kind,stage:'v1.3 fictional UI'});
            return new Response(JSON.stringify({choices:[{message:{role:'assistant',content:JSON.stringify(bodies[kind]||{})}}],
                usage:{prompt_tokens:120,completion_tokens:20}}),{headers:{'Content-Type':'application/json'}});
        };
        c.chat.splice(0,c.chat.length,
            {name:actor,is_user:false,mes:'林澈和檀青从前厅穿过长廊，到达中庭。',extra:{}},
            {name:player,is_user:true,mes:'地图：中庭 ↔ 茶坊（石径）',extra:{}},
            {name:actor,is_user:false,mes:'檀青对林澈说：“你愿意陪我走走吗？”',extra:{}});
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
        const colors=['#282a27','#f0ede6','#f5f2eb','#f0ede7','#f4f1ea','#40574f','#b9b9ae'];
        ['--SmartThemeBodyColor','--SmartThemeBlurTintColor','--SmartThemeChatTintColor','--SmartThemeUserMesBlurTintColor','--SmartThemeBotMesBlurTintColor','--SmartThemeQuoteColor','--SmartThemeBorderColor']
            .forEach((key,i)=>document.documentElement.style.setProperty(key,colors[i]));
        window.toastr?.clear();document.getElementById('tw-drawer').open=true;
    },{player,actor,world});
    const map=frame.locator('#tw-atlas'),panel=frame.locator('#tw-memory');
    const header=await frame.evaluate(()=>['tw-cue-entry','tw-map-entry','tw-memory-entry'].map(id=>{
        const node=document.getElementById(id),style=getComputedStyle(node);
        return [style.borderTopWidth,style.fontSize,style.fontWeight,style.backgroundColor,Math.round(node.getBoundingClientRect().height)];
    }));
    assert.deepEqual(header[0],header[1]);assert.deepEqual(header[1],header[2]);result.mapHeaderStyles=header;
    await frame.waitForFunction(()=>document.querySelector('#tw-drawer').dataset.tone==='light');
    await frame.locator('#tw-drawer > summary').screenshot({path:path.join(outputDir,'00-浅色聊天入口.png')});
    await frame.locator('#tw-map-entry').click();
    await panel.locator('#tw-viewer').selectOption(actor);
    await map.getByRole('group',{name:'地点连线图'}).waitFor();
    assert.equal(await map.locator('.tw-diagram-place').count(),2);
    assert.equal(await map.locator('.tw-diagram-edge').count(),1);
    assert.doesNotMatch(await map.innerText(),/茶坊|书房|晨光图鉴/);
    await panel.screenshot({path:path.join(outputDir,'01-人物所知与剧情路线.png')});
    await map.getByRole('button',{name:'玩家参考地图'}).click();
    const layer=map.getByLabel('图层',{exact:true});
    await layer.locator('option').filter({hasText:'小镇 · 11'}).waitFor({state:'attached',timeout:5500}).catch(async e=>{
        const info=await frame.evaluate(async()=>{const c=window.fx(),mod=await import('/scripts/extensions.js');
            const w=await import('/scripts/world-info.js'),docs=await import('/scripts/extensions/third-party/Storyleaf/src/map-sources.js');
            let error='',sources=[];try{const entries=await w.getSortedEntries();sources=await docs.collectMapSources(c,entries,[c.name1,c.name2],{readLocalFile:async f=>(await fetch('/scripts/extensions/third-party/Horae-Scene-Map/'+f)).text()});}catch(ex){error=String(ex);}
            return {world:c.characters[c.characterId].data.extensions.world,extensions:mod.extensionNames.filter(v=>String(v).includes('Horae')),error,
                sources:sources.map(s=>[s.type,s.title,s.points?.length]),map:document.querySelector('#tw-atlas').innerText.slice(0,600)};
        });throw Error(e.message+' '+JSON.stringify(info)+' transport '+result.atlasReads.join(','));
    });
    await layer.selectOption({label:'小镇 · 11'});
    assert.equal(await map.locator('.tw-diagram-place').count(),11);
    assert.equal(await map.locator('.tw-diagram-edge').count(),0);
    await map.getByRole('button',{name:'钟楼',exact:true}).first().click();
    const source=map.locator('.tw-map-document summary').filter({hasText:'Horae-Scene-Map'});
    await source.first().click();
    assert.match(await map.locator('.tw-map-document[open] blockquote').first().textContent(),/钟楼/);
    assert.ok(!(await panel.evaluate(p=>p.scrollWidth>p.clientWidth+2)));
    await panel.screenshot({path:path.join(outputDir,'02-玩家参考图层与设定原文.png')});
    await layer.selectOption({label:'家宅 · 8'});assert.equal(await map.locator('.tw-diagram-place').count(),8);
    await frame.locator('#tw-back').click();await frame.locator('#tw-generate').click();
    await frame.waitForFunction(()=>document.querySelectorAll('#tw-cards .tw-card').length>0 && document.querySelector('#tw-cancel').hidden,null,{timeout:18000});
    await frame.locator('#tw-settings-entry').click();
    const brief=frame.locator('#tw-run-brief'),detail=frame.locator('#tw-phase-detail');
    await brief.scrollIntoViewIfNeeded();assert.match(await brief.textContent(),/首张.+1 张.+次请求/);assert.equal(await detail.evaluate(d=>d.open),false);
    await frame.locator('#tw-settings').screenshot({path:path.join(outputDir,'03-手机运行摘要.png')});
    await frame.locator('#tw-timing > summary').click();await detail.locator('summary').click();
    assert.match(await detail.innerText(),/起草/);assert.match(await detail.innerText(),/输入/);
    await frame.locator('#tw-settings').screenshot({path:path.join(outputDir,'04-展开阶段明细.png')});
    await frame.locator('#tw-settings-back').click();
    await frame.evaluate(async({player,actor})=>{
        const c=window.fx(),path='/scripts/extensions/third-party/Storyleaf/src/';
        const {storyStore}=await import(path+'store.js'),{validateNotes}=await import(path+'memory.js');
        const s=storyStore(()=>c);s.snapshot();
        function noteRow(text,entries) {
            for (const m of [{name:player,is_user:true,mes:'接着说。',extra:{}},{name:actor,is_user:false,mes:text,extra:{}}]) {
                c.chat.push(m);s.reconcile(c.chat.length-1);
            }
            const row=s.rows().at(-1),notes=validateNotes({notes:entries.map(n=>({known:[player,actor],source:row.id,mode:'state',subject:actor,target:player,
                knowledge:'直接见闻',dependsOn:[],value:n.quote,...n}))},s.sources(row));
            if(notes.length!==entries.length || !s.commit(s.token(row),{status:'done',notes})) throw Error('Calendar seed was not accepted.');
        }
        noteRow('今天是2026年12月3日。明早在车站还灯，说定了。',[
            {kind:'时间',subject:'故事时间',target:'',slot:'当前日期',quote:'今天是2026年12月3日。'},
            {kind:'事项',topic:'车站还灯',phase:'答应',condition:'明早',quote:'明早在车站还灯，说定了。'}]);
        noteRow('把车站还灯改到后天，好吗？',[{kind:'事项',topic:'车站还灯',phase:'改期请求',condition:'后天',quote:'把车站还灯改到后天，好吗？'}]);
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());
    },{player,actor});
    await frame.locator('#tw-memory-entry').click();await frame.locator('#tw-sections button[data-group="约定与日程"]').click();
    const agenda=frame.locator('#tw-records');
    assert.match(await agenda.innerText(),/明早[\s\S]+2026-12-04[\s\S]+车站还灯/);
    assert.match(await agenda.innerText(),/待答提议「后天」/);
    await panel.screenshot({path:path.join(outputDir,'05-日程原约与待答改期.png')});
    result.checks.push('390px Android frontend: matching map toolbar controls, witness-only graph, separate player reference map, 8 and 11 named layer places, source excerpt, compact default timings and expandable diagnostics.');
};
