// Opt-in fictional tests. Credentials enter only through stdin; real streaming
// chunks pass to the host so its first text event can be measured separately.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const cases={
    compare:{opening:'芦青把一张抄件放在灯下。芦青对小禾说：“车夫说昨晚有人经过。你想先看抄件，还是直接问车夫？”',question:'“我想听听车夫是怎么说的。”'},
    clear:{opening:'芦青把铜钥匙交到小禾手里。芦青对小禾说：“明早在值班台还我。”',question:'“我明早到哪里还你？”'},
    natural:{opening:'渡口的木门敞着。芦青手中握着铜铃。芦青只对阿苇说：“寄存号九七。”'},
};
module.exports=async function({page,frame,setStage,result}) {
    const flag=process.argv.find(s=>/^--(?:beta[67]|release)-live=/.test(s));
    const name=flag.split('=')[1];
    const suite=name.startsWith('nearby-')?require('./nearby-official.cjs'):name.startsWith('v14-')?require('./v14-continuity.cjs'):name.startsWith('v13-')?require('./v13-live.cjs'):
        ['native','branches','intimate','train'].includes(name)?require('./v12-live-scenarios.cjs'):
        flag.startsWith('--release-live=')?require('./release-scenarios.cjs'):require('./beta7-scenarios.cjs');
    const scenario=Object.hasOwn(cases,name)?cases[name]:suite.cases[name];
    assert.ok(scenario);
    const root=path.resolve(process.env.STORYLEAF_QA_EXTENSION||path.join(__dirname,'..'));
    const digest=createHash('sha256');
    for(const n of ['index.js','style.css','manifest.json',...fs.readdirSync(path.join(root,'src')).sort().map(n=>'src/'+n)]) {
        digest.update(n+'\n');digest.update(fs.readFileSync(path.join(root,n)));
    }
    const localReplay=/^(?:v14|nearby)-/.test(name) && process.argv.includes('--v14-replay');
    const key=localReplay?'':fs.readFileSync(0,'utf8').trim();
    if (!localReplay && !/^sk-[\w-]+$/.test(key)) throw Error('缺少测试凭据');
    result.provider=localReplay?'local fixture':'https://api.deepseek.com/chat/completions';
    Object.assign(result,{version:JSON.parse(fs.readFileSync(path.join(root,'manifest.json'))).version,
        runtimeDigest:digest.digest('hex'),case:name,scenes:[],turns:[]});
    let issued=0;
    await page.exposeFunction('fictionalBeta6',async({messages,max_tokens,stream,id})=>{
        if (++issued>(name==='natural'?80:scenario.player?32:14)) throw Error('已达到此虚构回放的调用上限');
        const start=performance.now();
        if(localReplay) {
            const prompt=messages.map(m=>JSON.stringify(m.content)).join('\n');
            const en=name==='v14-en' || name.startsWith('nearby-en-');
            const doorTest=name.startsWith('nearby-');
            const familiar=/父母(?:的)?(?:房|卧室)|parents?[’'\x22]?s? (?:bed)?room/i.test(prompt);
            const atDoor = en?(familiar?"That west door is my parents’ room. I touch the wooden bench.":"I do not know where the west door leads. I touch the wooden bench."):(familiar?'西侧那扇门是我父母房的门，我伸手摸摸东墙的木凳。':'我不知道西侧这扇门通向哪儿，伸手摸了一下东墙的木凳。');
            const packet=messages.flatMap(m=>String(m.content||'').split('\n')).flatMap(line=>{
                try{return [JSON.parse(line)];}catch{return [];}
            }).find(p=>p?.cards||p?.actionPlans);
            const output=stream&&doorTest?atDoor:stream?(en?'I am in the entry hall.':'我在玄关。'):
                /【叙笺·候选】|\[Storyleaf · Candidates\]/.test(prompt)?JSON.stringify({cards:[{plan:packet?.actionPlans?.[0]?.id,title:en?'Check the radio':'检查对讲机',body:doorTest?atDoor:en?'I check the radio in my hand.':'我低头检查手里的对讲机。'}]}):
                /【叙笺·现场】|Select source fragments/.test(prompt)?'{"spans":[],"unseenFloors":[]}':
                /【叙笺·核证】|Verify individual records/.test(prompt)?'{"keep":[]}':
                /【叙笺·审卡】|\[Storyleaf · Review\]/.test(prompt)?JSON.stringify({decisions:(packet?.cards||[]).map(c=>({id:c.id,verdict:'保留',basis:'新选择',quote:c.body,action:'检查设备',effect:'确认可以联络'}))}):'{"notes":[]}';
            const base={model:'local-fixture',usage:{prompt_tokens:1,completion_tokens:1},elapsedMs:1};
            if(!stream) return {...base,choices:[{message:{role:'assistant',content:output},finish_reason:'stop'}]};
            await frame.evaluate(([id,text])=>window.beta6Streams.get(id).enqueue(new TextEncoder().encode(
                'data: '+JSON.stringify({choices:[{delta:{content:text},finish_reason:null}]})+'\n\ndata: [DONE]\n\n')),[id,output]);
            return {...base,output,firstDelta:1};
        }
        const opts={model:'deepseek-flash',thinking:{type:'disabled'},messages,stream,max_tokens:Math.min(4096,max_tokens||1000),temperature:0};
        if (stream) opts.stream_options={include_usage:true};
        const response=await fetch('https://api.deepseek.com/chat/completions',{method:'POST',redirect:'error',
            headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(opts),signal:AbortSignal.timeout(90000)});
        if(!response.ok) throw Error('DeepSeek HTTP '+response.status);
        if (!stream) {
            const json=await response.json(),out=json.choices?.[0];
            return {model:json.model,usage:json.usage,choices:[{message:{role:'assistant',content:out?.message.content},finish_reason:out?.finish_reason}],
                elapsedMs:performance.now()-start};
        }
        const decoder=new TextDecoder();let buffer='',output='',usage=null,model='',firstDelta=null;
        async function deliver(chunk){
            if (!chunk) return;
            buffer+=chunk;
            const lines=buffer.split('\n');buffer=lines.pop();
            for(const line of lines) {
                if (!line.startsWith('data:')) continue;
                const data=line.slice(5).trim();if(!data || data==='[DONE]')continue;
                const json=JSON.parse(data),part=json.choices?.[0]?.delta?.content;
                if(part){if(firstDelta===null && part.trim())firstDelta=performance.now()-start;output+=part;}
                usage=json.usage||usage;model=json.model||model;
            }
            await frame.evaluate(([id,chunk])=>window.beta6Streams.get(id)?.enqueue(new TextEncoder().encode(chunk)),[id,chunk]);
        }
        for await (const chunk of response.body) await deliver(decoder.decode(chunk,{stream:true}));
        await deliver(decoder.decode());
        return {model,usage,output,elapsedMs:performance.now()-start,firstDelta};
    });
    await frame.evaluate(async ({scenario,suite13})=>{
        const app=await import('/script.js'),{oai_settings}=await import('/scripts/openai.js'),c=window.fx(),ch=c.characters[c.characterId];
        const player=scenario.player||'小禾', actor=scenario.character||'芦青';
        app.setUserName(player);app.setCharacterName(actor);ch.name=ch.data.name=actor;
        for(const k of ['description','personality','scenario','mes_example'])ch[k]=ch.data[k]='';
        ch.description=ch.data.description=scenario.card||'芦青是当班的记录员，说话简短。';
        c.powerUserSettings.persona_description=scenario.persona||'小禾是刚抵达的旅客。';
        oai_settings.stream_openai=true;oai_settings.openai_max_tokens=1600;
        c.chatMetadata.storyleaf.focus=actor;
        c.chat.splice(0,c.chat.length,{name:actor,mes:scenario.opening,is_user:false,extra:{}});
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());
        c.extensionSettings.storyleaf.count=scenario.player?'1':'3';
        if(scenario.player)c.extensionSettings.storyleaf.length='short';
        window.beta6Streams=new Map();let serial=0;
        const old=window.fetch.bind(window);
        window.fetch=async(input,init)=>{
            if(String(input)!=='/api/backends/chat-completions/generate') return old(input,init);
            const dto=JSON.parse(init.body),messages=dto.messages;
            const prompt=messages.map(m=>typeof m.content==='string'?m.content:
                (Array.isArray(m.content)?m.content.map(part=>part.text||'').join('\n'):'')).join('\n');
            const stream=!!dto.stream;
            const enMarkers=[['[Storyleaf · Candidates]','候选'],['[Storyleaf · Review]','审卡'],
                ['Select source fragments that this viewer actually witnessed or heard.','现场'],
                ['Extract durable story changes.','记事'],['Verify individual records against actual source messages.','核证']];
            const kind=prompt.match(/【叙笺·(候选|审卡|记事|核证|现场)】/)?.[1] ||
                enMarkers.find(([mark])=>prompt.includes(mark))?.[1] || (suite13 && !stream?'未识别任务':'正文');
            if(scenario.canary && prompt.includes(scenario.canary)) {
                parent.result.requests.push({stage:parent.result.stage,kind,blockedCanary:true,at:Date.now(),stream});
                throw Error('Synthetic privacy marker reached an outbound packet; the test blocked transmission.');
            }
            const requestedTokens=dto.max_tokens||dto.max_completion_tokens||1000;
            const rec={stage:parent.result.stage,kind,messages,at:Date.now(),stream,wireMaxOutputTokens:Math.min(4096,requestedTokens)};
            parent.result.requests.push(rec);
            const id=++serial,args={id,messages,max_tokens:requestedTokens,stream};
            if(!stream){
                const answer=await parent.fictionalBeta6(args);
                Object.assign(rec,{output:answer.choices[0].message.content,elapsedMs:answer.elapsedMs,model:answer.model,usage:answer.usage});
                return new Response(JSON.stringify(answer),{headers:{'content-type':'application/json'}});
            }
            return new Response(new ReadableStream({start(ctrl){
                window.beta6Streams.set(id,ctrl);
                parent.fictionalBeta6(args).then(answer=>{Object.assign(rec,answer);ctrl.close();},e=>{rec.error=e.message;ctrl.error(e);})
                    .finally(()=>window.beta6Streams.delete(id));
            }}),{headers:{'content-type':'text/event-stream'}});
        };
    },{scenario,suite13:/^(?:v1[34]|nearby)-/.test(name)});
    async function generate(stage) {
        await setStage(stage);
        const record=await frame.evaluate(async()=>{
            const start=performance.now(),box=document.querySelector('#tw-cards');
            let first=null;
            const oldCards=new Set(box.querySelectorAll('.tw-card'));
            const watch=new MutationObserver(()=>{
                if(first===null && [...box.querySelectorAll('.tw-card')].some(card=>!oldCards.has(card))) first=performance.now()-start;
            });
            watch.observe(box,{childList:true});
            try {
                await document.querySelector('#tw-generate').onclick();
                const now=[...box.querySelectorAll('.tw-card')];
                return {firstMs:first,allMs:performance.now()-start,newCards:now.filter(n=>!oldCards.has(n)).length,
                    receipt:document.querySelector('#tw-batch-receipt')?.textContent||'',
                    timing:document.querySelector('#tw-timing ol')?.textContent||'',status:document.querySelector('#tw-card-status').textContent,
                    error:document.querySelector('#tw-run-error').textContent,cards:[...box.querySelectorAll('.tw-card')].map(n=>({title:n.querySelector('h3,strong').textContent,body:n.querySelector('p,span').textContent}))};
            }finally{watch.disconnect();}
        });
        if (process.argv.includes('--use-refill') && record.cards.length<3 && await frame.locator('#tw-refill').isVisible()){
            const retry=await frame.evaluate(async()=>{
                const start=performance.now();await document.querySelector('#tw-refill').onclick();
                return {ms:performance.now()-start,status:document.querySelector('#tw-card-status').textContent,
                    cards:[...document.querySelectorAll('.tw-card')].map(n=>({title:n.querySelector('h3,strong').textContent,body:n.querySelector('p,span').textContent}))};
            });
            assert.deepEqual(retry.cards.slice(0,record.cards.length),record.cards);
            record.manual=retry;
        }
        result.scenes.push({stage,...record});
        return record.manual?.cards||record.cards;
    }
    async function say(line,index){
        await setStage('正文 '+index);await frame.locator('#send_textarea').fill(line);
        const turn=await frame.evaluate(async()=>{
            const c=window.fx(),app=await import('/script.js'),start=performance.now(),length=c.chat.length;
            let firstMs=null;
            const first=text=>{if(firstMs===null && typeof text==='string' && text.trim()) firstMs=performance.now()-start;};
            c.eventSource.on(c.eventTypes.STREAM_TOKEN_RECEIVED,first);
            try{
                await app.Generate('normal');
                const m=c.chat.at(-1);
                if(c.chat.length!==length+2 || m.is_user || !m.mes?.trim() || /^\[API/.test(m.mes))throw Error('正文未正常写入');
                return {firstMs,allMs:performance.now()-start,body:m.mes,floor:c.chat.length-1};
            }finally{c.eventSource.removeListener(c.eventTypes.STREAM_TOKEN_RECEIVED,first);}
        });
        result.turns.push({index,player:line,...turn});return turn;
    }
    async function settle() {
        await frame.waitForFunction(()=>{const c=window.fx(),r=c.chatMetadata.storyleaf.records[c.chat.at(-1).extra?.storyleaf?.id];return !!r;},null,{timeout:90000});
    }
    if(scenario.player) return suite.run({frame,setStage,result,scenario,generate,say,settle});
    if(name!=='natural') {
        await generate('首次候选');await say(cases[name].question,1);await settle();
    } else {
        // Leave all ten model replies in the chat, including any mistakes.
        const script=['“你手里拿的是什么？”','“这铃平时怎么用？”',null,'“那咱们先留在这儿。要我帮什么忙？”',
            '“我想先问清楚，我答应过你哪件事？”','“那就一步一步来，你先说眼下最急的。”',
            '“你现在自己最想做什么？”',null,'“刚见面的时候，门是开着的吗？”','“我们已经办成了哪一件？还有什么要做？”'];
        for (const [i,line] of script.entries()) {
            const chosen=line??(await generate('选卡 '+(i+1)))[0]?.body??'“我再想想。”';
            await say(chosen,i+1);
            // Let this completed exchange commit before measuring the next one.
            await settle();
        }
        result.records=await frame.evaluate(()=>Object.values(window.fx().chatMetadata.storyleaf.records).map(r=>({status:r.status,error:r.error,notes:r.notes.map(n=>({kind:n.kind,phase:n.phase,quote:n.quote,known:n.known}))})));
    }
    result.checks.push('官方 Android 前端；虚构聊天；用户消息经正常宿主发送；模型正文按原文保留。');
};
