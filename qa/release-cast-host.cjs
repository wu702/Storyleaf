const assert=require('node:assert/strict');
const path=require('node:path');

module.exports=async function({page,frame,result,pull,setStage,outputDir,mode,mobile}) {
    const $=s=>frame.locator(s);
    const met='小禾和芦青看见阿织走进月汀桥。';
    const route='从月汀桥沿木梯向东通往竹塔，木梯开放。';
    const pos='小禾现在位于月汀桥。';
    const left='小禾和芦青看见阿织离开月汀桥。';
    const visit='小禾昨晚曾到过灯花亭。';
    const report='芦青收到信件，传闻石桐在墨杉井。';
    const note=(kind,subject,quote,more={})=>({kind,subject,mode:'event',known:['小禾','芦青'],knowledge:'直接见闻',
        value:quote,quote,impact:'知情',...more});
    const fixture={
        '正式人物/出场':{body:[met,pos,route].join(''),notes:[
            note('地点','小禾',pos,{mode:'state',slot:'当前位置',spatial:{type:'position',place:'月汀桥'}}),
            note('地点','木梯',route,{mode:'state',slot:'木梯通行',spatial:{type:'route',from:'月汀桥',to:'竹塔',via:'木梯',direction:'向东',access:'open',way:'forward'}})]},
        '正式人物/离场':{body:[left,visit,report].join(''),notes:[
            note('地点','小禾',visit,{known:['小禾'],spatial:{type:'visit',place:'灯花亭'}}),
            note('在场','石桐',report,{known:['芦青'],knowledge:'说者声称',cast:[{name:'石桐',role:'mentioned'}],spatial:{type:'place',place:'墨杉井'}})]},
        '正式人物/候选':{},'正式人物/正文取材':{body:'芦青翻开登记册。',notes:[]},
    };
    result.castFixture=fixture;
    if(mobile)await page.evaluate(f=>window.result.castFixture=f,fixture);
    result.upgrade=await frame.evaluate(async()=>{
        const app=await import('/script.js'),c=window.fx(),card=c.characters[c.characterId];
        app.setCharacterName('芦青');app.setUserName('小禾');card.name=card.data.name='芦青';
        const legacyVersion=(await (await fetch('/__storyleaf-legacy/manifest.json')).json()).version;
        if(legacyVersion!=='1.0.0')throw Error('Expected public 1.0.0');
        const {storyStore}=await import('/__storyleaf-legacy/src/store.js'),{validateNotes}=await import('/__storyleaf-legacy/src/memory.js');
        const old={name1:'小禾',name2:'芦青',chatMetadata:{},chat:[{name:'芦青',mes:'旧栈开门了。'},
            {name:'小禾',mes:'登记在哪儿？',is_user:true},{name:'芦青',mes:'小禾和芦青在旧栈核对了登记牌。'}],
            getCurrentChatId:()=>c.getCurrentChatId()};
        const store=storyStore(()=>old);store.begin();
        const r=store.rows().at(-1);
        const notes=validateNotes({notes:[{source:r.id,kind:'地点',mode:'state',subject:'旧栈',slot:'登记地点',
            knowledge:'直接见闻',value:'旧栈有登记牌',quote:r.text,known:['小禾','芦青'],dependsOn:[]}]},store.sources(r));
        if(!store.commit(store.token(r),{notes,status:'done'}))throw Error('Old commit failed');
        old.chatMetadata.storyleaf.playerPov='third';old.chatMetadata.storyleaf.focus='小禾';
        const saved=JSON.parse(JSON.stringify(old));
        c.chat.splice(0,c.chat.length,...saved.chat);
        c.chatMetadata.storyleaf=saved.chatMetadata.storyleaf;
        const retained=JSON.stringify(c.chatMetadata.storyleaf.records[r.id]);
        Object.assign(c.extensionSettings.storyleaf,{uiLanguage:'zh',count:'1'});
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();app.setOnlineStatus('fictional');document.querySelector('#tw-drawer').open=false;
        const now=c.chatMetadata.storyleaf;
        return {legacyVersion,sessionId:saved.chatMetadata.storyleaf.id,loadedSession:now.id,oldNoteId:notes[0].id,
            sameFloors:JSON.stringify(c.chat.map(m=>[m.is_user,m.name,m.mes]))===JSON.stringify(old.chat.map(m=>[m.is_user,m.name,m.mes])),
            sameRecord:retained===JSON.stringify(now.records[r.id]),oldFloor:2,pov:now.playerPov,focus:now.focus};
    });
    assert.ok(result.upgrade.sameFloors && result.upgrade.sameRecord);
    assert.equal(result.upgrade.sessionId,result.upgrade.loadedSession);assert.equal(result.upgrade.pov,'third');
    const send=async(stage,line,expectedFloor)=>{
        await setStage('正式人物/'+stage);
        await $('#send_textarea').fill(line);await $('#send_but').click();
        await frame.waitForFunction(f=>{
            const c=window.fx(),r=c.chat[f];return !!r && !r.is_user &&
                c.chatMetadata.storyleaf.records[r.extra?.storyleaf?.id]?.status==='done';
        },expectedFloor,{timeout:30000}).catch(async e=>{throw Error(e.message+' '+JSON.stringify(await frame.evaluate(()=>{
            const c=window.fx();return {tail:c.chat.at(-1)?.mes,toast:document.querySelector('#toast-container')?.innerText,
                records:Object.values(c.chatMetadata.storyleaf.records).map(r=>[r.status,r.error])};
        })));});
    };
    await send('出场','我往月汀桥走，看看谁在现场。',4);
    await send('离场','我在木梯等候。',6);
    const view=async(name)=>{
        const sel=$('#tw-view');
        const group=name==='地图'?'地点与路线':'人物';
        await $('#tw-sections [data-group="'+group+'"]').click();if(await sel.inputValue()!==name) await sel.selectOption(name);
    };
    if(!(await $('#tw-drawer').evaluate(n=>n.open)))await $('.tw-toggle').click();
    await $('#tw-memory-entry').click();await view('地图');
    await $('#tw-viewer').selectOption('小禾');
    const rec=$('#tw-records');const mapPlayer=await rec.innerText();
    assert.ok(mapPlayer.includes('月汀桥') && mapPlayer.includes('木梯') && mapPlayer.includes('竹塔') && mapPlayer.includes('灯花亭') && mapPlayer.includes('旧栈'),mapPlayer);
    assert.ok(!mapPlayer.includes('墨杉井'));
    await page.screenshot({path:path.join(outputDir,mode+'-地图与旧版记录.png')});
    await $('#tw-viewer').selectOption('芦青');const mapActor=await rec.innerText();
    assert.ok(mapActor.includes('墨杉井') && !mapActor.includes('灯花亭'),mapActor);
    await view('人物档案');await $('#tw-viewer').selectOption('芦青');
    await $('#tw-subject').selectOption('石桐');const heard=await rec.innerText();
    assert.ok(heard.includes('听说过') && heard.includes('墨杉井'),heard);
    await $('#tw-viewer').selectOption('小禾');
    const playerNames=await $('#tw-subject option').allTextContents();
    assert.ok(playerNames.includes('阿织') && !playerNames.includes('石桐'),playerNames);
    await $('#tw-subject').selectOption('阿织');
    const npc=await rec.innerText();assert.ok(npc.includes('已离开') && npc.includes('月汀桥'),npc);
    const item=rec.locator('details').filter({hasText:'月汀桥'}).first();
    if (!(await item.evaluate(n=>n.open)))await item.locator('summary').click();
    await page.screenshot({path:path.join(outputDir,mode+'-新人物和来源.png')});
    await item.getByRole('button',{name:'第 6 楼',exact:true}).click();
    await $('#tw-memory').waitFor({state:'hidden'});
    assert.ok((await $('#chat .mes[mesid="6"] .mes_text').innerText()).includes(left));
    result.castUI={mapPlayer,mapActor,heard,playerNames,npc};
    await setStage('正式人物/候选');
    if (!(await $('#tw-drawer').evaluate(n=>n.open))) await $('.tw-toggle').click();
    if(!(await $('#tw-brief').evaluate(n=>n.open))) await $('#tw-brief-label').click();
    await $('#tw-category').selectOption('director');await $('#tw-direction').fill('问阿织上次出现在哪里，并核对月汀桥的木梯能不能去竹塔。');
    await $('#tw-generate').click();
    await frame.waitForFunction(()=>document.querySelector('#tw-cancel').hidden,null,{timeout:35000});
    const card=(await pull()).find(r=>r.stage==='正式人物/候选' && r.kind==='候选');
    assert.ok(card,'no native card; '+await $('#tw-card-status').innerText());
    result.visibleDrafts=await frame.locator('.tw-card > p').allTextContents();
    assert.ok(result.visibleDrafts.length,'No accepted draft: '+await $('#tw-card-status').innerText());
    const wire=JSON.stringify(card.payload.messages);
    assert.ok(wire.includes('阿织') && wire.includes('已离开') && wire.includes('木梯') && !wire.includes('墨杉井') && !wire.includes('石桐'),wire.slice(-2500));
    await send('正文取材','阿织上次出现在哪里，月汀桥的木梯可以去竹塔吗？',8);
    const character=(await pull()).find(r=>r.stage==='正式人物/正文取材' && r.kind==='正文');
    assert.ok(character);const outgoing=JSON.stringify(character.payload.messages);
    assert.ok(outgoing.includes('已离开') && outgoing.includes('木梯') && outgoing.includes('阿织'),outgoing.slice(-1800));
    result.checks.push('Official 1.0.0 persisted record reloaded with the same note, session, viewpoint and floors; native send/extract/verify; NPC discovery, departure, remote rumor, map history, direction, viewer isolation and cited floor; native player and character writing.');
    result.requests=(await pull()).map(r=>({stage:r.stage,kind:r.kind,messages:r.payload?.messages||r.messages,output:r.output}));
};
