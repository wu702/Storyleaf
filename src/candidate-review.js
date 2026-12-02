import {witnessedTransfers} from './transfer.js';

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
