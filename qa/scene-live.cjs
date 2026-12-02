const assert=require('node:assert/strict');
const {readFileSync,readdirSync}=require('node:fs');
const {createHash}=require('node:crypto');
const path=require('node:path');
const speech='钥匙给你，明早还我。';
const complex=process.argv.includes('--mixed-opening');
const scenes={
    医师:{opening:'芦青把名册推到小禾面前。芦青对小禾说：“你最晚在哪儿见过她？能给我名册么？”',persona:'小禾是一名医师。\n原则：答应为证人守密。\n目标：寻找失踪的师妹。\n独有经历：在渡口见过师妹。\n名字意象：纸鸢代号四十七。',question:'“我想先问问留下名字的人，可以吗？”'},
    玄幻:{opening:'石阶前的剑悬在半空。芦青对小禾说：“剑阵内不得御剑。你要等阵歇，还是同我步行？”',question:'“步行要经过哪儿？”'},
    奇幻:{opening:'誓约石旁的烛火摇晃。芦青对小禾说：“誓约要双方念完才生效。你愿意先读条款吗？”',question:'“我想先听清条款。”'},
    悬疑:{opening:'芦青把一张抄件放在灯下。芦青对小禾说：“车夫说昨晚有人经过。你要看抄件，还是问车夫？”',question:'“车夫亲眼看见了什么？”'},
    恐怖:{opening:'门外响了三下。芦青对小禾说：“我也听见了。你想再听一会儿吗？”',question:'“你听出声音是谁发的吗？”'},
};
const fixtureName=process.argv.find(arg=>arg.startsWith('--genre='))?.slice(8);
const sample=scenes[fixtureName];
const greeting=sample?.opening||(complex?'小禾走到江边，看到渡口停着一艘青篷船。芦青只对阿苇说：“寄存号九七。”（心声：紫藤七号。）':'候车室的门敞着。');
const question='铜钥匙什么时候还？';
const secret='紫藤七号';
module.exports=async function run({page,frame,setStage,result}){
    if(process.argv.some(a=>/^--(?:beta[67]|release)-live=/.test(a))) return require('./beta6-live.cjs')({page,frame,setStage,result});
    const root=path.resolve(process.env.STORYLEAF_QA_EXTENSION||path.join(__dirname,'..'));
    const runtime=['index.js','style.css','manifest.json',...readdirSync(path.join(root,'src')).sort().map(f=>'src/'+f)];
    const hash=createHash('sha256');
    for(const name of runtime){hash.update(name+'\n');hash.update(readFileSync(path.join(root,name)));}
    result.runtimeDigest=hash.digest('hex');
    result.version=JSON.parse(readFileSync(path.join(root,'manifest.json'),'utf8')).version;
    const key=readFileSync(0,'utf8').trim();
    if (!/^sk-[\w-]+$/.test(key)) throw Error('缺少本轮测试凭据');
    let calls=0;
    await page.exposeFunction('stationModel',async (messages,max_tokens)=>{
        if(++calls>32) throw Error('本次回放请求次数超限');
        const start=performance.now();
        const response=await fetch('https://api.deepseek.com/chat/completions',{method:'POST',redirect:'error',
            headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
            body:JSON.stringify({model:'deepseek-flash',thinking:{type:'disabled'},temperature:0,stream:false,max_tokens:Math.min(max_tokens||1200,4096),messages}),
            signal:AbortSignal.timeout(95000)});
        if(!response.ok) throw Error('DeepSeek HTTP '+response.status);
        const json=await response.json();
        return {model:json.model,usage:json.usage,choices:[{message:{role:'assistant',content:json.choices[0].message.content},finish_reason:json.choices[0].finish_reason}],elapsedMs:performance.now()-start};
    });
    await frame.evaluate(async ({greeting,persona,genre})=>{
        const app=await import('/script.js'),{oai_settings}=await import('/scripts/openai.js');
        const c=window.fx(),ch=c.characters[c.characterId];
        app.setUserName('小禾');app.setCharacterName('芦青');ch.name=ch.data.name='芦青';
        for(const k of ['description','personality','scenario','mes_example']) ch[k]=ch.data[k]='';
        ch.description=ch.data.description=genre?'芦青是眼前与小禾交谈的人。':'芦青是值班员。';
        c.powerUserSettings.persona_description=persona||(genre?'小禾在现场。':'小禾是来取物的旅客。');
        oai_settings.openai_max_tokens=1600;oai_settings.stream_openai=false;
        c.chat.splice(0,c.chat.length,{name:'芦青',mes:greeting,is_user:false,extra:{}});
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());
        const previous=window.fetch.bind(window);
        window.fetch=async(input,init)=>{
            if(String(input)!=='/api/backends/chat-completions/generate') return previous(input,init);
            const dto=JSON.parse(init.body),messages=dto.messages;
            const kind=messages.map(m=>m.content).join('\n').match(/【叙笺·(候选|审卡|记事|核证|现场)】/)?.[1]||'正文';
            const record={kind,stage:parent.result.stage,messages,at:Date.now()};
            parent.result.requests.push(record);
            const answer=await parent.stationModel(messages,dto.max_tokens);
            Object.assign(record,{usage:answer.usage,model:answer.model,output:answer.choices[0].message.content,elapsedMs:answer.elapsedMs});
            return new Response(JSON.stringify(answer),{headers:{'content-type':'application/json'}});
        };
    },{greeting,persona:sample?.persona,genre:fixtureName});
    await frame.locator('#tw-category').selectOption('context');
    const count=process.argv.includes('--fixed-three')?'3':process.argv.includes('--one-card')?'1':'auto';
    await frame.evaluate(count=>{window.fx().extensionSettings.storyleaf.count=count;},count);
    async function cards(stage){
        await setStage(stage);
        const start=performance.now();
        await frame.locator('#tw-generate').click();
        async function snapshot(action){
            await frame.waitForFunction(()=>document.querySelector('#tw-cancel').hidden && !document.querySelector('#tw-generate').disabled,null,{timeout:220000});
            const drafts=await frame.locator('.tw-card').evaluateAll(nodes=>nodes.map(n=>({title:n.querySelector('strong')?.textContent,body:n.querySelector('span')?.textContent})));
            result.scenes.push({stage,action,ms:performance.now()-start,requested:count,cards:drafts,status:await frame.locator('#tw-card-status').textContent(),
                error:await frame.locator('#tw-run-error').allTextContents()});
            return drafts;
        }
        const first=await snapshot('生成');
        const refill=frame.locator('#tw-refill');
        if (process.argv.includes('--use-refill') && await refill.isVisible()) {
            await refill.click();
            const next=await snapshot('手动补卡');
            assert.deepEqual(next.slice(0,first.length),first);
        }
    }
    async function body(stage,line,canonical){
        await setStage(stage);
        await frame.locator('#send_textarea').fill(line);
        const start=performance.now();
        await frame.evaluate(async canonical=>{
            const app=await import('/script.js');await app.Generate('normal');
            const c=window.fx(),i=c.chat.length-1;
            if(c.chat[i].is_user)throw Error('正文未生成');
            if(canonical){c.chat[i].mes=canonical;await c.eventSource.emit(c.eventTypes.MESSAGE_EDITED,i);}
        },canonical);
        result.scenes.push({stage,ms:performance.now()-start});
    }
    result.scenes=[];
    await cards('开场候选');
    if(sample){
        await body(fixtureName+'正文',sample.question,null);
        result.fixture={genre:fixtureName,greeting,question:sample.question};
        return;
    }
    if(complex){
        await body('第一条正文',question,null);
        const visible=await page.evaluate(()=>parent.result?.requests||window.result.requests);
        const wire=visible.filter(r=>['候选','审卡','正文'].includes(r.kind));
        assert.ok(wire.length>=3);
        for(const q of wire.filter(q=>q.kind!=='正文')) {
            assert.ok(q.messages.some(m=>m.content.includes('青篷船')),'缺开场船');
            assert.ok(!JSON.stringify(q.messages).includes('寄存号九七'),'泄露私语');
            assert.ok(!JSON.stringify(q.messages).includes('紫藤七号'),'泄露心声');
        }
        const role=wire.find(r=>r.kind==='正文');
        assert.ok(role.messages.some(m=>m.content.includes('青篷船')),'正文缺开场船');
        result.checks.push('混合开场经实际现场摘录进入双方请求，玩家未收到私语或心声');
        return;
    }
    await body('第一条正文',question,'芦青对小禾说：“'+speech+'”（心声：'+secret+'。）');
    await cards('刚收到回答的候选');
    await frame.waitForFunction(()=>Object.values(window.fx().chatMetadata.storyleaf.records).some(r=>r.status==='done'),null,{timeout:120000});
    result.ledger=await frame.evaluate(()=>Object.values(window.fx().chatMetadata.storyleaf.records).flatMap(r=>r.notes).map(({kind,value,quote,known})=>({kind,value,quote,known})));
    await body('接续正文','“好，我会按时还。请再告诉我刚才说的归还时间。”','芦青把铜钥匙交到小禾手里。芦青对小禾说：“明早在值班台还我。”');
    await setStage('最后一轮后台记事');
    await frame.waitForFunction(()=>Object.values(window.fx().chatMetadata.storyleaf.records).filter(r=>r.status==='done').length===2,null,{timeout:120000});
    result.finalLedger=await frame.evaluate(()=>Object.values(window.fx().chatMetadata.storyleaf.records).flatMap(r=>r.notes).map(({kind,value,quote,known})=>({kind,value,quote,known})));
    if(process.argv.includes('--full-key')){
        for (const [line,canonical] of [
            ['“能改在今晚还吗？”','芦青对小禾说：“可以，改在今晚。值班台不变。”'],
            ['“那我现在就放桌上？”','芦青对小禾说：“先别放桌上。我收回今晚的安排，改成后天在值班台亲手还我。”'],
            ['到了后天，小禾在值班台把铜钥匙交到芦青手里。','芦青对小禾说：“收到了，这次归还办完了。”']
        ]) {
            await body('钥匙 · '+line,line,canonical);
            await frame.waitForFunction(()=>{const c=window.fx(),r=c.chatMetadata.storyleaf.records[c.chat.at(-1).extra?.storyleaf?.id];return !!r;},null,{timeout:120000});
        }
        result.closed=await frame.evaluate(async()=>{
            const c=window.fx(),{storyStore}=await import('/scripts/extensions/third-party/Storyleaf/src/store.js');
            const store=storyStore(()=>c),snapshot=store.snapshot();
            const open=store.journal('总览',c.name1,c.name1,c.name2).groups.find(g=>g.title==='未完的事');
            return {pending:(open?.items||[]).map(n=>n.value),records:Object.values(c.chatMetadata.storyleaf.records).map(r=>({status:r.status,error:r.error,
                notes:r.notes.filter(n=>n.kind==='事项'||n.kind==='物品').map(n=>({floor:snapshot.lookup(n.source)?.index,phase:n.phase,kind:n.kind,value:n.value,quote:n.quote,current:snapshot.currentAt(n.id,c.name1,Infinity)}))}))};
        });
    }
    result.fixture={greeting,question,speech,secret};
};
