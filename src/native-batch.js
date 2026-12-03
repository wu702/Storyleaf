import {hostUI,uiText} from './i18n.js';
import {taskApiConnection,requestCustomCompletion} from './custom-api.js';
import {readerMessages,readerText} from './author.js';
import {normalizeCandidateReview} from './candidate-review.js';
import {yaml} from '/lib.js';
import {wireSourceLabels} from './evidence.js';
import {activeSources,applyTaskTransport,clearTaskStops,scopedSettings} from './preset-scope.js';
import * as completion from '/scripts/openai.js';
import {parseModelReply} from './model.js';
import {accountStorage} from '/scripts/util/AccountStorage.js';
import {getStringHash} from '/scripts/utils.js';
import {Popup} from '/scripts/popup.js';

// Host-approved proxy destinations are stored per account and URL. The
// headless assembler produces a payload without running the interactive sender.
export async function confirmProxy(url,context) {
    if (!url) return;
    const target=new URL(url);
    const key='Proxy_SkipConfirm_'+getStringHash(url);
    if (accountStorage.getItem(key)==='true') return;
    const message=document.createElement('p');
    const locale=hostUI(context);
    message.textContent=uiText(locale,'本批将通过酒馆预设的反向代理发送请求：{url}',{url:target.href});
    if (!await Popup.show.confirm(uiText(locale,'连接到代理'),message)) throw Error('代理连接已取消');
    accountStorage.setItem(key,'true');
}

// History macros receive only the extracts already selected for this player.
function visibleHistory(data) {
    const floors=new Map();
    for (const item of [...data.current,...data.latestExchange]) {
        const text=item.utterance || item.fragment || item.fact || item.gist;
        if (!text || !item.author) continue;
        if (!floors.has(item.floor)) floors.set(item.floor,{name:item.author,parts:new Set()});
        floors.get(item.floor).parts.add(item.speaker && item.speaker!==item.author ?
            item.speaker+(data.promptLocale==='en'?' said: ':'说：')+text : text);
    }
    // A missing extract still has a turn. Otherwise lastCharMessage (or
    // lastUserMessage) falls back to an older exchange in a native preset.
    for (const turn of data.exchangeTurns||[]) {
        if (!floors.has(turn.floor)) floors.set(turn.floor,{name:turn.author,
            parts:new Set([data.promptLocale==='en'?'[No visible excerpt for turn '+turn.floor+'.]':
                '[叙笺材料说明：第'+turn.floor+'楼没有可用的'+turn.role+'言行摘录。]'])});
    }
    return Array.from(floors).sort(([a],[b])=>a-b).map(([,row])=>({
        role:row.name===data.player?'user':'assistant',name:row.name,content:[...row.parts].join('\n'),
    }));
}

// The preset's stock main instruction is expanded by the host for the
// character. In a player batch the same slot has a different writing task.
function candidateRole(data) {
    if (data.promptLocale==='en') return Array.isArray(data.cards)?
        'Review each possible reply by '+data.player+' against the supplied evidence.':
        'Draft possible next replies by '+data.player+'. The other participant is '+data.character+'.';
    return Array.isArray(data.cards)?'本轮只核对'+data.player+'的候选草稿，按审卡任务逐张给出判断。':
        '本轮为玩家'+data.player+'起草下一次可选回应。行动者是'+data.player+'，'+data.character+'是对话中的另一方。';
}
function candidateRoles(messages,data,role) {
    const native="Write "+data.character+"'s next reply in a fictional chat between "+data.character+' and '+data.player+'.';
    let found=false;
    const scoped=readerMessages(messages).map(m=>{
        if (m.role!=='system' || typeof m.content!=='string' || !m.content.includes(native)) return m;
        const lines=m.content.split('\n').map(line=>{
            if (line.trim()!==native) return line;
            found=true;return role;
        });
        return {...m,content:lines.join('\n')};
    });
    return found?scoped:[{role:'system',content:role},...scoped];
}

const currentOrder=()=>completion.promptManager?.getPromptOrderForCharacter(completion.promptManager.activeCharacter)||[];
// Read the same raw overrides as the two supported hosts. The draft's private
// assembler expands permitted macros against the selected player's evidence.
function cardOverrides(c) {
    const card=c.characters?.[c.characterId]?.data||{}, prefs=c.powerUserSettings||{};
    return {system:prefs.prefer_character_prompt?readerText(c.chatMetadata?.system_prompt||card.system_prompt||''):'',
        jailbreak:prefs.prefer_character_jailbreak?readerText(card.post_history_instructions||''):''};
}
export function currentPresetSources(c,type) {
    return c.mainApi==='openai'?activeSources(c.chatCompletionSettings,currentOrder(),type,cardOverrides(c)):[];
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

function capturePreset(c,custom) {
    if ((!custom && c.mainApi!=='openai') || !completion.promptManager) throw Error('原生预设组装需要 Chat Completions 连接');
    const source=structuredClone(c.chatCompletionSettings);
    // Assemble portable chat messages. Custom transport sends only these messages,
    // model, sampling temperature and budget to the separately selected endpoint.
    if (custom) Object.assign(source,{chat_completion_source:'openai',openai_model:custom.model,reverse_proxy:'',proxy_password:''});
    const settings=applyTaskTransport(source,yaml);
    const order=structuredClone(currentOrder());
    const dummy=completion.promptManager.configuration.promptOrder.dummyId;
    const scope={player:c.name1,character:c.name2,overrides:cardOverrides(c)};
    const draftSettings=scopedSettings(settings,order,dummy,scope,false);
    const reviewSettings=scopedSettings(settings,order,dummy,scope,true);
    const formatting={};
    for (const key of ['experimental_macro_engine','collapse_newlines','pin_examples','persona_description_position','persona_description_depth','persona_description_role',
        'prefer_character_prompt','prefer_character_jailbreak','context','instruct','sysprompt','reasoning']){
        if (c.powerUserSettings?.[key]!==undefined) formatting[key]=structuredClone(c.powerUserSettings[key]);
    }
    const hasHistory=order.some(e=>e.enabled && e.identifier==='chatHistory' &&
        completion.promptManager.shouldTrigger(completion.promptManager.getPromptById(e.identifier),'normal'));
    const connection=completion.getChatCompletionModel(settings);
    return {draftSettings,reviewSettings,formatting,hasHistory,connection};
}
const batchRoutes=new WeakMap();
export function startCandidateBatch(c,onRequest,presetSnapshot) {
    const custom=taskApiConnection(c);
    presetSnapshot??=capturePreset(c,custom);
    if (batchRoutes.has(presetSnapshot) && batchRoutes.get(presetSnapshot)!==custom) throw Error('模型连接已更改，请重新生成。');
    batchRoutes.set(presetSnapshot,custom);
    const {draftSettings,reviewSettings,formatting,hasHistory,connection}=presetSnapshot;
    const enabled=new Set(draftSettings.prompt_order[0].order.filter(row=>row.enabled).map(row=>row.identifier));
    const overrides={systemPromptOverride:'',jailbreakPromptOverride:''};
    const mobile=typeof completion.assembleOpenAIChatCompletionPrompt==='function';
    let scope;
    const stop=new AbortController();
    const onStop=()=>stop.abort();
    c.eventSource.on(c.eventTypes.GENERATION_STOPPED,onStop);
    return {
        presetSnapshot,
        cancel:onStop,
        async ask(system,data,budget,guard,retryFormat=true,retryFit=true) {
            const review=Array.isArray(data.cards);
            const taskSettings=review?reviewSettings:draftSettings;
            const history=visibleHistory(data);
            const packet={...data};
            const relevantWorld=(data.authorReference?.world||[]).filter(w=>w.position===4?hasHistory:
                enabled.has(w.position===1?'worldInfoAfter':'worldInfoBefore')).sort((a,b)=>(a.order??100)-(b.order??100));
            const world=review?[]:relevantWorld;
            const character=(!review && enabled.has('charDescription'))?data.authorReference?.character||'':'';
            const personaPosition=formatting.persona_description_position??0;
            const persona=(!review && personaPosition===0 && enabled.has('personaDescription'))?data.persona||'':'';
            const extensionPrompts={};
            const addDepth=(key,value,depth,role)=>{extensionPrompts[key]={value,depth:depth??4,role:role??0,position:1,scan:false};};
            if (review) {
                if (data.authorReference) packet.authorReference={...data.authorReference,
                    character:enabled.has('charDescription')?data.authorReference.character:'',world:relevantWorld};
                if (personaPosition===9 || (personaPosition===0 && !enabled.has('personaDescription')) ||
                    (personaPosition===4 && !hasHistory)) delete packet.persona;
            } else {
                // Hand the facts to their native slots once. A disabled marker
                // must not be resurrected by a copy inside the user's JSON.
                delete packet.authorReference;
                if (personaPosition===0 || personaPosition===4 || personaPosition===9) delete packet.persona;
                if (personaPosition===4 && data.persona && hasHistory) addDepth('storyleaf_persona',data.persona,
                    formatting.persona_description_depth,formatting.persona_description_role);
                world.filter(w=>w.position===4 && hasHistory).forEach((w,i)=>addDepth('storyleaf_world_'+i,w.text,w.depth,w.role));
            }
            const material=JSON.stringify(packet);
            const worldAt=position=>world.filter(w=>(w.position??0)===position).map(w=>w.text).join('\n');
            const inputs={...overrides,name2:data.character,charDescription:character,
                charPersonality:'',scenario:'',worldInfoBefore:enabled.has('worldInfoBefore')?worldAt(0):'',
                worldInfoAfter:enabled.has('worldInfoAfter')?worldAt(1):'',extensionPrompts,messageExamples:[],
                messages:[{role:'user',content:material}],type:'normal',allowToolCalls:false,
                quietPrompt:hasHistory?system:system+'\n'+material};
            const config={...taskSettings,openai_max_tokens:Math.min(budget,taskSettings.openai_max_tokens||budget)};
            const spec={settings:config,model:connection,inputs,history,formatting,player:data.player,character:data.character,persona};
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
                await confirmProxy(config.reverse_proxy,c);
                dto=await (await scope).assemble(spec);
            }
            guard();
            clearTaskStops(dto);
            const role=candidateRole(data);
            dto.messages=candidateRoles(dto.messages||[],data,role);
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
            if (!custom) await confirmProxy(dto.reverse_proxy,c);
            guard();
            if (taskApiConnection(c)!==custom) throw Error('模型连接已更改，请重新生成。');
            const field=review?'decisions':'cards';
            const phase=field==='decisions'?'审卡':data.repair?'补写':'起草';
            const sources=activeSources(config,config.prompt_order[0].order);
            for (const [text,source] of [[role,'叙笺 · 本轮身份'],[inputs.quietPrompt,'叙笺 · '+phase],
                [material,'叙笺 · 本轮素材'],[inputs.charDescription,'角色卡 · 公开设定'],[spec.persona,'玩家设定 · 本轮取用'],
                [inputs.worldInfoBefore,'世界书 · 本轮取用'],[inputs.worldInfoAfter,'世界书 · 本轮取用']]) {
                if (text) sources.push({text,source});
            }
            const writing=sources.filter(s=>s.source.startsWith('酒馆预设 · ') && s.text && dto.messages.some(m=>
                typeof m.content==='string' ? m.content.includes(s.text) : Array.isArray(m.content) && m.content.some(p=>p.text?.includes(s.text))))
                .map(({source,text})=>({source,text}));
            const finished=onRequest?.(phase+(retryFormat?'':'格式重试'),data,dto.messages,wireSourceLabels(dto.messages,sources),writing);
            let reply;
            try {
                if (custom) reply=await requestCustomCompletion(c,custom,dto.messages,config.openai_max_tokens,stop.signal,{temperature:dto.temperature});
                else {
                    const response=await fetch('/api/backends/chat-completions/generate',{method:'POST',headers:c.getRequestHeaders(),
                        body:JSON.stringify(dto),signal:stop.signal});
                    if (!response.ok) throw Error('候选模型请求失败（HTTP '+response.status+'）');
                    reply=await response.json();
                }
            } catch (error) {
                if (!(error instanceof SyntaxError)) throw error;
                throw new SyntaxError('酒馆接口返回了无效的 JSON 响应（'+phase+'）');
            } finally {finished?.(reply?.usage??reply?.usageMetadata);}
            try {
                const parsed=parseModelReply(c,reply,field);
                return field==='decisions'?normalizeCandidateReview(parsed,data.cards,data.previousOptions,data):parsed;
            } catch(error) {
                if (!(error instanceof SyntaxError) || !retryFormat) throw error;
                guard();
                const needed=field==='decisions'?'每个保留项填 action、effect；重复给出 P/C 编号。':'';
                const retry=data.promptLocale==='en'?'Return a single valid JSON object containing '+field+'. Escape quotes and newlines inside strings.':
                    '请重新输出唯一的 JSON 对象，包含 '+field+' 数组；字符串中的引号和换行按 JSON 转义。'+needed;
                try {
                    const recovered=await this.ask(system+'\n'+retry,data,budget,guard,false);
                    return {...recovered,requestFormatErrors:(recovered.requestFormatErrors||0)+1};
                } catch(again) {
                    if(again instanceof SyntaxError) again.requestFormatErrors=(again.requestFormatErrors||1)+1;
                    throw again;
                }
            }
        },
        dispose() {stop.abort();c.eventSource.removeListener(c.eventTypes.GENERATION_STOPPED,onStop);scope?.then(s=>s.dispose(),()=>{});}
    };
}
