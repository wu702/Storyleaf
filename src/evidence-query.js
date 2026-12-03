// The verb being asked about takes precedence over a landmark used to locate it.
// Terms used for ranking never change the original quote, witness or recipient.
const recipient=/交给(?:了)?谁|递给(?:了)?谁|给(?:了)?谁|交到谁|递到谁|谁.{0,12}(?:收下|接收|接过|收到|领取)|\b(?:who(?:m)?\b.{0,70}\b(?:hand(?:ed)?|gave|give|pass(?:ed)?|receive[ds]?|took|take|got|accept(?:ed)?)\b|to whom\b.{0,60}\b(?:give|hand|pass)|which (?:person|of them)\b.{0,60}\b(?:receive|took|got|hand))\b/iu;
const holder=/谁.{0,12}(?:保管|持有|拿着|手上|手里)|在谁(?:的)?(?:手上|手里|手中)|\bwho (?:now |currently )?(?:has|holds?|keeps?|is holding|is keeping)\b/iu;
const barrier=/(?:门|窗).{0,16}(?:开|关|闭|锁|敞)|(?:开|关|闭|锁|敞).{0,6}(?:门|窗)|\b(?:door|window|gate)\b.{0,24}\b(?:open|shut|closed|locked|unlocked)\b|\b(?:open|shut|closed|locked|unlocked)\b.{0,24}\b(?:door|window|gate)\b/iu;

export function evidenceRelation(text) {
    if (recipient.test(text)) return 'recipient';
    if (holder.test(text)) return 'holder';
    if (barrier.test(text)) return 'barrier';
    return '';
}

const vocabulary=[/钥匙|\bkeys?\b/iu,/门票|车票|船票|\btickets?\b/iu,/灯笼|\blanterns?\b/iu];
function terms(value) {
    const words=String(value||'').toLowerCase().match(/[\p{Script=Han}]+|[\p{L}\p{N}]+/gu)||[];
    return new Set(words.flatMap(w=>/\p{Script=Han}/u.test(w)?w.length===1?[w]:Array.from(w.slice(1),(_,i)=>w.slice(i,i+2)):
        /^(?:the|a|an|of|to|at|by|my|your|his|her|did|is|was|who|when)$/u.test(w)?[]:[w]));
}
export function itemMatch(item,query) {
    if (!item) return 0;
    const q=terms(query),keys=terms(item);
    let score=0;
    for (const key of keys) if(q.has(key)) score++;
    for(const rx of vocabulary) if(rx.test(query) && rx.test(item)) score+=2;
    return score;
}

export function requestedItem(text) {
    const match=/(?:把|将)\s*([^，。！？?,]{1,48}?)\s*(?:交(?:还)?|递|还|送)给(?:了)?谁|\b(?:hand(?:ed)?|giv(?:e|en)|gave|pass(?:ed)?)\s+(?:(?:the|a|an|my|your|our)\s+)?([^,;.!?]{1,68}?)\s+to(?:\s+(?:whom|at|by)|[?.,! ]*$)|\bwho (?:received|took|got)\s+(?:(?:the|a|an|my|your|our)\s+)?([^,;.!?]{1,45})/iu.exec(text);
    const item=match?.slice(1).find(Boolean)?.trim()||'';
    return /^(?:它|那件东西|东西|那个|it|this|that|them)$/iu.test(item)?'':item;
}
