const assert=require('node:assert/strict');
const path=require('node:path');
module.exports=async function({page,frame,setStage,result,outputDir,paper=false}){
    await setStage('Android 候选页回放');
    await frame.evaluate(async paper=>{
        const app=await import('/script.js'), {oai_settings}=await import('/scripts/openai.js');
        const c=window.fx(),ch=c.characters[c.characterId];
        app.setUserName('小禾');app.setCharacterName('芦青');ch.name=ch.data.name='芦青';
        for(const field of ['description','personality','scenario','mes_example'])ch[field]=ch.data[field]='';
        c.extensionSettings.storyleaf.count='3';oai_settings.openai_max_tokens=2100;oai_settings.stream_openai=false;
        c.chat.splice(0,c.chat.length,{name:'芦青',is_user:false,mes:'渡口停着一艘青篷船。',extra:{}});
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
        const original=window.fetch.bind(window);
        window.layoutGate=null;window.layoutMessages={};
        window.fetch=async(input,init)=>{
            if(String(input)!=='/api/backends/chat-completions/generate')return original(input,init);
            const {messages}=JSON.parse(init.body);
            const kind=messages.map(m=>m.content).join('\n').match(/【叙笺·(候选|审卡|记事|核证|现场)】/)?.[1]||'正文';
            const packet=messages.map(m=>{try{return JSON.parse(m.content);}catch{return null;}}).find(x=>x && (x.player||x.sources||x.cards));
            if(kind==='候选') window.layoutMessages[packet?.repair?'补写':'起草']=messages;
            if(kind==='审卡') window.layoutMessages.审卡=messages;
            const record={kind,stage:parent.result.stage,missing:packet?.repair?.missing};parent.result.requests.push(record);
            let body;
            if(kind==='正文') body=paper?'船身贴住石阶。芦青把铜铃交到小禾手里。芦青对小禾说：“铜铃给你，明早还我。”芦青又问：“靠岸了。你要现在上船，还是再等一会儿？”':'船身贴住石阶。芦青对小禾说：“靠岸了。你要现在上船，还是再等一会儿？”';
            else if(kind==='候选') {
                body=await new Promise(resolve=>{window.layoutGate=resolve;});window.layoutGate=null;
                if(body.error)return new Response('',{status:503});
            } else if(kind==='审卡') body={decisions:packet.cards.map(c=>({id:c.id,verdict:'保留',basis:'新选择',quote:c.body,action:c.title,effect:c.body,sameAs:''}))};
            else if(kind==='现场')body={spans:[]};
            else if(kind==='记事' && paper) {
                const source=packet.sources.at(-1).id;
                const state={source,mode:'state',known:['小禾','芦青'],knowledge:'直接见闻',dependsOn:[]};
                body={notes:[
                    {...state,kind:'地点',subject:'青篷船',slot:'停船处',value:'青篷船已靠住渡口石阶',quote:'船身贴住石阶。'},
                    {...state,kind:'物品',subject:'铜铃',slot:'铜铃持有人',value:'由小禾持有',quote:'芦青把铜铃交到小禾手里。'},
                ]};
            }
            else if(kind==='记事')body={notes:[]};
            else if(kind==='核证' && paper)body={keep:packet.notes.map(n=>n.checkId)};
            else body={keep:[]};
            const text=typeof body==='string'?body:JSON.stringify(body);
            return new Response(JSON.stringify({choices:[{message:{role:'assistant',content:text}}],
                ...(kind==='正文'?{}:{usage:{prompt_tokens:739,completion_tokens:155}})}),{headers:{'content-type':'application/json'}});
        };
    },paper);
    await frame.locator('#send_textarea').fill('“船靠岸了吗？”');
    await frame.evaluate(async()=>{await (await import('/script.js')).Generate('normal');});
    await frame.waitForFunction(()=>document.querySelector('#tw-memory-status').textContent.includes('后台第') &&
        document.querySelector('#tw-story-status').textContent.includes('正文已生成'),null,{timeout:30000});
    await frame.evaluate(()=>{window.toastr?.clear();document.querySelector('#tw-drawer').open=true;});
    const cards=[{title:'留在岸上',body:'“我先在岸上等一会儿。”'},{title:'问清去向',body:'“这班船要往哪儿去？”'},
        {title:'看看石阶',body:'低头看看石阶有没有湿滑的水痕。'}];
    const gate=()=>frame.waitForFunction(()=>!!window.layoutGate,null,{timeout:30000});
    const respond=payload=>frame.evaluate(value=>window.layoutGate(value),payload);
    if (process.argv.includes('--beta6-screen')) return require('./beta6-screen.cjs')({page,frame,result,outputDir,gate,respond,cards});
    if (paper) return require('./beta4-paper.cjs')({page,frame,result,outputDir,gate,respond});
    const snap=async(name,partial=false)=>{
        const geometry=await frame.evaluate(()=>{
            const root=document.querySelector('#tw-drawer'),status=document.querySelector('#tw-card-status'),range=document.createRange();
            range.selectNodeContents(status);
            return {identity:window.__TAURITAVERN_HOST__.platform,drawer:root.getBoundingClientRect().toJSON(),viewport:[innerWidth,innerHeight],
                horizontalOverflow:root.scrollWidth-root.clientWidth,lineHeight:parseFloat(getComputedStyle(status).lineHeight),
                textHeight:range.getBoundingClientRect().height,progress:status.textContent,
                detailExpanded:document.querySelector('#tw-timing').open,bodyReceipt:document.querySelector('#tw-story-status').textContent,
                memoryReceipt:document.querySelector('#tw-memory-status').textContent,
                cardCount:document.querySelectorAll('.tw-card').length,briefY:document.querySelector('#tw-brief').getBoundingClientRect().y,
                statusY:status.getBoundingClientRect().y,statusBox:document.querySelector('#tw-status').getBoundingClientRect().toJSON(),
                lastCard:document.querySelector('.tw-card:last-child')?.getBoundingClientRect().toJSON(),
                controlsTop:document.querySelector('.tw-workbench').getBoundingClientRect().top};
        });
        assert.equal(geometry.identity,'android');assert.equal(geometry.detailExpanded,false);assert.ok(geometry.horizontalOverflow<=1);
        assert.ok(geometry.textHeight<=geometry.lineHeight*1.4,JSON.stringify(geometry));
        assert.equal(await frame.locator('#tw-memory-status').isVisible(),false);
        assert.equal(await frame.locator('#tw-story-status').isVisible(),false);
        assert.match(geometry.bodyReceipt,/无回执/);assert.match(geometry.memoryReceipt,/token/);
        const [width,viewportHeight]=geometry.viewport,height=Math.round(width*296/641);
        if (partial) assert.ok(geometry.lastCard.bottom<=geometry.statusBox.top+1 && geometry.statusBox.bottom<=geometry.controlsTop+1,
            'progress must be after the last card and before the generation controls');
        const y=Math.round(Math.max(0,Math.min(viewportHeight-height,partial?geometry.statusY-height*.64:geometry.briefY-18)));
        if (partial) assert.ok(y<geometry.lastCard.bottom && y+height>geometry.statusBox.top+geometry.lineHeight,'crop misses last card or progress');
        await page.screenshot({path:path.join(outputDir,name+'-full.png')});
        await page.screenshot({path:path.join(outputDir,name+'-crop.png'),clip:{x:0,y,width,height}});
        geometry.crop={x:0,y,width,height};result.views.push(geometry);
    };
    result.views=[];result.browser=page.context().browser().version();
    await frame.locator('#toast-container .toast:visible').first().waitFor({state:'hidden',timeout:10000});
    await frame.locator('#tw-generate').click();await gate();
    await snap('01-generating');
    await respond({cards:cards.slice(0,2)});await gate();
    assert.match(await frame.locator('#tw-card-status').innerText(),/已出 2\/3 张，正在补 1 张/);
    assert.equal(await frame.locator('.tw-card [data-action=send]').first().isEnabled(),true);
    await snap('02-refilling',true);
    await respond({error:'HTTP 503'});
    await frame.locator('#tw-refill').waitFor();assert.equal(await frame.locator('.tw-card').count(),2);
    assert.match(await frame.locator('#tw-run-error').innerText(),/503/);await snap('03-failed',true);
    await frame.locator('#tw-refill').click();await gate();await respond({cards:[cards[2]]});
    await frame.waitForFunction(()=>document.querySelectorAll('.tw-card').length===3 && document.querySelector('#tw-cancel').hidden);
    await snap('04-completed',true);
    await frame.locator('#tw-timing > summary').click();
    assert.match(await frame.locator('#tw-timing').innerText(),/正文已生成[\s\S]*后台第[\s\S]*审卡/);
    await frame.locator('#tw-timing .tw-run-body').evaluate(n=>n.scrollIntoView({block:'end'}));
    await page.screenshot({path:path.join(outputDir,'05-details-full.png')});
    await frame.locator('#tw-memory-entry').click();
    await frame.locator('#tw-sections').getByRole('button',{name:'工具',exact:true}).click();
    await frame.locator('#tw-view').selectOption('候选取材');
    await frame.locator('#tw-viewer').selectOption('小禾');
    for (const phase of ['起草','补写','审卡']) {
        const row=frame.locator('#tw-records details').filter({has:frame.getByText(new RegExp('最近一次'+phase+'实发文本'))});
        await row.locator('summary').click();const displayed=await row.locator('p').textContent();
        const expected=await frame.evaluate(phase=>window.layoutMessages[phase].map(m=>m.content),phase);
        for (const message of expected) if(typeof message==='string') assert.ok(displayed.includes(message),'wire inspector omitted '+phase+' input');
        assert.doesNotMatch(displayed,/Write 芦青.s next reply/u);
        assert.match(displayed,phase==='审卡'?/本轮只核对小禾的候选草稿/:/本轮为玩家小禾起草/);
        if(phase==='补写') {
            await row.locator('summary').evaluate(n=>n.scrollIntoView({block:'start'}));
            await page.screenshot({path:path.join(outputDir,'06-wire-player-full.png')});
        }
        await row.locator('summary').click();
    }
    await frame.locator('#tw-viewer').selectOption('芦青');
    assert.equal(await frame.locator('#tw-records details').count(),0);
    assert.doesNotMatch(await frame.locator('#tw-records').textContent(),/实发文本|actionPlans|previousOptions/);
    await page.screenshot({path:path.join(outputDir,'07-wire-other-viewer-full.png')});
    result.checks.push('工具 → 候选取材：小禾展开三种阶段的实发文本，每条与最终请求 messages 对应；切到芦青时清除整段文本');
    const requests=await page.evaluate(()=>window.result.requests);
    assert.deepEqual(requests.filter(r=>r.kind==='候选').map(r=>r.missing||0),[0,1,1]);
    result.checks.push('官方 Android 前端，390×844；三类状态共存、单行进度、成功首批立即可用、只补缺额、503、重试、完成、运行详情');
};
