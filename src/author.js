// A card author may reserve a passage even from the character described by
// the card. An unclosed block reserves the rest of that text field.
const start='[叙笺作者私密]';
const end='[/叙笺作者私密]';

export function atlasSourceText(value) {
    if (typeof value!=='string' || !value.includes(start)) return value;
    let visible='',offset=0,depth=0;
    while (offset<value.length) {
        const opening=value.indexOf(start,offset),closing=value.indexOf(end,offset);
        if (opening<0 && closing<0) {
            if (!depth) visible+=value.slice(offset);
            break;
        }
        if (opening>=0 && (closing<0 || opening<closing)) {
            if (!depth) visible+=value.slice(offset,opening);
            depth++;offset=opening+start.length;
        } else {
            if (!depth) visible+=value.slice(offset,closing);
            else depth--;
            offset=closing+end.length;
        }
    }
    return visible;
}

const referenceMarker=/\[(\/?)(叙笺参考地图|Storyleaf reference map)\]/giu;
export function referenceMapSections(value) {
    if(typeof value!=='string' || !value.includes('[')) return [];
    const sections=[];let start=0,body=0,depth=0;
    for(const token of value.matchAll(referenceMarker)) {
        if(!token[1]) {
            if(!depth){start=token.index;body=start+token[0].length;}
            depth++;
        } else if(depth && --depth===0) sections.push({start,body,endBody:token.index,end:token.index+token[0].length});
    }
    if(depth) sections.push({start,body,endBody:value.length,end:value.length});
    return sections;
}
export function readerText(value) {
    const text=atlasSourceText(value),sections=referenceMapSections(text);
    if(!sections.length) return text;
    let clean='',at=0;
    for(const s of sections){clean+=text.slice(at,s.start);at=s.end;}
    return clean+text.slice(at);
}
export function writingCardFields(fields={}) {
    return Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,typeof v==='string'?readerText(v):v]));
}

export function readerMessages(messages,fields) {
    // The end of an unclosed author section is its field boundary. A native
    // preset may join several fields into one message before invoking us.
    const tagged=Object.values(fields||{}).filter(v=>referenceMapSections(v).length)
        .sort((a,b)=>b.length-a.length).map(v=>[v,readerText(v)]);
    const fieldText=value=>tagged.reduce((text,[original,visible])=>text.replaceAll(original,()=>visible),value);
    return messages.map(message=>{
        if (typeof message.content==='string') return {...message,content:readerText(fieldText(message.content))};
        if (!Array.isArray(message.content)) return message;
        // A provider may partition one textual field into multiple content
        // parts. Carry the matching block across text parts, retaining images.
        const parts=message.content.map(p=>typeof p?.text==='string'?{...p,text:fieldText(p.text)}:p);
        const pieces=parts.filter(p=>typeof p?.text==='string');
        const joined=pieces.map(p=>p.text).join(''),sections=referenceMapSections(joined);
        let offset=0;
        return {...message,content:parts.map(part=>{
            if(typeof part?.text!=='string') return part;
            const begin=offset;offset+=part.text.length;
            let cursor=begin,kept='';
            for(const s of sections) {
                if(s.end<=begin || s.start>=offset) continue;
                kept+=joined.slice(cursor,Math.max(cursor,s.start));cursor=Math.min(offset,s.end);
            }
            return {...part,text:readerText(kept+joined.slice(cursor,offset))};
        })};
    });
}

// Labelled card fields belong to their author. Keep arbitrary field names in
// the profile, and spend writing context only on fields this scene calls for.
const fieldLine = /^\s*(?:[-*•]\s*)?(?:\*\*)?([\p{L}\p{N}][\p{L}\p{N} ()（）·、/_-]{0,29}?)(?:\*\*)?\s*[:：]\s*(.*)$/u;
const motif = /名字(?:的)?(?:意象|寓意|象征|含义)|姓名寓意|命名(?:意图|寓意)|作者(?:构思|伏笔|注)|name (?:symbolism|motif|meaning)|author.s note/iu;
const reserved = /作者(?:定案|保留的决定|明确(?:固定|保留))|创作(?:约束|限制)|不可改写的设定|(?:author(?:ial)?|creator)[’'s ]*(?:constraint|fixed decision)|fixed canon/iu;
const unset = /^(?:未知|不详|留白|待定|未设定|无资料|unknown|tbd|[—?？]+)$/iu;
const cues = [
    [/惯用手|利き手|handedness/iu,/手|递|握|笔迹|签字|书写|执剑|伤|hand|writ|sign/iu],
    [/出生地|故乡|母语|hometown|birthplace/iu,/口音|乡音|老家|出生|故乡|家乡|accent|home town/iu],
    [/目标|梦想|心愿|打算|goals?|ambition/iu,/打算|有空|明天|邀|一起|留下|愿望|想做|空闲|计划|plans?|join|spare time/iu],
    [/矛盾|价值|原则|底线|局限|values?|conflict/iu,/两难|守密|答应|取舍|守约|请求|替.{0,8}决定|愿意|名册|信守|promise|choose|consent/iu],
    [/声音|声质|声线|嗓音|voice/iu,/唱|嗓|嗓音|声线|辨声|sing|voice/iu],
    [/视力|色盲|eyesight/iu,/辨色|辨认|看清|眼镜|视力|辨别|vision/iu],
    [/习惯|口癖|爱好|habit/iu,/平时|往常|闲时|习惯|总会|消遣|routine|habit/iu],
    [/家人|关系|尊敬|憎恨|family|relations?/iu,/家人|亲属|师承|关系|敬重|信任|family|trust/iu],
];
function splitProfile(value) {
    const prose=[], fields=[];
    let field=null;
    for (const line of String(readerText(value)||'').split(/\r?\n/u)) {
        const match=fieldLine.exec(line);
        if (match) {
            field={label:match[1].trim(),text:match[2].replace(/^\*\*\s*/u,'').trim(),line};
            fields.push(field);
        } else if (field && /^\s+\S/u.test(line)) {
            field.text+='\n'+line.trim();field.line+='\n'+line;
        } else {
            prose.push(line);field=null;
        }
    }
    return {prose:prose.join('\n').trim(),fields};
}
export const profileProse=value=>splitProfile(value).prose;

export function authoredProfile(fields) {
    const entries=[];
    for (const [key,label] of [['description','角色描述'],['personality','角色性格'],['persona','玩家设定']]) {
        const parsed=splitProfile(fields?.[key]);
        if (parsed.prose) entries.push({key,label,text:parsed.prose});
        for (const [index,f] of parsed.fields.entries()) {
            if (f.text && !motif.test(f.label) && !unset.test(f.text)) {
                entries.push({key:key+'-'+index,label:f.label,text:f.text,field:true});
            }
        }
    }
    return entries;
}

function rankedFields(fields,actor,other,question) {
    const topic=String(question||'').replaceAll(actor||'\u0000',' ').replaceAll(other||'\u0000',' ').toLowerCase();
    const fragments=new Set(topic.match(/[a-z\d]{3,}/gu)||[]);
    for (const word of topic.match(/\p{Script=Han}+/gu)||[]) {
        for (let i=1;i<word.length;i++) fragments.add(word.slice(i-1,i+1));
    }
    const chosen=[];
    for (const item of authoredProfile(fields)) {
        if (!item.field) continue;
        const label=item.label.toLowerCase(),value=item.text.toLowerCase();
        let score=reserved.test(label)?100:topic.includes(label)?12:0;
        if (cues.some(([field,trigger])=>field.test(label) && trigger.test(topic))) score+=4;
        for (const word of fragments) if (value.includes(word) && !['自己','什么','我们','他们','时候','现在','知道','那个','这个','可以','还是'].includes(word)) score++;
        chosen.push({item,score});
    }
    return chosen.sort((a,b)=>b.score-a.score);
}

// The player's own persona is available at the opening, even before a
// subject has appeared in the story. Keep complete authored statements.
export function playerProfile(fields,actor,other,question='') {
    const own={persona:fields?.persona};
    const ranked=rankedFields(own,actor,other,question);
    const prose=profileProse(own.persona).split(/(?<=[。！？.!?])\s*|\n+/u).filter(Boolean);
    const line=({item})=>item.label+'：'+item.text;
    const options=[...ranked.filter(r=>r.score).map(line),...prose,...ranked.filter(r=>!r.score).map(line)];
    const lines=[],seen=new Set();
    let remaining=2200;
    for (const part of options) {
        if (part.length>remaining || seen.has(part)) continue;
        seen.add(part);lines.push(part);remaining-=part.length+1;
    }
    return lines.join('\n');
}

export function characterWriting(fields,actor,other,question='') {
    const chosen=rankedFields(fields,actor,other,question);
    let budget=480;
    const lines=[];
    for (const {item,score} of chosen) {
        if (!score) break;
        const line=item.label+'：'+item.text;
        if (line.length>budget) continue;
        lines.push(line);budget-=line.length+1;
        if (lines.length===3) break;
    }
    return lines.length?actor+'与本轮有关的初始设定（当前经历与变化依原楼）\n'+lines.join('\n'):'';
}

export function scopeProfileMessages(messages,fields) {
    const cuts=[];
    for (const value of [fields?.description,fields?.personality,fields?.persona]) {
        if (!value) continue;
        const parsed=splitProfile(value);
        if (!parsed.fields.length) continue;
        cuts.push([value,parsed.prose]);
        for (const f of parsed.fields) cuts.push([f.line,''],[f.line.replaceAll('\n','\r\n'),'']);
    }
    const reduce=text=>cuts.reduce((result,[source,replacement])=>result.replaceAll(source,()=>replacement),text);
    return messages.map(m=>{
        if (typeof m.content==='string') return {...m,content:reduce(m.content)};
        return Array.isArray(m.content)?{...m,content:m.content.map(p=>typeof p.text==='string'?{...p,text:reduce(p.text)}:p)}:m;
    });
}
