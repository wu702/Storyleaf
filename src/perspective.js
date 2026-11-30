import {readerText} from './author.js';
import {inward} from './interior.js';
import {spokenInput} from './attribution.js';
import {characterPhrases,languageGuide} from './voice.js';
import {scopedJudgment} from './journal.js';
import {NS,storyText} from './state.js';
import {storyPrompt,evidenceLabel,completeUtterance,playerSamples,useWording,writingFrame,asksVerbatim,asksSource,outsideSpeech} from './context.js';

const mark='[叙笺知情';
const wireBytes=s=>new TextEncoder().encode(s).length;

// Untagged books retain their author's native activation policy. A malformed
// audience annotation admits nobody, including when a tag was left unfinished.
export function allowedLore(entry,viewer,participants=[]) {
    const comment=String(entry.comment||'');
    if (comment.includes('[叙笺仅组内')) {
        const tags=[...comment.matchAll(/\[叙笺仅组内[:：]([^\[\]]+)\]/gu)];
        if (tags.length!==1 || comment.split('[叙笺仅组内').length!==2 || !participants.length) return false;
        const members=tags[0][1].split('|').map(s=>s.trim());
        if (members.some(s=>!s || s==='*') || ![viewer,...participants].every(name=>members.includes(name))) return false;
    }
    if (!comment.includes(mark)) return true;
    const tags=[...comment.matchAll(/\[叙笺知情[:：]([^\[\]]+)\]/gu)];
    return tags.length===1 && comment.split(mark).length===2 &&
        tags[0][1].split('|').map(s=>s.trim()).includes(viewer);
}

export function perspective(store,host) {
    let last=null, epoch=0;
    function invalidate() {last=null;epoch++;}
    function begin(dry=false,writeAs) {
        if (!store.active()) return null;
        if (!dry) invalidate();
        const session=store.current(), c=host.context();
        const focus=session.focus?.trim()||c.name2, viewer=writeAs||focus, player=c.name1, generation=epoch;
        const staged=[], keys=new Set();
        let bytes=0,writingSamples=[],setup={};
        function current() {
            return generation===epoch && store.current()===session && player===host.context().name1 &&
                focus===(session.focus?.trim()||host.context().name2);
        }
        return {
            get writingSamples() {return writingSamples;},
            get setup() {return setup;},
            accept(entry,content) {
                if (!current()) {if (dry) return false;throw Error('世界书扫描期间故事或视角已改变，请重试。');}
                content=readerText(content);
                const participants=[player,c.name2,viewer];
                const visible=allowedLore(entry,viewer,participants);
                if (!dry && content && allowedLore(entry,player,participants) && staged.length<24 && content.length<=2400 && !keys.has(content)) {
                    const size=wireBytes(content);
                    if (size+bytes<=4800) {
                        staged.push({position:entry.position,role:entry.role,depth:entry.depth,text:content});
                        bytes+=size;keys.add(content);
                    }
                }
                return visible;
            },
            project(history,submitted,replacing=false) {
                if (!current()) {if(dry) return [];throw Error('正文组装期间故事或视角已改变，请重试。');}
                const tail=c.chat.at(-1);
                const replacingLast=replacing && tail && !tail.is_user;
                const before=replacingLast?c.chat.length-1:Infinity;
                const snap=store.snapshot(replacingLast), available=new Map(), included=new Set(), output=[],speech=[],observations=[];
                const latest=snap.rows.findLast(row=>row.index<before);
                const direction=latest?.user?latest.text:'';
                const currentClock=/第[一二两三四五六七八九十\d]+声(?:钟|铃)/u.test(outsideSpeech(direction)) ||
                    (snap.rows.length>2 && snap.select(viewer,'钟次 时间',before).some(({note})=>note.kind==='时间' &&
                        ['世界事实','直接见闻','当面转告'].includes(note.knowledge)));
                const frame=writingFrame(snap.rows.slice(-14).filter(r=>r.index<before),c.name1,c.name2);
                const role=writeAs?frame.playerVoice:viewer===c.name2?frame.characterVoice:'';
                const note=snap.cue==='due'?session.foreshadow?.text:'';
                setup={turnWriting:['本轮执笔围绕'+viewer+'的行动、感知和对白展开。',role,languageGuide(snap.rows.slice(-7).filter(r=>r.index<before)),
                    '按原文分别称呼自己与对方。角色卡和命中世界书用于核对身份、称谓和地点条件；引语内按发言者换位。',
                    snap.writing?.customBody && snap.writing.bodyStyle && '玩家指定的正文文风：'+snap.writing.bodyStyle+'。本轮明确的写作要求优先；沿用人物知情与现场边界。',
                    note && '本条正文要求：'+note+'。在本条正文中体现其可见结果；人物缺席、场地条件和已确立的边界仍有效。'].filter(Boolean).join(' '),
                    bodyTokens:snap.writing?.customBody?snap.writing.bodyTokens:undefined,currentClock,verbatim:asksVerbatim(direction),sourceQuestion:asksSource(direction)};
                const input=latest?.user ? c.chat[latest.index] : null;
                const submittedHere=input && input===submitted;
                const marker=input?.extra?.[NS]?.submitted;
                // Replay the exact user input already sent to this role. Older
                // chats, edits and changes of perspective use verified spans.
                const authorized=submittedHere || (replacing && marker?.session===session.id && marker.viewer===viewer &&
                    marker.revision===latest.rev && marker.actor===c.name2 && marker.delegated===!!writeAs);
                if (submittedHere && !dry) input.extra[NS].submitted={session:session.id,viewer,revision:latest.rev,actor:c.name2,delegated:!!writeAs};
                if (writeAs) writingSamples=playerSamples(snap,viewer,before);
                // Notes on a preceding user turn belong to the owner reply.
                for (const owner of snap.rows.slice(-16)) {
                    const notes=snap.records[owner.id]?.notes||[];
                    for (const n of notes) {
                        if (!snap.visible(n.id,viewer,before) || scopedJudgment(n) || inward(n) || n.kind==='判断') continue;
                        const row=snap.lookup(n.source), raw=row && c.chat[row.index];
                        if (!raw || storyText(raw)!==row.text || raw.extra?.storyleaf?.id!==row.id ||
                            !Number.isInteger(n.quoteStart) || !row.text.startsWith(n.quote,n.quoteStart)) continue;
                        if (!useWording(n,snap.rows.at(-1).index-row.index)) continue;
                        if (!available.has(row.id)) available.set(row.id,new Map());
                        const spans=available.get(row.id);
                        const key=JSON.stringify([n.quoteStart,n.quote]);
                        if (!spans.has(key)) spans.set(key,{start:n.quoteStart,quote:n.quote,notes:[]});
                        spans.get(key).notes.push(n);
                    }
                }
                let remaining=3200;
                for (const m of history.slice(-16).reverse()) {
                    const id=m.extra?.storyleaf?.id;
                    const row=id && snap.lookup(id);
                    if (!row || row.index>=before || !row.name || row.user!==!!m.is_user || m.name!==row.name) continue;
                    const raw=c.chat[row.index];
                    if (raw?.extra?.storyleaf?.id!==id || storyText(raw)!==row.text) continue;
                    const parts=[];
                    if (authorized && raw===input) {
                        const publicText=spokenInput(row.text,row.name,viewer);
                        if (publicText) parts.push(publicText);
                    }
                    else {
                        const spans=[...(available.get(id)?.values()||[])].sort((a,b)=>a.start-b.start);
                        for (const span of spans) {
                            const labels=[...new Set(span.notes.map(evidenceLabel))].join(' / ');
                            const fragment='[第'+(row.index+1)+'楼 · 楼作者 '+row.name+' · '+labels+'] '+span.quote;
                            const size=wireBytes(fragment);
                            if (size>remaining) continue;
                            const spoken=span.notes.filter(n=>n.kind==='发言');
                            if (spoken.length) {
                                // Keep archival markup out of the assistant's example replies.
                                for (const n of spoken) speech.push({kind:n.kind,knowledge:n.knowledge,speaker:n.speaker,speakerNamed:n.speakerNamed,
                                    target:n.target,condition:n.condition,value:n.value,whole:completeUtterance(row.text,span.start,span.quote),floor:row.index+1,author:row.name,start:span.start,quote:span.quote});
                            } else if (writeAs || span.notes.some(n=>n.speaker || n.knowledge==='猜测' || n.knowledge==='说者声称')) {
                                observations.push(fragment);
                            } else parts.push(span.quote);
                            remaining-=size;
                            for (const note of span.notes) included.add(note.id);
                        }
                    }
                    if (parts.length) output.push({name:row.name,is_user:row.user,mes:parts.join('\n'),extra:{},index:m.index});
                }
                if (!dry) {
                    const style=writeAs?{owner:c.name2,phrases:characterPhrases(c.getCharacterCardFields?.().personality)}:undefined;
                    host.inject(storyPrompt(snap,writeAs?{...session,focus:viewer}:session,viewer,included,speech,observations.reverse(),style,{latest,before,onExpression:guide=>{setup.expression=guide;},
                        onRecall:line=>{if(line) setup.turnWriting+=' '+line;},onDiscretion:line=>{setup.turnWriting+=' '+line;}}),viewer);
                }
                return output.reverse();
            },
            commit() {
                if (dry) return;
                if (!current()) throw Error('发送前故事或视角已改变，请重试。');
                if (!dry) last={session,player,staged,length:c.chat.length};
            },
        };
    }
    return {begin,invalidate,updated(i){if(last && (!Number.isInteger(i)||i<last.length)) invalidate();},lore:()=>last && last.session===store.current() && last.player===host.context().name1?last.staged:[]};
}
