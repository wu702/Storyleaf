import {readerText} from './author.js';
import {outsideSpeech} from './context.js';
import {spokenInput} from './attribution.js';
import {taskLanguage} from './task-language.js';
export {taskLanguage};
export function languageGuide(rows=[],task='candidate',viewer='',instructionLanguage='zh') {
    // Even a first greeting without a verified memory can supply writing-system
    // hints. Keep the contents of a private opening out of the player's prompt.
    const recent=rows.slice(-6).filter(r=>!r.user||!r.generated).map(r=>({...r,text:spokenInput(r.text||'',r.name||'原作者',viewer)}));
    const instruction=/^(?:[（(]\s*)?(?:请(?:你)?(?:写|用|以|继续|接着|接写|续写|描写|让|代写)|(?:继续|接着|往下)(?:写|续写)|(?:续写|接写)(?:这|下一|人物|角色)|(?:please\s+)?(?:continue (?:the|this) scene|write (?:the|her|his|their) (?:next|reply)))/iu;
    const narrative=recent.map(r=>outsideSpeech(r.text||'').split(/(?<=[。！？.!?])|\n/u)
        .map(s=>s.trim()).filter(s=>s && !(r.user && instruction.test(s))).join(' '));
    const prose=narrative.findLast(t=>/\p{L}/u.test(t));
    const lastDialogue=recent.findLast(r=>!instruction.test((r.text||'').trim()));
    const sample=(prose||lastDialogue?.text||'').slice(0,1600);
    const scripts=[[/\p{Script=Han}/u,'汉字'],[/[\p{Script=Hiragana}\p{Script=Katakana}]/u,'假名'],
        [/\p{Script=Hangul}/u,'谚文'],[/\p{Script=Latin}/u,'拉丁字母'],[/\p{Script=Cyrillic}/u,'西里尔字母']];
    const hints=scripts.filter(([pattern])=>pattern.test(sample)).map(([,name])=>name);
    // Latin script alone cannot distinguish an English opening from a Spanish
    // one. Only share closed-class words, never names or story details.
    const grammar=sample.toLowerCase().match(/(?<!\p{L})(?:the|she|he|they|was|with|from|elle|les|avec|une|dans|il|gli|della|ella|los|las|una|con|que|der|die|das|mit|und|een|het|van|uma|com|não)(?!\p{L})/gu)||[];
    const examples=[...new Set(grammar)].slice(0,5);
    const cues=[['英语',['the','she','he','they','was','with','from']],['法语',['elle','les','avec','une','dans']],
        ['意大利语',['gli','della','il']],['西班牙语',['ella','los','las','una']],['德语',['der','die','das','mit','und']],
        ['荷兰语',['een','het','van']],['葡萄牙语',['uma','com','não']]];
    const languages=cues.filter(([,words])=>words.filter(w=>examples.includes(w)).length>=2);
    const language=hints.length===1 && hints[0]==='拉丁字母' && languages.length===1?languages[0][0]:'';
    if (instructionLanguage==='en') {
        const narrative = language==='英语'?'Use English for narration and option titles.':'Follow the language of the existing narration.';
        return narrative+' Keep each speaker’s established dialogue language and the user’s explicit language request. Keep quotations in the original language.';
    }
    if (task==='body') {
        return (language?'旁白沿用'+language+'。':'旁白沿用原文。')+
            '对白随说者的语言设定和本轮要求。';
    }
    return '旁白和候选标题沿用当前对话的叙述语言，开场沿用开场白。每句台词默认跟随当前对话；'
        +'角色卡、世界书、已说过的话或本轮要求若明确指定说话语言，按该说话人的设定写。'
        +'只有国籍或出身线索时，人物可随对象和情境使用当地语言或沿用当前对话语言。'
        +'个别外语台词可以保留，旁白继续沿用原文。本轮明确的语言要求优先。'
        +(hints.length?(prose?'最近旁白':'最近对话')+'使用的文字有'+hints.join('、')+'。':'')
        +(examples.length?'原文中的语法词有 '+examples.join(' / ')+'。':'')
        +(language?'本段动作、旁白和候选标题用'+language+'完整成句；台词直接使用说话人的指定语言。':'');
}

// Only an explicit writing instruction changes the speaking part. The player
// can address a character, quote a command, or narrate in first person normally.
export function requestsPlayerReply(text,player,character='') {
    if (!text || !player) return false;
    const command=outsideSpeech(spokenInput(text,player,''));
    const escape=name=>name.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
    const clause='(?:^|[。！？；，：、,.!?;:\\n（(]\\s*)(?:然后|接着|这次|本轮)?(?:请(?:你)?|麻烦(?:你)?|please\\s+)?';
    const controls=[];
    for (const [isPlayer,alias] of [[true,[player,'玩家','我']],[false,[character,'角色']]]) {
        const name='(?:'+[...new Set(alias.filter(Boolean))].map(escape).join('|')+')';
        const cn='(?:(?:代写|续写|写(?:出)?|让|替)\\s*'+name+
            '([^。！？；，,\\n]{0,36}?)(?:回答|答话|作答|回应|应答|回话|发言|台词|开口|说话|独白|行动|动作|怎么做|怎样做)|(?:以|用)\\s*'+name+
            '(?:自己)?的(?:口吻|身份|语气|视角)(?:来)?(?:回答|回应|写|说|作答))';
        const possessive=isPlayer?name+"['’]s|my|the player['’]s":name+"['’]s|the character['’]s";
        const en="(?:write\\s+(?:"+possessive+")\\s+(?:reply|response|dialogue)|(?:reply|respond|speak)\\s+as\\s+"+name+"(?=\\s|[.!?,]|$))";
        const pattern=new RegExp(clause+"(不要|别|禁止|勿|do not\\s+|don['’]t\\s+|never\\s+)?(?:"+cn+'|'+en+')','giu');
        for (const match of command.matchAll(pattern)) {
            if (match[1] && !isPlayer || /听(?:见|到|着)?|等(?:待)?|观察|看着|记录|复述/u.test(match[2]||'')) continue;
            controls.push({at:match.index,write:isPlayer && !match[1]});
        }
    }
    return controls.sort((a,b)=>a.at-b.at).at(-1)?.write??false;
}

// Use only phrases explicitly described as habitual in this character card.
export function characterPhrases(description='') {
    description=readerText(description);
    const declaration=/(?:口头禅|句尾|口癖|catchphrase)\s*(?:总是|总|常|习惯|惯用)?\s*(?:会说|常说|要说|带上|加上|说|用|是|为|带|加|[:：=]|is)?\s*[“「『"']?([^。！？；，、\n”」』"'.!?;]{2,18})(?=[”」』"'。！？；，、.!?;]|$)/giu;
    return [...new Set([...description.matchAll(declaration)].map(m=>m[1].trim()).filter(Boolean))];
}

// Presets choose their own message roles and may mix text with media. Apply
// card ownership to text parts while preserving other provider fields.
export function mapPromptText(messages,transform) {
    return messages.map(m=>{
        if (typeof m.content==='string') return {...m,content:transform(m.content)};
        if (!Array.isArray(m.content)) return m;
        return {...m,content:m.content.map(p=>typeof p?.text==='string'?{...p,text:transform(p.text)}:p)};
    });
}
export function scopeStorySetup(messages,scenario='',setup={}) {
    const openingClock=/((?:钟面|时钟|挂钟|墙上的钟|钟盘|钟)[^，。！？；\n]{0,10}?指(?:着|向|到|在)?)[ \t]*(?:[〇零一二两三四五六七八九十\d]{1,3}点(?:钟|整|半|一刻|三刻|[零一二三四五六七八九十\d]{1,3}分)?|\d{1,2}[:：]\d{2})/gu;
    const scenarioInTurn=(setup.currentClock || setup.sourceQuestion || setup.verbatim)?scenario.replace(openingClock,'$1当时的刻度'):scenario;
    const messagesInTurn=(setup.verbatim || setup.sourceQuestion)?messages.filter(m=>!['example_assistant','example_user'].includes(m.name)):messages;
    if (scenarioInTurn===scenario) return messagesInTurn;
    return messagesInTurn.map(m=>m.role==='system' && typeof m.content==='string' && m.content.includes(scenario) ?
        {...m,content:m.content.replace(scenario,()=> '开场背景（当前时刻以本轮现场为准）：'+scenarioInTurn)} : m);
}

export function scopePlayerReply(messages,player,owner,personality,samples=[],persona='',evidenceOnly=false) {
    const native="Write "+owner+"'s next reply in a fictional chat between "+owner+' and '+player+'.';
    const role='本轮代写'+player+'的回答。用'+player+'自己的声音。'+owner+'的卡片和示例只刻画'+owner+
        '；明确引述时点明说者，原词留在引语内，引语外接回'+player+'的口吻。示例对白只供辨认风格，剧情原话以已核证片段为据。';
    let placed=false;
    const output=messages.map(m=>{
        if (typeof m.content!=='string') return m;
        if (m.name==='example_assistant' || m.name==='example_user') {
            const {name,...rest}=m;
            return {...rest,role:'system',content:(name==='example_assistant'?owner:player)+'的示例台词：'+m.content};
        }
        if (m.role!=='system') return m;
        const lines=m.content.split('\n').map(line=>{
            if (line===native) {placed=true;return role;}
            if (personality && line.includes(personality)) return line.replace(personality,()=>evidenceOnly?'':owner+'的角色卡口吻：'+personality);
            return line;
        });
        return {...m,content:lines.join('\n')};
    });
    const signature=characterPhrases(evidenceOnly?'':personality).filter(p=>!persona.includes(p) && !samples.some(s=>s.text.includes(p)));
    const cues=(evidenceOnly?[]:samples).slice(0,2).map(s=>'第'+s.floor+'楼「'+s.text+'」').join('、');
    const writing=[placed?'本次执笔对象：'+player+'。':role,
        evidenceOnly && '回忆过去说过什么时，直接引语只能取自本次已核证的对应台词。转述者的概括保持间接转述，人物不自行补引号、时间和句尾。',
        cues && player+'已核证的近况措辞：'+cues+'。只参考表达方式。',
        signature.length && owner+'的固定用语是'+signature.map(p=>'「'+p+'」').join('、')+'；'+player+'自己的开头、句尾和转述用自己的词。只有点名直接引用'+owner+'时，引号内才照原话保留这些词。',
        '按'+player+'所知和玩家的要求写此刻的回应或行动。第一人称叙述中的“我”指'+player+'，引语中的“我”指实际开口的人。'].filter(Boolean).join(' ');
    const lastUser=output.findLastIndex(m=>m.role==='user');
    output.splice(lastUser<0?output.length:lastUser,0,{role:'system',content:writing});
    return output.filter(m=>m.role!=='system' || typeof m.content!=='string' || m.content.trim());
}
