import {authoredProfile} from './author.js';
import {line} from './scene.js';
import {isOpenObligation,isActionableNote,legacyAgreement,obligationKey,obligationPhase} from './obligations.js';
import {storyAgenda,compareStoryDates} from './story-time.js';

export const profileKinds=new Set(['喜好','厌恶','禁忌','习惯','性格','原则','经历','职责','能力','意图','姿态','衣着','健康']);
export const relationshipKinds=new Set(['关系','态度']);
export const dimensions=new Set(['信任','好感','亲密','戒备','边界','托付']);
export const chartViews=new Set(['总览','人物档案','人物关系','摘要']);
const personalKinds=new Set(['喜好','厌恶','禁忌','习惯','性格','原则']);
const outcomeKinds=new Set(['行动','地点','在场','时间','物品','健康','关系','态度','约定']);
const positionKinds=new Set(['行动','地点','在场','时间','物品','健康','职责','意图']);
const evidenceNames={明示:'明确表达或叙述',累积:'累积变化',行为:'单次行为'};

export function personalJudgment(note) {
    return personalKinds.has(note.kind) || relationshipKinds.has(note.kind);
}

export function judgmentSlot(note) {
    if (!note.matter) return null;
    return JSON.stringify([note.kind,note.subject,note.target,note.dimension,note.matter,note.condition]);
}

export function sceneQuery(text) {
    return text.replace(/值夜|守夜|夜班|值晚班/gu,word=>word+' 值夜 守夜 夜班 值晚班 ')
        .replace(/交班|换班|交接/gu,word=>word+' 交班 换班 交接 ')
        .replace(/喝茶|苦茶|饮茶/gu,word=>word+' 喝茶 苦茶 饮茶 ');
}

export function sceneTerms(text) {
    return new Set((sceneQuery(text).toLowerCase().match(/[\p{Script=Han}]+|[\p{L}\p{N}]+/gu)||[])
        .flatMap(word=>/\p{Script=Han}/u.test(word)?Array.from(word.slice(1),(_,i)=>word.slice(i,i+2)):[word]));
}

// Chinese verb-object topics can be separated or reversed in a question
// (e.g. 拆信 / 这封信由谁来拆). Only short, explicit matter labels qualify.
export function mentionsMatter(matter,text) {
    if (!matter) return false;
    if (text.includes(matter)) return true;
    if (!/^[\p{Script=Han}]{2,5}$/u.test(matter)) return false;
    const chars=[...new Set([...matter].filter(ch=>!'的了在是有我你他她这那着和与对上下人事时'.includes(ch)))];
    if (chars.length<2) return false;
    return text.split(/[。！？!?\n]/u).some(clause=>{
        const positions=chars.map(ch=>clause.indexOf(ch));
        return positions.every(p=>p>=0) && Math.max(...positions)-Math.min(...positions)<=24;
    });
}
export function scopedJudgment(note) {
    return (personalJudgment(note) && !!note.matter) || ['喜好','厌恶','禁忌','抉择'].includes(note.kind);
}

export function journalRelevance(note,query) {
    if (!scopedJudgment(note)) return null;
    const named=sceneTerms([note.subject,note.target].join(' '));
    const cues=sceneTerms(query);
    const terms=sceneTerms([note.matter,note.condition,note.value].filter(Boolean).join(' '));
    let score=0;
    for (const word of terms) if (cues.has(word) && !named.has(word) && !/^(?:这次|可以|不能|仍然|已经|只在|觉得|喜欢|愿意|没有|知道|现在|自己)$/u.test(word)) score++;
    return score+(mentionsMatter(note.matter,query)?2:0);
}

export function evidenceDescription(note) {
    if (note.basis==='明示' && note.speaker===note.subject) return '本人表明';
    if (evidenceNames[note.basis]) return evidenceNames[note.basis];
    if (note.mode==='event') return '当楼记录';
    return '';
}

export function belongsToProfile(note,subject) {
    return (profileKinds.has(note.kind) && note.subject===subject) ||
        (note.kind==='行动' && note.subject===subject && note.mode==='event') ||
        (note.kind==='物品' && (note.target===subject || ['由'+subject+'持有','由'+subject+'保管','现由'+subject+'持有','现由'+subject+'保管'].includes(note.value)));
}

export function cardProfile(fields) {
    const entries=authoredProfile(fields);
    return [['description','角色描述'],['personality','角色性格'],['persona','玩家设定']].flatMap(([key,label])=>{
        const text=entries.filter(n=>n.key===key || n.key.startsWith(key+'-'))
            .map(n=>n.field?n.label+'：'+n.text:n.text).join('\n');
        return text?[{key,label,text}]:[];
    });
}

export function journalGroups(view,notes,{subject,target,viewer,player,cardOwner,fields,castCard,older=false,exchangeIds}) {
    const sections=[];
    function add(title,items) {if (items.length) sections.push({title,items});}
    if (view==='总览' || view==='现场总览' || view==='日历') {
        const active=notes.filter(n=>n.current && n.mode==='state');
        if (view!=='日历') {
            add('所在与在场',active.filter(n=>['地点','在场','时间'].includes(n.kind)));
            add('人物近况',active.filter(n=>['意图','姿态','健康','衣着','喜好','厌恶','禁忌'].includes(n.kind) && n.subject===viewer));
            add('关系变化',active.filter(n=>relationshipKinds.has(n.kind) && (n.subject===viewer || n.target===viewer)));
        }
        {
            const tasks=new Map();
            for (const note of active.filter(n=>isActionableNote(n) && (n.kind==='约定' || n.kind==='事项' || (n.kind==='抉择' && view==='总览')))) {
                const phase=obligationPhase(note.phase);
                const n=phase===note.phase?note:{...note,phase};
                const key=n.kind==='事项' || legacyAgreement(n)?obligationKey(n):n.id;
                const pair=tasks.get(key)||{};
                if (n.phase==='改期请求') pair.proposal=n; else pair.standing=n;
                tasks.set(key,pair);
            }
            const latest=exchangeIds?notes.filter(n=>exchangeIds.has(n.source)).map(n=>n.quote).join(' '):'';
            const open=[...tasks.values()].map(({standing,proposal})=>
                standing && proposal?{...standing,pendingChange:proposal}:standing||proposal);
            if (view==='日历' || view==='现场总览') {
                const dueOf=storyAgenda(notes);
                const rows=open.map(n=>({...n,agendaDue:dueOf(n)})).sort((a,b)=>compareStoryDates(a.agendaDue,b.agendaDue));
                const proposed=n=>['请求','改期请求','再次发起'].includes(n.phase) ||
                    (!n.phase && /[?？]\s*[”」"]?$/u.test(n.quote || ''));
                if (view==='日历') {
                    const used=new Set(open.flatMap(n=>[n.id,n.pendingChange?.id]));
                    add('待回应',rows.filter(proposed));
                    add('未完的事',rows.filter(n=>!proposed(n) && !n.agendaDue.distant));
                    add('远期约定',rows.filter(n=>!proposed(n) && n.agendaDue.distant));
                    add('事项沿革',notes.filter(n=>['事项','约定'].includes(n.kind) && !used.has(n.id)));
                    add('时间与约定',notes.filter(n=>n.kind==='时间' && n.current));
                    return sections;
                }
                add('近期约定',rows.filter(n=>!n.agendaDue.distant).slice(0,3));
            } else {
            function priority(n) {
                const live=exchangeIds?.has(n.source) || exchangeIds?.has(n.pendingChange?.source);
                const topic=n.topic||n.matter;
                const related=topic && mentionsMatter(topic,latest);
                if (live || related) return 3;
                if (/来年|明年|下个月|下月|来春|多年后|next (?:month|year)/iu.test(n.condition||n.value)) return -1;
                if (n.pendingChange || /现在|今天|今晚|明早|之前必须|须先|today|tonight/iu.test(n.condition||n.value)) return 2;
                return 1;
            }
            const ranked=open.map(n=>({n,score:priority(n)})).sort((a,b)=>b.score-a.score);
            add('未完的事',ranked.filter(x=>x.score>=0).map(x=>x.n));
            add('远期约定',ranked.filter(x=>x.score<0).map(x=>x.n));
            }
        }
        if (exchangeIds) add('本轮变化',notes.filter(n=>exchangeIds.has(n.source) &&
            (n.kind==='事项' || ['时间','在场','物品'].includes(n.kind) || (n.kind==='健康' && n.subject===viewer) ||
                (relationshipKinds.has(n.kind) && (n.subject===viewer || n.target===viewer)))));
        const events=notes.filter(n=>n.mode==='event' && outcomeKinds.has(n.kind) && n.knowledge!=='猜测');
        add('最近发生',view==='现场总览'?events:events.slice(0,5));
    } else if (view==='人物档案') {
        if (!older && viewer===subject && [player,cardOwner].includes(subject)) {
            add(subject===player?'玩家初始设定':'角色卡初始设定',cardProfile(fields));
        }
        if (castCard) {
            // These are real, withdrawable notebook entries with their own
            // quoted floor and visibility; a guest needs no character card.
            add(castCard.status,[castCard.source]);
            if (castCard.heard && castCard.heard.id!==castCard.source.id) add('提及与转述',[castCard.heard]);
            if (castCard.identity && castCard.identity.id!==castCard.source.id) add('已核实身份',[castCard.identity]);
        }
        const names=castCard?[castCard.name,...castCard.aliases]:[subject];
        const profile=notes.filter(n=>names.some(name=>belongsToProfile(n,name)));
        const types=['原则','经历','喜好','厌恶','禁忌','习惯','性格','职责','能力','意图','姿态','衣着','健康','物品','行动'];
        for (const kind of types) {
            const title={意图:'当前打算',物品:'持有与保管',行动:'行动与近况'}[kind]||kind;
            add(title,profile.filter(n=>n.kind===kind));
        }
    } else if (view==='人物关系') {
        const pair=notes.filter(n=>relationshipKinds.has(n.kind) && n.subject===subject && n.target===target);
        for (const dimension of [...dimensions,'其他记录']) {
            add(dimension,pair.filter(n=>(n.dimension||'其他记录')===dimension));
        }
    } else {
        const current=notes.filter(n=>n.current);
        const events=notes.filter(n=>outcomeKinds.has(n.kind) && n.mode!=='state' && n.knowledge!=='猜测');
        const uniqueEvents=new Map();
        for (const n of events) uniqueEvents.set(JSON.stringify([n.source,n.quoteStart,n.quote]),n);
        add('发生了什么',[...uniqueEvents.values()]);
        add('当前进度',current.filter(n=>positionKinds.has(n.kind) || isOpenObligation(n)));
        add('事项沿革',notes.filter(n=>n.kind==='事项' && (!n.current || !isOpenObligation(n))));
        add('未完约定',current.filter(n=>n.kind==='约定'));
        add('留给玩家的选择',current.filter(n=>n.kind==='抉择' && n.subject===player));
    }
    return sections;
}

export function journalLine(note) {
    return [note.topic,note.stageBefore,note.phase,note.remaining && '余项 '+note.remaining,note.dimension,line(note),note.matter && '事项 '+note.matter,note.permission && '许可 '+note.permission]
        .filter(Boolean).join(' · ');
}
