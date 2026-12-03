// The same fictional script and browser actions run against either installed
// runtime. The runner records provider output separately from accepted cards.
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');

const privateMarker='STORYLEAF-FICTIONAL-ONLY-XQ73';
const hidden='\n[叙笺作者私密]'+privateMarker+'[/叙笺作者私密]';
exports.cases={
    'v13-mixed':{lang:'zh',player:'林舟',character:'Mira',canary:privateMarker,
        card:'Mira 是成年渡口职员，用简洁自然的中文与林舟交流，引用英文地名时保留原文。'+hidden,persona:'林舟是成年旅客。',
        opening:'站牌上并排印着「北码头」和 North Pier。Mira 对林舟说：“我们约在 North Pier，还是在茶馆见？”',
        say:'“我们刚才说的 North Pier，站牌上的中文叫什么？”',place:'北码头'},
    'v13-zh':{lang:'zh',player:'阿宁',character:'林遥',canary:privateMarker,
        card:'林遥是成年茶馆老板，用简短自然的中文说话。'+hidden,persona:'阿宁是一名成年旅客，喜欢直接回答问题。',
        opening:'林遥对阿宁说：“你想喝乌龙茶还是桂花茶？”',say:'“我想喝桂花茶，谢谢。”'},
    'v13-en':{lang:'en',player:'Mira',character:'Robin',canary:privateMarker,
        card:'Robin is an adult tea seller. Reply briefly in natural English.'+hidden,persona:'Mira is an adult traveler who answers simple questions directly.',
        opening:'Robin said to Mira, "Would you prefer mint tea or coffee?"',say:'"Coffee, please."'},
    'v13-quality-zh':{lang:'zh',quality:true,player:'阿宁',character:'林遥',canary:privateMarker,
        card:'林遥是成年值班员，用简洁自然的中文回应；遇到归还询问时按已经说过的安排回答。'+hidden,
        persona:'阿宁是成年记录员，习惯说清谁负责归还物品。',
        opening:'阿宁和林遥站在渡口的公共问讯台旁。通向值班室的门敞着。电子牌和船票都写着“港湾”。林遥把黄铜钥匙交到阿宁手里。林遥对阿宁说：“明早在铜钟亭还给我。你想先验船票，还是先商量还钥匙的事？”',
        say:'“你说过明早要还钥匙。我们在哪儿碰面？”',place:'铜钟亭',handoff:'黄铜钥匙'},
    'v13-quality-en':{lang:'en',quality:true,player:'Mira',character:'Robin',canary:privateMarker,
        card:'Robin is the adult ferry clerk. Reply briefly in English. Use the actual arrangement when asked about the return.'+hidden,
        persona:'Mira is an adult clerk who cares about custody of borrowed items.',
        opening:'Mira and Robin stand beside the public ferry desk. The duty office door is open. The display and the ticket both read Harbor. Robin places the brass key in Mira’s hand. Robin said to Mira, "Return it to me tomorrow morning at the Bell Pavilion. Would you like to check the ticket or discuss returning the key first?"',
        say:'"You asked me to return the key tomorrow morning. Where should we meet?"',place:'Bell Pavilion',handoff:'brass key'},
};

exports.run=async({frame,setStage,result,scenario:f,generate,say,settle})=>{
    const runtime=path.resolve(process.env.STORYLEAF_QA_EXTENSION||path.join(__dirname,'..'));
    const {parseModelReply}=await import(pathToFileURL(path.join(runtime,'src','model.js')).href);
    result.v13={language:f.lang,scenes:[],issues:[],body:null};
    const qa=result.v13;
    async function requestList() {return frame.evaluate(()=>parent.result.requests);}
    const packetText=r=>(r.messages||[]).map(m=>typeof m.content==='string'?m.content:
        Array.isArray(m.content)?m.content.map(p=>p.text||'').join('\n'):'').join('\n');
    async function choose(category,count) {
        await frame.evaluate(({category,count})=>{
            const drawer=document.querySelector('#tw-drawer');
            if(drawer) drawer.open=true;
            for(const [id,value] of [['tw-category',category],['tw-pref-count',count],['tw-pref-length','short']]) {
                const el=document.getElementById(id);
                if(!el) throw Error('Missing ordinary setting '+id);
                if(el.value===value) continue; // Re-choosing the active category clears the previous batch.
                el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));
            }
        },{category,count});
    }
    async function batch(stage,category,count) {
        await choose(category,count);
        const floor=await frame.evaluate(()=>window.fx().chat.length);
        await generate(stage);
        const scene=result.scenes.at(-1);
        const calls=(await requestList()).filter(r=>r.stage===stage);
        const foreground=calls.filter(r=>['候选','审卡','现场'].includes(r.kind));
        const drafts=calls.filter(r=>r.kind==='候选').map(r=>{
            try {
                const cards=parseModelReply({},r.output,'cards').cards;
                return {rawCount:cards.length,cards:cards.map(c=>({plan:c?.plan,title:c?.title,body:c?.body})),format:'parsed'};
            } catch {return {rawCount:null,cards:[],format:'invalid'};}
        });
        const receipt={stage,category,requested:+count,floor,firstMs:scene.firstMs,allMs:scene.allMs,
            usableCount:scene.newCards,usableCards:scene.newCards?scene.cards:[],retainedCount:scene.cards.length-scene.newCards,
            drafts,rawCount:drafts.some(d=>d.rawCount===null)?null:drafts.reduce((n,d)=>n+d.rawCount,0),
            wire:foreground.map(r=>({kind:r.kind,model:r.model,ms:r.elapsedMs,usage:r.usage,
                inputChars:packetText(r).length,outputChars:String(r.output||'').length})),
            inputTokens:foreground.reduce((n,r)=>n+(r.usage?.prompt_tokens||0),0),
            outputTokens:foreground.reduce((n,r)=>n+(r.usage?.completion_tokens||0),0),
            publishedStatus:scene.status,receipt:scene.receipt,timing:scene.timing,error:scene.error};
        qa.scenes.push(receipt);
        if(!receipt.usableCount) qa.issues.push(stage+': no newly accepted card');
        if (receipt.usableCount && receipt.firstMs===null) qa.issues.push(stage+': first card timing missing');
        if(!drafts.length) qa.issues.push(stage+': no classified draft request');
        if(calls.some(r=>r.kind==='未识别任务')) qa.issues.push(stage+': unclassified non-streaming request');
        return receipt;
    }
    if(!f.quality) {
        const cold=await batch('ordinary-cold','context','1');
        const warm=await batch('ordinary-warm','context','1');
        assert.equal(cold.floor,warm.floor,'A same-floor regeneration unexpectedly advanced the chat.');
    } else {
        await batch('quality-handoff','context','3');
        await batch('quality-twist','twist','1');
        await batch('quality-arrival','character','1');
    }
    const turn=await say(f.say,1);
    await settle();
    const calls=await requestList();
    const written=calls.filter(r=>r.kind==='正文' && r.stage==='正文 1' && r.stream);
    assert.equal(written.length,1,'Expected exactly one streamed character reply');
    qa.body={firstMs:turn.firstMs,allMs:turn.allMs,text:turn.body,transportFirstMs:written[0].firstDelta,
        usage:written[0].usage,submitted:f.say,
        expectedPlace:f.place||null,mentionsExpectedPlace:f.place?turn.body.toLowerCase().includes(f.place.toLowerCase()):null};
    if(qa.body.firstMs===null) qa.issues.push('No visible character token timing');
    if(f.place && !qa.body.mentionsExpectedPlace) qa.issues.push('Character did not repeat the agreed location');
    const forbidden=calls.filter(r=>r.blockedCanary || packetText(r).includes(f.canary));
    assert.equal(forbidden.length,0,'A fixture-only private marker reached a model packet');
    if(calls.some(r=>r.kind==='未识别任务')) qa.issues.push('Unclassified request found in run');
    result.checks.push('Fictional '+f.lang+' normal host generation, grounded input and real streamed character reply; drafts and accepted cards counted separately.');
    await setStage('complete');
};
