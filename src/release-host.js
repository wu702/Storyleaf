import {hostUI,uiStatus,uiText} from './i18n.js';
import {projectPlayerPreset} from './preset-scope.js';
import {readerMessages,scopeProfileMessages} from './author.js';
import {writingBookEntry,writingCardFields,writingCardMessages} from './map-writing.js';
import {sharedCardFields} from './context.js';
import {mapPromptText,requestsPlayerReply,scopePlayerReply,scopeStorySetup} from './voice.js';
import {getRegexedString, regex_placement} from '/scripts/extensions/regex/engine.js';

// The events are public. Their relative ordering and the shared chat array
// are version-specific. Refuse unknown assembly code before passing it history.
const supported = new Map([
    // Upstream SillyTavern 1.19.1, 1.18.0 and TauriTavern Web Host 2.5.x.
    ['955c603d0bad84bac5a716f0818d85c2543e44d4c43878e0d63ef1e55ca91855','111c7f47945839e75b021e09bdbb112a54f0a9b7857d2b95435f573efc7cd9a5'],
    ['606762e1e36805a12429708defcafac7287a3df78393813bf460c53524a27403','e273b778269866d32b04eb4b378b3480556818e608af549282f55b2e9c544d38'],
    ['5bb5c211333b2be32b532e08186421b7b543152e04372b1d3e3e36fd3b290803','a288af109bd1ed729ebf1e20ddf84c6d7a45e2df1a631ea8267af7be5571c869'],
]);
async function fileHash(path) {
    const res=await fetch(path);
    if (!res.ok) throw Error('无法核对宿主文件');
    const digest=await crypto.subtle.digest('SHA-256',await res.arrayBuffer());
    return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}

export function installReleaseView(view,{context,on,stop,bias}) {
    function explainStop(error) {
        const locale=hostUI(context());
        toastr.error(uiText(locale,'叙笺已停止本次正文。')+uiStatus(locale,error.message));
    }
    const hashes=Promise.all(['/script.js','/scripts/world-info.js'].map(fileHash))
        .then(([main,wi])=>supported.get(main)===wi).catch(()=>false);
    let turn=null;
    function clear() {const previous=turn;turn=null;previous?.reader.abort();}
    on('GENERATION_STARTED',(type,args,dry)=>{
        if (dry) return;
        const c=context(), session=c.chatMetadata?.storyleaf;
        clear();
        if (!session || c.groupId) return;
        view.invalidate();
        turn={session,viewer:c.name2,player:c.name1,args,reader:new AbortController(),
            hadInput:!!document.querySelector('#send_textarea')?.value,submitted:null,assembly:null,projected:false,finishedScan:false};
    });
    on('MESSAGE_SENT',i=>{
        if (turn && !turn.assembly) turn.submitted=context().chat[i];
    });
    async function guard(rows,_size,abort,type) {
        const c=context();
        if (!c.chatMetadata?.storyleaf || c.groupId) return;
        const t=turn;
        try {
            const retry=type==='regenerate'||type==='swipe';
            const submitted=t?.submitted?.is_user && t.submitted===c.chat.at(-1);
            const normal=(type===undefined||type==='normal') && submitted;
            if (!t || !await hashes || !(normal||retry) || c.mainApi!=='openai' || t.assembly ||
                t.args?.quiet_prompt || t.args?.quietImage || c.chatCompletionSettings?.function_calling) {
                throw Error('需要匹配的原版宿主、普通单聊 Chat Completions 和本次明确发送的文字；请关闭工具调用。');
            }
            if (retry || !t.hadInput) {
                const inherited=bias('',type);
                if (inherited.promptBias && !inherited.isUserPromptBias) throw Error('本轮会继承旧消息的提示偏置。');
            }
            if (globalThis.__TAURITAVERN_HOST__) {
                const {loadAgentSystemSettings}=await import('/scripts/tauritavern/agent/agent-system-settings.js');
                if ((await loadAgentSystemSettings()).agentModeEnabled) throw Error('请关闭 Agent 模式。');
            }
            const sameActor=()=>{
                const live=context();
                return t===turn && t.session===live.chatMetadata.storyleaf && t.player===live.name1 && t.viewer===live.name2;
            };
            if (!sameActor()) throw Error('故事或人物视角已切换。');
            const instruction=normal?t.submitted:rows.findLast(m=>m.is_user);
            t.playerReply=c.name1!==c.name2 && requestsPlayerReply(instruction?.mes,c.name1,c.name2);
            await view.prepare?.(t.playerReply?c.name1:t.viewer,retry && !c.chat.at(-1)?.is_user?c.chat.length-1:Infinity,normal?t.submitted:null,t.reader.signal);
            if(!sameActor()) throw Error('故事或视角已改变');
            t.assembly=view.begin(false,t.playerReply?c.name1:undefined,c.name2);
            t.presetSources=view.presetSources?.(type||'normal')||[];
            t.history=rows;
            t.safe=t.assembly.project(rows,normal ? t.submitted : null,retry);
            // Both supported hosts build world-info search strings immediately
            // after interceptors return. Restrict this private working array
            // before the strings exist, then restore the narrative projection.
            rows.splice(0,rows.length,...t.assembly.scanHistory);
        } catch (e) {
            abort(true);
            if (t===turn) {clear();explainStop(e);}
        }
    }
    on('WORLDINFO_ENTRIES_LOADED',books=>{
        const t=turn;
        if (!t?.history || t.projected) return;
        // A restricted entry must not recursively activate a public one.
        for (const entries of Object.values(books||{})) {
            if (!Array.isArray(entries)) continue;
            for (let i=entries.length-1;i>=0;i--) {
                const entry=entries[i];
                if (!t.assembly.accept(entry)) {entries.splice(i,1);continue;}
                const projected=writingBookEntry(entry,t.playerReply?t.player:t.viewer);
                if (projected!==entry && !projected.content) entries.splice(i,1);
                else entries[i]=projected;
            }
        }
        t.history.splice(0,t.history.length,...t.safe);
        t.projected=true;
    });
    on('WORLDINFO_SCAN_DONE',scan=>{
        const t=turn;
        if (!t?.projected || scan.state.next!==0) return;
        t.finishedScan=false;
        try {
            for (const [id,entry] of scan.activated.entries) {
                const depth=entry.position===4 ? entry.depth??4 : null;
                const text=getRegexedString(entry.content,regex_placement.WORLD_INFO,{depth,isMarkdown:false,isPrompt:true});
                if (!t.assembly.accept(entry,text)) {
                    // Leave the activation, identity, recursion and timed effects in place.
                    scan.activated.entries.set(id,{...entry,content:''});
                }
            }
            t.finishedScan=true;
        } catch { t.invalid=true; }
    });
    on('WORLD_INFO_ACTIVATED',entries=>{
        if (turn?.assembly && entries.length && !turn.finishedScan) turn.invalid=true;
    });
    on('GENERATE_AFTER_DATA',(data,dry)=>{
        if (dry || !turn?.assembly) return;
        try {
            turn.assembly.assertCurrent();
            if (!turn.projected || turn.invalid) throw Error('世界书组装顺序变化。');
            const c=context();
            const rawFields=c.getCharacterCardFields?.()||{},viewer=turn.playerReply?turn.player:turn.viewer;
            const fields=writingCardFields(rawFields,viewer);
            data.prompt=writingCardMessages(data.prompt,rawFields,viewer);
            if (!turn.playerReply && turn.viewer!==c.name1 && fields.persona) {
                const shared=sharedCardFields({description:fields.persona},c.name1);
                data.prompt=mapPromptText(data.prompt,text=>text.replaceAll(fields.persona,()=>shared));
            }
            if (turn.playerReply) {
                data.prompt=projectPlayerPreset(data.prompt,turn.presetSources,{player:c.name1,character:c.name2});
                const publicFacts=sharedCardFields(fields,c.name2);
                const privateFields=[fields.description,fields.personality,fields.scenario,fields.mesExamples,fields.charDepthPrompt].filter(Boolean);
                data.prompt=data.prompt.filter(m=>!['example_user','example_assistant'].includes(m.name));
                data.prompt=mapPromptText(data.prompt,content=>{
                    for (const field of privateFields) content=content.replaceAll(field,'');
                    return content;
                }).filter(m=>m.role!=='system' || typeof m.content!=='string' || m.content.trim());
                turn.publicFacts=publicFacts;
            }
            data.prompt=scopeStorySetup(data.prompt,fields.scenario||'',turn.assembly.setup);
            if (turn.playerReply) {
                data.prompt=data.prompt.filter(m=>!['example_user','example_assistant'].includes(m.name));
                data.prompt=scopePlayerReply(data.prompt,c.name1,c.name2,'',turn.assembly.writingSamples,fields.persona||'',
                    turn.assembly.setup.verbatim || turn.assembly.setup.sourceQuestion);
            }
            // Some presets omit extension prompts or follow them with a role steer.
            // Keep the due cue and actor on the outgoing request, before an assistant prefill.
            data.prompt=scopeProfileMessages(data.prompt,fields);
            const guide=turn.assembly.setup.expression;
            if (guide) {
                // Move the generated block to the writing turn, keeping a single
                // copy even when the host merges extension and preset messages.
                data.prompt=data.prompt.map(m=>m.role==='system' && typeof m.content==='string' && m.content.includes(guide)?
                    {...m,content:m.content.replace(guide,'').trim()}:m)
                    .filter(m=>m.role!=='system' || typeof m.content!=='string' || m.content.trim());
            }
            const tail=data.prompt.at(-1);
            const at=tail?.role==='assistant' ? data.prompt.length-1 : data.prompt.length;
            const parts=[turn.publicFacts,turn.assembly.setup.profile,guide,turn.assembly.setup.turnWriting,turn.assembly.setup.terms].filter(Boolean);
            const text=parts.join('\n');
            data.prompt.splice(at,0,{role:'system',content:text});
            turn.tailSource={text,source:(turn.assembly.setup.profile||turn.publicFacts)?'叙笺 · 本轮执笔 / 人物设定摘录':'叙笺 · 本轮执笔与现场'};
            data.prompt=readerMessages(data.prompt);
            turn.outgoing=data.prompt.findLast(m=>m.role==='system')?.content;
        } catch (e) {
            data.prompt=[]; stop(); view.invalidate(); explainStop(e);
        }
    });
    on('CHAT_COMPLETION_SETTINGS_READY',dto=>{
        const setup=turn?.assembly?.setup;
        if (!setup || !turn.outgoing || !Array.isArray(dto.messages)) return;
        const matches=dto.messages.some(m=>typeof m.content==='string'?m.content.includes(turn.outgoing):
            Array.isArray(m.content) && m.content.some(p=>p.text?.includes(turn.outgoing)));
        if (!matches) return;
        // This is the provider DTO after native preset assembly, token trimming
        // and provider-specific transforms. Only this stage issues a receipt.
        try {dto.messages=readerMessages(dto.messages);turn.assembly.commit(dto.messages,[...turn.presetSources,turn.tailSource].filter(Boolean));}
        catch (error) {dto.messages=[];stop();view.invalidate();explainStop(error);return;}
        turn.outgoing=null;
        if (setup.bodyTokens) for (const key of ['max_tokens','max_completion_tokens']) {
            if (Number.isFinite(dto[key]) && dto[key]>0) dto[key]=Math.min(setup.bodyTokens,dto[key]);
        }
    },true);
    on('CHAT_CHANGED',()=>{if(turn?.assembly) stop();clear();});
    on('GENERATION_ENDED',clear);
    on('GENERATION_STOPPED',clear);
    globalThis.storyleafPerspectiveGuard=guard;
    return ()=>{clear();if(globalThis.storyleafPerspectiveGuard===guard) delete globalThis.storyleafPerspectiveGuard;};
}
