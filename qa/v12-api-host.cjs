// Runs only on the disposable SillyTavern / Android Web Host fixture.
// Both transports are intercepted in the real extension's frontend.
const assert=require('node:assert/strict');

module.exports=async function({frame,result}) {
    const endpoint='https://storyleaf-api-fixture.invalid/v1/chat/completions';
    const key='fictional-qa-only-7205',model='fixture-chat-v12';
    const $=selector=>frame.locator(selector);
    const mobile=await frame.evaluate(()=>window.__TAURITAVERN_HOST__?.platform==='android');
    await frame.evaluate(async ({endpoint,key,model,mobile})=>{
        const app=await import('/script.js'),c=window.fx(),settings=(await import('/scripts/openai.js')).oai_settings;
        const ch=c.characters[c.characterId],player='知夏',character='林舟';
        Object.assign(settings,{openai_max_context:32768,openai_max_tokens:1800,stream_openai:false,function_calling:false});
        app.setOnlineStatus('fictional');app.setUserName(player);app.setCharacterName(character);ch.name=ch.data.name=character;
        for(const name of ['description','personality','scenario','mes_example']) ch[name]=ch.data[name]='';
        Object.assign(c.extensionSettings.storyleaf,{count:'1',category:'context',uiLanguage:'zh'});
        c.chatMetadata.storyleaf.playerPov='first';
        delete c.chatMetadata.storyleaf.focus;
        c.chat.splice(0,c.chat.length,{name:character,is_user:false,mes:'钟鸣三声，桌沿那张纸忽然翻过一面。玻璃窗上出现两行模糊的字。林舟对知夏说：“你听见广播了吗？”',extra:{}});
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
        if(mobile) {
            // The browser replay has no native binary. Emulate only its identity APIs;
            // its grant and redirect policy are covered by the Android source audit.
            const core=window.__TAURI__.core,invoke=core.invoke.bind(core);
            core.invoke=async(command,...args)=>{
                if(command==='plugin:app|name')return 'TauriTavern';
                if(command==='plugin:app|version')return '2.5.1';
                return invoke(command,...args);
            };
        }
        const original=window.fetch.bind(window),hostPath='/api/backends/chat-completions/generate';
        window.v12ApiCalls=[];
        window.fetch=async(input,init={})=>{
            const raw=typeof input==='string'?input:input.url??String(input);
            const url=new URL(raw,location.href);
            const direct=url.href===endpoint,local=url.origin===location.origin;
            if(!direct && !local)throw Error('Unapproved external test request');
            if(!direct && url.pathname!==hostPath) return original(input,init);
            const data=JSON.parse(init.body);
            const bridge=!direct && data.reverse_proxy===endpoint.slice(0,-'/chat/completions'.length);
            const custom=direct||bridge;
            const texts=data.messages.map(m=>typeof m.content==='string'?m.content:
                Array.isArray(m.content)?m.content.map(p=>p.text??'').join(''):'');
            const kind=texts.join('\n').match(/【叙笺·(现场|候选|审卡|记事|核证)】/)?.[1]||'正文';
            const candidates=texts.flatMap(text=>[text,...text.split('\n')]);
            let packet={};
            for(const text of candidates) {
                try {const v=JSON.parse(text);if(v && (v.sources||v.cards||v.player||v.notes)){packet=v;break;}} catch {}
            }
            const header=new Headers(init.headers);
            const containsKey=JSON.stringify(data).includes(key)||[...header.values()].some(v=>v.includes(key));
            const permitted=bridge ? (data.chat_completion_source==='openai' && data.proxy_password===key && !header.has('Authorization')) :
                direct ? (header.get('Authorization')==='Bearer '+key && init.redirect==='error' && init.credentials==='omit' && !header.has('X-CSRF-Token')) : !containsKey;
            window.v12ApiCalls.push({kind,route:bridge?'android-bridge':direct?'direct':'host',valid:permitted&&(!custom||data.model===model)});
            let content;
            if(kind==='正文')content='林舟和知夏站在窗前。林舟对知夏说：“我也听见了，接下来要去问问吗？”';
            else if(kind==='现场')content={spans:[],unseenFloors:(packet.sources||[]).map(v=>v.floor)};
            else if(kind==='记事')content={notes:[]};
            else if(kind==='核证')content={keep:(packet.notes||[]).map(n=>n.checkId)};
            else if(kind==='候选')content={cards:[{plan:packet.actionPlans?.[0]?.id,title:custom?'问清广播':'再听一次',
                body:custom?'“你听清广播最后一句了吗？”':'我停下来侧耳听。“我们再听一次，好吗？”'}]};
            else content={decisions:(packet.cards||[]).map(card=>({id:card.id,verdict:'保留',basis:'新选择',quote:card.body,
                action:'向对方核实听到的内容',effect:'对方可以回答或补充',sameAs:''}))};
            return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:typeof content==='string'?content:JSON.stringify(content)}}],
                usage:{prompt_tokens:300,completion_tokens:40,total_tokens:340}});
        };
        document.querySelector('#tw-drawer').open=true;
    },{endpoint,key,model,mobile});

    const openSettings=async()=>{
        await $('#tw-settings-entry').click();
        const details=$('#tw-api-settings');
        if(!await details.evaluate(e=>e.open))await details.locator('summary').click();
        await $('#tw-api-scope').waitFor();
    };
    await openSettings();
    assert.equal(await $('#tw-api-scope').inputValue(),'host');
    await $('#tw-api-scope').selectOption('custom');await $('#tw-api-url').fill(endpoint);
    await $('#tw-api-model').fill(model);await $('#tw-api-key').fill(key);await $('#tw-api-save').click();
    assert.equal(await $('#tw-api-key').inputValue(),'');
    assert.match(await $('#tw-api-status').innerText(),/保存|saved/i);
    await $('#tw-settings-back').click();
    const route=mobile?'android-bridge':'direct';
    const cards=async(expected)=>{
        await $('#tw-generate').click();
        try {
            await frame.waitForFunction(({expected})=>window.v12ApiCalls.some(r=>r.route===expected&&r.kind==='候选') &&
                document.querySelectorAll('.tw-card').length && document.querySelector('#tw-cancel').hidden,{expected},{timeout:20000});
        } catch {
            const info=await frame.evaluate(()=>({calls:window.v12ApiCalls,status:document.querySelector('#tw-card-status')?.textContent}));
            throw Error('Candidate UI did not complete: '+JSON.stringify(info));
        }
    };
    await cards(route);
    await $('#send_textarea').fill('我看向你。“你听见广播说了什么？”');await $('#send_but').click();
    await frame.waitForFunction(()=>window.fx().chat.some(r=>r.mes?.includes('我也听见了，接下来要去问问吗'))&&
        window.v12ApiCalls.some(r=>r.kind==='记事'),null,{timeout:20000});
    const customPhase=await frame.evaluate(()=>window.v12ApiCalls);
    assert.ok(customPhase.some(r=>r.kind==='正文'&&r.route==='host'));
    assert.ok(customPhase.some(r=>r.kind==='现场'&&r.route===route),'Custom API did not receive scene extraction');
    assert.ok(customPhase.some(r=>r.kind==='记事'&&r.route===route),'Custom API did not receive memory extraction');
    assert.ok(customPhase.every(r=>r.valid && (r.kind==='正文'?r.route==='host':r.route===route)),JSON.stringify(customPhase));
    await openSettings();await $('#tw-api-scope').selectOption('host');await $('#tw-api-save').click();await $('#tw-settings-back').click();
    await cards('host');
    const leak=await frame.evaluate(key=>{
        const c=window.fx();
        return [c.chat,c.chatMetadata,c.extensionSettings].some(x=>JSON.stringify(x).includes(key)) ||
            document.querySelector('#tw-timing')?.textContent.includes(key);
    },key);
    assert.equal(leak,false);
    result.apiRouting=await frame.evaluate(()=>window.v12ApiCalls);
    assert.ok(result.apiRouting.every(r=>r.valid));
    result.checks.push('Saved the independent endpoint through settings; scene, drafts and memory used that destination while the character reply went through the host.',
        'Switching back produced another candidate through the host. No fixture credential in chat, account settings or Storyleaf timings. All provider responses were intercepted.');
};
