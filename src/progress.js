import {asObligation,isOpenObligation,obligationKey} from './obligations.js';
import {sourceAllows,needsSceneRead,literalSpeech,delegatedSpeaker,spokenInput} from './attribution.js';

// These questions ask about the pair's commitments as a class. A keyword
// search alone often returns yesterday's greeting or a nearby possession.
export function progressIntent(text) {
    if (!/[？?]|(?:请|说说|核对|列出|想知道|想问)|(?:什么|哪件事|哪一件|哪些|要做)[呢吗吧。.!！]?$/iu.test(text) ||
        /从未答应|没有答应|没答应|从未承诺|没有承诺/u.test(text)) return '';
    if (/(?:我|你|我们|咱们).{0,9}(?:答应|承诺|许诺|保证)(?:过|了|要)?.{0,9}(?:什么|哪件|哪桩|哪些|哪一|过吗)|what (?:did|have) (?:I|you|we) promis/iu.test(text)) return 'promises';
    if (/(?:已经|到底|一共|我们|咱们).{0,12}(?:办成|办完|做完|完成|兑现|办妥).{0,10}(?:什么|哪些|哪一|哪件|几件)|(?:还有|还剩|剩下|未完).{0,8}(?:什么|哪些|哪件).{0,8}(?:要做|待办|没做|没办|没完成)|what (?:have we (?:done|finished)|(?:remains|is left) to do)/iu.test(text)) return 'progress';
    return '';
}
const action=/(?:伸手|把|将|转正|翻开|翻到|推到|搁在|核对|察看|查看|细看|检查|交到|递给了|清点|查过|修好|送达)/u;
const tentative=/[？?]|假如|如果|打算|准备|想要|想把|想将|也许|没有.{0,4}(?:完成|做过)|差点|还没|据说|听说|回忆|梦见/u;
const offered=/要我帮|需要我帮|能帮什么|我能.{0,6}做什么|can I help/iu;
const explicitPledge=/^(?:好[的啊]?[，,]\s*)?我(?:答应(?:你)?[，,]?|保证|承诺|一定会|会按时|会如期|会替你|会帮你|会把|会准时)(?!过)/u;
const askForTask=/要我帮|需要我帮|我能.{0,5}做什么|该怎么帮|你(?:先)?说.{0,10}(?:做什么|最急|要紧|该做|先做)|what (?:can|should) I do/iu;
const request=/(?:^|[，,。！!；;]\s*)(?:请(?:你)?|麻烦(?:你)?|劳烦|替我|帮我|你先|你来|你把|先把|先(?:记|写|查|看|守|拿|收|送|交|登记|核对|清点)|守着|记下|登记一下|把.{1,20}(?:送来|交回|带来|收好|填好)|please\s)/iu;

function directAnswer(s,r,actor,player) {
    const prev=s.previousRow?.(r);
    if (r.user || r.name!==actor || !prev?.user || prev.name!==player || s.submittedTo?.(prev)!==actor ||
        !s.mayUseOwnLine?.(prev.id) || needsSceneRead(prev.text) ||
        delegatedSpeaker([prev,r],r) || needsSceneRead(r.text) || r.text.length>900) return null;
    const prompt=spokenInput(prev.text,player,actor).trim();
    const addressed=/^(?:“([^“”]+)”|「([^「」]+)」|"([^"]+)"|([^“”「」『』"：:\n]+))$/u.exec(prompt);
    if (!addressed || !askForTask.test(addressed.slice(1).find(Boolean))) return null;
    // The speaker answers the player's immediately preceding request for a
    // task. Accept one standalone quoted reply, optionally after their own
    // physical gesture. Delimit speaker changes and reports conservatively.
    const m=/^([^“”「」『』"]*)[“「"]([^“”「」『』"]{1,145})[”」"]\s*$/u.exec(r.text);
    if (!m || !request.test(m[2]) || /[？?]|据说|听说|回忆|假如|打算|想要/u.test(m[2])) return null;
    const pre=m[1].trim().replaceAll('推到'+player+'面前','推过来').replaceAll(player,'对方');
    if (pre && (!pre.startsWith(actor) || /耳|电话|传话|转述|念道|心里|冲着|开口对|私下|梦|回忆|对(?!方)|给|向|朝|跟|面前|身旁|手中|手里|看着|另一|第三|旁人|别人|念出|写着|读出|默读|纸条|信上/u.test(pre))) return null;
    if (pre && !/^(?:把|将|抬手|伸手|手指|指尖|转过|推|翻开|点头)/u.test(pre.slice(actor.length))) return null;
    return {quote:m[2],start:r.text.lastIndexOf(m[2])};
}

function sharedSpans(s,a,b,before) {
    const end=before===Infinity?s.rows.length:s.rows.findLastIndex(r=>r.index<before)+1;
    const result=[];
    for (const r of s.rows.slice(Math.max(0,end-25),end-1).reverse()) {
        if (!s.mayUseOwnLine?.(r.id)) continue;
        const stored=s.notesAt?.(r)||[];
        function add(quote,start,kind,speaker,id) {
            if (!quote || quote.length>200 || !Number.isInteger(start) || !r.text.startsWith(quote,start) ||
                !sourceAllows(r,a,start,quote.length) || !sourceAllows(r,b,start,quote.length)) return;
            if (stored.some(n=>start<n.quoteStart+n.quote.length && n.quoteStart<start+quote.length &&
                (!s.visible(n.id,a,before)||!s.visible(n.id,b,before)))) return;
            if (!result.some(x=>x.floor===r.index && x.start===start && x.quote===quote))
                result.push({floor:r.index,author:r.name,start,quote,kind,speaker,id});
        }
        for (const n of stored) {
            if (s.visible(n.id,a,before) && s.visible(n.id,b,before) &&
                (n.kind==='行动' || n.kind==='发言' && n.speaker && [a,b].includes(n.speaker))) {
                add(n.quote,n.quoteStart,n.kind,n.speaker,n.id);
            }
        }
        const pair=[s.previousRow?.(r),r].filter(Boolean);
        for (const n of literalSpeech(pair)) {
            if (n.source===r.id && ((n.speaker===a && n.target===b)||(n.speaker===b && n.target===a)) && request.test(n.quote))
                add(n.quote,n.quoteStart,'发言',n.speaker);
        }
        const instruction=directAnswer(s,r,a,b);
        if (instruction) add(instruction.quote,instruction.start,'发言',a);
        // Actual submission proves who received this user's unambiguous text.
        // Do not borrow a third party's narration, private aside or quotation.
        if (!r.user || r.name!==b || s.submittedTo?.(r)!==a || needsSceneRead(r.text) ||
            r.text.includes('[叙笺作者私密]') || r.text.length>1200) continue;
        for (const match of r.text.matchAll(/“([^”]*)”|「([^」]*)」|『([^』]*)』|"([^"]*)"|[^“”「」『』"。！？?!\n]+[。！？?!]?/gu)) {
            const quote=match.slice(1).find(value=>value!==undefined);
            const text=(quote??match[0]).trim();
            if (quote!==undefined && (r.text.trim()!==match[0] || !offered.test(text) && !explicitPledge.test(text))) continue;
            if (quote===undefined && (!action.test(text)||tentative.test(text))) continue;
            add(text,match.index+match[0].indexOf(text),quote===undefined?'行动':'发言',quote===undefined?'':b);
        }
    }
    return result;
}
export function sharedProgress(s,viewer,player,question,intent,before=Infinity) {
    const facts=s.sharedIssues?.(viewer,player,before)||[];
    const latest=new Map(),refs=[];
    const identity=n=>JSON.stringify([obligationKey(n),n.cycle||'']);
    for (const {note,current} of facts) {
        const n=asObligation(note),key=identity(n);
        if (current && !latest.has(key)) latest.set(key,n);
        if (refs.length<16) refs.push({floor:s.lookup(n.source).index,id:n.id,start:n.quoteStart,quote:n.quote,reason:'双方可核对的事项阶段'});
    }
    const spans=sharedSpans(s,viewer,player,before),lines=['从'+viewer+'自己的经历回想，直接回应'+player+'。记不确切的地方可以问清。'];
    const requests=spans.filter(r=>r.kind==='发言' && r.speaker===viewer && request.test(r.quote));
    if (intent==='promises') {
        const who=/你(?:先前|刚才|到底|以前|当初)?(?:答应|承诺|保证|许诺)|did you promise/iu.test(question)?viewer:player;
        const promised=new Set();
        for (const {note} of facts) {
            const n=asObligation(note),key=identity(n);
            if (n.phase!=='答应' || promised.has(key)) continue;
            const row=s.lookup(n.source), pair=[s.previousRow?.(row),row].filter(Boolean);
            const spoken=n.speaker?null:literalSpeech(pair).find(line=>line.source===n.source &&
                line.quoteStart===n.quoteStart && line.quote===n.quote);
            const standalone=row && /^[“「"]([^“”「」"]+)[”」"]$/u.exec(row.text)?.[1];
            const author=n.speaker || spoken?.speaker || (standalone && standalone===n.quote &&
                explicitPledge.test(standalone)?delegatedSpeaker(pair,row)||row.name:'');
            if (author!==who || /[？?]|如果|假如|并未|没(?:有)?答应/u.test(n.quote)) continue;
            const stage=latest.get(key);
            lines.push(who+'曾答应「'+n.topic+'」，当时说「'+n.quote+'」'+(stage?'；后来这件事的进展为'+stage.phase:'')+'。');
            promised.add(key);
            if (promised.size>=3) break;
        }
        if (!promised.size) {
            const pledge=spans.find(r=>r.speaker===who && explicitPledge.test(r.quote) && !tentative.test(r.quote));
            if (pledge) {lines.push(who+'曾明确说「'+pledge.quote+'」；此后是否履行尚不清楚。');refs.push(pledge);}
            else {
                lines.push('眼下想不起'+who+'亲口应下了哪一件具体的事。');
                const offer=spans.find(r=>r.speaker===who && offered.test(r.quote));
                if (offer) {lines.push(who+'当时问过「'+offer.quote+'」，表示愿意听听需要帮什么忙。');refs.push(offer);}
                if (requests.length && who===player) {
                    lines.push(viewer+'曾交代「'+requests[0].quote+'」。交代与对方亲口应允要分清。');refs.push(requests[0]);
                }
            }
        }
    } else {
        const statuses=[...latest.values()];
        for (const [label,items] of [
            ['已办结',statuses.filter(n=>['完成','兑现'].includes(n.phase))],
            ['当前待办',statuses.filter(isOpenObligation)]]) {
            if (!items.length) lines.push(label==='已办结'?'还说不准哪件约好的事已经办妥。':'尚不能确定双方已经约好接下来由谁做哪件事。');
            else lines.push(label+'：'+items.slice(0,3).map(n=>n.topic+'（'+n.phase+'），当时说「'+n.quote+'」').join('；'));
        }
        for (const r of requests.filter(r=>!facts.some(x=>x.note.source===s.rowAt?.(r.floor)?.id && x.note.quote===r.quote)).slice(0,2)) {
            lines.push(viewer+'此前交代「'+r.quote+'」。可以提起这件事；对方是否答应、是否做完仍须看实际回应。');refs.push(r);
        }
        const acts=spans.filter(r=>r.kind==='行动' && !tentative.test(r.quote)).slice(0,2);
        for (const record of acts) {
            lines.push('两人已经走到这一步：「'+record.quote+'」。这件小事可以说清，整件委托是否办完还要分别看。');
            refs.push(record);
        }
    }
    return {terms:lines.join('\n').slice(0,1400),refs};
}
