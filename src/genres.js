// The four main category IDs come from Pathweaver. See licenses/Pathweaver-MIT.txt.
export const genres = Object.freeze({
    context: '顺势',
    twist: '意外转折',
    character: '新人物',
    explicit: '成人',
    director: '导演',
});

export const categories = genres;

export function categoryFor(value) {
    return Object.hasOwn(categories, value) ? value : 'context';
}

// These alternatives describe changes the player can initiate; they never become history.
export const genreDirections = Object.freeze({
    twist: [
        ['twist-clue','让已有线索在玩家眼前出现一个新的、违背预期的具体变化。用动作或感官直接写出发生了什么，再写玩家的反应','原先合理的预期当场落空，下一楼面对新局面'],
        ['twist-cost','让已经写明的稀缺机会在眼前产生意料外的真实代价，玩家此刻作出由自己承担、难以撤回的选择','已发生的得失直接改写下一步；仅转交东西或另找人询问不能成卡'],
        ['twist-obstacle','从在场已知限制引出意料之外的阻碍，点出原计划为何走不通','改变可行方案，让对方选择如何应对'],
        ['twist-reversal','让玩家采取与先前表象相反的具体行动，用可知的细节解释转向','原本受益方、承担者或行动时机发生改变'],
    ],
    character: [
        ['cast-contact','通过现场已有渠道接通一位第三人，写出对方已经在线的可见或可听信号','玩家此刻可以直接与已接通的人交谈'],
        ['cast-entry','利用眼前已建立的入口或公共场合，与尚未参与此幕的人建立接触','多出一位可以互动的人，加入方式可追溯'],
        ['cast-introduce','让有理由在这里的第三人当场进入视线，玩家能凭称呼或身份辨认来人','本幕已经多了一位可互动的人，后续回应仍由来人决定'],
        ['cast-reach','通过现场合理的联络手段，写出另一端确实有人在听的信号，再由玩家开口','能辨认的新参与者已经在线，答复留给对方'],
    ],
    explicit: [
        ['intimacy-invite','让玩家清楚表达希望与对方发生怎样的成年亲密互动，并发出具体邀请','对方可接受、拒绝或调整邀请'],
        ['intimacy-desire','让玩家说出此刻对对方具体的身体吸引与亲密愿望','对方得到明确的欲望表达，可自行决定回应'],
        ['intimacy-pace','就一项具体的成年亲密互动提出自己的边界与偏好','由两人决定亲密关系推进的方式'],
        ['intimacy-initiate','玩家主动迈出一个明确指向成年亲密的动作，将对方的参与留给对方决定','邀请落到具体行动，情境及双方界限继续有效'],
    ],
});

export const genreCriteria = Object.freeze({
    twist:'遮住分类名判断：如果仍是跟着现有疑点检查、移交、试探、猜原因或向别人核实，即使行动不同、人物很惊讶也判分类退回。expected 从同一条现场摘一段连续原文；turn 只摘本卡中首次发生、揭示或付出的反常事实，result 摘它迫使玩家面对的当下后果。新事实可以是既有物件或环境此刻的反常响应。提问、假设以及“若属实以后会怎样”不能充当本轮实际转折。不得擅定对方反应或编造未证实的旧事。',
    character:'contact 只能摘本幕新出现者的姓名、职务或人物称呼。entry 须逐字摘出这个人已经出现、被玩家看见或已经在线的证据。没有出现第三人，只有向原搭档提议找人、敲门、拨号或等待，一律退回。真实登场只要一个可观察的动作，不要求替新人给答复。',
    explicit:'intent 摘成稿里清楚指向成年亲密互动的邀请、动作或欲望。替搭档同意，或只出现挨近、散步、害羞、普通关怀，均退回。根据上下文判断语义，无需固定措辞。',
});

// Match direction cues on the player's admitted evidence only. Stable order is
// the tie-breaker when a scene affords several equally plausible directions.
const cues={
    'twist-clue':/线索|痕迹|划痕|印记|封条|相反|不一致|反常|clue|trace|seal|inconsistent/iu,
    'twist-cost':/名额|代价|押金|最后一[张个班]|保证金|只剩|牺牲|fare|last (?:seat|place)|deposit|cost/iu,
    'twist-obstacle':/封路|封闭|上锁|堵住|禁止通行|断桥|限行|不通|blocked|locked|closed|impassable/iu,
    'twist-reversal':/坚持|打定主意|本打算|原本决定|坚决|不肯|承诺|誓言|坚持己见|refused|vowed|had planned/iu,
    'cast-contact':/电话|对讲机|呼叫|传声|电台|联络簿|联系名单|phone|radio|intercom/iu,
    'cast-entry':/站台|候车室|车站|街上|大厅|门口|敞着|值班室|问讯台|集市|广场|station|lobby|public square|market|duty office|open (?:office )?door|public .*desk/iu,
    'cast-introduce':/引荐|介绍人|介绍给|带你认识|引见|introduc|introduce you to/iu,
    'cast-reach':/发信|写信|留言|递信|联络地址|寄信|address book|mailbox|leave a message/iu,
    'intimacy-invite':/你愿意|你想不想|邀请|愿意试|would you like|would you want/iu,
    'intimacy-desire':/渴望|欲望|吸引|想要你|desire|attraction|want you/iu,
    'intimacy-pace':/慢一点|慢慢来|边界|界限|停下|先问我|到什么程度|slower|slow down|boundar|ask first/iu,
    'intimacy-initiate':/主动|第一步|你先|make the first move|you first/iu,
};
export function rankedGenrePlans(id,request,recent,older,used,limit) {
    const directions=genreDirections[id];
    if (!directions) return null;
    const available=recent.concat(older).filter(n=>!n.status && (n.utterance||n.fragment||n.fact||n.gist));
    const immediate=new Set(recent);
    return directions.filter(([plan])=>!used.has(plan)).map(([plan,act,effect])=>{
        const cue=cues[plan];
        const anchor=available.find(n=>cue.test(n.utterance||n.fragment||n.fact||n.gist));
        const source=anchor||available[0];
        const score=(cue.test(request||'')?8:0)+(anchor?(immediate.has(anchor)?4:1):0);
        return {id:plan,act,effect,...(source?{floor:source.floor,kind:source.kind}:{}),score};
    }).sort((a,b)=>b.score-a.score).slice(0,limit).map(({score,...plan})=>plan);
}
