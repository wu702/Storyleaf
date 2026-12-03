import {asObligation,openReturnItem} from './obligations.js';
import {exchangeRows,immediateScene,firstMeeting} from './exchange.js';
import {readerText,playerProfile} from './author.js';
import {writingCardFields} from './map-writing.js';
import {rankCandidateLore} from './lore.js';
import {spokenInput,thoughtSpans,sourceAllows,delegatedSpeaker,remoteSpeech} from './attribution.js';
import {requestsPlayerReply} from './voice.js';
import {inward,focusedAnswer} from './interior.js';
import {knowledgeAnswer} from './decision.js';
import {progressIntent} from './progress.js';
import {references,characterSituation,sharingGuidance,accountGuidance} from './situation.js';
import {routeQuestion,travelRule,travelSelection} from './geography.js';
import {observedPlaces} from './spatial-observations.js';
import {writingLocation,locationTerms} from './scene-locations.js';
import {evidenceRelation,itemMatch,requestedItem} from './evidence-query.js';
import {witnessedTransfers} from './transfer.js';
export {references,useWording,completeUtterance} from './situation.js';

export const continuity='旧事以执笔人可知的依据为限，承接已经发生的行动。人物起点来自设定，当前选择还受后来经历、现场与最新表态影响。可以坚持、破例、改变或首次作出决定。一次行动只证当次，转述和猜测保留来处；作者明确固定的创作决定继续适用。';
export const sceneWriting='篇幅、节奏以及对白、动作和细节的比重由这一幕决定。保留玩家尚未作的选择。';
export const asksSource=text=>/(?:消息来源|从谁|谁.{0,5}告诉|听谁|谁那里得知|怎么知道的|who told|how did you (?:learn|hear))/iu.test(text);
export const asksVerbatim=text=>/(?:逐字|原话|完整(?:答话|台词|发言)|verbatim|exact words)/iu.test(text);

// Recognize only a short, unambiguous player utterance. Mixed narration and
// directed quotations keep the full evidence-selection path.
export function bodyIntent(text) {
    const raw=String(text||'').trim();
    const quoted=/^(?:“([^“”]+)”|「([^「」]+)」|"([^"]+)")$/u.exec(raw);
    const words=quoted?quoted.slice(1).find(Boolean):raw;
    if (!words || words.length>140 || /[“”「」『』"\n]/u.test(words) || asksVerbatim(words) || asksSource(words)) return 'scene';
    const relation=evidenceRelation(words);
    if (relation==='recipient') return relation;
    const inquiry=progressIntent(words);
    if (inquiry) return inquiry;
    if (firstMeeting(words) && relation==='barrier' &&
        !/[？?].+|后来怎么|以及|另外|还有|又是(?:谁|怎样)|最初是谁/u.test(words)) return 'opening-place';
    if (asksPast(words)) return 'scene';
    if (/^(?:请问[，,]?\s*)?(?:现在|这会儿)?(?:是)?几点(?:钟)?(?:了|啦|呢|呀|吗)?[？?。.!！]?$/u.test(words) ||
        /^(?:what time is it|what.s the time)[?!.]?$/iu.test(words)) return 'clock';
    if (/^(?:那|那么|请问[，,]?\s*)?(?:我.{0,28}(?:吗|么|行不行|可以吗)?|(?:能否|能不能|可以|能改|可不可以).{1,30})[？?]$/u.test(words) &&
        /能否|可以|能不能|可否|能改|就(?:放|拿|去|把|走|交)|行不行/u.test(words)) return 'proposal';
    if (/^(?:好[的啊]?[，,]\s*)?我(?:保证|答应|会(?:按时|准时|如期|尽快)).{1,35}[。！.!]?$/u.test(words) && !/[？?]|如果|假如|能不能/u.test(words)) return 'pledge';
    return 'scene';
}

// A verified source span may contain narration around a line of dialogue.
export function evidenceLabel(note) {
    return [note.kind,note.partialHearing && '只听清这一片段', note.speaker && '发言人 '+note.speaker,
        note.target && '对象 '+note.target, note.condition && '情境 '+note.condition,note.knowledge].filter(Boolean).join(' · ');
}
export function speechAnchor(floor,start) {return '第'+floor+'楼·'+start;}
function speechGroups(lines,lastFloor,identified) {
    const groups=new Map(),unidentified=[];
    for (const r of [...lines].sort((a,b)=>b.floor-a.floor || a.start-b.start)) {
        // Old ledgers have no explicit name assessment. Only established chat
        // identities can be grouped with confidence; keep other labels per span.
        const named=r.speakerNamed ?? identified.has(r.speaker);
        if (named && !groups.has(r.speaker)) groups.set(r.speaker,[]);
        const group=named?groups.get(r.speaker):unidentified;
        const label=(lastFloor-r.floor<3?'近三楼 · ':'')+speechAnchor(r.floor,r.start)+' · 楼作者 '+r.author+' · '+evidenceLabel(r);
        if (r.gist) {
            group.push('['+label+' · 大意] '+r.gist);
            continue;
        }
        const legacyRumor=!r.knowledge && /(?:听见.*猜测|传闻)/u.test(r.value||'') ? '（旧记事：'+r.value+'）' : '';
        group.push('['+label+'] '+(r.whole?'完整台词「'+r.quote+'」':r.quote)+legacyRumor);
    }
    const output=[...groups].map(([name,entries])=>'发言人 '+name+'\n'+entries.join('\n'));
    if (unidentified.length) output.push('无名或身份待辨（各条独立，保留原称）\n'+unidentified.join('\n'));
    return output;
}
// Narrow a specific recall question only if independent scene/content cues
// identify one visible episode. A shared speaker or floor alone is insufficient.
function recalledSpeech(submitted,lines,viewer,askSource,people,visible=[]) {
    if (!submitted?.user || (!askSource && !/(?:说.{0,5}(?:什么|哪句)|原话|逐字|转述|复述|引述|what.{0,30}say|verbatim|exact words)/iu.test(submitted.text))) return [];
    const query=submitted.text.slice(-1800);
    const names=[...new Set(lines.map(r=>r.speaker).filter(Boolean))];
    const explicit=[...people].filter(name=>{
        if (!name) return false;
        const literal=name.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
        return new RegExp('(?:点名|引用|引述|复述|转述)\\s*'+literal+'|'+literal+
            '(?:(?:当面|当时|那时|刚才|先前|是怎么|怎么|的)){1,3}(?:说|交代|答话|回应|原话)', 'u').test(query);
    });
    const speakers=explicit.length?explicit:names.filter(name=>query.includes(name));
    // In a source question the named person may be the interviewer. Use
    // witnessed speech addressed to the viewer, not the questioner's identity.
    const possible=askSource ? lines.filter(r=>r.speaker!==viewer && (r.target===viewer || r.target?.split('、').includes(viewer))) :
        lines.filter(r=>!speakers.length || speakers.includes(r.speaker));
    if (!askSource && !explicit.length && /你(?:刚才|刚刚|方才|上一次)(?:对我|跟我|向我)?说/u.test(query)) {
        const latest=possible.filter(r=>r.speaker===viewer && r.target?.split('、').includes(submitted.name) &&
            r.floor<submitted.index && r.whole && r.quote).sort((a,b)=>b.floor-a.floor || a.start-b.start);
        if (latest.length && submitted.index-latest[0].floor<=2) return latest.filter(r=>r.floor===latest[0].floor);
    }
    const namedTopic=askSource && /(?:知道|听说过|听说|听过)([^，。？！?？“”]{2,30}?)(?:吗|么)[？?]/u.exec(query)?.[1]
        ?.replace(/^(?:那道|那个|这个|那件|这件|这条|那个所谓的)/u,'');
    const withoutNames=text=>names.reduce((s,name)=>s.replaceAll(name,' '),text);
    function terms(text) {
        const result=new Set();
        for (const token of withoutNames(text).toLowerCase().match(/[\p{Script=Han}]+|[a-z0-9]+/gu)||[]) {
            if (/^[a-z0-9]/u.test(token)) result.add(token);
            else for(let i=1;i<token.length;i++) result.add(token.slice(i-1,i+1));
        }
        // Scene descriptions often paraphrase the speaking situation even
        // when the words of the grounded quotation are unchanged.
        const detail=withoutNames(text);
        if (/贴耳|耳语|耳边|耳畔|耳旁|低声|悄声|私语|私下|whisper|in private/iu.test(detail)) result.add('@private-speech');
        if (/当众|公开|众人面前|所有人面前|in public|announc/iu.test(detail)) result.add('@public-speech');
        return result;
    }
    const cues=terms(query);
    if (askSource) for (const word of ['知道','告诉','说的','我的','怎么','什么','来源','消息','来的','谁说','当面','听说','有没有','听过','告诉','说了']) cues.delete(word);
    // A reply may contain several quoted turns separated by action. Compare
    // visible evidence from the same floor, and preserve each quote boundary.
    if (!askSource && explicit.length===1 && /完整(?:答话|回答|台词|发言)|整段(?:答话|原话)/u.test(query)) {
        const groups=new Map();
        for (const r of possible) {
            if (!r.whole || !r.quote || r.speaker!==explicit[0] || r.target!==viewer) continue;
            const key=JSON.stringify([r.floor,r.condition||'']);
            if (!groups.has(key)) groups.set(key,[]);
            if (!groups.get(key).some(x=>x.start===r.start)) groups.get(key).push(r);
        }
        const matches=[...groups.values()].map(entries=>{
            const floor=entries[0].floor;
            const context=visible.filter(n=>n.floor===floor && n.kind!=='发言').map(n=>n.quote||n.gist);
            const words=terms([...entries.map(r=>r.quote),...context].join(' '));
            return {entries,score:[...words].filter(t=>cues.has(t)).length};
        }).sort((a,b)=>b.score-a.score);
        if (matches[0]?.score && matches[0].score!==matches[1]?.score) return matches[0].entries.sort((a,b)=>a.start-b.start);
    }
    const ranked=possible.flatMap(r=>{
        const spoken=r.quote||r.gist||'';
        if (namedTopic && !spoken.includes(namedTopic)) return [];
        const detail=terms(askSource?spoken:[r.condition,spoken,r.value].filter(Boolean).join(' '));
        const hits=[...detail].filter(t=>cues.has(t));
        return [{r,score:hits.length}];
    }).sort((a,b)=>b.score-a.score);
    if (!ranked[0]?.score || ranked[0].score===ranked[1]?.score) return [];
    return [ranked[0].r];
}
// A source question asks how the listener knows. A line spoken by the
// informant cannot certify the wording of a different, earlier speaker.
export function heardAccount(r,listener,style) {
    const heading='获知经过：'+listener+'听'+r.speaker+'当面说过下列话。第'+r.floor+'楼，楼作者 '+r.author+
        '，转告时的情境：'+(r.condition||'未注明')+'。';
    if (!r.quote) return heading+' 已核证大意：'+r.gist+'。只可转述。';
    const line=r.quote;
    // Retain both literal pieces. A matching conventional ending may also
    // be meaningful in context; never remove it from a quotation or ledger.
    for (const word of style?.owner===r.speaker?style.phrases:[]) {
        const plain=line.replace(/[。！？.!?]+$/u,'');
        if (!plain.endsWith('，'+word) && !plain.endsWith(', '+word)) continue;
        const start=plain.length-word.length;
        return heading+' '+r.speaker+'这次发言的连续原文分为两段。前段「'+line.slice(0,start)+'」；句末「'+line.slice(start)+
            '」也是'+r.speaker+'卡片中的惯用语。两段都属于本次转告者。';
    }
    return heading+' '+r.speaker+'本人的转告片段「'+line+'」。';
}

function reportedSource(r,listener,names,style) {
    const raw=r.quote||r.gist;
    if (!raw) return heardAccount(r,listener,style);
    const voiced=raw.startsWith(listener+'，') || raw.startsWith(listener+',') ? raw.slice(listener.length+1).trimStart() : raw;
    const prefix=/^\s*([\p{L}〔〕]{1,12}?)(?:刚才|先前|当时|贴耳)?(?:说(?:的是|过)?|告诉我|提到)(?:[:：，,\s]*)/u.exec(voiced);
    const upstream=prefix && prefix[1]!==listener && prefix[1]!==r.speaker && names.includes(prefix[1]) ? prefix[1] : '';
    const message=(upstream?voiced.slice(prefix[0].length):voiced).replace(/[“”‘’「」『』"]/gu,'');
    const plain=message.replace(/[。！？.!?\s]+$/u,'');
    const habitual=style?.owner===r.speaker ? style.phrases.find(phrase=>plain.endsWith('，'+phrase) || plain.endsWith(', '+phrase)) : '';
    const content=habitual ? message.slice(0,message.lastIndexOf(habitual)).replace(/[，,\s]+$/u,'') : message;
    return '获知经过：'+listener+'听'+r.speaker+'当面说过下列话（第'+r.floor+'楼）。'+
        (upstream ? '当面告知者：'+r.speaker+'。'+r.speaker+'将消息归给：'+upstream+'。' : '当面告知者：'+r.speaker+'。')+
        '只用于间接转述的发言内容：'+content;
}
const asksPast=text=>/最初|起初|原先|原来|最早|原本|以前|之前|曾经|先前|当时|当初|后来怎么|改过|追溯|回顾|原话|逐字|originally|at first|previously/iu.test(text||'');
const amended=text=>/(?:改(?:在|成|为|到)|改期|改口|取消|收回|撤回|照旧|不变|reschedul|instead)/iu.test(text||'');
function obsoleteTerms(s,viewer,before,ref) {
    const row=s.rowAt?.(ref.floor);
    if (!row || !ref.quote) return false;
    const notes=(s.notesAt?.(row)||[]).filter(n=>n.kind==='事项' && n.mode==='state' && s.visible(n.id,viewer,before) &&
        n.quoteStart<ref.start+ref.quote.length && ref.start<n.quoteStart+n.quote.length);
    return notes.length>0 && notes.every(n=>!s.currentAt(n.id,viewer,before));
}
// A just-sent, witnessed transfer applies before async memory extraction.
export function displacedByTransfer(note,transfers,floor) {
    if (!note || !transfers.length) return false;
    return transfers.some(t=>{
        if (floor>=t.floor) return false;
        if (note.kind==='物品') return note.subject===t.item && /持有|保管|归属/u.test(note.slot||note.value||'');
        const obligation=asObligation(note);
        return openReturnItem(obligation)===t.item && obligation.subject===t.holder && obligation.target===t.giver;
    });
}
const spanKey=r=>JSON.stringify([r.floor,r.start,r.quote]);
function placedSince(s,viewer,ref,item,before) {
    const end=before===Infinity?s.rows.length:s.rows.findLastIndex(r=>r.index<before)+1;
    for (const row of s.rows.slice(Math.max(0,end-32),end).reverse()) {
        if (row.index<=ref.floor) break;
        if (!s.mayUseOwnLine?.(row.id) || delegatedSpeaker([s.previousRow?.(row),row].filter(Boolean),row)) continue;
        if (row.text.length>8000) continue;
        const notes=s.notesAt?.(row)||[];
        const narration=row.text.replace(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu,q=>' '.repeat(q.length));
        const excerpts=row.name===viewer?[{quote:row.text,start:0}]:
            [...notes.filter(n=>n.kind==='行动' && s.visible(n.id,viewer,before)).map(n=>({quote:n.quote,start:n.quoteStart})),
                ...(s.sceneNotes?.(row,viewer,before)||[]).filter(n=>n.kind==='行动' && !n.speaker && !n.partialHearing)];
        for (const e of excerpts) {
            const prose=e.quote?.replace(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu,q=>' '.repeat(q.length));
            if (!prose || !Number.isInteger(e.start)) continue;
            for (const m of prose.matchAll(/(?:^|[。！？；\n])\s*([\p{L}]{0,10}?(?:把|将)([\p{L}\p{N}]{1,18}?)(?:放|搁|摆|置)(?:在|到|回|进)([^，,。！？；\n]{1,24}))/gu)) {
                if (m[2]!==item || /想|打算|准备|也许|可能|没有|如果|要是|梦见|曾经|回忆|是否|不要|本想|试图/u.test(m[1])) continue;
                const start=e.start+m.index+m[0].indexOf(m[1]);
                const tail=row.text[start+m[1].length];
                if (!narration.startsWith(m[1],start)) continue;
                if (tail==='？' || tail==='?' || !sourceAllows(row,viewer,start,m[1].length) || notes.some(n=>
                    start<n.quoteStart+n.quote.length && n.quoteStart<start+m[1].length && !s.visible(n.id,viewer,before))) continue;
                return {floor:row.index,author:row.name,start,quote:m[1],reason:'后续可见动作更新了手中状态'};
            }
        }
    }
    return '';
}
export function currentTurnTerms(s,viewer,scene,before=Infinity,represented=new Set(),question,onPlacement) {
    const end=s.rows.findLast(r=>r.index<before)?.index;
    const transfers=scene.filter(r=>r.holder && r.floor===end);
    const states=scene.filter(r=>r.id && r.mode==='state' && ['物品','约定','事项','抉择'].includes(r.kind) && s.currentAt(r.id,viewer,before));
    const recent=[...scene].sort((a,b)=>b.floor-a.floor || b.start-a.start);
    const change=recent.find(r=>r.kind==='发言' && r.speaker && amended(r.quote) && !obsoleteTerms(s,viewer,before,r) &&
        !/[？?]|假如|如果|是否|能否|要不要|也许|或许/u.test(r.quote));
    const lines=[];
    // While the new exchange is being indexed, an older note can still be
    // "current" in storage. Do not advertise its superseded deadline alongside
    // the one unambiguous revision of this pair's own open arrangement.
    const earlier=change?states.filter(r=>r.floor<change.floor && ['约定','事项'].includes(r.kind)).map(r=>s.entry(r.id)?.note)
        .filter(n=>n && [n.subject,n.target].includes(change.speaker) && [n.subject,n.target].includes(change.target)):[];
    const topics=new Set(earlier.map(n=>n.obligationKey||n.topic||n.slot).filter(Boolean));
    const confirmed=change && /(?:可以|同意|说好|改为|改成|收回|撤回|取消|照旧|就定)/u.test(change.quote);
    const oldInstruction=change && (s.notesAt?.(s.rowAt?.(change.floor))||[]).some(n=>
        n.quote===change.quote && displacedByTransfer(n,transfers,change.floor));
    let changeWritten=false;
    for (const r of [...states].sort((a,b)=>b.floor-a.floor || b.start-a.start).slice(0,3)) {
        const n=s.entry(r.id)?.note;
        if (!n || (confirmed && topics.size===1 && earlier.includes(n))) continue;
        if (n.kind==='物品' && question!==undefined) {
            const hand=/(?:持有|握着|拿着|捏着|攥着|握住)([\p{L}\p{N}]{1,24})(?=[，。！？\s]|$)/u.exec(n.value||'');
            const item=hand?.[1]||n.subject;
            if (end-r.floor>4 && !question.includes(item) &&
                !/手(?:上|里|中).{0,10}(?:有|拿|握|什么)|谁.{0,10}(?:拿着|持有|保管)/u.test(question)) {
                represented.add(r.id);continue;
            }
            if (/手(?:上|里|中)|握着|拿着|捏着|攥着/u.test(n.quote) && item) {
                const later=placedSince(s,viewer,r,item,before);
                if (later) {
                    lines.push('第'+later.floor+'楼动作「'+later.quote+'」，当时已放下；保管归属另依原据。');
                    represented.add(r.id);onPlacement?.(later);continue;
                }
            }
        }
        const sameChange=change && !oldInstruction && change.floor===r.floor && change.quote===r.quote;
        const value=sameChange?change.quote:n.value;
        const wording=[sameChange && change.speaker,n.topic||n.subject,n.phase,value,
            n.condition && !value?.includes(n.condition) && n.condition].filter(Boolean).join(' · ');
        lines.push('第'+r.floor+'楼 '+wording.slice(0,300));
        represented.add(r.id);
        if (sameChange && wording.slice(0,300).includes(change.quote)) {
            changeWritten=true;represented.add(spanKey(change));
        }
    }
    if (change && !changeWritten && !oldInstruction) {
        lines.push('第'+change.floor+'楼 '+change.speaker+'最近改口「'+change.quote.slice(0,260)+'」');
        if (change.quote.length<=260) represented.add(spanKey(change));
    }
    if (transfers.length) {
        const outcome=transfers.map(t=>'第'+t.floor+'楼已交付，'+t.item+'现由'+t.holder+'持有。');
        return [...lines,...outcome,'从接手后的状态写。'].join('\n');
    }
    if (!lines.length) return '';
    return '当前条件：'+lines.join('；')+'。';
}
function journeyForWriter(s,places,viewer,turn) {
    const lines=[],seen=new Set();
    for (const r of places.slice(0,7)) {
        const key=JSON.stringify(r.mapLegend?[r.source,r.start,r.place,r.from,r.to,r.quote]:[r.floor,r.start,r.quote]);
        if (seen.has(key)) continue;
        if (r.mapLegend) {
            const label=r.place || [r.from,r.to].filter(Boolean).join(' → ');
            const scope=r.standing==='familiar'?'可按本人的日常经验谈这个地点或走法，当日通行另看现场。':
                r.standing==='visited'?'只说明以前到过。':r.standing==='report'?'仅为本人听来的消息。':'图示不证明人物抵达或道路当前开放。';
            // A source title or citation can name the room behind a door or list
            // other points. Write from this actor's individual projected fact.
            const source=r.sourceType?'本人已有地理依据':Number.isInteger(r.floor)?'第'+r.floor+'楼玩家地图':'设定地图';
            lines.push(source+' · '+r.status+' · '+label+(r.via?' · '+r.via:'')+(r.sourceType?'':'：'+r.quote)+'。'+scope);
            seen.add(key);continue;
        }
        const route=places.find(p=>p.type==='route' && p.standing==='observed' && p.floor===r.floor && p.quote===r.quote && p.from && p.to);
        if (route) {
            const row=s.rowAt?.(r.floor);
            const names=[...new Set([viewer,...(turn.participants||[]),...(s.entry?.(route.id)?.note?.known||[]).slice(0,12)])];
            const travellers=row?observedPlaces(row,names,s.previousRow?.(row)).filter(n=>n.spatial.type==='position' && n.quote===route.quote &&
                n.spatial.place===route.to).map(n=>n.subject):[];
            if (travellers.includes(viewer)) {
                lines.push('第'+r.floor+'楼 · '+viewer+'本人的去程经历：'+travellers.join('、')+'从'+route.from+'出发'+(route.via?'，经'+route.via:'')+'到达'+route.to+'。回忆这一趟要保留原起点、经过和同行者。自称走过其他入口需要另外的亲历依据。');
            } else lines.push('第'+r.floor+'楼 · 当时已知的路段：'+route.quote);
            if (route.statusQuote) lines.push('第'+route.statusFloor+'楼 · 后来可知的通行变化：'+route.statusQuote);
            else if (route.access==='unknown') lines.push('这段去程留下了来路，当前能否原路折返仍待确认。');
        } else lines.push('第'+r.floor+'楼 · '+r.status+(r.speaker?' · '+r.speaker+'表述':'')+'：'+r.quote+
            (r.statusQuote?'；第'+r.statusFloor+'楼的最新通行情况：'+r.statusQuote:''));
        seen.add(key);
    }
    for (const fact of turn.submittedRoute||[]) {
        const f=fact.spatial;
        lines.push('第'+turn.latest.index+'楼 · 本轮玩家'+turn.latest.name+'报告其刚见到的变化：'+f.via+'，'+
            ({blocked:'通路封闭',open:'通路开放',conditional:'通行有条件'}[f.access])+'。回应这条最新描述；玩家所见与'+viewer+'本人过去走过哪里分开。');
    }
    return lines;
}
function travelForTurn(s,viewer,question,before,immediate) {
    return s.travelFor?.(viewer,question,before,immediate) ??
        travelSelection(s.spatialEvidence?.(viewer,question,before)||[],immediate,viewer,question);
}
function routeForWriting(record) {
    const {id,statusId,...r}=record;
    if (!r.mapLegend || !r.sourceType) return r;
    const allowed={};
    for (const k of ['type','place','from','to','via','floor','subject','status','standing','familiarity','access','way','direction','aliases'])
        if (r[k]!==undefined) allowed[k]=r[k];
    return allowed;
}
export function storyPrompt(s,session,viewer,inHistory=new Set(),projectedSpeech=[],observations=[],style,turn={}) {
    const focus=session.focus?.trim()||viewer;
    const latest=turn.latest??s.rows.at(-1);
    const question=latest?.user?spokenInput(latest.text,latest.name,focus):'';
    const found=turn.material??references(s,focus,question,turn.before);
    const transfers=(turn.immediate||[]).filter(r=>r.holder && r.floor===latest?.index);
    const refs=found.refs.filter(r=>asksPast(question) || !displacedByTransfer(s.entry?.(r.id)?.note,transfers,r.floor));
    const partial=found.partial;
    const historyFloors=new Set(exchangeRows(s.rows,turn.before).map(r=>r.index));
    for (const item of turn.immediate||[]) {
        if (!historyFloors.has(item.floor) && !refs.some(r=>r.floor===item.floor && r.start===item.start && r.quote===item.quote)) {
            refs.push({...item,statement:'当时的'+item.kind+' · '+item.quote});
        }
    }
    turn.onReferences?.(refs);
    if (!asksVerbatim(question) && !asksSource(question)) turn.onRecall?.(knowledgeAnswer(question,refs,focus));
    const seenSpeech=new Set();
    const speech=[...projectedSpeech,...refs.filter(r=>r.kind==='发言' && !inHistory.has(r.id))].filter(r=>{
        const key=JSON.stringify([spanKey(r),r.gist,r.speaker,r.target,r.condition]);
        if (seenSpeech.has(key) || (!asksPast(question) && (turn.represented?.has(spanKey(r)) || obsoleteTerms(s,focus,turn.before??Infinity,r)))) return false;
        seenSpeech.add(key);return true;
    });
    const discretion=[sharingGuidance(speech,refs),accountGuidance(question)].filter(Boolean).join(' ');
    const lastFloor=(latest?.index??-1);
    const identified=new Set(s.rows.slice(-16).map(r=>r.name));
    const people=new Set([...identified,...(s.people?.()||[]),...speech.map(r=>r.speaker)]);
    const asksTime=latest?.user && /几点|什么时刻|哪一刻|何时到|钟次|what time/iu.test(question);
    const clock=asksTime ? refs.filter(r=>r.kind==='时间' && r.quote && !['猜测','说者声称'].includes(r.knowledge))
        .sort((a,b)=>b.floor-a.floor)[0] : undefined;
    const askSource=latest?.user && asksSource(question);
    const recalled=recalledSpeech(latest?.user?{...latest,text:question}:latest,speech,focus,askSource,people,refs);
    const exact=latest?.user && asksVerbatim(question);
    // A direction to develop the scene can include a short question in dialogue.
    const developsScene=latest?.user && /(?:续写|接写|继续写|接着写|写接下来|写出接下来|把这一幕写|展开这(?:一|个)?(?:幕|场景)|继续这场|continue (?:the|this) scene|write what happens next)/iu.test(outsideSpeech(question));
    const sourceGuidance=askSource ? (()=>{
        const account=recalled[0];
        const verbatim=exact || /直接引/u.test(question);
        return account ? [
            verbatim?heardAccount(account,focus):reportedSource(account,focus,[...people],style),
            '说到这条消息的来历时，分清本人知道什么、谁当面转告，以及转告者声称消息来自谁。',
            verbatim?'请求逐字时，只引用本视角实际听过的当面告知者，点名后放进引号。上游说者的措辞未经本视角核实。':
                '以自己的口吻间接转述。上游来源只说到证据确立的位置，未知的经过留空。引号内的逐字原话需要对应原文和明确的说者。',
        ] : ['材料没有核定这条消息的获知依据。角色只说自己能知道的部分，未知内容和来源留空。'];
    })() : [];
    if (askSource && !developsScene) {
        return ['按'+focus+'的视角回答这次问到的消息来源。',...sourceGuidance,discretion].filter(Boolean).join('\n');
    }
    if ((recalled.length || exact) && !developsScene) {
        const quote=recalled.length>1 ? '同一次答话中，可逐字核对的各段依次为：'+recalled.map(r=>'“'+r.quote+'”').join('、')+'。照录时保留每段的边界，人物自己的解释另写。' : recalled[0]?.whole ? '愿意直接引用时，引号中的文字逐字照录：“'+recalled[0].quote+'” 人物自己的称呼、习语及解释放在引语外。' :
            '当前材料没有可逐字核对的完整台词。可以说明记不准，只在材料确有对应大意时转述。连大意也未核实时，可直接告诉对方自己记不确切。不要从人物卡的习惯、示例或别人的话推回这一次回答。';
        return [recalled.length?'这次问的是下列场合发生的那次发言。按'+focus+'的知情和口吻回答。':'按'+focus+'的知情和口吻回答所问的发言。',
            ...speechGroups(recalled,lastFloor,identified),
            !exact && '可用自己的话说清此句的意思，并点名当时实际说话的人。',
            quote,
            discretion].filter(Boolean).join('\n');
    }
    const situation=characterSituation(s,focus,question,{before:turn.before,other:latest?.name===focus?'':latest?.name,
        precise:focusedAnswer(question) && !developsScene,material:{refs,partial}});
    const travel=routeQuestion(question);
    const {items:places,trip,evidence:routeProof=[]}=travel?travelForTurn(s,focus,question,turn.before??Infinity,turn.immediate||[]):{items:[]};
    const cast=s.castEvidence?.(focus,question,turn.before??Infinity,3)||[];
    turn.onReferences?.([...new Set([...places,...routeProof]),...cast]);
    const scene=s.sceneAt?.(focus,turn.before??Infinity);
    if (scene) turn.onReferences?.(scene.positions.map(p=>({floor:p.floor,start:p.start,quote:p.quote,reason:'逐人位置与最近见证'})));
    const remote=latest && remoteSpeech(latest).find(n=>n.target===focus);
    const where=remote && /在哪|在哪里|站在哪|什么地方|哪个房间|在几楼|何处|\bwhere (?:are|do|did)|\bwhat (?:room|floor)|\bwhich (?:room|floor)/iu.test(remote.quote);
    const onCall=remote?.channel || question.match(/(?:按住|按下|拿起|对着|用|通过)(?:[^\n“"]{0,12})?(对讲机|无线电|电话|手机)|\b(?:press|hold|speak|ask|call|talk)\w*\b[^."\n]{0,35}\b(radio|phone|intercom|walkie[ -]talkie)\b/iu)?.slice(1).find(Boolean);
    const askedHere=/你(?:现在|这会儿|还|此刻)?(?:站|待|留)?在哪|where (?:are you|do you stand)|which (?:floor|room) are you/iu.test(question);
    const english=!/[\p{Script=Han}]/u.test([focus,question,scene?.here?.place].join(' '));
    const guide=[locationTerms(scene,english),
        onCall && scene?.here && (english?'The two ends are in contact over '+onCall+'. The received voice supplies no physical distance, shared line of sight, direction, or surroundings at the other end.':
            '通过'+onCall+'只能收到话音，不能由音量、清晰度或回声估算对方远近、方位、是否在眼前，或补写另一端的布置。'),
        askedHere && scene?.here && (english?'Answer the location question at its evidenced precision: '+scene.here.place+'. A brief reply or ordinary gesture is sufficient.':
            '对方问的是你此刻在哪。按已确认精度答「'+scene.here.place+'」即可，可接一句话或自身动作。'),
        where && scene?.here && ('通过 '+remote.channel+' 收到了 '+remote.speaker+' 的原问「'+remote.quote+'」。按发话对象 '+focus+' 自己的位置「'+scene.here.place+'」直接回应；可听见其声音。'),situation.expression,situation.inquiry,
        travel && travelRule,
        ...(travel?journeyForWriter(s,places,focus,turn):[]),
        trip && (trip.legs.length?'有原楼支持的通路段：'+trip.legs.map(r=>r.from+' → '+r.to+(r.via?'（'+r.via+'）':'')+'，第'+r.floor+'楼').join('；'):trip.status),
        ...cast.map(r=>'第'+r.floor+'楼 · '+r.name+' · '+r.status+'：'+r.quote)].filter(Boolean).join('\n');
    turn.onExpression?.(guide);
    return [developsScene && sceneWriting,guide,discretion,...sourceGuidance,
        '以下是'+focus+'可引用的现场依据。'+continuity,
        partial && '检索未覆盖的事实保持未知。',
        ...speechGroups(speech,lastFloor,identified),...observations,
        ...refs.flatMap(r=>{
            if (r.kind==='发言' || inward(r) || r.kind==='判断' || (!asksPast(question) && turn.represented?.has(r.id))) return [];
            if (inHistory.has(r.id)) return r.currentChange ? ['第'+r.floor+'楼目前的'+r.kind+'：'+r.statement] : [];
            return ['第'+r.floor+'楼（楼作者 '+r.author+' · '+evidenceLabel(r)+'）'+(r.gist?'大意：'+r.gist:
                (r.currentChange?'目前的'+r.kind+'：':'')+r.statement+'；原文「'+r.quote+'」')];
        }),
        asksTime && (clock?'最近的已知时间（第'+clock.floor+'楼）：「'+clock.quote+'」。回答时间时，保留原文的钟次或其他时间界限，别略掉“第几声”或另推钟点。':
            '所问的时间缺少直接依据时，说自己不清楚。')].filter(Boolean).join('\n');
}
function excerpt(value,limit) {
    const text=String(value||'').trim();
    if (text.length<=limit) return text;
    const prefix=text.slice(0,limit);
    const stop=Math.max(...['。','！','？','!','?','\n','. '].map(end=>prefix.lastIndexOf(end)));
    return stop<0?'':prefix.slice(0,stop+1).trim();
}
export function outsideSpeech(text) {
    return text.replace(/“[^”]*(?:”|$)|‘[^’]*(?:’|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)|(?:^|(?<=\s))'[^'\n]+'(?=[.!?,\s]|$)/gu,'');
}
// Infer grammar locally. Only the grammatical labels may cross a knowledge boundary.
const action=/^(?:轻轻|慢慢|轻声|低声|下意识|只是|终于|又|便|正|也|先|忽然|仍|刚|还|就|已经|没有|没|才)*(?:把|将|朝|向|在|从|望|盯|挪|停|捏|拉|伸|垂|抿|靠|握|接|抬|点|笑|想|感到|觉得|知道|站|伸|收|看|走|坐|转|问|说|递|拿|扶|等|听|交|进|到|留|答|推|摸|压|摇|低|退|张|打量|合上|放|踮|顺着|侧过|开口)/u;
// A writing correction belongs to its author. Quoted dialogue and private story
// detail must never become a persistent writing instruction.
export function addressInstruction(text='') {
    if (!/(?:称呼|称谓|人称|旁白|叙述|对方|对手角色|候选|自称|写成|写作|叫作|改为|改成|改用|我你|你我|我他|我她|address|refer to)/iu.test(text)) return '';
    const prose=outsideSpeech(text.replace(/[“「『"]([你您他她我]|you|him|her)[”」』"]/giu,'$1'));
    let mode='';
    for (const clause of prose.split(/[。！？；，,;.!?\n]/u)) {
        const pair=/(?:改用|沿用|保持|写成|用)\s*(我[/／和与、-]?[你您]|[你您][/／和与、-]?我|我[/／和与、-]?[他她])(?:人称|的称呼|的称谓)?\s*$/u.exec(clause);
        if (pair && !/(?:别|不要|不用|禁止|别再|不要再)\s*$/u.test(clause.slice(0,pair.index))) mode=/[你您]/u.test(pair[1])?'you':'third';
        const replace=/(?:把|将)?(?:对方的称呼|候选里的|旁白里的|对方)?\s*[他她你您]\s*(?:改为|改成|换成)\s*([你您他她])\s*$/u.exec(clause);
        if (replace && !/(?:别|不要|不用|禁止)\s*$/u.test(clause.slice(0,replace.index))) mode=/[你您]/u.test(replace[1])?'you':'third';
        const matches=[...clause.matchAll(/(?:对方|对手角色|称呼对象|候选里对方)(?:的称呼|的称谓)?\s*(?:请|要|改为|改成|改用|用|称作|称为|称呼为|叫作|叫|写作|写成|为|是|都用|统一用|始终用|一直用|：|:)\s*(?:第二人称[的“”\s]*|第三人称[的“”\s]*)?(你|您|他|她|第二人称|第三人称)|(?:称呼|称|叫)(?:对方|对手角色)(?:为|作|叫)?\s*(你|您|他|她)|(?:候选|人称|称谓|旁白|叙述)(?:中|里)?(?:用|改用|采用|保持|写成|沿用|为|是|：|:)\s*(?:我\s*[/／和与、-]\s*)(你|您|他|她)|(?:address|refer to) (?:my partner|the other (?:character|speaker)|the interlocutor) as (you|him|her|them)/giu)];
        for (const match of matches) {
            if (/(?:禁止|避免|别|不要|不用|不再|不许|不能|不应|别把|不要把|never|don't|do not)\s*$/iu.test(clause.slice(0,match.index))) continue;
            // “对方是他派来的向导” describes a character, not a correction.
            const rest=clause.slice(match.index+match[0].length).trim();
            if (rest && !/^(?:[）)\]】]|来写|来称呼|来叙述|的称呼|的写法|就好|即可|就行|啊|吧)\s*$/u.test(rest)) continue;
            mode=/^(?:你|您|第二人称|you)$/iu.test(match.slice(1).find(Boolean))?'you':'third';
        }
    }
    return mode;
}
export function addressGuide(mode,other='对方') {
    if (mode==='you') return '在旁白中直接称'+other+'为“你”（英文 you/your）。有第三人在场时依各自指代，台词按实际说话者。';
    if (mode==='third') return '旁白中以姓名或第三人称称呼'+other+'，直接对白依说话人自然称呼。';
    return '';
}
export function lastingAddress(text='') {
    if (/仅这|仅本|只这|只在这|只限本|just this|only this/iu.test(text)) return '';
    return /以后|今后|往后|接下来都|整段|这个聊天|本线|一直|纠正|别再|不要再|from now on|for this chat|always/iu.test(text)?
        addressInstruction(text):'';
}
function grammar(text,owner,other) {
    const prose=outsideSpeech(text).trim();
    if (!prose || /^(?:[（(]\s*)?(?:请(?:用|写|代写)|用.{0,8}的口吻|please\s+write)/iu.test(prose)) return {};
    if (/^(?:我(?:知道了?|明白了?|懂了?|来拿|来吧)|你(?:说吧|先说|先来|知道吗|听我说)|我(?:想|可以|能不能|愿意)[^，,。！？；;]{0,25}[吗么吧呢]|等一(?:下|会儿))[。！？!?…]*$/u.test(prose)) return {};
    const subjects=[...new Set([owner,other,'我','你','她','他'].filter(Boolean))];
    const starts=prose.split(/[。！？，、；;,.!?\n]/u).map(s=>s.trim()).filter(Boolean);
    const leads=starts.map(part=>subjects.find(w=>part.startsWith(w) && action.test(part.slice(w.length)))).filter(Boolean);
    const lead=leads.includes(owner)?owner:leads.includes('我')?'我':leads[0];
    if (!lead) {
        const en=/^(I|You|She|He|They)\s+(?:quietly\s+|slowly\s+)?(?:am|are|is|was|were|have|has|had|took|held|stood|went|said|look|turn|take|put|hold|reach|stand|step|lift|walk|wait|ask|say|nod|[a-z]+ed)\w*\b/iu.exec(prose);
        if (en) {
            const form=en[1].toLowerCase();
            return {self:form==='i'?'first':form==='you'?'second':'third',lead:en[1],forms:[en[1]],address:form==='i' ? (/\byou(?:r|rs)?\b/iu.test(prose)?'you':/\b(?:him|his|her|hers|them|their|theirs)\b/iu.test(prose)?'third':'') : ''};
        }
        if (owner && prose.startsWith(owner) && /^(?:[はが]|\s+(?:looks?|turns?|takes?|puts?|holds?|asks?|[a-z]+ed)\b)/iu.test(prose.slice(owner.length))) {
            return {self:'third',lead:owner,forms:[owner]};
        }
    }
    const self=lead==='我'?'first':lead && (lead===owner || lead==='她' || lead==='他')?'third':lead==='你'?'second':
        !lead && action.test(starts[0]||'')?'omit':undefined;
    const address=prose.startsWith('你') || /(看着|望向|望着|问|对|向|朝|给|等|看了|握住|递给|拉住|身旁的)你|你的|你(?:也|在|正|仍|还|站|坐|看|抬|说)/u.test(prose);
    const forms=subjects.filter(w=>prose.includes(w));
    const third=/(看着|望向|望着|看向|问|向|朝|给|握住|递给|拉住|身旁的)[他她](?!们)|[他她]的(?:手|眼|脸|肩|声音|身影)/u.test(prose);
    return {self,address:self==='first' && address!==third?(address?'you':'third'):'',forms,lead};
}
// Only grammar labels and known names leave this analysis. A speaker's quoted
// "I" and the first person mentioned in someone else's action are not narrators.
function taggedExamples(source,player,character) {
    const examples=new Map();
    let owner='',lines=[];
    function flush() {
        if (!owner) return;
        const text=lines.join(' ').replaceAll('{{user}}',player).replaceAll('{{char}}',character);
        const sample=grammar(text,owner,owner===player?character:player);
        if (sample.self) examples.set(owner,sample);
    }
    for (const line of String(readerText(source)||'').slice(0,24000).split(/\r?\n/u)) {
        const colon=line.search(/[:：]/u);
        const tag=colon<0?'':line.slice(0,colon).trim();
        if (['{{user}}','{{char}}',player,character].includes(tag)) {
            flush();
            owner=tag==='{{user}}'?player:tag==='{{char}}'?character:tag;
            lines=[line.slice(colon+1)];
        } else if (/^\s*<START>\s*$/iu.test(line) || /^[^\s:：]{1,32}[:：]/u.test(line)) {
            flush();owner='';lines=[];
        } else if (owner) lines.push(line);
    }
    flush();return examples;
}
const explicitMode={第一人称:'first',第二人称:'second',第三人称:'third',省略主语:'omit'};
const frameCache=new WeakMap();
function rowGrammar(row,player,character) {
    const cached=frameCache.get(row);
    if (cached && cached.player===player && cached.character===character && cached.text===row.text && cached.narration===row.narration) return cached.g;
    const text=spokenInput(row.text||'',row.name||'原作者','');
    const g=grammar(text,row.name,row.user?character:player);
    frameCache.set(row,{player,character,text:row.text,narration:row.narration,g});
    return g;
}
const histories=new WeakMap();
export function instructedMode(text,owner,other,player,batch=false) {
    const outside=outsideSpeech(spokenInput(text,player,''));
    const cn=/(?:改用|使用|采用|改成|改为|切换到|切到|请以|请用|以|用|本批[：:\s]*|人称[：:\s]*)(第一人称|第二人称|第三人称|省略主语)/gu;
    const en=/\b(?:write in|use|switch to)\s+(?:the\s+)?(first|second|third)[ -]person\b/giu;
    const negative=/(?:不(?:想|要|必|能|可|准|可以|需要|应该)?(?:再|继续)?|别(?:再)?|禁止|避免|无需|勿|不要让.{0,10}|(?:do not|don't|never|avoid))\s*$/iu;
    let result;
    for (const sentence of outside.split(/[。！？；;.!?\n]/u)) {
        let target=player;
        for (const clause of sentence.split(/[，,]/u)) {
            const namesActor=name=>name && (clause.includes('写'+name) || clause.includes('让'+name) ||
                clause.includes('替'+name) || ['旁白','叙述','视角','行动','动作','用','改用','使用','采用'].some(term=>
                    clause.includes(name+'的'+term) || clause.includes(name+term)));
            const character=owner===player?other:owner;
            if (/候选|玩家(?:的)?(?:正文|旁白|叙述|行动|视角|用)|\b(?:player|candidate)s?\b/iu.test(clause) || namesActor(player)) target=player;
            else if (/正文|角色(?:的)?(?:旁白|叙述|行动|视角|用)|\bcharacter\b/iu.test(clause) || namesActor(character)) target=character;
            if (target!==owner) continue;
            for (const m of [...clause.matchAll(cn),...clause.matchAll(en)].sort((a,b)=>a.index-b.index)) {
                const prefix=clause.slice(0,m.index);
                if (negative.test(prefix) || /(?:惯|习惯|喜欢|总是|曾经|以前|原来|以前都)\s*$/u.test(prefix)) continue;
                if (!batch && /^(?:以|用)/u.test(m[0]) && !/请|以后|接下来|从现在|这次|本轮|改|切换|旁白|人称/u.test(prefix)) continue;
                const self=explicitMode[m[1]]||m[1].toLowerCase();
                result={self,lead:self==='third'?owner:undefined};
            }
        }
    }
    return result;
}
export function writingFrame(rows,player,character,examples='',before=Infinity,revision) {
    let user,actor,correction,observed;
    const end=before===Infinity?rows.length:rows.findLastIndex(r=>r.index<before)+1;
    const cached=revision!==undefined && histories.get(rows);
    const same=cached && cached.revision===revision && cached.player===player && cached.character===character && cached.end<=end;
    const begin=same?cached.end:0;
    let completed=same && cached.completed, sent=same && cached.sent;
    for (let i=begin;i<end && !completed;i++) {
        const row=rows[i];
        if (row.user && row.name===player) sent=true;
        else if (sent && !row.user && row.name===character && !(rows[i-1]?.user && requestsPlayerReply(rows[i-1].text,player,character))) completed=true;
    }
    for (let i=end-1;i>=begin && (!user || !actor || !correction);i--) {
        const row=rows[i];
        if (row.user && row.name===player && !row.generated) {
            if (!correction) correction=addressInstruction(row.text);
            if (!observed) observed=rowGrammar(row,player,character).address;
            if (/人称|省略主语|[ -]person\b/iu.test(row.text)) {
                actor??=instructedMode(row.text,character,player,player);
                user??=instructedMode(row.text,player,character,player);
            }
            if (!user) {
                const sample=rowGrammar(row,player,character);
                if (sample.self) user=sample;
            }
        } else if (!actor && !row.user && row.name===character && !(rows[i-1]?.user && requestsPlayerReply(rows[i-1].text,player,character))) {
            const sample=rowGrammar(row,player,character);
            if (sample.self) actor=sample;
        }
    }
    if (same) {user??=cached.user;actor??=cached.actor;correction||=cached.correction;observed||=cached.observed;}
    if (revision!==undefined) histories.set(rows,{revision,player,character,end,user,actor,completed,sent,correction,observed});
    if (!completed) user=undefined;
    if (!actor && examples) actor=taggedExamples(examples,player,character).get(character);
    const styles={first:'第一人称',second:'第二人称',third:'第三人称',omit:'省略主语'};
    const ambiguous=user?.self==='third' && actor?.self==='third' && user.lead===actor.lead;
    const playerSubject=ambiguous?player:user?.lead;
    const playerAddress=correction || (completed?observed:'') || '';
    function guide(owner,other,sample,subject) {
        if (!sample) return owner===character?owner+'沿用宿主角色卡、当前预设和本轮写作要求的旁白与排版。':
            owner+'以直接对白或省主语的动作接话；容易混淆时点名行动者。';
        return owner+'的旁白采用'+styles[sample.self]+(subject?'，行动主语“'+subject+'”指'+owner:'')+'。'+
            (ambiguous?'两人的原代词相同，开头点名'+owner+'，另一人称'+other+'。':'')+
            '引号内的“我”属于实际说话者，对方的举动须有现场依据。'+
            (owner===character?addressGuide(sample.address,other):'')+
            (owner===character?'宿主预设和本轮明确的执笔与排版要求优先。':'');
    }
    return {pov:user?.self||'unknown',playerPovState:!completed?'awaiting-exchange':user?'detected':'no-narration',
        characterVoice:guide(character,player,actor,ambiguous?character:actor?.lead),
        playerVoice:guide(player,character,user,playerSubject),playerSubject,playerAddress};
}
export function playerSamples(s,player,before=Infinity) {
    const samples=[];
    for (const owner of s.rows.slice(-16).reverse()) {
        for (const n of s.records[owner.id]?.notes||[]) {
            const r=s.lookup(n.source);
            if (inward(n) || n.kind==='判断' || owner.index>=before || !r?.user || r.generated || r.name!==player || (n.speaker ? n.speaker!==player : n.subject!==player)) continue;
            if (!s.visible(n.id,player,before) || !Number.isInteger(n.quoteStart) ||
                !r.text.startsWith(n.quote,n.quoteStart) || !n.quote || n.quote.length>240) continue;
            if (!samples.some(x=>x.floor===r.index)) samples.push({floor:r.index,text:n.quote});
            if (samples.length===3) return samples;
        }
    }
    return samples;
}
// Extract authored identity fields without carrying biographies or example scenes
// into another actor's request. Unlabelled details require a witnessed scene.
export function sharedCardFields(fields,owner) {
    const text=[fields.description,fields.personality,fields.scenario].map(readerText).filter(Boolean).join('\n');
    const facts=[];
    for (const line of text.split(/[\n。；]/u).map(s=>s.trim())) {
        const field=/^(?:[-*]\s*)?(性别|年龄|代词|人称|称谓)\s*[:：]\s*(女|男|女性|男性|成年|未成年|成年人|\d{1,3}[岁歳]?|她|他|它|她\/她|他\/他)(?=$|[，,\s])/u.exec(line);
        if (field) facts.push(field[1]+'：'+field[2]);
        const language=/^(?:[-*]\s*)?(国籍|母语|语言|说话语言|Nationality|Native language|Languages?)\s*[:：]\s*([\p{L}][\p{L} /、・-]{0,30})$/iu.exec(line);
        if (language) facts.push(language[1]+'：'+language[2]);
        const subject=line.startsWith(owner)?line.slice(owner.length):line;
        if (/^(?:[（(]?已成年[）)]?|是成年人|为成年人|成年人|未成年|尚未成年)$/u.test(subject)) facts.push(subject);
        if (/^(?:公开设定|公开布局|公开场景)[:：]/u.test(line) && line.length<=240) facts.push(line);
    }
    return [...new Set(facts)].join('。');
}
// The prose may explicitly identify its owner's thoughts before asynchronous
// memory extraction finishes. Keep this separate from witnessed scene facts.
export function currentThoughts(s,viewer,before=Infinity) {
    const turns=exchangeRows(s.rows,before), output=[];
    for (const row of [...turns].reverse()) {
        if (!s.mayUseOwnLine?.(row.id) || delegatedSpeaker([s.previousRow?.(row),row].filter(Boolean),row)) continue;
        for (const thought of thoughtSpans(row)) {
            if (thought.quote.length>240 || !thought.known.includes(viewer) || !sourceAllows(row,viewer,thought.start,thought.quote.length)) continue;
            if ((s.notesAt?.(row)||[]).some(n=>!s.visible(n.id,viewer,before) && thought.start<n.quoteStart+n.quote.length && n.quoteStart<thought.start+thought.quote.length)) continue;
            output.push({floor:row.index,start:thought.start,quote:thought.quote,reason:'执笔人自己的心声'});
            if (output.length===2) return output;
        }
    }
    return output;
}
export function sceneReferences(s,viewer,question='',before=Infinity) {
    const turns=exchangeRows(s.rows,before),ids=new Set(turns.map(row=>row.id));
    const priority=turns.flatMap(row=>s.records?.[row.id]?.notes||[]).filter(n=>ids.has(n.source) &&
        n.mode==='event' && ['行动','发言'].includes(n.kind) && s.visible(n.id,viewer,before))
        .sort((a,b)=>s.lookup(b.source).index-s.lookup(a.source).index).map(note=>({note,score:1}));
    return references(s,viewer,question,before,priority);
}

export function relationEvidence(s,viewer,question,refs,player,character,before=Infinity) {
    const relation=evidenceRelation(question);
    if(!['recipient','holder','barrier'].includes(relation)) return [];
    const opening=firstMeeting(question);
    const first=opening?new Set(s.rows.slice(0,relation==='barrier'?1:3).map(r=>r.index)):null;
    const object=requestedItem(question);
    const fromPlayer=/我.{0,12}(?:把|将)|\bwho(?:m)? did I\b|\bI (?:handed|gave|passed)\b/iu.test(question);
    const found=new Map();
    for(const r of refs) {
        if(first && !first.has(r.floor)) continue;
        const row=s.rowAt(r.floor);
        if(!row || row.index>=before || !r.quote || !Number.isInteger(r.start) || !row.text.startsWith(r.quote,r.start) ||
            !sourceAllows(row,viewer,r.start,r.quote.length) || r.speaker || r.partialHearing ||
            ['猜测','说者声称','当面转告'].includes(r.knowledge)) continue;
        if(relation==='barrier') {
            const noun=/窗|window/iu.test(question)?/窗|window/iu:/门|door|gate/iu;
            if(r.kind==='地点' && noun.test(r.quote) && evidenceRelation(r.quote)==='barrier') found.set(spanKey(r),{r,score:1});
            continue;
        }
        const known=s.entry?.(r.id)?.note?.known || [];
        const transfer=r.holder?r:witnessedTransfers([row],[],[player,character,...known]).find(n=>
            n.known.includes(viewer) && n.quoteStart>=r.start && n.quoteStart+n.quote.length<=r.start+r.quote.length);
        if(!transfer || (fromPlayer && transfer.giver!==player)) continue;
        const item=transfer.item||transfer.subject;
        const score=itemMatch(item,object||question);
        if(object && score===0) continue;
        const match={...r,item,holder:transfer.holder,giver:transfer.giver};
        found.set(spanKey(r),{r:match,score});
    }
    const hits=[...found.values()],best=Math.max(...hits.map(v=>v.score));
    return hits.filter(v=>v.score===best).map(v=>v.r);
}
// Each consumer starts from the same current, witnessed state. A recalled
// source outside the current exchange is supplied separately as history.
export function currentScene(s,viewer,player,character,before=Infinity,question='',material,located) {
    const turns=exchangeRows(s.rows,before);
    const floors=new Set(turns.map(row=>row.index));
    const immediate=(located??immediateScene(s,viewer,player,character,before,question)).filter(n=>floors.has(n.floor));
    const refs=(material||sceneReferences(s,viewer,question,before)).refs;
    const end=turns.at(-1)?.index,transfers=immediate.filter(r=>r.holder && r.floor===end);
    const scene=s.sceneAt?.(viewer,before);
    const positionRows=scene?.positions.filter(p=>p.status==='current').map(p=>({
        floor:p.floor,author:s.lookup(p.source)?.name,start:p.start,kind:'地点',subject:p.subject,mode:'state',
        knowledge:'直接见闻',quote:p.quote,spatial:p.note.spatial,statement:p.subject+' · '+p.place}))||[];
    const result=[];
    for (const item of [...positionRows,...transfers,...refs,...immediate]) {
        if (displacedByTransfer(s.entry?.(item.id)?.note,transfers,item.floor)) continue;
        if (item.historical || inward(item) || ['判断','意图','性格','喜好','原则','经历'].includes(item.kind)) continue;
        if (item.mode==='state' && item.id && !s.currentAt(item.id,viewer,before)) continue;
        if (!floors.has(item.floor) && item.mode!=='state') continue;
        if (item.spatial?.type==='position' && scene && !scene.positions.some(p=>p.status==='current' &&
            p.subject===item.subject && p.floor===item.floor && p.start===item.start)) continue;
        if (!result.some(n=>n.floor===item.floor && n.start===item.start && n.kind===item.kind &&
            (!item.spatial || n.subject===item.subject && n.spatial?.type===item.spatial.type))) result.push(item);
    }
    return result;
}
export async function candidateContext(c,s,_legacyDirector,direction='',world=[]) {
    const fields=writingCardFields(c.getCharacterCardFields?.()||{},c.name1);
    const turns=exchangeRows(s.rows);
    const last=turns.at(-1);
    const prompt=[last?.user && last.name===c.name1?readerText(spokenInput(last.text,last.name,c.name1)):'',direction].filter(Boolean).join(' ');
    const found=sceneReferences(s,c.name1,prompt);
    const situation=characterSituation(s,c.name1,prompt,{other:c.name2,material:found,precise:focusedAnswer(prompt)||asksSource(prompt)||asksVerbatim(prompt)});
    const located=immediateScene(s,c.name1,c.name1,c.name2,Infinity,prompt);
    const view=currentScene(s,c.name1,c.name1,c.name2,Infinity,prompt,found,located);
    const transfers=view.filter(r=>r.holder && r.floor===last?.index);
    const refs=found.refs.filter(r=>!inward(r) && r.kind!=='判断' &&
        (asksPast(direction) || !displacedByTransfer(s.entry?.(r.id)?.note,transfers,r.floor))),partial=found.partial;
    const frame=writingFrame(s.rows,c.name1,c.name2,fields.mesExamples,Infinity,s.voiceRevision);
    // The player may also write omniscient third-person prose. Use only verified
    // spans even for player-authored history; preserve the actual speaking order.
    const floors=new Set(s.rows.slice(-8).map(row=>row.index));
    const recent=refs.filter(r=>floors.has(r.floor)).sort((a,b)=>a.floor-b.floor).map(r=>r.floor);
    const afterFloors=turns.map(r=>r.index);
    const immediate=[...view,
        ...located.filter(r=>!afterFloors.includes(r.floor))];
    for(const item of immediate.reverse()) {
        if(!refs.some(r=>r.floor===item.floor && r.start===item.start && r.quote===item.quote)) {
            refs.unshift(afterFloors.includes(item.floor)?item:{...item,historical:true});
        }
    }
    // Spend the existing material budget on the end of the exchange first.
    const leadIds=new Set(situation.routes.map(route=>route.id));
    refs.sort((a,b)=>Number(afterFloors.includes(b.floor))-Number(afterFloors.includes(a.floor)) ||
        Number(leadIds.has(b.id))-Number(leadIds.has(a.id)));
    const mostRecent=[...turns].reverse().slice(0,3);
    const heads=mostRecent.flatMap(row=>{
        const here=refs.filter(r=>r.floor===row.index);
        return [here.findLast(r=>r.kind==='发言' && /[？?]|还是|你选/u.test(r.quote||'')),
            here.findLast(r=>r.kind==='发言'),here.findLast(r=>['行动','物品','事项','抉择'].includes(r.kind)),here[0]].filter(Boolean);
    });
    const recalled=immediate.filter(r=>!afterFloors.includes(r.floor));
    heads.splice(Math.min(heads.length,3),0,...refs.filter(r=>recalled.some(old=>old.floor===r.floor && old.start===r.start)).slice(0,3));
    // An explicit recall or question needs its most relevant older answer
    // before expendable recent filler when the mobile budget is tight.
    const latestMaterial=refs.filter(n=>n.floor===last?.index).map(n=>n.quote||n.gist||'').join(' ');
    const request=[prompt,latestMaterial].join(' ');
    const tracing=/最初|后来怎么|怎么改过|变迁|沿革|演变|originally|how (?:it|that) changed/iu.test(request);
    let requestedHistory=[];
    if (/[？?]|最初|先前|后来|起初|从前|开场|当时|回顾|回忆/u.test(request)) {
        const old=refs.filter(r=>r.floor<turns[0]?.index && r.id);
        const topical=s.select(c.name1,request,Infinity,12).filter(hit=>hit.score>0).map(hit=>old.find(n=>n.id===hit.note.id)).filter(Boolean);
        requestedHistory=topical.slice(0,4);
        heads.splice(Math.min(1,heads.length),0,...requestedHistory);
    }
    if (tracing) {
        const stages=refs.filter(r=>r.kind==='事项' && r.id).sort((a,b)=>a.floor-b.floor || a.start-b.start);
        const primary=refs.find(r=>r.kind==='事项' && r.id);
        const topic=primary && s.entry(primary.id)?.note.topic;
        const relevant=stages.filter(r=>s.entry(r.id)?.note.topic===topic);
        const revisions=relevant.filter(r=>['改期','改口'].includes(s.entry(r.id)?.note.phase));
        const currentItem=refs.find(r=>r.kind==='物品' && !r.historical && topic?.includes(r.subject));
        const recalledSpans=refs.filter(r=>r.historical && !r.id && recalled.some(v=>v.floor===r.floor && v.start===r.start));
        const timeline=[...recalledSpans,relevant[0],...revisions.slice(-3),currentItem,relevant.at(-1)].filter(Boolean);
        heads.unshift(...timeline.slice(0,7));
    }
    const pair=turns.slice(-2).reverse().flatMap(row=>{
        const available=refs.filter(r=>r.floor===row.index && !r.historical);
        const first=available.find(r=>r.currentChange || r.impact==='后续选择') ||
            available.findLast(r=>r.kind==='发言') || available.at(-1);
        return first?[first]:[];
    });
    // When the last actual floor asks about past events, an unrelated long
    // reply *before* that question must not consume the space for its answer.
    // After a character reply, the newest answered pair still leads together.
    if (last?.user && pair[0]?.floor===last.index && requestedHistory.length) {
        pair.splice(1,0,...requestedHistory);
    }
    refs.splice(0,refs.length,...new Set([...pair,...heads,...refs]));
    const requested=relationEvidence(s,c.name1,prompt,refs,c.name1,c.name2);
    if(requested.length) {
        const keys=new Set(requested.map(spanKey));
        refs.splice(0,refs.length,...requested,...refs.filter(r=>!keys.has(spanKey(r))));
    }
    const query=[direction,...refs.slice(0,10).map(n=>n.quote||n.gist||n.statement)].filter(Boolean).join(' ').slice(0,4200);
    const travel=routeQuestion([direction,latestMaterial,prompt].join(' '));
    const roadQuestion=[direction,prompt,latestMaterial].filter(Boolean).join(' ');
    const journey=live=>travelForTurn(live,c.name1,roadQuestion,Infinity,immediateScene(live,c.name1,c.name1,c.name2,Infinity,direction));
    const {items:places,trip,evidence:routeProof=[]}=travel?journey(s):{items:[]};
    const cast=s.castEvidence?.(c.name1,query,Infinity,3)||[];
    const books=typeof world==='function'?await world({viewer:c.name1,player:c.name1,character:c.name2,query}):world;
    const ranked=rankCandidateLore(books,query);
    const {inquiry}=situation;
    const thoughts=currentThoughts(s,c.name1);
    const expression=[situation.expression,...thoughts.map(n=>'第'+n.floor+'楼'+c.name1+'自己的心声：'+n.quote)].filter(Boolean).join('\n');
    // The current position has its own scoped entry and source floor. Repeating
    // incidental first-person movement as a writing sample changes the voice.
    const current=refs.filter(r=>r.spatial?.type!=='position' && !(r.kind!=='发言' && !asksPast(direction) &&
        s.movementSpan?.(s.rowAt(r.floor),c.name1,r.start,r.quote?.length))).map(({id,...reference})=>{
        if (tracing && reference.kind==='事项' && reference.quote && id) {
            const {phase,topic}=s.entry(id).note;
            delete reference.statement;
            Object.assign(reference,{phase,topic});
        }
        return reference;
    });
    const sceneLocation=writingLocation(s.sceneAt?.(c.name1));
    const packet={...(sceneLocation?{sceneLocation}:{}),...(inquiry?{inquiry}:{}),...(expression?{expression}:{}),exchangeTurns:turns.map(row=>({floor:row.index,author:row.name,role:row.user?'玩家':'角色'})),afterFloors,recent,current,partial,memory:[],player:c.name1,character:c.name2,actor:c.name1,
        ...(travel?{travel:true,geography:places.slice(0,7).map(routeForWriting),...(trip?{itinerary:trip}:{})}:{}),
        ...(cast.length?{scenePeople:cast.map(({id,source,...r})=>r)}:{}),
        addressing:frame.playerVoice || undefined,playerWriting:{owner:c.name1,narration:frame.pov,...(frame.playerAddress?{address:frame.playerAddress}:{}),...(frame.pov==='third' && frame.playerSubject ? {subject:frame.playerSubject} : {}),samples:playerSamples(s,c.name1)},persona:playerProfile(fields,c.name1,c.name2,query),
        authorReference:{owner:c.name2,character:sharedCardFields(fields,c.name2),voice:'',
            setting:'',example:'',world:ranked},
        knowledge:'只从本视角证据采用旧事。沿用玩家自己的口吻，根据其可见的关系和态度变化接话。角色卡口吻属于该角色。'+[sharingGuidance([],found.refs),accountGuidance(prompt)].filter(Boolean).join(' ')};
    const sceneRevision=JSON.stringify(sceneLocation);
    const fitted=await fitCandidate(c,packet,tracing);
    // Keep the evidence fence off the wire. A background commit is harmless
    // unless it closes a selected state or restricts one of these excerpts.
    const selected=refs.filter(r=>r.id && fitted.current.some(n=>n.floor===r.floor && n.start===r.start && n.kind===r.kind));
    const transient=immediate.filter(r=>!r.id && fitted.current.some(n=>n.floor===r.floor && n.start===r.start && n.quote===r.quote));
    const extra=[...new Set([...(fitted.itinerary?routeProof:[]),...places.filter(r=>fitted.geography?.some(n=>n.floor===r.floor && n.quote===r.quote))]),...cast.filter(r=>fitted.scenePeople?.some(n=>n.floor===r.floor && n.quote===r.quote))];
    Object.defineProperty(fitted,'traceRows',{value:[...extra,...selected,...(fitted.expression?thoughts:[]),...transient.map(r=>fitted.current.find(n=>n.floor===r.floor && n.start===r.start && n.quote===r.quote)),
        ...fitted.playerWriting.samples.map(n=>({floor:n.floor,quote:n.text,reason:'玩家已发送的文风样本'}))]});
    Object.defineProperty(fitted,'stillVisible',{value:live=>{
        if (live.revision!==s.revision &&
            sceneRevision!==JSON.stringify(writingLocation(live.sceneAt?.(c.name1)))) return false;
        if (extra.some(r=>(r.id && s.entry?.(r.id) && !live.visible(r.id,c.name1)) || (r.statusId && s.entry?.(r.statusId) && !live.visible(r.statusId,c.name1)))) return false;
        if ((fitted.geography?.length || fitted.itinerary) && live.revision!==s.revision) {
            const result=journey(live),now=result.items;
            if (fitted.itinerary && JSON.stringify(fitted.itinerary)!==JSON.stringify(result.trip)) return false;
            const updated=new Set(now.map(r=>JSON.stringify(routeForWriting(r))));
            if (fitted.geography?.some(a=>!updated.has(JSON.stringify(a)))) return false;
        }
        if(selected.some(r=>!live.visible(r.id,c.name1) || (r.mode==='state' && !r.historical && !live.currentAt(r.id,c.name1,Infinity)))) return false;
        const now=immediateScene(live,c.name1,c.name1,c.name2,Infinity,direction);
        return transient.every(t=>now.some(n=>n.floor===t.floor && n.start===t.start && n.quote===t.quote));
    }});
    return fitted;
}



async function fitCandidate(c,packet,tracing=false) {
    // Budget the material before adding the candidate/review instructions.
    // Count locally with a conservative byte ceiling before asking the host tokenizer.
    const cap=Math.min(c.getTokenCountAsync || tracing?4000:1800,Math.max(128,Math.floor((Number(c.maxContext)||8192)/3)));
    const ref=packet.authorReference;
    // Tokenization can cross the mobile WebView bridge. After an over-budget
    // measurement, wait until enough bytes have been dropped to try again.
    let nextProbe=cap*5,probes=0;
    const encoder=new TextEncoder();
    while (true) {
        const serialized=JSON.stringify(packet);
        const bytes=encoder.encode(serialized).length;
        if (bytes<=cap) break;
        if (bytes<=nextProbe && probes<3 && c.getTokenCountAsync) {
            probes++;
            nextProbe=0;
            try {
                const count=await c.getTokenCountAsync(serialized,0);
                if (Number.isFinite(count) && count>0) {
                    if (count<=cap) break;
                    nextProbe=Math.floor(bytes*cap/count);
                }
            } catch { /* The byte ceiling also works offline. */ }
        }
        const local=packet.sceneLocation?.surroundings,familiar=packet.sceneLocation?.familiar;
        if (familiar && (familiar.routes.length>2 || familiar.places.length>3)) {
            if (familiar.places.length>3) familiar.places.pop();else familiar.routes.pop();
            packet.partial=true;
        } else if (local && local.exits.length+local.objects.length>10) {
            (local.exits.length>local.objects.length?local.exits:local.objects).pop();packet.partial=true;
        } else if (ref.example) ref.example='';
        else if (ref.world.some(w=>w.text?.length>240)) {
            const largest=ref.world.reduce((a,b)=>a.text.length>b.text.length?a:b);
            largest.text=excerpt(largest.text,Math.ceil(largest.text.length/2));
            packet.partial=true;
        } else if (ref.world.length>2) {ref.world.pop();packet.partial=true;}
        else if ([packet.persona,ref.character,ref.setting].some(t=>t.length>110)) {
            const [obj,key]=[[packet,'persona'],[ref,'character'],[ref,'setting']].sort(([a,x],[b,y])=>b[y].length-a[x].length)[0];
            obj[key]=excerpt(obj[key],Math.max(100,Math.ceil(obj[key].length/2)));
            packet.partial=true;
        } else if (ref.world.length>1) {ref.world.pop();packet.partial=true;}
        else if (ref.world[0]?.text.length>90) {
            ref.world[0].text=excerpt(ref.world[0].text,80);packet.partial=true;
        } else if (tracing && packet.scenePeople?.length) {delete packet.scenePeople;packet.partial=true;}
        else if (packet.scenePeople?.length>1) {packet.scenePeople.pop();packet.partial=true;}
        else if (packet.geography?.length>3) {packet.geography.pop();packet.partial=true;}
        else if (packet.current.length>2) {
            packet.partial=true;
            packet.current.pop();
            packet.recent=packet.recent.filter(f=>packet.current.some(r=>r.floor===f));
        } else if (packet.inquiry) {delete packet.inquiry;packet.partial=true;}
        else if (ref.world.length) {ref.world=[];packet.partial=true;}
        else if (packet.expression) {delete packet.expression;packet.partial=true;}
        else if (packet.playerWriting.samples.length) packet.playerWriting.samples.pop();
        else if (ref.voice) ref.voice='';
        else if (packet.scenePeople?.length) {delete packet.scenePeople;packet.partial=true;}
        else if (packet.geography?.length>1) {packet.geography.pop();packet.partial=true;}
        else if (packet.current.some(n=>n.kind==='发言' && n.quote && (n.statement || n.value))) {
            // The draft and review transmit a witnessed utterance just once.
            // Fit the same content here before dropping either side of the pair.
            for (const n of packet.current) if (n.kind==='发言' && n.quote) {delete n.statement;delete n.value;}
        }
        else if (packet.knowledge) {delete packet.knowledge;packet.partial=true;}
        else if (packet.addressing && packet.playerWriting?.narration) {delete packet.addressing;packet.partial=true;}
        else if (familiar) {delete packet.sceneLocation.familiar;packet.partial=true;}
        else if (local && (local.exits.length>1 || local.objects.length>1)) {
            (local.exits.length>local.objects.length?local.exits:local.objects).pop();packet.partial=true;
        } else if (packet.current.length) {packet.current.pop();packet.recent=packet.recent.filter(f=>packet.current.some(r=>r.floor===f));packet.partial=true;}
        else if (packet.persona || ref.character || ref.setting) {packet.persona='';ref.character='';ref.setting='';packet.partial=true;}
        else if (packet.geography?.length) {delete packet.geography;delete packet.itinerary;packet.partial=true;}
        else throw Error('当前上下文预算过小，放不下候选的基本视角材料。');
    }
    return packet;
}

