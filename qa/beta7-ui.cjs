// Run against a disposable host profile with synthetic text only.
const assert=require('node:assert/strict'),path=require('node:path');
module.exports=async function({page,frame,result,outputDir}) {
    const $=s=>frame.locator(s),root=$('#tw-drawer'),input=$('#send_textarea');
    const shot=n=>page.screenshot({path:path.join(outputDir,n+'.png')});
    result.ui={platform:await frame.evaluate(()=>window.__TAURITAVERN_HOST__?.platform||'sillytavern'),layouts:[],checks:[]};
    const ui=result.ui,desktop=ui.platform!=='android';
    const stories=[
        {title:'在岸边等',body:'“我先在这里等一会儿。”'},
        {title:'问航线',body:'“这班船要往哪儿去？”'},
        {title:'另择行程',body:'转身朝来路走去。'}
    ];
    await frame.evaluate(async()=>{
        const app=await import('/script.js'), {oai_settings}=await import('/scripts/openai.js');
        const c=window.fx(),ch=c.characters[c.characterId];
        app.setUserName('小禾');app.setCharacterName('芦青');ch.name=ch.data.name='芦青';
        for (const field of ['description','personality','scenario','mes_example']) ch[field]=ch.data[field]='';
        Object.assign(c.extensionSettings.storyleaf,{category:'context',count:'3',uiLanguage:'zh'});
        oai_settings.openai_max_tokens=2100;oai_settings.stream_openai=false;
        c.chat.splice(0,c.chat.length,{name:'芦青',is_user:false,mes:'渡口有一艘船。',extra:{}});
        delete c.chatMetadata.storyleaf.focus;
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
        Object.assign(window,{inputRows:[],uiGate:null});
        const original=window.fetch.bind(window);
        window.fetch=async(input,init)=>{
            if (String(input)!=='/api/backends/chat-completions/generate') return original(input,init);
            const {messages}=JSON.parse(init.body);
            const kind=messages.map(m=>m.content).join('\n').match(/【叙笺·(候选|审卡|记事|核证|现场)】/)?.[1]||'正文';
            const packet=messages.map(m=>{try{return JSON.parse(m.content);}catch{return null;}}).find(x=>x&&(x.player||x.sources||x.cards));
            window.inputRows.push({kind,missing:packet?.repair?.missing});
            let body;
            if (kind==='候选') {
                body=await new Promise(resolve=>{window.uiGate=resolve;});window.uiGate=null;
                if (body.fail) return new Response('',{status:503});
            } else if (kind==='审卡') body={decisions:packet.cards.map(c=>({id:c.id,verdict:'保留',basis:'新选择',quote:c.body,action:c.title,effect:c.body,sameAs:''}))};
            else if (kind==='记事') {
                const source=packet.sources.find(r=>r.text==='芦青把铜铃交到小禾手里。');
                body={notes:source?[{source:source.id,kind:'物品',mode:'state',subject:'铜铃',slot:'铜铃持有人',value:'铜铃由小禾持有',quote:source.text,
                    known:['芦青','小禾'],knowledge:'直接见闻',dependsOn:[]}]:[]};
            }
            else if (kind==='现场') body={spans:[]};
            else if (kind==='核证') body={keep:packet.notes.map(n=>n.checkId)};
            else body='芦青把铜铃交到小禾手里。';
            return Response.json({choices:[{message:{role:'assistant',content:typeof body==='string'?body:JSON.stringify(body)},finish_reason:'stop'}]});
        };
        window.toastr?.remove();document.querySelector('#tw-drawer').open=false;
    });
    const gate=()=>frame.waitForFunction(()=>!!window.uiGate,null,{timeout:20000});
    const respond=value=>frame.evaluate(value=>window.uiGate(value),value);
    const geometry=()=>frame.evaluate(()=>{
        const n=s=>document.querySelector(s),rect=s=>{const r=n(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round);};
        return {viewport:[innerWidth,innerHeight],form:rect('#send_form'),input:rect('#send_textarea'),chat:rect('#chat'),
            drawer:rect('#tw-drawer'),overflow:n('#tw-drawer').scrollWidth-n('#tw-drawer').clientWidth,
            columns:getComputedStyle(n('#tw-cards')).gridTemplateColumns.split(' ').length,
            first:n('.tw-card')?rect('.tw-card'):null,tone:n('#tw-drawer').dataset.tone,
            colors:[getComputedStyle(n('#tw-drawer')).color,getComputedStyle(n('#tw-drawer')).backgroundColor]};
    });
    const setOpen=async value=>{if (await root.evaluate(n=>n.open)!==value) await $('.tw-toggle').click();};
    if (desktop) await page.setViewportSize({width:1320,height:900});
    await frame.locator('#toast-container .toast:visible').first().waitFor({state:'hidden',timeout:8000});
    const initial=await geometry();
    await setOpen(true);await $('#tw-pov-note').waitFor();
    assert.match(await $('#tw-pov-note').innerText(),/开场就能/);
    await $('#tw-settings-entry').click();assert.equal(await $('#tw-preset-scope').count(),0);
    await $('#tw-timing > summary').click();
    assert.match(await $('#tw-batch-receipt').innerText(),/尚未生成/);
    await $('#tw-settings-back').click();
    await $('#tw-generate').click();await gate();
    await respond({cards:stories.slice(0,2)});await gate();
    assert.equal(await $('.tw-card').count(),2);
    const partial=await geometry();
    await respond({cards:[stories[2]]});
    await frame.waitForFunction(()=>document.querySelectorAll('.tw-card').length===3 && document.querySelector('#tw-cancel').hidden);
    const complete=await geometry();
    ui.initial=initial;ui.partial=partial;ui.complete=complete;
    assert.deepEqual(complete.first,partial.first,'first card moved when the batch filled');
    assert.equal(initial.form[2],complete.form[2]);assert.equal(initial.chat[2],complete.chat[2]);await setOpen(false);const folded=await geometry();assert.equal(folded.input[2],complete.input[2]);await setOpen(true);
    assert.equal(complete.columns,complete.drawer[2]-2>=620?2:1);
    assert.ok(complete.overflow<=1);ui.layouts.push(complete);await shot('01-candidates');
    await $('#tw-settings-entry').click();
    ui.timing=await $('#tw-batch-receipt').innerText();assert.match(ui.timing,/补写次数\s*1\s*状态\s*已完成/);
    await shot('02-recent-run');await $('#tw-settings-back').click();
    ui.checks.push('Opening generation with visible guidance; original chat and composer widths preserved. First usable cards retained position and focus targets when a later card arrived.');
    if (desktop) {
        for(const theme of ['Celestial Macaron','Dark Lite']) {
            if (!(await $('#themes option').evaluateAll((rows,label)=>rows.some(o=>o.value===label),theme))) continue;
            await frame.evaluate(async name=>{
                const settings=await import('/scripts/power-user.js');
                if (settings.applyGlobalTheme) settings.applyGlobalTheme(name);
                else window.jQuery('#themes').val(name).trigger('change');
            },theme);
            await frame.waitForFunction(()=>{const n=document.querySelector('#tw-drawer'),rgb=getComputedStyle(document.querySelector('#send_form')).color.match(/[\d.]+/g).map(Number);return n.dataset.tone===(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>145?'dark':'light');});
            ui.layouts.push({...await geometry(),theme});
        }

        await page.setViewportSize({width:520,height:830});
        const narrow=await geometry();assert.equal(narrow.columns,1);assert.ok(narrow.overflow<=1);ui.layouts.push(narrow);await shot('03-narrow');
        await page.setViewportSize({width:1320,height:900});
    } else {
        await page.setViewportSize({width:320,height:780});const narrow=await geometry();
        assert.equal(narrow.columns,1);assert.ok(narrow.overflow<=1);ui.layouts.push(narrow);await shot('03-narrow');
        await page.setViewportSize({width:390,height:844});
    }
    await frame.evaluate(()=>{
        // The release ships dark-foreground and light-foreground choices as
        // editable host color controls. Drive a custom light-paper palette.
        const keys=['--SmartThemeBodyColor','--SmartThemeBlurTintColor','--SmartThemeChatTintColor','--SmartThemeUserMesBlurTintColor','--SmartThemeBotMesBlurTintColor','--SmartThemeQuoteColor','--SmartThemeBorderColor'];
        const values=['#272b30','#f5f1e7','#f4f0e4','#fcf7ed','#f5f1ea','#32557b','#bcbaaf'];
        keys.forEach((key,i)=>document.documentElement.style.setProperty(key,values[i]));
    });
    await frame.waitForFunction(()=>document.querySelector('#tw-drawer').dataset.tone==='light');
    ui.layouts.push({...await geometry(),theme:'custom host light-paper palette'});await shot('04-light-paper');
    assert.equal(new Set(ui.layouts.map(g=>g.tone)).size,2,'both paper/ink tones should be exercised');
    const choose=async i=>{await setOpen(true);await $('.tw-card [data-action=insert]').nth(i).click();};
    await input.fill('前后');await input.evaluate(n=>n.setSelectionRange(1,1));await choose(0);
    assert.equal(await input.inputValue(),'前'+stories[0].body+'后');
    if(!desktop) assert.equal(await root.evaluate(n=>n.open),false);
    await input.press('Home');await input.press('x');await choose(1);
    assert.equal(await input.inputValue(),'x前'+stories[1].body+'后');
    await input.evaluate(n=>{n.focus();n.setSelectionRange(4,4);});await page.keyboard.insertText('手改');
    const edited=await input.inputValue();await input.press('End');await choose(2);
    assert.equal(await input.inputValue(),edited+stories[2].body);
    ui.checks.push('Inserted only card body at cursor; replacing preserved handwritten prefix/suffix, editing inside detached the card. Narrow insertion returned to host textarea.');
    // Exercise the real host event handlers during the IME commit sequence.
    await input.evaluate(n=>{
        n.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
        n.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:229,isComposing:true,bubbles:true}));
        n.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'手'}));
        n.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:13,bubbles:true}));
    });
    assert.equal(await frame.evaluate(()=>window.fx().chat.filter(x=>x.is_user).length),0);
    const draft=await input.inputValue();
    await setOpen(true);await $('.tw-card [data-action=full]').nth(1).click();assert.equal(await $('#tw-full-body').innerText(),stories[1].body);
    // Isolate clipboard writes to this fictional page without touching the OS clipboard.
    await frame.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copiedDraft=value;}}}) && true);
    await $('#tw-full [data-action=copy]').click();await $('#tw-full-status').waitFor();
    assert.equal(await frame.evaluate(()=>window.copiedDraft),stories[1].body);
    assert.match(await $('#tw-full-status').innerText(),/复制/);
    await $('#tw-full [data-action=send]').click();
    await frame.waitForFunction(()=>window.fx().chat.length===3 && document.querySelector('#tw-story-status').textContent.includes('正文已生成'));
    assert.equal(await input.inputValue(),draft);
    assert.deepEqual(await frame.evaluate(()=>window.fx().chat.filter(x=>x.is_user).map(x=>x.mes)),[stories[1].body]);
    const finalText=edited+' 收好。';
    await input.fill(finalText);await $('#send_but').click();
    await frame.waitForFunction(()=>window.fx().chat.length===5 && document.querySelector('#tw-story-status').textContent.includes('正文已生成'));
    assert.deepEqual(await frame.evaluate(()=>window.fx().chat.filter(x=>x.is_user).map(x=>x.mes)),[stories[1].body,finalText]);
    ui.checks.push('Native textarea IME composition+Enter did not send. Full-card direct send kept the original unsent draft. Native send button submitted edited text once.');
    await setOpen(true);await $('#tw-generate').click();await gate();await respond({cards:[stories[0]]});await gate();
    await respond({fail:true});
    await $('#tw-refill').waitFor();assert.equal(await $('.tw-card').count(),1);assert.match(await $('#tw-run-error').innerText(),/503/);
    await $('#tw-refill').click();await gate();await $('#tw-cancel').click();
    assert.equal(await $('.tw-card').count(),1);await respond({cards:[stories[2]]});
    await $('#tw-settings-entry').click();assert.match(await $('#tw-batch-receipt').innerText(),/已停止/);
    await $('#tw-settings-back').click();
    assert.equal(await frame.evaluate(()=>window.fx().chat.filter(x=>x.is_user).length),2);
    ui.checks.push('Failed refill retained its approved card. Stopping another refill preserved that card, updated the run status and sent zero user messages.');
    await frame.waitForFunction(()=>Object.values(window.fx().chatMetadata.storyleaf.records).some(r=>r.notes?.some(n=>n.subject==='铜铃')),null,{timeout:12000});
    await $('#tw-memory-entry').click();if (await $('#tw-maintain').count()) await $('#tw-maintain').click();
    else await $('#tw-sections button[data-group="工具"]').click();
    assert.equal(await $('#tw-view').inputValue(),'维护');
    const record=$('#tw-records details').filter({hasText:'铜铃'}).first();
    await record.locator('summary').click();assert.match(await record.locator('blockquote').innerText(),/铜铃/);
    await record.getByRole('button',{name:'撤回判断'}).click();
    await record.getByRole('button',{name:'恢复判断'}).click();
    const jump=record.getByRole('button',{name:/^第 \d+ 楼$/}).first();
    const floor=Number((await jump.innerText()).match(/\d+/)[0]);await jump.click();
    await $('#tw-memory').waitFor({state:'hidden'});
    assert.match(await $('#chat .mes[mesid="'+floor+'"] .mes_text').innerText(),/铜铃/);
    ui.checks.push('Memory maintenance withdrew and restored an extracted object record; its source button returned to the actual numbered chat floor.');
    await input.fill('聊天甲的草稿');
    const original=await frame.evaluate(async()=>{
        const c=window.fx(),app=await import('/script.js'),name=c.getCurrentChatId(),id=c.chatMetadata.storyleaf.id;
        await c.saveChat();await app.doNewChat({deleteCurrentChat:false});
        if (window.fx().chatMetadata.storyleaf?.id===id || c.getCurrentChatId()===name) throw Error('Expected a different managed chat');
        return name;
    });
    assert.equal(await input.inputValue(),'');await input.fill('聊天乙的草稿');
    const next=await frame.evaluate(async name=>{
        const c=window.fx(),app=await import('/script.js'),next=c.getCurrentChatId();
        await c.saveChat();await app.openCharacterChat(name);return next;
    },original);
    assert.equal(await input.inputValue(),'聊天甲的草稿');
    await frame.evaluate(async name=>(await import('/script.js')).openCharacterChat(name),next);
    assert.equal(await input.inputValue(),'聊天乙的草稿');
    ui.checks.push('Actual host new-chat and open-chat navigation across two saved fictional chats restored each draft.');
    ui.calls=await frame.evaluate(()=>window.inputRows);
    result.checks.push(...ui.checks);
};
