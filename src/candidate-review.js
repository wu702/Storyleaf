import {witnessedTransfers} from './transfer.js';

const sourceFields=['utterance','fragment','fact','original','gist'];
const wordSplitter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'word'}):null;
const stopWords=new Set(['this','that','there','what','with','would','could','please','about','your','have','the','you','and','我','你','可以','那个','这个','什么','我们']);
function terms(text) {
    const lower=String(text).toLowerCase();
    const words=wordSplitter?[...wordSplitter.segment(lower)].filter(t=>t.isWordLike).map(t=>t.segment):
        lower.match(/\p{Script=Han}|[a-z]+/gu)||[];
    return new Set(words.filter(w=>!stopWords.has(w) && (w.length>1 || /\p{Script=Han}/u.test(w))));
}
function relevance(text,wanted) {
    return [...terms(text)].reduce((score,word)=>score+(wanted.has(word)?Math.min(5,word.length):0),0);
}
// Send exact excerpts from the player's admitted evidence. A disconnected prefix
// and suffix must never look like one continuous quotation.
function excerpt(text,wanted,limit) {
    if (!text || text.length<=limit) return text;
    const clauses=text.match(/[^。！？.!?\n]+[。！？.!?]?/gu)||[text];
    const best=clauses.reduce((a,b)=>relevance(b,wanted)>relevance(a,wanted)?b:a).trim();
    if (best.length<=limit) return best;
    const lower=best.toLowerCase();
    const hit=[...wanted].sort((a,b)=>b.length-a.length).map(w=>lower.indexOf(w)).find(i=>i>=0)??0;
    const start=Math.max(0,Math.min(best.length-limit,hit-Math.floor(limit/3)));
    return best.slice(start,start+limit);
}
function profileExcerpt(text,wanted,limit) {
    if(!text || text.length<=limit) return text||'';
    const parts=text.split(/(?<=[。！？.!?])|\n/u).map(s=>s.trim()).filter(Boolean);
    const identity=/^(?:[-*]\s*)?(?:性别|年龄|称谓|代词|姓名|职业|身份|作者定案|gender|age|pronouns?|name|occupation|identity|author decision)\s*[:：]/iu;
    const fixed=parts.filter(s=>identity.test(s)).map(s=>excerpt(s,wanted,90));
    const other=parts.filter(s=>!identity.test(s)).sort((a,b)=>relevance(b,wanted)-relevance(a,wanted));
    const selected=[];
    let remaining=limit;
    for(const line of [...fixed,...other]) {
        if(remaining<15) break;
        const part=excerpt(line,wanted,remaining);
        selected.push(part);remaining-=part.length+1;
    }
    return selected.join('\n');
}
export function reviewMaterial(material,cards,previous,phrases) {
    const wanted=terms([material.request,...cards.flatMap(c=>[c.title,c.body])].filter(Boolean).join('\n'));
    const score=n=>relevance(sourceFields.map(k=>n[k]||'').join(' '),wanted);
    const rank=rows=>rows.map((n,i)=>({n,i,s:score(n)})).sort((a,b)=>b.s-a.s || b.n.floor-a.n.floor || a.i-b.i);
    const shorten=n=>Object.fromEntries(Object.entries(n).map(([k,v])=>[k,sourceFields.includes(k)?excerpt(v,wanted,190):v]));
    const recent=material.latestExchange||[];
    const lastFloor=Math.max(-1,...recent.map(n=>n.floor));
    const small=recent.length<=3 && recent.every(n=>sourceFields.every(k=>(n[k]?.length||0)<=190));
    const selected=small?recent.map((n,i)=>({n,i})):rank(recent).filter(({s,n})=>s || n.floor>=lastFloor-1).slice(0,8);
    // Preserve the newest observed action in a long turn even if a draft echoes
    // several older facts. A question is never an affirmative source.
    const last=recent.findLast(n=>n.floor===lastFloor);
    if (last && !selected.some(x=>x.n===last)) selected.push({n:last,i:recent.lastIndexOf(last)});
    selected.sort((a,b)=>a.i-b.i);
    const {owner,narration,address,subject}=material.playerWriting||{};
    const view={player:material.player,character:material.character,category:material.category,
        ...(material.promptLocale?{promptLocale:material.promptLocale}:{}),
        ...(material.request?{request:material.request}:{}),perspective:material.perspective,
        ...(owner||narration?{playerWriting:{owner,narration,address,subject}}:{}),
        latestExchange:selected.map(({n})=>shorten(n)),
        current:rank(material.current||[]).filter(x=>x.s>0).slice(0,6).map(({n})=>shorten(n)),
        cards:cards.map(({title,body},i)=>({id:i+1,title,body}))};
    if (material.persona) view.persona=profileExcerpt(material.persona,wanted,320);
    if (material.sceneLocation) view.sceneLocation=material.sceneLocation;
    if (material.authorReference) {
        const ref=material.authorReference;
        const world=(ref.world||[]).filter(w=>relevance(w.text,wanted)>0).slice(0,3)
            .map(w=>({...w,text:excerpt(w.text,wanted,170)}));
        // ref.character was already restricted by sharedCardFields. Retain the
        // partner's public identity for pronoun and attribution checks.
        if (world.length || ref.character) view.authorReference={
            owner:ref.owner,character:profileExcerpt(ref.character,wanted,210),world};
    }
    if (material.travel) {view.travel=material.travel;view.geography=material.geography;}
    if (previous.length) view.previousOptions=previous.map(c=>({...c,opening:excerpt(c.opening,wanted,230)}));
    if (phrases.length) view.voiceCheck={owner:material.character,phrases};
    return view;
}

const verdictNames={keep:'保留',duplicate:'重复',genre:'分类',conflict:'冲突',agency:'越权',private:'泄底',incomplete:'核证不足'};
const basisNames={new:'新选择',past:'承接旧事',probe:'试探'};
export function readReviewLabels(review) {
    if (!Array.isArray(review?.decisions)) return review;
    return {...review,decisions:review.decisions.map(d=>d && ({...d,verdict:verdictNames[d.verdict]||d.verdict,basis:basisNames[d.basis]||d.basis}))};
}

export function groundedPremises(anchors,material) {
    const sources=[...(material.latestExchange||[]),...(material.current||[])];
    return Array.isArray(anchors) && anchors.length>0 && anchors.every(a=>{
        if (!a || typeof a.text!=='string' || !a.text.trim() || typeof a.owner!=='string' || !a.owner.trim()) return false;
        if (a.source==='persona') return a.owner===material.player && material.persona?.includes(a.text);
        return sources.some(n=>{
            if (n.floor!==a.floor || n.kind!==a.kind || ![n.utterance,n.fragment,n.original,n.fact,n.gist].some(t=>t?.includes(a.text))) return false;
            if ((n.speaker||n.subject||n.author)===a.owner) return true;
            // A witnessed transfer can be indexed by its object. Accept its
            // grammatically named giver, never the floor author by default.
            if (n.kind!=='行动' || !n.fact || !a.text.includes(a.owner)) return false;
            return witnessedTransfers([{text:n.fact,name:n.author}],[],[material.player,material.character])
                .some(t=>t.giver===a.owner && t.quote.includes(a.text));
        });
    });
}

function anchorTouchesDraft(anchor,body,owner) {
    const text=anchor.text.replaceAll(owner,' ').toLowerCase(),draft=body.replaceAll(owner,' ').toLowerCase();
    const fragments=text.match(/[\p{Script=Han}]{2,}|[a-z]{3,}/gu)||[];
    return fragments.some(fragment=>/^\p{Script=Han}/u.test(fragment)?
        [...fragment.slice(1)].some((_,i)=>draft.includes(fragment.slice(i,i+2))):draft.includes(fragment));
}

// A model can leave a negative duplicate reference implicit while explicitly
// retaining a card. The caller still compares actual action, effect and text.
// A malformed judgement never supplies permission to keep that card.
export function normalizeCandidateReview(review,cards,previous=[],material={}) {
    if (!Array.isArray(review?.decisions)) throw new SyntaxError('审卡缺少判断列表');
    review=readReviewLabels(review);
    const groups=new Map();
    for (const decision of review.decisions) {
        const id=decision?.id;
        if (!Number.isInteger(id) || id<1 || id>cards.length) continue;
        groups.set(id,groups.has(id)?null:decision);
    }
    const priorIds=new Set(previous.map(p=>p.id));
    const decisions=cards.map(({id,body})=>{
        const invalid=reason=>({id,verdict:'核证不足',reason});
        const d=groups.get(id);
        if (!d) return invalid('本卡缺少唯一可核对的审卡结果');
        if (d.verdict!=='保留') return d;
        if (typeof d.action!=='string' || !d.action.trim() || typeof d.effect!=='string' || !d.effect.trim())
            return invalid('本卡未说明玩家的实际行动与下一步影响');
        if (d.requires!=null && !Array.isArray(d.requires)) return invalid('本卡的现场条件无法核对');
        const noMatch=d.sameAs==null || d.sameAs===0 || typeof d.sameAs==='string' && /^(?:0|无|无重复|没有重复|none|null)?$/iu.test(d.sameAs.trim());
        const sameAs=noMatch?'':typeof d.sameAs==='string'?d.sameAs.trim().toUpperCase():'?';
        const withinCurrent=/^C[1-9][0-9]*$/u.test(sameAs) && Number(sameAs.slice(1))<id;
        if (sameAs && !withinCurrent && !priorIds.has(sameAs)) return invalid('本卡的重复比对编号无效');
        const label=typeof d.basis==='string' && /^(承接旧事|新选择|新试探|试探)(?:$|[：:，,；;。])/u.exec(d.basis.trim());
        let basis=label?.[1];
        if (!basis && typeof d.basis==='string' && d.basis.trim() && typeof body==='string' &&
            typeof d.quote==='string' && d.quote.trim() && body.includes(d.quote) && groundedPremises(d.anchors,material) &&
            d.anchors.some(a=>anchorTouchesDraft(a,body,a.owner))) basis='承接旧事';
        if (!basis) return invalid('本卡未辨明成立所需的前提');
        return {...d,basis:basis==='新试探'?'试探':basis,sameAs};
    });
    return {...review,decisions};
}
