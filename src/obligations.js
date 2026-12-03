// The writer and the person answering may alternate. The original parties and
// the object of an obligation stay attached to it across changes of wording.
const terminal=new Set(['拒绝','结果','撤回','兑现','失效','完成','拒绝改期']);
const phases=new Set(['请求','答应','许可','拒绝','执行','结果','改口','撤回','兑现','失效',
    '改期请求','改期','拒绝改期','部分履行','完成','再次发起','补充条件','待办']);
const aliases={承诺:'答应',履行中:'执行',部分完成:'部分履行',已完成:'完成',已取消:'撤回',取消:'撤回',重新发起:'再次发起',
    requested:'请求',proposed:'请求',agreed:'答应',accepted:'答应',confirmed:'答应',permitted:'许可',declined:'拒绝',
    'in progress':'执行',fulfilled:'兑现',completed:'完成',cancelled:'撤回',canceled:'撤回',withdrawn:'撤回',expired:'失效',
    'reschedule requested':'改期请求',rescheduled:'改期','reschedule declined':'拒绝改期','partly fulfilled':'部分履行'};
export const obligationPhase=phase=>aliases[String(phase||'').toLowerCase()] || phase;
export function isOpenObligation(n) {
    const phase=obligationPhase(n.phase);
    return n.kind==='事项' && phases.has(phase) && !terminal.has(phase);
}
export function isActionableNote(n) {
    if (!n || n.current===false || n.withdrawn || ['end','correction'].includes(n.mode)) return false;
    if (n.kind==='事项') return isOpenObligation(n);
    if (terminal.has(obligationPhase(n.phase))) return false;
    return ['意图','约定','职责','抉择'].includes(n.kind) && n.mode==='state';
}
export const proposedChange=n=>['改期请求','拒绝改期'].includes(obligationPhase(n.phase));
export function legacyAgreement(n) {
    return n.kind==='约定' && n.mode==='state' && n.subject && n.target && (n.topic||n.slot);
}
export function asObligation(n) {
    return legacyAgreement(n)?{...n,kind:'事项',phase:n.phase||'待办',topic:n.topic||n.slot}:n;
}

// Only collapse lexical equivalents of a named operation. Matching two keys
// by the word "key", or two errands by the same participants, is insufficient.
function topicParts(topic) {
    const text=topic.toLowerCase().replace(/[\s·/／:：的]/gu,'')
        .replace(/(?:申请|请求|承诺|约定|事项|改期|安排|期限|事宜|任务|计划|时间|地点)/gu,'');
    for (const [verb,rx] of [
        ['归还',/归还|还回|送回|返还|交还|还给|return/gu],
        ['递送',/送达|递送|送交|递交|交付|deliver/gu],
        ['修理',/修理|修复|维修|repair/gu],
        ['寻找',/寻找|找寻|寻回|searchfor/gu],
    ]) if (rx.test(text)) return {verb,object:text.replace(rx,'')};
    return {verb:'',object:text};
}
export function openReturnItem(note) {
    if (!isOpenObligation(note) || proposedChange(note)) return '';
    const {verb,object}=topicParts(note.topic);
    return verb==='归还'?object:'';
}
export function obligationKey(n) {
    if (n.obligationKey) return n.obligationKey;
    const {verb,object}=topicParts(n.topic||n.slot||'');
    return JSON.stringify(['事项',n.subject,n.target||'',verb,object]);
}
function sameParties(a,b) {
    return (a.subject===b.subject && (a.target||'')===(b.target||'')) ||
        (!!a.target && a.subject===b.target && a.target===b.subject);
}
function compatible(a,b) {
    if (a.topic===b.topic) return true;
    const x=topicParts(a.topic), y=topicParts(b.topic);
    return x.verb===y.verb && x.object.length>0 && x.object===y.object;
}
function conflicts(a,b) {
    const x=topicParts(a.topic), y=topicParts(b.topic);
    if (!x.verb || !y.verb) return false;
    if (x.verb!==y.verb) return true;
    // A generic label can be bound to an explicitly cited, more specific one.
    return !!(x.object && y.object && !x.object.includes(y.object) && !y.object.includes(x.object));
}
const amendment=/改(?:在|成|为|到)|改期|延期|提前|推迟|换(?:个|到|在)|instead|reschedul/iu;
const partial=/剩(?:下|余)?[^，。！？]{0,16}(?:未|没|待|还要|稍后)|(?:仅|只)(?:完成|还了|交了|付了)|还有[^，。！？]{1,24}(?:未|没|待)|partially|still owe/iu;
const unfinished=/(?:尚未|还没|没有|未能|不能|无法|还未|没)(?:全部|完全)?(?:完成|办完|归还|交清|交付|结束|兑[现付])|(?:会|将|打算|准备|一定|才能|之前|以后再)(?:尽快|全部)?(?:完成|办完|归还|交清|兑[现付])|not (?:yet )?(?:done|finished|complete)|will (?:finish|complete)/iu;
const due=/明早|明晚|今晚|今早|后天|明天|下周[一二三四五六日]|周[一二三四五六日]|tomorrow morning|tonight/giu;

export function linkObligation(draft,earlier,priorId) {
    let phase=obligationPhase(draft.phase);
    if (!phases.has(phase)) throw Error('事项阶段无效');
    const quote=draft.quote;
    const matches=earlier.map(asObligation).filter(n=>n.kind==='事项' && n.topic && sameParties(draft,n));
    const explicit=priorId && matches.find(n=>n.id===priorId);
    if (priorId && (!explicit || conflicts(draft,explicit))) throw Error('修订对象不属于同一事项');
    const exact=matches.filter(n=>compatible(draft,n));
    // An explicit reference is independently reviewed together with its source
    // quote. Without that reference an unrecognizable paraphrase stays separate.
    const keys=new Set(exact.map(obligationKey));
    const linked=explicit || (keys.size===1 && exact.find(n=>n.subject===draft.subject)) ||
        (keys.size===1 && phase!=='请求' && exact[0]);
    if ((phase==='结果'||phase==='兑现'||phase==='完成') && (unfinished.test(quote) || /[？?]\s*$/u.test(quote))) {
        throw Error('完成阶段的原句仍是疑问、否定或未来计划');
    }
    const remainder=typeof draft.remaining==='string' && draft.remaining.trim() && draft.remaining.length<=100 &&
        quote.includes(draft.remaining.trim())?draft.remaining.trim():'';
    if ((remainder || partial.test(quote)) && ['执行','结果','兑现','完成','部分履行'].includes(phase)) phase='部分履行';
    if (phase==='请求' && linked && isOpenObligation(linked) && amendment.test(quote)) phase='改期请求';
    if (phase==='拒绝' && linked && proposedChange(linked)) phase='拒绝改期';
    if ((phase==='许可'||phase==='答应'||phase==='改口') && amendment.test(quote)) phase='改期';
    const renewed=phase==='再次发起' || (phase==='请求' && linked && terminal.has(linked.phase) && !proposedChange(linked));
    if (renewed) phase='再次发起';
    const origin=linked||draft;
    const key=obligationKey(origin);
    const referent=topicParts(origin.topic).object;
    let condition=draft.condition;
    if (!condition && !terminal.has(phase)) {
        const times=[...new Set(quote.match(due)||[])];
        if (times.length===1) condition=times[0];
    }
    const carry=!condition && linked?.condition && ['答应','执行','部分履行'].includes(phase);
    if (carry) condition=linked.condition;
    const inherited=!!(linked?.id && !renewed && (carry || !referent || !quote.toLowerCase().includes(referent)));
    return {topic:origin.topic,subject:origin.subject,target:origin.target||'',phase,obligationKey:key,
        ...(phase==='补充条件' && linked?{stageBefore:linked.stageBefore||linked.phase}:{}),
        ...(condition?{condition}:{}),...(carry?{conditionSource:linked.conditionSource||linked.source}:{}),
        ...(remainder?{remaining:remainder}:{}),
        ...(linked?.id && !renewed?{linkedTo:linked.id,...(inherited?{inheritsIssue:true,issueRevision:linked.sourceRevision}:{})}:{}),
        ...(renewed?{cycle:draft.source+'@'+draft.quoteStart}:linked?.cycle?{cycle:linked.cycle}:{})};
}
