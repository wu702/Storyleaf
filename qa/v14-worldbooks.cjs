// The local SillyTavern server saves three ordinary, untagged books. The host
// returns the two bound books through WORLDINFO_ENTRIES_LOADED. All data is fictional.
const assert=require('node:assert/strict');
const path=require('node:path');

module.exports=async function({frame,result,outputDir}) {
    const fixture={
        main:'桐岬志', extra:'Hearth County records', unbound:'Alder Almanac',
        zh:'琥珀档案室',en:'Violet Workroom',off:'Juniper Vault',pub:'港口的工会今天用浅蓝色票据。',
        cardPlace:'Scarlet Workshop',res:'临时向导',visitor:'席音',actor:'书棠',
    };
    const h=await frame.evaluate(async f=>{
        const wi=await import('/scripts/world-info.js'),c=window.fx(),app=await import('/script.js'),ch=c.characters[c.characterId];
        const mk=async(name,rows)=>{
            const b={entries:{}};
            for(const [title,content] of rows){
                const entry=wi.createWorldInfoEntry(name,b);
                Object.assign(entry,{comment:title,content,constant:true,disable:false,key:[]});
            }
            await wi.saveWorldInfo(name,b,true);
        };
        await mk(f.main,[['一页建筑笔记',f.zh+'位于栖山行政楼一层。'+'\n'+f.pub],['向导的工作','临时向导熟悉琥珀档案室。']]);
        await mk(f.extra,[['Survey notes','The '+f.en+' is on the second floor of Otter House.'],['A carpenter’s notes',"The Studio's north door opens onto the east-west corridor."]]);
        await mk(f.unbound,[['Survey notes','The '+f.off+' is on the first floor of Alder Manor.']]);
        ch.data.extensions={...ch.data.extensions,world:f.main};
        wi.world_info.charLore=[...(wi.world_info.charLore||[]).filter(x=>x.name!==ch.avatar.replace(/\.[^.]+$/,'')),{name:ch.avatar.replace(/\.[^.]+$/,''),extraBooks:[f.extra]}];
        app.setUserName(f.visitor);app.setCharacterName(f.actor);ch.name=ch.data.name=f.actor;
        ch.description=ch.data.description='书棠是成年钟匠。\nThe '+f.cardPlace+' is on the second floor of Chestnut Manor.';
        c.powerUserSettings.persona_description='席音是成年抄写员。';
        c.chat.splice(0,c.chat.length,{is_user:false,name:f.actor,extra:{},mes:'席音和书棠一起站在门厅。临时向导在门口报了名字。书棠说：“要出发吗？”'});
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
        const sorted=await wi.getSortedEntries();
        const src='/scripts/extensions/third-party/Storyleaf/src/';
        const {collectMapSources}=await import(src+'map-sources.js'),{authoredAtlasNotes}=await import(src+'text-atlas.js');
        const live=window.fx(),sources=await collectMapSources(live,sorted,[f.visitor,f.actor,f.res],{extraBooks:[f.extra]});
        const writing=who=>authoredAtlasNotes(sources,who,f.visitor,{purpose:'writing'}).map(n=>({place:n.spatial?.place,from:n.spatial?.from,to:n.spatial?.to,knowledge:n.mapFamiliarity}));
        window.bookProof=[];
        const old=window.fetch.bind(window);
        window.fetch=async(input,init)=>{
            if(String(input)!=='/api/backends/chat-completions/generate')return old(input,init);
            const dto=JSON.parse(init.body);const wire=dto.messages.map(m=>m.content).join('\n');
            const kind=wire.match(/【叙笺·(候选|审卡|记事|核证|现场)】/)?.[1]||'正文';
            window.bookProof.push({kind,geography:[f.zh,f.en,f.off,f.cardPlace].filter(t=>wire.includes(t)),public:wire.includes(f.pub)});
            const packet=dto.messages.flatMap(m=>String(m.content||'').split('\n')).flatMap(t=>{try{return[JSON.parse(t)];}catch{return[];}}).find(p=>p?.actionPlans||p?.cards);
            const out={候选:{cards:[{plan:packet?.actionPlans?.[0]?.id,title:'回应钟匠',body:'“好，我再检查一下票据。”'}]},
                审卡:{decisions:(packet?.cards||[]).map(c=>({id:c.id,basis:'新选择',verdict:'保留',quote:c.body,action:'检查票据',effect:'可以出发'}))},
                现场:{spans:[],unseenFloors:[]},记事:{notes:[]},核证:{keep:[]}};
            return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:out[kind]?JSON.stringify(out[kind]):'书棠点了点头。'}}],usage:{prompt_tokens:120,completion_tokens:20}});
        };
        return {bound:[...new Set(sorted.map(e=>e.world))],sourceReceipts:sources.map(s=>({id:s.id,known:s.known,browse:s.browse})),readers:[live.name1,live.name2],
            reference:authoredAtlasNotes(sources,f.visitor,f.visitor).map(n=>n.spatial),
            visitor:writing(f.visitor),resident:writing(f.res),actor:writing(f.actor)};
    },fixture);
    const {main,extra,unbound,zh,en,off,cardPlace}=fixture;result.worldbooks={...h};
    assert.ok(h.bound.includes(main) && h.bound.includes(extra) && !h.bound.includes(unbound));
    for(const name of [zh,en,cardPlace])assert.ok(h.reference.some(s=>s.place===name),name);
    assert.ok(!JSON.stringify(h.reference).includes(off));
    assert.ok(h.resident.some(n=>n.place===zh),'Named temporary local should know their familiar room');
    assert.ok(!h.visitor.some(n=>[zh,en,off,cardPlace].includes(n.place)));
    await frame.locator('#tw-map-entry').evaluate(b=>b.click());
    await frame.locator('#tw-atlas').getByRole('button',{name:/玩家参考地图|Player reference map/i}).evaluate(b=>b.click());
    await frame.waitForFunction(name=>[...document.querySelectorAll('#tw-atlas option,#tw-atlas button')].some(el=>el.textContent.trim()===name),zh,{timeout:10000});
    const explore=frame.locator('#tw-map-explore');
    if(await explore.count() && !await explore.evaluate(e=>e.open))await explore.locator('summary').click();
    const picker=frame.locator('#tw-atlas select').filter({has:frame.locator('option').filter({hasText:zh})}).last();
    const options=await picker.locator('option').allTextContents();
    assert.ok(options.includes(zh)&&options.includes(en)&&!options.includes(off));
    for(const name of [en,zh]){
        await picker.selectOption({label:name});
        assert.ok((await frame.locator('#tw-atlas').innerText()).includes(name));
    }
    await frame.locator('#tw-memory').screenshot({path:path.join(outputDir,'第三方书卡-玩家参考.png')});
    await frame.locator('#tw-back').evaluate(b=>b.click());
    await frame.evaluate(async()=>{document.querySelector('#tw-drawer').open=true;await document.querySelector('#tw-generate').onclick();});
    await frame.locator('#send_textarea').fill('“我准备好了。”');
    await frame.evaluate(async()=>{const a=await import('/script.js');await a.Generate('normal');});
    result.worldbooks.wire=await frame.evaluate(()=>window.bookProof);
    for(const kind of ['候选','正文']){
        const calls=result.worldbooks.wire.filter(r=>r.kind===kind);
        assert.ok(calls.some(r=>r.public),'Unrelated public text must reach '+kind);
        assert.ok(calls.every(r=>!r.geography.length),'Private geography in '+kind+': '+JSON.stringify(calls));
    }
    result.checks.push('Two bound third-party books, one unbound book, a card and a visiting character use the same readers; ordinary geography is scoped on the final draft and reply wire.');
    await require('./map-embedded-book.cjs')({frame,result});
};
