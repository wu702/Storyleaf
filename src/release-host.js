import {readerMessages} from './author.js';
import {sharedCardFields} from './context.js';
import {requestsPlayerReply,scopePlayerReply,scopeStorySetup} from './voice.js';
import {getRegexedString, regex_placement} from '/scripts/extensions/regex/engine.js';

// The events are public. Their relative ordering and the shared chat array
// are version-specific. Refuse unknown assembly code before passing it history.
const supported = new Map([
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
    const hashes=Promise.all(['/script.js','/scripts/world-info.js'].map(fileHash))
        .then(([main,wi])=>supported.get(main)===wi).catch(()=>false);
    let turn=null;
    function clear() { turn=null; }
    on('GENERATION_STARTED',(type,args,dry)=>{
        if (dry) return;
        const c=context(), session=c.chatMetadata?.storyleaf;
        if (!session || c.groupId) {clear();return;}
        view.invalidate();
        turn={session,viewer:session.focus?.trim()||c.name2,player:c.name1,args,
            hadInput:!!document.querySelector('#send_textarea')?.value,submitted:null,assembly:null,projected:false,finishedScan:false};
    });
    on('MESSAGE_SENT',i=>{
        if (turn && !turn.assembly) turn.submitted=context().chat[i];
    });
    async function guard(rows,_size,abort,type) {
        const c=context();
        if (!c.chatMetadata?.storyleaf || c.groupId) return;
        try {
            const t=turn;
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
            if (t!==turn || t.session!==c.chatMetadata.storyleaf || t.player!==c.name1 ||
                t.viewer!==(t.session.focus?.trim()||c.name2)) throw Error('故事或人物视角已切换。');
            const instruction=normal?t.submitted:rows.findLast(m=>m.is_user);
            t.playerReply=c.name1!==c.name2 && requestsPlayerReply(instruction?.mes,c.name1);
            t.assembly=view.begin(false,t.playerReply?c.name1:undefined);
            t.history=rows;
            t.safe=t.assembly.project(rows,normal ? t.submitted : null,retry);
        } catch (e) {
            abort(true); clear(); toastr.error('叙笺已停止本次正文。'+e.message);
        }
    }
    on('WORLDINFO_ENTRIES_LOADED',()=>{
        const t=turn;
        if (!t?.history || t.projected) return;
        // chatForWI already owns its strings. Replace only the working array.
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
            if (!turn.projected || turn.invalid) throw Error('世界书组装顺序变化。');
            const c=context();
            const fields=c.getCharacterCardFields?.()||{};
            if (!turn.playerReply && turn.viewer!==c.name1 && fields.persona) {
                const shared=sharedCardFields({description:fields.persona},c.name1);
                data.prompt=data.prompt.map(m=>m.role==='system' && typeof m.content==='string' ?
                    {...m,content:m.content.replaceAll(fields.persona,()=>shared)}:m);
            }
            const otherActor=turn.playerReply || turn.viewer!==c.name2;
            if (otherActor) {
                const publicFacts=sharedCardFields(fields,c.name2);
                const privateFields=[fields.description,fields.personality,fields.scenario,fields.mesExamples].filter(Boolean);
                data.prompt=data.prompt.filter(m=>!['example_user','example_assistant'].includes(m.name)).map(m=>{
                    if (m.role!=='system' || typeof m.content!=='string') return m;
                    let content=m.content;
                    for (const field of privateFields) content=content.replaceAll(field,'');
                    if (!turn.playerReply) {
                        const native="Write "+c.name2+"'s next reply in a fictional chat between "+c.name2+" and "+c.name1+".";
                        content=content.split('\n').map(line=>line===native?'本轮从'+turn.viewer+'的视角接写。':line).join('\n');
                    }
                    return {...m,content};
                }).filter(m=>m.role!=='system' || typeof m.content!=='string' || m.content.trim());
                turn.publicFacts=publicFacts;
            }
            data.prompt=scopeStorySetup(data.prompt,fields.scenario||'',turn.assembly.setup);
            if (turn.playerReply) {
                data.prompt=data.prompt.filter(m=>!['example_user','example_assistant'].includes(m.name));
                data.prompt=scopePlayerReply(data.prompt,c.name1,c.name2,fields.personality,turn.assembly.writingSamples,fields.persona||'',
                    turn.assembly.setup.verbatim || turn.assembly.setup.sourceQuestion);
            }
            // Some presets omit extension prompts or follow them with a role steer.
            // Keep the due cue and actor on the outgoing request, before an assistant prefill.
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
            data.prompt.splice(at,0,{role:'system',content:[turn.publicFacts,guide,turn.assembly.setup.turnWriting].filter(Boolean).join("\n")});
            data.prompt=readerMessages(data.prompt);
            if (turn.assembly.setup.bodyTokens) turn.outgoing=data.prompt.findLast(m=>m.role==='system')?.content;
            turn.assembly.commit();
        } catch (e) {
            data.prompt=[]; stop(); view.invalidate(); toastr.error('叙笺已停止本次正文。'+e.message);
        }
    });
    on('CHAT_COMPLETION_SETTINGS_READY',dto=>{
        const setup=turn?.assembly?.setup;
        if (!setup?.bodyTokens || !turn.outgoing || !Array.isArray(dto.messages) || !dto.messages.some(m=>m.role==='system' && typeof m.content==='string' && m.content.includes(turn.outgoing))) return;
        for (const key of ['max_tokens','max_completion_tokens']) {
            if (Number.isFinite(dto[key]) && dto[key]>0) dto[key]=Math.min(setup.bodyTokens,dto[key]);
        }
    });
    on('CHAT_CHANGED',()=>{if(turn?.assembly) stop();clear();});
    on('GENERATION_ENDED',clear);
    on('GENERATION_STOPPED',clear);
    globalThis.storyleafPerspectiveGuard=guard;
    return ()=>{if(globalThis.storyleafPerspectiveGuard===guard) delete globalThis.storyleafPerspectiveGuard;};
}
