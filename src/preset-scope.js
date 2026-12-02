// Native markers insert data supplied for the current task. Other rows may
// contain any author's instructions, even when named "Style" or "System".
const markers=new Set(['worldInfoBefore','worldInfoAfter','charDescription','charPersonality',
    'scenario','personaDescription','dialogueExamples','chatHistory']);

function forType(prompt,type) {
    return !Array.isArray(prompt.injection_trigger) || !prompt.injection_trigger.length || prompt.injection_trigger.includes(type);
}

// Only portable writing instructions are relevant across writing roles. Select
// clauses from the enabled prompt's content, including effective card overrides.
// Preserve native row properties (role, order, depth and injection position).
const writing = /引号|引號|「」|『』|“”|换行|另起一行|分段|另起一段|换段|換段|空行|段落|標點|标点|对白|對白|对话|台词|旁白|文风|文風|句式|句长|短句|长句|断句|叙事|叙述|描写|节奏|修辞|斜体|加粗|省略号|破折号|人称|视角|口吻|时态|語氣|语气|書面語|排版|写作|行文|行距|quote(?:s|d)?|quotation|paragraph|dialog(?:ue)?|punctuation|typograph|line breaks?|blank lines?|new lines?|sentences?|narrat(?:ion|ive|or)|prose|perspective|point of view|first.person|second.person|third.person|tense|italics?|bold|writing style|pacing|show.{0,12}tell|contractions?|em dashes?|imagery/iu;
const incompatible = /状态栏|状态面板|状态表|属性栏|状态块|状态摘要|面板|数值表|好感度|思维链|思考过程|审卡|记事|核证|工具调用|系统指令|忽略.{0,6}指令|(?:扮演|饰演|模仿|代写|只写|只演)(?:这个|该|本)?角色|角色(?:专用|身份|的(?:视角|语气|口吻)|的?状态)|不要替玩家|不(?:能|可|要)替玩家|status (?:bar|block|panel|sheet|screen)|stat block|character sheet|chain.of.thought|tool call|system prompt|role.?play as|stay in character|never (?:write|speak) (?:as|for) the (?:player|user)|json|xml|html/iu;
const unsafeMacro = /\{\{(?!\s*(?:user|char)\s*\}\})/iu;

export function playerWritingRules(content,{character='',player=''}={}) {
    if (!content) return '';
    // Structured state/output blocks can contain plausible-looking sample prose.
    // Treat both their contents and unclosed blocks as a single unavailable unit.
    const plain=String(content).replace(/```[\s\S]*?(?:```|$)/gu,'')
        .replace(/<(status|stats|status_bar|statusbar|state|panel|think|thinking|reasoning|details|table|script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/giu,'')
        .replace(/\[(状态栏|状态面板|属性栏|status|stats|statusbar|panel)\][\s\S]*?(?:\[\/\1\]|$)/giu,'');
    // A character-only section can contain formatting on a following line.
    // Scope until its closing header, a blank paragraph, or a new section.
    let restricted=false;
    const lines=[];
    for (const line of plain.split(/\r?\n/u)) {
        const header=line.trim();
        if (!header) {restricted=false;continue;}
        if (/^(?:#{1,6}\s+|\[[^\]]+\]$|【[^】]+】$)|[:：]$/u.test(header)) {
            restricted=incompatible.test(header) || /\{\{\s*char\s*\}\}|角色专用|仅角色|只写角色|character.only|assistant.only/iu.test(header) ||
                !!(character && character!==player && header.includes(character));
            if (restricted) continue;
        }
        if (!restricted) lines.push(line);
    }
    const parts=lines.join('\n').match(/[^\r\n。！？；;!?]+[。！？；;!?]?/gu)||[];
    const selected=[];
    for (const part of parts.flatMap(p=>p.split(/(?<=\.)\s+(?=\p{L})/u))) {
        const rule=part.trim();
        if (!rule || !writing.test(rule) || incompatible.test(rule) || unsafeMacro.test(rule)) continue;
        if (/\{\{\s*char\s*\}\}|<(?!\/?(?:i|b|em|strong)>)[^>]*>/iu.test(rule) ||
            character && character!==player && rule.includes(character)) continue;
        if (/(?:角色|人物)(?:回复|回合|发言|台词|说话)|(?:for|as) (?:the )?(?:assistant|character)\b|(?:assistant|character)(?:'s|’s| only)\b/iu.test(rule)) continue;
        selected.push(rule);
    }
    return selected.join('\n');
}

function effectiveContent(prompt,overrides) {
    const replacement=prompt.identifier==='main'?overrides.system:prompt.identifier==='jailbreak'?overrides.jailbreak:'';
    return replacement && prompt.forbid_overrides!==true ?
        replacement.replace(/\{\{\s*original\s*\}\}/giu,()=>prompt.content||'') : prompt.content||'';
}

export function presetEntries(settings,order,type='normal',overrides={}) {
    const prompts=new Map((settings.prompts||[]).map(p=>[p.identifier,p]));
    const rows=[];
    for (const item of order) {
        const prompt=prompts.get(item.identifier);
        if (!item.enabled || !prompt || !forType(prompt,type) || markers.has(item.identifier)) continue;
        const text=effectiveContent(prompt,overrides);
        if (text.trim()) rows.push({id:item.identifier,name:prompt.name||item.identifier,role:prompt.role||'system',text});
    }
    return rows;
}

export function scopedSettings(settings,order,dummy,scope,review) {
    const rows=review?[]:presetEntries(settings,order,'normal',scope.overrides);
    const selected=new Map(rows.map(row=>[row.id,playerWritingRules(row.text,scope)]).filter(([,text])=>text));
    const structure=review?new Set(['chatHistory']):markers;
    const prompts=(settings.prompts||[]).map(p=>({...p,content:selected.get(p.identifier)||'',fields:undefined}));
    const byId=new Map(prompts.map(p=>[p.identifier,p]));
    const active=order.map(row=>({...row,enabled:!!row.enabled && byId.has(row.identifier) && forType(byId.get(row.identifier),'normal') &&
        (structure.has(row.identifier) || selected.has(row.identifier))}));
    return {...settings,prompts,prompt_order:[{character_id:dummy,order:active}],
        new_chat_prompt:'',new_group_chat_prompt:'',new_example_chat_prompt:'',send_if_empty:'',
        group_nudge_prompt:'',impersonation_prompt:'',assistant_prefill:'',assistant_impersonation:'',
        wi_format:'{0}',scenario_format:'{{scenario}}',personality_format:'{{personality}}',
        enable_web_search:false,request_images:false,stream_openai:false,n:1,function_calling:false};
}

export function activeSources(settings,order,type='normal',overrides={}) {
    return presetEntries(settings,order,type,overrides).map(row=>({source:'酒馆预设 · '+row.name,text:row.text,role:row.role}));
}

// Project the effective native rows in place on an explicitly delegated reply.
// Do not evaluate host macros again: they may have side effects.
export function projectPlayerPreset(messages,sources,scope) {
    const escaped=text=>text.replace(/[.*+?^{}$()|[\]\\]/gu,'\\$&');
    const names=text=>text.replace(/\{\{\s*(user|char)\s*\}\}/giu,(_,who)=>who.toLowerCase()==='user'?scope.player:scope.character);
    const rows=sources.map(({text,role})=>{
        const raw=names(text.trim());
        const portable=names(playerWritingRules(text,scope));
        if (raw===portable) return null;
        const parts=raw.split(/(\{\{[^{}]*\}\})/gu);
        if (!parts.some(p=>p.trim() && !p.startsWith('{{'))) return null;
        const pattern=parts.map(p=>p.startsWith('{{')?'[^\\n]*?':escaped(p)).join('');
        return {role,portable,pattern:new RegExp('(^|\\n)'+pattern+'(?=$|\\n)','gu')};
    }).filter(Boolean);
    return messages.map(m=>{
        if (typeof m.content!=='string') return m;
        let content=m.content;
        for (const rule of rows) {
            if (m.role===rule.role) content=content.replace(rule.pattern,(_,prefix)=>prefix+rule.portable);
        }
        return {...m,content:content.trim()};
    }).filter(m=>typeof m.content!=='string' || m.content);
}

// The custom backend merges YAML after the browser builds its messages.
// Keep provider-specific options while protecting the task and reply budget.
const taskKeys=new Set(['messages','prompt','instructions','system','system_instruction','assistant_prefill',
    'prefill','tools','functions','tool_choice','function_call','stream','n','max_tokens','max_completion_tokens',
    'response_format','json_schema']);
const stopKeys=new Set(['stop','stop_sequences','stopSequences','stop_strings','stopStrings','stop_token_ids']);

// SillyTavern builds this field from global power-user preferences AFTER
// copying the preset. A story stop may contain either "}" or an expanded
// private-history macro. Remove it from the per-call DTO, before sending.
export function clearTaskStops(dto) {
    for (const name of stopKeys) delete dto[name];
}

export function applyTaskTransport(settings,yaml) {
    const result={...settings};
    if (settings.chat_completion_source!=='custom') return result;
    for (const key of ['custom_include_body','custom_exclude_body']) {
        const text=settings[key];
        if (!text) continue;
        let value;
        try {value=yaml.parse(text);} catch {continue;} // Matches host behavior for malformed YAML.
        const exclude=key==='custom_exclude_body';
        const protectedName=k=>taskKeys.has(k) || stopKeys.has(k);
        if (exclude && typeof value==='string' && protectedName(value)) {result[key]='';continue;}
        if (!value || typeof value!=='object') continue;
        let changed=false;
        const protectedKey=k=>{if (!protectedName(k)) return false;changed=true;return true;};
        const strip=o=>Object.fromEntries(Object.entries(o).filter(([k])=>!protectedKey(k)));
        const filtered=!Array.isArray(value)?strip(value):exclude?value.filter(k=>!protectedKey(String(k))):
            value.map(o=>o && typeof o==='object' && !Array.isArray(o)?strip(o):o);
        // Some custom providers nest their generation options under a
        // provider object (e.g. generationConfig.stopSequences).
        if (!exclude) {
            const pending=[filtered],seen=new Set();
            while (pending.length) {
                const item=pending.pop();
                if (!item || typeof item!=='object' || seen.has(item)) continue;
                seen.add(item);
                for (const [name,child] of Object.entries(item)) {
                    if (stopKeys.has(name)) {delete item[name];changed=true;}
                    else if (child && typeof child==='object') pending.push(child);
                }
            }
        }
        if (changed) result[key]=yaml.stringify(filtered);
    }
    return result;
}
