import {readerText,readerMessages} from './author.js';
import * as completion from '/scripts/openai.js';
import {parseModelReply} from './model.js';
import {accountStorage} from '/scripts/util/AccountStorage.js';
import {getStringHash} from '/scripts/utils.js';
import {Popup} from '/scripts/popup.js';

// Host-approved proxy destinations are stored per account and URL. The
// headless assembler produces a payload without running the interactive sender.
async function confirmProxy(url) {
    if (!url) return;
    const target=new URL(url);
    const key='Proxy_SkipConfirm_'+getStringHash(url);
    if (accountStorage.getItem(key)==='true') return;
    const message=document.createElement('p');
    message.textContent='本批将通过酒馆预设的反向代理发送请求：'+target.href;
    if (!await Popup.show.confirm('连接到代理',message)) throw Error('代理连接已取消');
    accountStorage.setItem(key,'true');
}

// History macros receive only the extracts already selected for this player.
function visibleHistory(data) {
    const floors=new Map();
    for (const item of [...data.current,...data.latestExchange]) {
        const text=item.utterance || item.fragment || item.fact || item.gist;
        if (!text || !item.author) continue;
        if (!floors.has(item.floor)) floors.set(item.floor,{name:item.author,parts:new Set()});
        floors.get(item.floor).parts.add(item.speaker && item.speaker!==item.author ? item.speaker+'说：'+text : text);
    }
    // A missing extract still has a turn. Otherwise lastCharMessage (or
    // lastUserMessage) falls back to an older exchange in a native preset.
    for (const turn of data.exchangeTurns||[]) {
        if (!floors.has(turn.floor)) floors.set(turn.floor,{name:turn.author,
            parts:new Set(['[叙笺材料说明：第'+turn.floor+'楼没有可用的'+turn.role+'言行摘录。]'])});
    }
    return Array.from(floors).sort(([a],[b])=>a-b).map(([,row])=>({
        role:row.name===data.player?'user':'assistant',name:row.name,content:[...row.parts].join('\n'),
    }));
}

async function desktopScope(c) {
    const frame=document.createElement('iframe');
    frame.hidden=true;
    frame.src=new URL('./desktop-scope.html',import.meta.url).href;
    const loaded=new Promise((resolve,reject)=>{
        frame.onload=resolve;
        frame.onerror=()=>reject(Error('桌面预设组装器加载失败'));
    });
    document.body.append(frame);
    try {
        await loaded;
        const scope=await frame.contentWindow.storyleafScope;
        if (!scope) throw Error('桌面预设组装器未就绪');
        scope.setCountTokens(async (url,body)=>{
            const response=await fetch(url,{method:"POST",headers:c.getRequestHeaders(),body});
            if (!response.ok) throw Error("宿主计数失败");
            return response.json();
        });
        return {assemble:scope.assemble,dispose:()=>frame.remove()};
    } catch(e) {frame.remove();throw e;}
}

export function startCandidateBatch(c,onRequest) {
    if (c.mainApi!=='openai') throw Error('原生预设组装需要 Chat Completions 连接');
    const settings=structuredClone(c.chatCompletionSettings);
    const active=completion.promptManager.activeCharacter;
    const order=structuredClone(completion.promptManager.getPromptOrderForCharacter(active));
    const dummy=completion.promptManager.configuration.promptOrder.dummyId;
    settings.prompt_order=[{character_id:dummy,order}];
    const card=c.characters?.[c.characterId]?.data || {};
    const formatting={};
    for (const key of ['experimental_macro_engine','collapse_newlines','pin_examples','persona_description_position',
        'prefer_character_prompt','prefer_character_jailbreak','context','instruct','sysprompt','reasoning']){
        if (c.powerUserSettings?.[key]!==undefined) formatting[key]=structuredClone(c.powerUserSettings[key]);
    }
    const overrides={
        systemPromptOverride:readerText(c.powerUserSettings?.prefer_character_prompt ? c.chatMetadata?.system_prompt || card.system_prompt : ''),
        jailbreakPromptOverride:readerText(c.powerUserSettings?.prefer_character_jailbreak ? card.post_history_instructions : ''),
    };
    const hasHistory=order.some(e=>e.enabled && e.identifier==='chatHistory' &&
        completion.promptManager.shouldTrigger(completion.promptManager.getPromptById(e.identifier),'normal'));
    const connection=completion.getChatCompletionModel(settings);
    const mobile=typeof completion.assembleOpenAIChatCompletionPrompt==='function';
    let scope;
    const stop=new AbortController();
    const onStop=()=>stop.abort();
    c.eventSource.on(c.eventTypes.GENERATION_STOPPED,onStop);
    return {
        cancel:onStop,
        async ask(system,data,budget,guard,retryFormat=true,retryFit=true) {
            const history=visibleHistory(data);
            const material=JSON.stringify(data);
            const inputs={...overrides,name2:data.character,charDescription:data.authorReference?.character||'',
                charPersonality:'',scenario:'',worldInfoBefore:'',worldInfoAfter:'',extensionPrompts:{},messageExamples:[],
                messages:[...history,{role:'user',content:material}].reverse(),type:'normal',allowToolCalls:false,
                quietPrompt:hasHistory?system:system+'\n'+material};
            const config={...settings,openai_max_tokens:Math.min(budget,settings.openai_max_tokens||budget),
                stream_openai:false,n:1,function_calling:false};
            const world=data.authorReference?.world || [];
            inputs.worldInfoBefore=world.filter(w=>w.position===0).map(w=>w.text).join('\n');
            inputs.worldInfoAfter=world.filter(w=>w.position===1).map(w=>w.text).join('\n');
            const spec={settings:config,model:connection,inputs,history,formatting,player:data.player,character:data.character,persona:data.persona||''};
            let dto;
            if (mobile) {
                const {MacroEnvBuilder}=await import('/scripts/macros/engine/MacroEnvBuilder.js');
                const asMessage=row=>({parts:row?[{type:'text',text:row.content}]:[]});
                const macro=MacroEnvBuilder.createSessionContext({messageCount:history.length,lastMessage:asMessage(history.at(-1)),
                    lastUserMessage:asMessage(history.findLast(r=>r.role==='user')),lastAssistantMessage:asMessage(history.findLast(r=>r.role==='assistant'))},
                    {variables:{local:{},global:{}}});
                Object.assign(macro.names,{user:spec.player,char:spec.character,group:spec.character,groupNotMuted:spec.character});
                Object.assign(macro.settings,formatting);
                macro.engine=formatting.experimental_macro_engine?'new':'legacy';
                Object.assign(macro.character,{description:inputs.charDescription,persona:spec.persona,
                    personaPosition:formatting.persona_description_position??0,
                    charPrompt:overrides.systemPromptOverride||'',charInstruction:overrides.jailbreakPromptOverride||''});
                const assembly=await completion.assembleOpenAIChatCompletionPrompt({settings:config,model:connection,generationType:'normal',agentMode:false,promptInputs:inputs,macroContext:macro});
                dto=assembly.chatCompletionPayload;
            } else {
                scope ??= desktopScope(c);
                await confirmProxy(config.reverse_proxy);
                dto=await (await scope).assemble(spec);
            }
            guard();
            const contains=value=>dto.messages?.some(m=>typeof m.content==='string' && m.content.includes(value));
            if (!contains(material) || !contains(system.split('\n')[0])) {
                // The host reserves its completion budget before placing history.
                // Try one smaller completion allowance before making any HTTP
                // generation request. A missing task or a still-missing packet fails closed.
                if (retryFit && hasHistory && !contains(material) && contains(system.split('\n')[0]) && config.openai_max_tokens>512) {
                    const reserve=Math.max(512,Math.floor(config.openai_max_tokens/2));
                    return this.ask(system,data,reserve,guard,retryFormat,false);
                }
                const missing=[!contains(material) && '素材',!contains(system.split('\n')[0]) && '任务提示'].filter(Boolean);
                throw Error('原生预设组装时缺少'+missing.join('和')+'，请检查预设及上下文预算');
            }
            dto.messages=readerMessages(dto.messages);
            await confirmProxy(dto.reverse_proxy);
            guard();
            const field=Array.isArray(data.cards)?'decisions':'cards';
            const phase=field==='decisions'?'审卡':data.repair?'补写':'候选';
            const finished=onRequest?.(phase+(retryFormat?'':'格式重试'));
            let reply;
            try {
                const response=await fetch('/api/backends/chat-completions/generate',{method:'POST',headers:c.getRequestHeaders(),
                    body:JSON.stringify(dto),signal:stop.signal});
                if (!response.ok) throw Error('候选模型请求失败（HTTP '+response.status+'）');
                reply=await response.json();
            } catch (error) {
                if (!(error instanceof SyntaxError)) throw error;
                throw Error('酒馆接口返回了无效的 JSON 响应（'+phase+'）');
            } finally {finished?.();}
            try {
                return parseModelReply(c,reply,field);
            } catch(error) {
                if (!(error instanceof SyntaxError) || !retryFormat) throw error;
                guard();
                return this.ask(system+'\n请重新输出唯一的 JSON 对象，包含 '+field+' 数组；字符串中的引号和换行按 JSON 转义。',data,budget,guard,false);
            }
        },
        dispose() {stop.abort();c.eventSource.removeListener(c.eventTypes.GENERATION_STOPPED,onStop);scope?.then(s=>s.dispose(),()=>{});}
    };
}
