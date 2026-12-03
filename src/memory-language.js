// The journal keeps its established stored enum values. Only the model-facing
// schema and enum values change with the task language; raw prose is untouched.
const fields={
    kind:{action:'行动',speech:'发言',intent:'意图',agreement:'约定',item:'物品',place:'地点',presence:'在场',duty:'职责',ability:'能力',posture:'姿态',clothing:'衣着',health:'健康',relationship:'关系',attitude:'态度',habit:'习惯',trait:'性格',principle:'原则',experience:'经历',judgment:'判断',emotion:'情绪',concern:'心事',preference:'喜好',dislike:'厌恶',boundary:'禁忌',choice:'抉择',commitment:'事项',time:'时间',unknown:'未知'},
    knowledge:{fact:'世界事实',firsthand:'直接见闻',disclosure:'当面转告',claim:'说者声称',inference:'猜测'},
    basis:{explicit:'明示',cumulative:'累积',behavior:'行为'},
    retention:{durable:'持续',fading:'淡化',ordinary:'普通'},
    impact:{choice:'后续选择',knowledge:'知情',boundary:'边界',custody:'归属',obligation:'未完事项',progress:'进度'},
    phase:{requested:'请求',accepted:'答应',permitted:'许可',refused:'拒绝',started:'执行',outcome:'结果',revised:'改口',withdrawn:'撤回',fulfilled:'兑现',expired:'失效',reschedule_requested:'改期请求',rescheduled:'改期',reschedule_refused:'拒绝改期',partial:'部分履行',completed:'完成',reopened:'再次发起',conditions_added:'补充条件',pending:'待办'},
    dimension:{trust:'信任',affection:'好感',closeness:'亲密',wariness:'戒备',boundary:'边界',entrustment:'托付'},
    wordingBasis:{wording_matters:'措辞有用途',deliberate_recall:'刻意记诵'},
};
const reversed=Object.fromEntries(Object.entries(fields).map(([key,values])=>
    [key,Object.fromEntries(Object.entries(values).map(([english,stored])=>[stored,english]))]));
export function memoryTerms(note,english=false) {
    const result={...note};
    for(const [field,values] of Object.entries(english?reversed:fields)) {
        if(Object.hasOwn(values,result[field])) result[field]=values[result[field]];
    }
    return result;
}

export const extractionInstruction=[
    'Extract durable story changes. The current scene retains ordinary conversation separately. Return JSON {"notes":[]} and up to ten records only if a later choice, knowledge, boundary, custody, obligation or progress changed. Skip ordinary scenery, greetings and repeated lines.',
    'Each record needs source (S1 etc.), an exact consecutive quote, known (named witnesses), kind, mode, subject, value and knowledge. Use original names and quote the original language. For repeated wording give the UTF-16 quoteStart. Modes: state, event, end, correction. Kinds: '+Object.keys(fields.kind).join(', ')+'. Knowledge: fact, firsthand, disclosure, claim, inference. Impact: choice, knowledge, boundary, custody, obligation, progress. A claim establishes what someone said, not that it is true.',
    'Use speaker for the actual speaker, target for the actual listener or counterpart. Authorship alone does not prove hearing. Hidden thoughts, concerns, emotions and judgments are known only to their owner. Emotion is an event. A judgment is an inference with a stable slot; correct it by naming the old record. Determine witnesses from the actual floor. References to retrieved prior notes use P IDs; independent quotes use dependsOn:[], and deductions list only their necessary prior IDs.',
    'Use commitment/state for an unfinished request. Its stable topic names the action and item, subject is its original initiator, target the counterparty. Phases: '+Object.keys(fields.phase).join(', ')+'. Point revises to the specific P record. Keep an outstanding proposal distinct from a confirmed change. Preserve deadlines, conditions and any unfinished remainder. Only an actual handoff changes the holder. A proposed journey never proves arrival.',
    'Durable character judgments need a stable matter and explicit or cumulative basis. A one-off exception is an event. Carry conditions and actual permission. A directed relationship also needs a dimension: '+Object.keys(fields.dimension).join(', ')+'. Earlier evidence and later contrary evidence matter. Open player decisions use choice; a decision someone already made uses intent. Deliberate verbatim wording may use wordingBasis:wording_matters or deliberate_recall.',
    'Spatial evidence may use spatial:{type:position/visit/route/place,place,from,to,via,direction,access:open/blocked/conditional/unknown,way:forward/both}. Preserve place names exactly, omit unknown fields. Distinguish current position, previous visit, reported access, and travel conditions. Explicitly identified people use cast:[{name,role,alias?}], with role present, left, seen, mentioned or identity. Being named in speech does not place someone there; verify aliases from the quote.',
].join('\n');
export function reviewInstruction(checkJournal,checkIssue,confirm) {
    return [
        'Verify individual records against actual source messages. Return {"keep":["N1"],"add":[]}. Check speaker, listener, witnesses, conditions, dependencies and negation. A refusal to reschedule leaves the original obligation open. Part fulfillment leaves the remainder open. Only a confirmed action or outcome closes an obligation. Wishes, instructions, rumors and guesses do not establish events.',
        'Keep durable changes only. If the player explicitly narrated an arrival, departure, time transition, real handoff, duty or open obligation that the extraction missed, add up to three records with an exact quote outside speech, evidenced witnesses and dependsOn:[]. Use the same English schema and preserve all original wording.',
        checkJournal && 'Inspect the identified speaker’s explicit trust, permission, boundaries, preferences and choices. Add up to four distinct missing state records with explicit basis, stable matter, correct direction, conditions and witnesses; do not promote one-off actions.',
        checkIssue && 'Look for a missing explicit request or promise. Use commitment/state with topic, phase, original parties, source, quote, value and known. A request is not an acceptance.',
        confirm.length && 'For IDs in confirmSpeaker, independently identify speaker and target. If both are established, also return speakers:[{id,speaker,target}]. Omit unconfirmed lines.',
    ].filter(Boolean).join('\n');
}
