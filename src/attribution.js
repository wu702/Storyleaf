import {requestsPlayerReply} from './voice.js';

const escaped=name=>name.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
const quoted=/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/gu;
const clause=/[。！？；.!?\n]/u;
const namedConversation=/(?:^|(?<=[。！？；\n])|(?<=[。！？；][”」』]))\s*([\p{Script=Han}〔〕]{2,10}?)(?:又|接着|随后|只|单独)?(?:贴(?:在|着)([\p{Script=Han}〔〕]{2,10}?)耳(?:边|畔)|对([\p{Script=Han}〔〕、]{2,24}?))(?:低声|轻声|小声)?(?:说(?:道)?|耳语|道|答道)[:：，,]?\s*“([^”]+)”/gu;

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

// Private asides explicitly marked by the writer are not spoken dialogue.
export function spokenInput(text,writer,viewer) {
    if (writer===viewer) return text;
    return text.replace(/（(?:内心|心声|心理活动|心想|暗想)[：:][^）]*）|\((?:内心|心声|心理活动|心想|暗想)[：:][^)]*\)/gu,'')
        .replace(/(?:^|(?<=[。！？\n]))\s*我(?:在心里(?:想|默念)|心想|暗想)[：:，,]?\s*(?:“[^”]*”|「[^」]*」|[^。！？\n]*[。！？]?)/gu,'').trim();
}

export function delegatedSpeaker(sources,source) {
    const instruction=sources[sources.indexOf(source)-1];
    return !source.user && instruction?.user && requestsPlayerReply(instruction.text,instruction.name)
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
    return sources.filter(s=>!s.user && !delegatedSpeaker(sources,s)).flatMap(source=>{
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
        for (const match of source.text.matchAll(namedConversation)) {
            const [,speaker,whisperTo,toldTo,quote]=match;
            const unproven=/^(?:有人|一人|某人|众人|其他人|那个|一个|[他她]|曾|若|假|如|倘|想|打算|据说|听说|未|没|不|只要|记得|应该|仿佛)/u;
            if (unproven.test(speaker) || unproven.test(whisperTo||toldTo)) continue;
            // A speaker pattern inside an enclosing quotation only recounts a
            // prior event. It cannot establish a new audience on this floor.
            const prefix=source.text.slice(0,match.index);
            if ((prefix.match(/“/gu)?.length||0)>(prefix.match(/”/gu)?.length||0)) continue;
            add(speaker,whisperTo||toldTo,quote,match.index+match[0].lastIndexOf(quote),whisperTo?'贴耳':'当面');
        }
        const asker=sources[sources.indexOf(source)-1];
        if (asker?.user && asker.name && source.name && asker.name!==source.name &&
            new RegExp('(?:^|[。！？；：:\\n])\\s*我(?:当面|低声)?问'+escaped(source.name)+'(?:[：:，,]|$)','u').test(asker.text)) {
            const greeting=new RegExp('^\\s*[“「]?'+escaped(asker.name)+'[，,：:]\\s*(.+)','u').exec(source.text);
            if (greeting && /告诉我|跟我说|和我说|对我说|给我讲/u.test(greeting[1])) {
                add(source.name,asker.name,greeting[1],greeting[0].lastIndexOf(greeting[1]),'当面回答');
            }
        }
        return notes;
    }).slice(0,3);
}
