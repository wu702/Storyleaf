const assert=require('node:assert/strict');
// This runs after the existing normal desktop book test, against its isolated
// card only. No provider is contacted. Native mapSources reads real card fields.
module.exports=async function({frame,result}){
    const proof=await frame.evaluate(async ()=>{
        const wi=await import('/scripts/world-info.js'),app=await import('/script.js');
        const src='/scripts/extensions/third-party/Storyleaf/src/';
        const {tavernHost}=await import(src+'host.js'),{storyStore}=await import(src+'store.js');
        const c=window.fx(),ch=c.characters[c.characterId],avatar=ch.avatar.replace(/\.[^.]+$/u,''),host=tavernHost();
        const en='Birch House / first floor: east-west corridor, parents’ room and study.\nAt the middle of the east-west corridor, the west door leads to the parents’ room.\nRoom: east-west corridor\nThe stool stands against the east wall.';
        const data={name:'Embedded field notes',entries:[
            {id:0,enabled:true,name:'Home',comment:'Home',keys:['dormant-local-833'],content:en},
            {id:1,enabled:true,name:'School',comment:'School',keys:[],content:'桐苑一楼有门厅和阅览室。\n北苑一楼有门厅和办公室。'},
        ]};
        const old={ext:ch.data.extensions,book:ch.data.character_book,desc:ch.data.description,mirror:ch.description,
            persona:c.powerUserSettings.persona_description,lore:wi.world_info.charLore,chat:c.chat.slice(),chatWorld:c.chatMetadata.world_info,
            personaWorld:c.powerUserSettings.persona_description_lorebook,global:[...wi.selected_world_info]};
        try{
            ch.data.extensions={...ch.data.extensions,world:''};ch.data.character_book=data;
            ch.description=ch.data.description=c.name2+' lives in Birch House with her parents.';
            c.powerUserSettings.persona_description=c.name1+' is a first-time visitor.';
            c.powerUserSettings.persona_description_lorebook='';c.chatMetadata.world_info='';
            wi.world_info.charLore=(wi.world_info.charLore||[]).filter(v=>v.name!==avatar);
            c.chat.splice(0,c.chat.length,{name:c.name2,is_user:false,extra:{},mes:c.name1+' 和'+c.name2+'一起站在 east-west corridor。'});
            await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
            const store=storyStore(()=>window.fx());store.begin();
            const sources=await host.mapSources([c.name1,c.name2]);store.setAuthoredMap(sources);
            const packet=who=>store.snapshot().locationSurroundings(who),full=store.referenceLocations().atlas;
            const globalTitle='Global fictional buildings',ordinary='Silver Pavilion',privateRoom='Ivory Survey Chamber';
            const baseline=store.referenceLocations().atlas.nodes.some(n=>n.name===ordinary);
            const book={entries:{}},on=wi.createWorldInfoEntry(globalTitle,book);
            Object.assign(on,{comment:'Regional atlas',disable:false,constant:true,key:[],
                content:'The '+ordinary+' is on the second floor of Blue House.\n[叙笺作者私密]\nThe '+privateRoom+' is on the first floor of Birch House.\n[/叙笺作者私密]'});
            const off=wi.createWorldInfoEntry(globalTitle,book);
            Object.assign(off,{comment:'Former wing',disable:true,constant:true,key:[],content:'The Forgotten Ward is on the first floor of Blue House.'});
            await wi.saveWorldInfo(globalTitle,book,true);
            wi.selected_world_info.push(globalTitle);await c.eventSource.emit(c.eventTypes.WORLDINFO_SETTINGS_UPDATED);
            store.setAuthoredMap(await host.mapSources([c.name1,c.name2]));
            const selected=store.referenceLocations().atlas;
            const {writingBookEntry}=await import(src+'map-writing.js');
            const global={presentBefore:baseline,shown:selected.nodes.some(n=>n.name===ordinary),privateOnReference:selected.nodes.some(n=>n.name===privateRoom),
                labelledDisabled:selected.variants.some(v=>v.state==='disabled'&&v.places.includes('Forgotten Ward')),
                privateInCharacter:[c.name1,c.name2].some(w=>store.locations(w).atlas.nodes.some(n=>n.name===privateRoom)||JSON.stringify(packet(w)).includes(privateRoom)),
                privateInWriting:writingBookEntry({...on,world:globalTitle},c.name2).content.includes(privateRoom)};
            const previousFetch=window.fetch,wire=[];
            try{
                window.fetch=async(input,init)=>{
                    if(String(input)==='/api/backends/chat-completions/generate'){
                        const payload=JSON.parse(init.body),text=payload.messages.map(m=>m.content).join('\n');
                        wire.push({kind:text.match(/【叙笺·(候选|审卡|记事|核证|现场)】/)?.[1]||'正文',privatePresent:text.includes(privateRoom)});
                    }
                    return previousFetch.call(window,input,init);
                };
                document.querySelector('#tw-drawer').open=true;await document.querySelector('#tw-generate').onclick();
                const input=document.querySelector('#send_textarea');input.value='我留在走廊等一会儿。';input.dispatchEvent(new Event('input',{bubbles:true}));
                await app.Generate('normal');
            }finally{window.fetch=previousFetch;}
            global.draftAndReplyFree=wire.some(r=>r.kind==='候选')&&wire.some(r=>r.kind==='正文')&&wire.every(r=>!r.privatePresent);
            wi.selected_world_info.splice(wi.selected_world_info.indexOf(globalTitle),1);await c.eventSource.emit(c.eventTypes.WORLDINFO_SETTINGS_UPDATED);
            store.setAuthoredMap(await host.mapSources([c.name1,c.name2]));global.shownAfterRemoval=store.referenceLocations().atlas.nodes.some(n=>n.name===ordinary);
            return {nativeBoundMain:ch.data.extensions.world,embeddedTitle:ch.data.character_book.name,embeddedEntries:ch.data.character_book.entries.length,
                nativePlaces:full.nodes.map(n=>({label:n.name,building:n.building||null})),
                player:packet(c.name1),character:packet(c.name2),global,mapOpenedBeforeMaterial:false};
        }finally{
            ch.data.extensions=old.ext;ch.data.character_book=old.book;ch.data.description=old.desc;ch.description=old.mirror;
            c.powerUserSettings.persona_description=old.persona;c.powerUserSettings.persona_description_lorebook=old.personaWorld;
            wi.world_info.charLore=old.lore;c.chatMetadata.world_info=old.chatWorld;c.chat.splice(0,c.chat.length,...old.chat);
            wi.selected_world_info.splice(0,wi.selected_world_info.length,...old.global);
            await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
        }
    });
    result.embeddedCard=proof;
    assert.equal(proof.nativeBoundMain,'');
    assert.deepEqual(proof.nativePlaces.filter(n=>n.label==='门厅').map(n=>n.building).sort(),['北苑','桐苑'].sort());
    assert.ok(proof.player.exits.some(e=>e.side==='w'&&!e.destination));
    assert.ok(proof.character.exits.some(e=>e.destination==='parents’ room'));
    assert.ok(proof.player.objects.some(o=>o.name==='stool'&&o.actions.includes('touch')));
    assert.deepEqual(proof.global,{presentBefore:false,shown:true,privateOnReference:true,labelledDisabled:true,privateInCharacter:false,privateInWriting:false,draftAndReplyFree:true,shownAfterRemoval:false});
    result.checks.push('Native desktop card with no main/extra book: embedded English household and Chinese buildings, separate same-name halls, cold visitor vs resident surroundings.');
};
