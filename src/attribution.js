import {readerText} from './author.js';
import {requestsPlayerReply} from './voice.js';

const escaped=name=>name.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
const quoted=/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/gu;
const clause=/[。！？；.!?\n]/u;
const remoteRanges=new WeakMap();
// The 对 in 对讲机 names a device. The addressee of a transmitted utterance
// comes from the actual vocative or the person called, just as on a phone.
export function remoteSpeech(row) {
    if (remoteRanges.has(row)) return remoteRanges.get(row);
    const out=[];
    for (const match of row.text.matchAll(quoted)) {
        const prefix=row.text.slice(0,match.index).split(/[。！？.!?；;\n”」』"]/u).at(-1).trim();
        if (!prefix || prefix.length>180 || !/对讲机|无线电|手机|电话|通话器|通讯器|\b(?:radio|walkie[ -]talkie|phone|intercom)\b/iu.test(prefix) ||
            /听说|回忆|想象|如果|假如|打算|转述|听见|录音|remember|heard that|imagine|if |recording/iu.test(prefix)) continue;
        const speaker=/^(我|I\b)/iu.test(prefix)?row.name:prefix.startsWith(row.name)?row.name:'';
        if (!speaker || !/(?:问|说|道|喊|呼叫|呼唤|答|回应|开口)[^。！？]{0,30}[：:,，]?\s*$|\b(?:ask(?:s|ed)?|sa(?:id|ys?)|call(?:ed|s)?|radio(?:s|ed)?|tell(?:s)?|told|repl(?:y|ies|ied)|speak(?:s)?|spoke)\b/iu.test(prefix)) continue;
        const quote=match[0].slice(1,-1),start=match.index+1;
        const before=/[向给对](?!讲机)([\p{L}’'-]{1,25}?)(?:发问|问道?|说道?|喊道?|呼叫|答道?)[：:,，]?\s*$|给([\p{L}’'-]{1,24}?)打(?:了)?电话[^，,。！？]{0,8}$|\b(?:ask(?:ed|s)?|calls?|tells?|told|radio(?:ed|s)?|to)\s+([A-Z][\p{L}’'-]+)(?:\s+(?:over|on|by|using|through)\b.*)?[,:\s]*$/u.exec(prefix);
        const vocative=/^(?:(?:hey|hi|hello)\s+)?([\p{L}’'-]{1,24})\s*[,，:：]/iu.exec(quote)?.[1];
        const target=before?.slice(1).find(Boolean)||vocative||'';
        if (!target || /^(我|你|嗯|喂|好|那个|I|you|yes|well|hello|hey|okay|so)$/iu.test(target)) continue;
        out.push({speaker,target,quote,start,channel:prefix.match(/对讲机|无线电|手机|电话|通话器|通讯器|\b(?:radio|walkie[ -]talkie|phone|intercom)\b/iu)[0]});
    }
    remoteRanges.set(row,out);return out;
}
// Handle a directly addressed line without inferring its audience from the
// two host roles. Reported, conditional and nested speech stays with the reader.
function englishSpeech(row) {
    const result=[];
    const spoken=/(?:^|(?<=[.!?。！？\n])|(?<=[.!?]["”]))\s*([\p{Lu}][\p{L}’'-]*)\s+(?:(?:said|says|whispered|whispers)\s+(?:only\s+)?to|told|tells)\s+([\p{Lu}][\p{L}’'-]*)\s*[,:]\s*(?:"([^"\n]+)"|“([^”\n]+)”)/gu;
    for (const m of row.text.matchAll(spoken)) {
        const before=row.text.slice(0,m.index);
        if ((before.match(/"/gu)?.length||0)%2 || (before.match(/“/gu)?.length||0)>(before.match(/”/gu)?.length||0)) continue;
        if (['He','She','They','You','We','Someone'].includes(m[1]) || ['I','You','Someone','Him','Her','Them'].includes(m[2])) continue;
        const quote=m[3]||m[4];
        result.push({speaker:m[1]==='I'?row.name:m[1],target:m[2],quote,start:m.index+m[0].lastIndexOf(quote),
            private:/whisper|only to/iu.test(m[0].slice(0,m[0].indexOf(quote)))});
    }
    return result;
}
const namedConversation=/(?:^|(?<=[。！？；\n])|(?<=[。！？；][”」』]))\s*([\p{Script=Han}〔〕]{2,10}?)(?:又|接着|随后|只|单独)?(?:贴(?:在|着)([\p{Script=Han}〔〕]{2,10}?)耳(?:边|畔)|对([\p{Script=Han}〔〕、]{2,24}?))(?:低声|轻声|小声)?(?:说(?:道)?|耳语|道|答道)[:：，,]?\s*“([^”]+)”/gu;

// A displayed inscription or direction has an explicit audience. Keep the
// entire act and its wording together; the quotation need not be spoken.
export function shownMaterial(row) {
    const out=[];
    if(!row.text.includes('当面')) return out;
    const quotedRanges=[...row.text.matchAll(quoted)];
    const pattern=/(?:^|(?<=[。！？；\n]))([\p{Script=Han}]{1,6}?)当面(?:指给|拿给|展示给)([\p{Script=Han}]{1,6}?)看[：:]\s*(“[^”\n]{1,200}”|「[^」\n]{1,200}」)/gu;
    for(const m of row.text.matchAll(pattern)) {
        if(quotedRanges.some(q=>q.index<m.index && m.index<q.index+q[0].length) ||
            /若|如|假|听|据|曾|想|没|未|别|有人|某人|[他她你]/u.test(m[1]+m[2])) continue;
        const known=[m[1],m[2]].map(n=>n==='我'?row.name:n);
        out.push({start:m.index,quote:m[0],subject:known[0],known});
    }
    return out;
}

// An unindexed player turn can still supply the player's own words. Keep
// only a complete standalone line, or a quotation explicitly spoken by the
// player. Narrative, recalled speech, and other people's inner lives stay out.
export function ownTurnUtterance(row) {
    const text=row.text.trim();
    if (!row.user || text.length>600 || /[\r\n<>\[\]【】（）()]/u.test(text)) return '';
    const quoted=/^(?:“([^“”]+)”|「([^「」]+)」|"([^"]+)")$/u;
    const standalone=quoted.exec(text);
    if (standalone) return standalone.slice(1).find(Boolean);
    const speech=new RegExp('(?:^|[。！？])\\s*(?:我|'+escaped(row.name)+')(?:低声|轻声|小声|随口|开口)?(?:说(?:道)?|问(?:道)?|答(?:道)?)\\s*[：:]\\s*(“[^“”]+”|「[^「」]+」|"[^"]+")$','u').exec(text);
    if (speech && !/[“”「」"『』]/u.test(text.slice(0,speech.index))) return quoted.exec(speech[1]).slice(1).find(Boolean);
    const bare=/^(?:[\p{Script=Han}]{1,12}[，,])?[\p{Script=Han}]{1,36}(?:吧|吗|呢|么)[。！？?!]?$/u.test(text);
    return bare && !/心想|暗想|心里|心底|默念|听说|据说|[说问答]道|写道|[他她](?:说|问|想)/u.test(text)?text:'';
}

// A player can put their own short action before a quoted commitment. Keep
// the exact declaration, independently of whether the ledger model calls it
// an intention, a choice, or a speech. Third-party voices remain unassigned.
export function playerDeclaration(row,submittedTo) {
    if (!row.user || !row.name || row.text.length>1200 || readerText(row.text)!==row.text) return;
    const match=/^([^“”「」『』"\n]{0,160}?)\s*(?:“([^“”]+)”|「([^「」]+)」|『([^『』]+)』|"([^"]+)")\s*$/u.exec(row.text.trim());
    if (!match) return;
    const lead=match[1].trim(),quote=match.slice(2).find(Boolean);
    if (!quote || quote.length>280 || !/(?:我(?:已(?:经)?)?(?:决定|决心)|今后我|以后我|从(?:今天|今|此).{0,8}我|\bI(?:'ve| have)? (?:decided|resolve|commit)|\bfrom now on[, ]+I\b|\bI (?:will no longer|won't .{1,32} again)\b)/iu.test(quote)) return;
    if (/[?？]|假如|假设|如果|我没(?:有)?决定|我还没决定|if I|haven't decided/iu.test(quote)) return;
    if (lead && (!new RegExp('^(?:我|I\\b|'+escaped(row.name)+')','u').test(lead) ||
        /[他她你]|说过|听|转述|复述|写|读|念|想|回忆|记得|模仿|对.{1,20}(?:说|问)|\b(?:he|she|they|you|heard|read|wrote|thought|remember|recalled|quoted|whispered|told)\b/iu.test(lead))) return;
    // Require a single physical action of the writer or an explicit speech
    // lead. An arbitrary line beginning with "I" can introduce another voice.
    const action=lead.replace(new RegExp('^(?:我|I\\b|'+escaped(row.name)+')\\s*','u'),'');
    if (lead && !/^(?:把|将|放下|拿起|收起|抬起|点头|摇头|低声说|说|答|问|set |put |lower(?:ed)? |lift(?:ed)? |turn(?:ed)? |nod(?:ded)?|said|say\b|answer(?:ed)?\b)[^。.!?！？;；]*[。.!！：:,，]?$/iu.test(action)) return;
    const start=row.text.indexOf(quote);
    if (!sourceAllows(row,row.name,start,quote.length)) return;
    const heard=submittedTo && submittedTo!==row.name && sourceAllows(row,submittedTo,start,quote.length)?submittedTo:'';
    return {source:row.id,quote,quoteStart:start,kind:'发言',mode:'event',subject:row.name,speaker:row.name,
        target:heard,known:heard?[row.name,heard]:[row.name],knowledge:heard?'当面转告':'说者声称',
        value:row.name+'表明自己的决定：'+quote,impact:'后续选择',retention:'持续',dependsOn:[]};
}

// Keep the complete privately addressed utterance separate from any later,
// explicitly overheard fragment, even when their words overlap.
const selfThoughts=new WeakMap();
export function thoughtSpans(row) {
    if (selfThoughts.has(row)) return selfThoughts.get(row);
    const found=[];
    // A labelled parenthesis belongs to the current writer unless it explicitly
    // names a thinker. Named inner speech can also appear outside parentheses.
    for (const m of row.text.matchAll(/[（(]\s*(?:([^，,。！？：:（）()\s]{1,12})的)?(?:心声|内心|心理活动|心想|暗想)[：:]\s*([^）)]+)[）)]/gu)) {
        found.push({quote:m[2],start:m.index+m[0].indexOf(m[2]),known:[m[1]||row.name],inner:true});
    }
    for (const m of row.text.matchAll(/(?:^|(?<=[。！？，,；;”」』\n]))\s*([\p{L}〔〕]{1,12}?)(?:在(?:心里|心中|心底)(?:想|默念)|心想|暗想|心里知道|暗自想着)[：:，,]?\s*(?:“([^”]+)”|「([^」]+)」|([^。！？；;（）()\n]+))/gu)) {
        const quote=m[2]||m[3]||m[4],person=m[1]==='我'?row.name:m[1];
        found.push({quote,start:m.index+m[0].lastIndexOf(quote),known:[person],inner:true});
    }
    for (const m of row.text.matchAll(/(?:^|(?<=[.!?\n])|(?<=[.!?]["”]))\s*([\p{Lu}][\p{L}’'-]*)\s+(?:thought|thought to (?:herself|himself|themselves)|silently wondered)[,:]\s*(?:"([^"\n]+)"|“([^”\n]+)”)/gu)) {
        const quote=m[2]||m[3];
        found.push({quote,start:m.index+m[0].lastIndexOf(quote),known:[m[1]==='I'?row.name:m[1]],inner:true});
    }
    for (const m of row.text.matchAll(/(?:^|(?<=[.!?\n]))\s*([\p{Lu}][\p{L}’'-]*)\s+(?:thought(?: to (?:herself|himself|themselves))?|silently wondered)[,:]\s*([^\s“"'\n][^\n]*)/gu)) {
        found.push({quote:m[2],start:m.index+m[0].lastIndexOf(m[2]),known:[m[1]==='I'?row.name:m[1]],inner:true});
    }
    selfThoughts.set(row,found);return found;
}
const accessCache=new WeakMap();
export function accessSpans(row) {
    if (accessCache.has(row)) return accessCache.get(row);
    const remote=remoteSpeech(row);
    const spans=[...thoughtSpans(row),...shownMaterial(row),...[...englishSpeech(row),...remote].map(s=>({start:s.start,quote:s.quote,known:[s.speaker,s.target]}))];
    // Without closing quotation marks a private audience can confidently be
    // identified, but the exact end of the speech cannot. Withhold this
    // paragraph from outsiders; another explicit paragraph is independent.
    const privateLine=/(?:^|(?<=[。！？；，,\n”」』]))\s*([\p{L}〔〕]{1,12}?)(?:只(?:对|向)|(?:悄悄|私下|单独)(?:对|向|告诉)|贴着)([\p{L}〔〕、]{1,16}?)(?:(?:耳边|耳畔)?(?:低声|轻声|小声)?(?:说(?:道)?|耳语|道|问(?:道)?))?[：:]\s*([^\s“「『"'，,。！？；\n][^\n]*)/gu;
    for (const m of row.text.matchAll(privateLine)) {
        const known=[m[1]==='我'?row.name:m[1],...m[2].split('、')];
        spans.push({start:m.index+m[0].lastIndexOf(m[3]),quote:m[3],known});
    }
    const englishPrivate=/(?:^|(?<=[.!?\n]))\s*([\p{Lu}][\p{L}’'-]*)\s+(?:whispered|whispers|said only|spoke privately)\s+(?:only\s+)?to\s+([\p{Lu}][\p{L}’'-]*)\s*[,:]\s*([^\s“"'\n][^\n]*)/gu;
    for(const m of row.text.matchAll(englishPrivate)) spans.push({start:m.index+m[0].lastIndexOf(m[3]),quote:m[3],
        known:[m[1]==='I'?row.name:m[1],m[2]]});
    for (const match of row.text.matchAll(quoted)) {
        const quote=match[0].slice(1,-1),start=match.index+1;
        const prefix=row.text.slice(0,match.index).split(/[。！？；\n”」』]/u).at(-1).trim();
        if (remote.some(r=>r.start===start) || /对讲机/u.test(prefix) && !/(?:对|向)(?!讲机)[\p{L}]{1,20}(?:说|问|喊|答)[：:]$/u.test(prefix)) continue;
        const listener=/(?:^|[，,])([\p{L}〔〕]{1,16}?)只(?:听见|听清|听到)(?:了)?(?:前半句|后半句|半句|几个字)?[：:，,\s]*$/u.exec(prefix);
        if (listener) {spans.push({start,quote,known:[listener[1]==='我'?row.name:listener[1]],fragment:true});continue;}
        const direct=/(?:^|[，,])([\p{L}〔〕]{1,16}?)(?:又|接着|随后|只|单独|私下|悄悄)?(?:对|向|贴着|贴在)([\p{L}〔〕、]{1,24}?)(?:耳边|耳畔)?(?:低声|轻声|小声|悄声)?(?:说(?:道)?|耳语|道|答道|问(?:道)?)[：:，,\s]*$/u.exec(prefix);
        if (direct) {
            const target=direct[2],counted=/(两|三|四)人$/u.exec(target);
            const listeners=counted?target.slice(0,-2).split(/、|和|与/u):target.split('、');
            const members=!counted || listeners.length===({两:2,三:3,四:4})[counted[1]]?listeners:[];
            spans.push({start,quote,known:[direct[1]==='我'?row.name:direct[1],...members]});
        }
        else if (/耳语|私语|私下|只对|贴耳|低声对|凑到.{0,12}耳边|\bwhisper(?:s|ed)?\b/iu.test(prefix.split(/[.!?"]/u).at(-1)) && !spans.some(n=>n.start===start)) spans.push({start,quote,known:[]});
    }
    accessCache.set(row,spans);return spans;
}

export function sourceAllows(row,viewer,start,length) {
    if (!row || start<0) return false;
    const end=start+length;
    if (row.text.includes('[叙笺作者私密]')) {
        const before=row.text.slice(0,start);
        const opened=before.split('[叙笺作者私密]').length-before.split('[/叙笺作者私密]').length;
        if (opened>0 || row.text.slice(start,end).includes('[叙笺作者私密]')) return false;
    }
    if (viewer!==row.name) for (const m of row.text.matchAll(/[（(](?:心声|内心|心理活动|心想|暗想)[：:][^）)]*[）)]/gu)) {
        if (start<m.index+m[0].length && m.index<end) return false;
    }
    return !accessSpans(row).some(n=>start<n.start+n.quote.length && n.start<end && !n.known.includes(viewer));
}
export function needsSceneRead(text) {
    if (/当面(?:指给|拿给|展示给)/u.test(text)) return true;
    return /只对|只向|贴.{0,16}耳|耳语|私语|私下|只听|没听|听不清|压低声音|低声对|悄声|心想|暗想|独白|心声|内心|心底|心中|默念|作者私密|(?:对|向)[^。！？\n]{1,20}(?:说|说道|道|问)[：:]|\b(?:whisper(?:s|ed)?|told|tells|said to|says to|thought|silently wondered)\b/iu.test(text);
}

// Private asides explicitly marked by the writer are not spoken dialogue.
export function spokenInput(text,writer,viewer) {
    text=readerText(text);
    const row={id:'input',name:writer,text,user:true};
    const hidden=accessSpans(row).filter(n=>!n.known.includes(viewer)).sort((a,b)=>a.start-b.start);
    if (hidden.length) {
        let cursor=0,visible='';
        for (const n of hidden) {
            if (n.start>cursor) visible+=text.slice(cursor,n.start);
            cursor=Math.max(cursor,n.start+n.quote.length);
        }
        text=visible+text.slice(cursor);
    }
    if (writer===viewer) return text;
    return text.replace(/（(?:内心|心声|心理活动|心想|暗想)[：:][^）]*）|\((?:内心|心声|心理活动|心想|暗想)[：:][^)]*\)/gu,'')
        .replace(/(?:^|(?<=[。！？\n]))\s*我(?:在心里(?:想|默念)|心想|暗想)[：:，,]?\s*(?:“[^”]*”|「[^」]*」|[^。！？\n]*[。！？]?)/gu,'').trim();
}

export function delegatedSpeaker(sources,source) {
    const instruction=sources[sources.indexOf(source)-1];
    return !source.user && instruction?.user && requestsPlayerReply(instruction.text,instruction.name,source.name)
        ? instruction.name : '';
}

function listenerEvidence(source,instruction,note,name) {
    const person=escaped(name), speaker=escaped(note.speaker);
    const start=note.quoteStart, end=start+note.quote.length;
    const before=source.text.slice(0,start).split(clause).at(-1).slice(-120);
    const after=source.text.slice(end).split(clause)[0].slice(0,120);
    const prefix=before.replace(quoted,'');
    const suffix=after.replace(quoted,'');
    const local=new RegExp('(?:对|朝|向|告诉|转告)'+person+'(?:低声|小声|轻声|看|说|道|答|解释|开口|耳语|[：:，,\u201c「]|$)|'+person+'(?:亲耳|也|都|才|清楚地)?听(?:见|到|清|着)', 'u');
    const asserted=text=>local.test(text) && !/(?:没有|并未|未曾|不曾|没|想|打算|若|假如|如果|仿佛|像是)/u.test(text);
    if (asserted(prefix) || asserted(suffix)) return true;
    // A vocative must be at the start of this speaker's quotation, not inside
    // a quotation attributed to somebody earlier in the account.
    if (/[“「"]$/u.test(before) && new RegExp('^'+person+'[，,！!：:]','u').test(note.quote)) return true;
    const asks=who=>new RegExp('(?:^|[。！？；，、\n：:])\\s*'+who+'(?:(?:在|来到|走到)[^，。！？：:\\n]{1,16})?(?:(?:放下|收起|拿起|递过|合上|放好)[^，。！？：:“”「」\\n]{1,6}[，,]\\s*)?(?:转身|抬头|又|随即|便|低声|当面|这时)?(?:向|对)?(?:问(?:起|道|了)?|询问|追问|请)'+speaker+'(?=[^\\p{L}]|$)','u');
    const introduced=instruction?.text.replace(quoted,'')||'';
    // Only a question directed to the current speaker supplies the addressee.
    // A prompt can add a writing instruction after the question.
    return (asks(person).test(introduced) && note.speaker===(note.writtenAs||source.name)) ||
        (!note.writtenAs && name===instruction?.name && note.speaker===source.name && asks('我').test(introduced));
}

export function groundDelegatedAudience(note,source,sources) {
    const writtenAs=delegatedSpeaker(sources,source);
    if (!writtenAs || note.kind!=='发言' || !note.speaker) return note;
    const instruction=sources[sources.indexOf(source)-1];
    const prefix=source.text.slice(0,note.quoteStart).replace(quoted,'').split(clause).at(-1);
    const named=new RegExp('(?:^|[，,、：:\\s])'+escaped(note.speaker)+
        '(?:(?:抬眼|点头|转向[^，,：:\\s]{1,8}|对[^，,：:\\s]{1,8}|低声|轻声|小声|接着|随即|这才){0,3})'+
        '(?:问|说|答|回道|开口|耳语|道)?(?:[：:]\\s*|[，,]\\s*)[“「"]$','u');
    const earlier=/刚才|方才|先前|此前|之前|说过|告诉我的|跟我说|原话|复述|转述/u.test(prefix);
    const speaker=note.speaker===writtenAs || (!earlier && named.test(prefix)) ? note.speaker : writtenAs;
    const proof={...note,speaker,writtenAs};
    const listeners=[...new Set(note.known)].filter(name=>name!==speaker && !/^(?:众人|在场者|提问者|听者|说话人|某人|对方|你|他|她)$/u.test(name) && listenerEvidence(source,instruction,proof,name));
    const known=[speaker,...listeners];
    const target=listeners.length ? listeners.join('、') : '';
    const changed=speaker!==note.speaker || target!==note.target || known.length!==new Set(note.known).size || known.some(name=>!note.known.includes(name));
    return {...note,speaker,subject:speaker,known,target,audienceStatus:listeners.length?'有据':'未明',
        ...(changed || !listeners.length ? {value:(target ? speaker+'对'+target+'说：' : speaker+'说：')+note.quote,
            condition:'',knowledge:'说者声称'} : {})};
}

export function witnessDisclosure(note,source,sources) {
    if (source.user || note.kind!=='发言' || note.knowledge!=='当面转告' || !note.dependsOn.length || !note.target) return note;
    const conversation=sources[sources.indexOf(source)-1];
    const targets=note.target.split('、');
    if (!targets.every(name=>note.known.includes(name) && listenerEvidence(source,conversation,note,name))) return note;
    // The fresh utterance has independent witnesses. Earlier evidence supports
    // what the informant knew, and cannot gate who heard this particular line.
    return {...note,dependsOn:[],value:note.speaker+'对'+note.target+'说：'+note.quote};
}

export function literalSpeech(sources) {
    return sources.filter(s=>!delegatedSpeaker(sources,s)).flatMap(source=>{
        const notes=[];
        function add(speaker,target,quote,quoteStart,condition) {
            if (!speaker || !target || target===speaker || !quote || quote.length>280) return;
            // A named audience is one utterance. Preserve the same source span
            // for all listeners so another note cannot widen its visibility.
            const counted=/(两|三|四)人$/u.exec(target);
            const names=counted?target.slice(0,-2):target;
            const listeners=counted?names.split(/、|和|与/u):names.split('、');
            if (counted && listeners.length!==({两:2,三:3,四:4})[counted[1]]) return;
            if (listeners.some(name=>!name || /^(?:众人|大家|组员|组内的人)$/u.test(name))) return;
            target=listeners.join('、');
            notes.push({kind:'发言',mode:'event',subject:speaker,speaker,target,known:[...new Set([speaker,...listeners])],speakerNamed:true,
                quote,quoteStart,value:speaker+'对'+target+'说：'+quote,condition,source:source.id,
                knowledge:'当面转告',dependsOn:[]});
        }
        for (const s of englishSpeech(source)) add(s.speaker,s.target,s.quote,s.start,s.private?'私下':'当面');
        for (const match of source.text.matchAll(namedConversation)) {
            const [,speaker,whisperTo,toldTo,quote]=match;
            const unproven=/^(?:有人|一人|某人|众人|其他人|那个|一个|[他她]|曾|若|假|如|倘|想|打算|据说|听说|未|没|不|只要|记得|应该|仿佛)/u;
            if (unproven.test(speaker) || unproven.test(whisperTo||toldTo)) continue;
            // A speaker pattern inside an enclosing quotation only recounts a
            // prior event. It cannot establish a new audience on this floor.
            const prefix=source.text.slice(0,match.index);
            if ((prefix.match(/“/gu)?.length||0)>(prefix.match(/”/gu)?.length||0)) continue;
            const privateSpeech=/只对|单独|私下|耳语/u.test(match[0].slice(0,match[0].indexOf(quote)));
            add(speaker,whisperTo||toldTo,quote,match.index+match[0].lastIndexOf(quote),whisperTo?'贴耳':privateSpeech?'私下':'当面');
        }
        const asker=sources[sources.indexOf(source)-1];
        if (!source.user && asker?.user && asker.name && source.name && asker.name!==source.name &&
            new RegExp('(?:^|[。！？；：:\\n])\\s*我(?:当面|低声)?问'+escaped(source.name)+'(?:[：:，,]|$)','u').test(asker.text)) {
            const greeting=new RegExp('^\\s*[“「]?'+escaped(asker.name)+'[，,：:]\\s*(.+)','u').exec(source.text);
            if (greeting && /告诉我|跟我说|和我说|对我说|给我讲/u.test(greeting[1])) {
                add(source.name,asker.name,greeting[1],greeting[0].lastIndexOf(greeting[1]),'当面回答');
            }
        }
        return notes;
    });
}
