// The reviewer sees only the writer's projection. A reference to the visible
// side of a doorway cannot certify the adjoining space or an earlier speaker.
const fold=text=>String(text||'').normalize('NFKC').toLowerCase().replace(/[’‘]/gu,"'").replace(/\s+/gu,' ').trim();
const doorway=/门|出入口|入口|出口|[那这]一?扇|\b(?:door(?:way)?|entrance|exit|threshold|gate)\b/iu;
const attributed=/提(?:到|起|过)(?:过|的)?|说(?:过|起)|告诉过|告知过|指(?:认过|给)|先前.{0,12}(?:说|讲|解释)|听.{0,10}(?:提|说(?:过|的))|据.{1,18}(?:说|讲)|\b(?:mentioned|was told|told (?:me|us|you)|explained|pointed out|according to|had said|once said|previously said|as .{1,25} (?:said|noted)|said (?:that |it |this |that one |the door)|showed (?:me|us)|reminded (?:me|us))\b/iu;
const remembered=/我(?:还)?(?:记得|认得|认出|认准)|(?:常来|早就认识|每次来|以前.{0,12}见过)|\b(?:I (?:reco[g]ni[sz]e|remember|recall)|from (?:my|our) (?:previous|earlier|last) visit|where I (?:used to|always) (?:went|go))\b/iu;
const purpose=/属于|归.{1,18}(?:所有|使用|管)|专供|专用|(?:原来|看起来|似乎|好像|肯定|一定|就是|应该)是.{1,25}(?:用的|房间|卧室|书房|办公室|库房|工作间)|(?:给|留给).{1,18}(?:住的|用的|使用)|(?:门后|门内|这扇门|那扇门|那间|这间|那是|这是).{0,22}(?:的门|的房间|的办公室|的卧室|的屋子)|(?:用作|用来|通向|通往|通到)(?!哪)|\b(?:belongs? to|belonged to|used (?:by|as|for)|reserved for|meant for|is for|serves as|opens (?:on)?to|leads? (?:to|into)|door (?:to|of))\b|\b(?:looks like|must be|is probably|could be|seems to be) (?:the )?[\p{L}][\p{L}'’ -]{0,40}['’]s\b|\b[\p{L}][\p{L}'’-]*(?:'s|’s|s['’])\s+(?:room|quarters|bedroom|office|workshop|study|door)\b/iu;
const destinationNoun=/[\p{Script=Han}]{2,16}(?:房间|工作间|办公室|卧室|库房|的房|的室|的屋|的门)|\b(?:bedroom|workshop|storeroom|office|studio|library|quarters|workroom|utility room|storage room)\b/iu;
const simplePossessive=/\b(?:it|that|this|one|door)(?:['’]s| (?:must be|is|was|might be|could be|looks like|seems to be))\s+(?:(?:the|my|our|your|that) )?([\p{L}'’ -]{1,35}?['’]s)(?=\s*[,—.!?;]|$)|\b(?:door|doorway|entrance)\s*[,—-]\s*(?:(?:the|my|our|your) )?([\p{L}'’ -]{1,35}?['’]s)(?=\s*[,—.!?;]|$)|(?:那是|这是|就是|应该是|属于|归)([\p{Script=Han}]{1,12})的(?:[，。！？；、—]|$)/iu;
const suppliesUse=/(?:是|用来|用作).{0,12}(?:通向|通往|专供)[^谁哪何]|\b(?:door|it|that|this)\s+(?:is|was|serves as) (?:an? |the )?(?:passage|route|entry|entrance|way) (?:to|for)\b/iu;
const signage=/标牌|铭牌|门牌|挂牌|标签|门上(?:刻着|标着|写着|贴着)|没有.{0,4}标(?:识|记)|未标(?:明|注)|\b(?:name[ -]?plate|plaques?|placards?|label(?:led|ed)?|unlabel(?:led|ed)|unmarked|unsigned|signage|(?:the|a|no) sign|inscription|lettering)\b/iu;
const inquiry=/想知道|不知道|不清楚|谁的|哪一间|通向哪|通往哪|有没有|是否|能否|看看有无|找找|找一下|找.*(?:牌|标记)|请问|询问|问问|\b(?:whose|whether|which (?:room|way)|what (?:is|lies|might|could)|where (?:it |this |that |does|might|could)|I (?:wonder|ask|look for|don't know|do not know)|check for|look for|anyone|someone|any sign)\b/iu;
const explicitGuess=/会不会|会是|可能是|也许是|猜测|猜想|我猜|\b(?:maybe|might be|could be|I wonder if|perhaps)\b/iu;
const generic=/什么地方|什么房间|有没有人|有人吗|不知是谁的|不知通往|是谁的|是谁在用|谁在用|别人(?:的)?(?:一间)?房|可能是(?:一间)?房间|\b(?:whose|some(?:one)?['’]?s? (?:room|place)|an? (?:ordinary )?room|anyone|where (?:it|this|that) leads)\b/iu;
const signSearch=/查看(?:是否|有没有)|找.{0,9}(?:牌|标)|想看清|看看有没有|检查(?:一下)?有无|\b(?:look(?:s|ed|ing)? (?:for|to see)|check(?:s|ed)? (?:for|whether|if)|see (?:if|whether)|search(?:es|ed)? for|is there|any sign of)\b/iu;
const signAssertion=/没有|并无|没见|没看见|空白|光秃|写着|刻着|标着|贴着|上写|牌上|从.{0,6}(?:牌|标签).{0,12}(?:认出|得知|看出)|\b(?:no|without|blank|unmarked|unlabel(?:led|ed)|unsigned|reads?|says?|marks?|bears?|label(?:led|ed)|sign (?:of|for)|on the (?:nameplate|label|sign)|can't see (?:a|any))\b/iu;
const sides={n:/北|\bnorth(?:ern)?\b/iu,e:/东|\beast(?:ern)?\b/iu,s:/南|\bsouth(?:ern)?\b/iu,w:/西|\bwest(?:ern)?\b/iu};
const topic=/这边|那边|门后|门内|那间|这间|那一扇|这一扇|那是|这是|\b(?:that one|this one|where it|what lies|the one|(?:it|that|this) (?:must|seems|looks|is|belongs)|(?:it|that|this)['’]s|beyond it)\b/iu;
function refersToExit(text,doors) {
    return doorway.test(text)||topic.test(text)||doors.some(d=>d.destination&&fold(text).includes(fold(d.destination)));
}
function namedInformants(text,material) {
    const names=[material.player,material.character,...(material.sceneLocation?.present||[]),
        ...(material.sceneLocation?.surroundings?.exits||[]).map(e=>e.report?.speaker),...material.current.map(n=>n.speaker),...material.latestExchange.map(n=>n.speaker)];
    const matched=names.filter((name,i,list)=>{
        if (!name||list.indexOf(name)!==i) return false;
        const literal=name.replace(/[.*+?^\${}()|[\]\\]/gu,'\\$&');
        return new RegExp(literal+'(?:以前|先前|刚才|曾经?|之前|刚|也)?(?:提|说|讲|告诉|指给)|(?:据|听)'+literal+
            '|'+literal+'\\s+(?:(?:had|once|just|previously|earlier)\\s+)?(?:mentioned|said|told|showed|explained|pointed|noted)|(?:according to|heard from)\\s+'+literal,'iu').test(text);
    });
    if (matched.length) return matched;
    const other=/\b((?:the |our )[\p{L}'’-]+)\s+(?:(?:had|once) )?(?:mentioned|said|told|showed|explained)|\b([A-Z][\p{L}'’-]+)\s+(?:(?:had|once) )?(?:mentioned|said|told|showed|explained)|听([\p{Script=Han}]{2,8}?)(?:提到|说过|讲过)/u.exec(text);
    return other?[other[1]||other[2]||other[3]]:[];
}
function possibleExits(text,doors) {
    const named=doors.filter(e=>fold(text).includes(fold(e.label))||e.side && sides[e.side]?.test(text));
    return named.length?named:doors;
}
export function exitClaims(body,material) {
    const doors=material.sceneLocation?.surroundings?.exits.filter(e=>e.kind==='door')||[];
    if (!doors.length) return [];
    const claims=[];
    let last=[];
    for(const m of body.matchAll(/[^。！.!?？\n]+[。！.!?？]?/gu)) {
        const text=m[0].trim();
        const related=refersToExit(text,doors);
        if (!related && !(last.length && /^(?:[“"'「『\s]*(?:it|that|this|the one|里面|那边|那是|好像|听说|看起来))/iu.test(text))) {last=[];continue;}
        const targets=related?possibleExits(text,doors):last;
        last=targets;
        // A request for information does not assert its answer. It cannot,
        // however, smuggle in an invented earlier disclosure or observation.
        const source=attributed.test(text) && !/从未(?:说过|提过)|没有(?:人)?(?:告诉|提到)|(?:谁|有人)(?:说过|告诉过).{0,10}[吗么？]|\b(?:nobody|no one|never|has anyone|did (?:anyone|you) (?:mention|say|tell))\b/iu.test(text);
        const recall=remembered.test(text) && (purpose.test(text)||destinationNoun.test(text)) &&
            !/不(?:认得|记得|清楚)|\b(?:don't|do not|cannot|can't) (?:recognize|recall|remember)\b/iu.test(text);
        const sign=signage.test(text)&&signAssertion.test(text)&&!signSearch.test(text);
        const vague=inquiry.test(text)||generic.test(text);
        const possession=simplePossessive.exec(text);
        const elliptical=!!(possession && !/木|色|漆|砖|铸铁|金属|玻璃|斑驳|编织|打磨|褪色/u.test(possession[3]||''));
        const identityText=text.replace(/\bdoor to (?:knock|ask|look|listen|wait|check|see|touch|speak|call|try|feel|tap)\b/giu,'door');
        const identifying=purpose.test(identityText)||elliptical||suppliesUse.test(text)||destinationNoun.test(text);
        const unknown=targets.every(e=>!e.destination);
        const specific=/\bbelongs? to (?:the |that )([\p{L}'’-]+)|(?:属于|归)([\p{Script=Han}]{2,8}?)(?:[。！？；，、]|$)/iu.exec(text);
        const holder=(specific?.[1]||specific?.[2]||'').trim();
        const introduced=holder && !/^(?:谁|某人|某个人|别人|什么人|person|someone|owner|occupant|resident|visitor)$/iu.test(holder) &&
            ![material.player,material.character,...(material.sceneLocation?.present||[]),...material.current.map(n=>n.fact||n.utterance),...material.latestExchange.map(n=>n.fact||n.utterance)]
                .some(t=>fold(t).includes(fold(holder)));
        if (source) claims.push({kind:'report',text,targets});
        if (recall) claims.push({kind:'recognition',text,targets});
        if (sign) claims.push({kind:'sign',text,targets});
        // Concrete guessed ownership still needs a visible basis. A question
        // about who uses the room and an explicitly generic guess remain open.
        if (identifying && (source || introduced || !vague && (unknown || !explicitGuess.test(text))) &&
            !(generic.test(text) && !source)) claims.push({kind:'identity',text,targets});
    }
    return claims.map((c,i)=>({...c,id:'E'+(i+1)}));
}
export function exitReviewInputs(cards,material) {
    const doors=material.sceneLocation?.surroundings?.exits.filter(e=>e.kind==='door')||[];
    return cards.flatMap((card,i)=>{
        const published=[card.title,card.body].filter(Boolean).join('\n');
        const claims=exitClaims(published,material);
        if (doors.some(e=>!e.destination) && refersToExit(published,doors) && !claims.length) {
            return [{card:i+1,id:'E0',check:'surface',claim:published,possibleExits:doors.map(e=>e.label)}];
        }
        return claims.map(({id,kind,text,targets})=>({card:i+1,id,check:kind,claim:text,possibleExits:targets.map(e=>e.label)}));
    });
}
function quotedAnchor(proof,material,kind) {
    if (!Number.isInteger(proof?.floor) || typeof proof.evidence!=='string' || !proof.evidence.trim()) return;
    return [...material.current,...material.latestExchange].find(n=>n.floor===proof.floor && !n.status &&
        (kind==='report'?n.kind==='发言' && n.speaker===proof.speaker && (!n.target || n.target===material.player || n.speaker===material.player):!n.speaker && n.kind!=='发言') &&
        [n.utterance,n.fragment,n.fact,n.original].some(q=>q?.includes(proof.evidence)));
}
function sameDestination(text,destination,proof) {
    if (!destination) return false;
    if (fold(text).includes(fold(destination))) return true;
    if (!proof || proof.destination!==destination || typeof proof.rendered!=='string' || !proof.rendered.trim() || !text.includes(proof.rendered)) return false;
    // An independent reviewer may align an ordinary translation. Repeating
    // a projected English name in a receipt cannot relabel an unrelated
    // English owner in the card (and likewise for Chinese).
    return /\p{Script=Han}/u.test(proof.rendered)!==/\p{Script=Han}/u.test(destination);
}
export function checkExitClaims(card,material,decision) {
    const claims=exitClaims([card.title,card.body].filter(Boolean).join('\n'),material);
    const en=material.promptLocale==='en';
    for(const claim of claims) {
        const proofs=Array.isArray(decision.exitProof)?decision.exitProof:[];
        const proof=proofs.find(p=>p?.id===claim.id && p.kind===claim.kind && typeof p.claim==='string' && claim.text.includes(p.claim) && p.claim.trim().length>=2);
        const candidates=proof?.label?claim.targets.filter(e=>e.label===proof.label):claim.targets;
        const anchor=quotedAnchor(proof,material,claim.kind);
        if (claim.kind==='sign') {
            const text=proof?.evidence;
            if (anchor && signage.test(text) && signAssertion.test(text) && !signSearch.test(text)) continue;
            return en?'The visible face does not establish a sign, inscription or absence of a label. Look or ask without assuming what is marked.':'只证实了门的可见一侧，标牌文字及有无标牌均缺依据。可以察看或询问。';
        }
        if (claim.kind==='report') {
            const names=namedInformants(claim.text,material);
            if (candidates.some(e=>e.destination && e.report?.speaker && (!names.length||names.includes(e.report.speaker)) &&
                (!proof?.speaker||proof.speaker===e.report.speaker) && sameDestination(claim.text,e.destination,proof))) continue;
            if (anchor && doorway.test(proof.evidence) && !purpose.test(claim.text) && !destinationNoun.test(claim.text) &&
                (!names.length||names.includes(proof.speaker))) continue;
            if (anchor && doorway.test(proof.evidence) && typeof proof.destination==='string' &&
                proof.destination.trim() && fold(proof.evidence).includes(fold(proof.destination)) &&
                fold(claim.text).includes(fold(proof.destination)) && (!names.length||names.includes(proof.speaker))) continue;
            return en?'No matching disclosure from that speaker to this person supports the asserted destination or ownership. Remove the alleged earlier account; ask what lies beyond the visible exit.':
                '没有对应的说者、听者和房间名称证据。去掉编出的先前告知，可从眼前出口发问。';
        }
        const known=candidates.some(e=>e.destination && (claim.kind!=='recognition'||e.basis==='familiar'||e.basis==='seen') &&
            sameDestination(claim.text,e.destination,proof));
        if (known) continue;
        // The family owner is separately checked against the grammatical
        // speaker. This also admits ordinary Chinese/English kinship wording.
        if (candidates.some(e=>e.owner?.relation==='parents') &&
            /父母|爸妈|双亲|\b(?:parents?|folks)\b/iu.test(claim.text) && !claim.text.match(attributed)) continue;
        if (anchor && doorway.test(proof.evidence) && proof.destination && fold(proof.evidence).includes(fold(proof.destination)) &&
            fold(claim.text).includes(fold(proof.destination))) continue;
        return en?'Only the visible exit is established. Its owner, use and the room beyond are unconfirmed. Use its observed side or ask neutrally; do not supply a person, label or earlier recognition.':
            '已确认的是眼前出口。门后的房间、用途或屋主尚无依据。按外观行动，或直接问门后是什么地方。';
    }
    return '';
}
