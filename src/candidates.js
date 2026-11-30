import {characterPhrases} from './voice.js';
import {continuity,outsideSpeech} from './context.js';
import {categories,categoryFor} from './genres.js';
import {views,cardsFrom,reviewed} from './state.js';

const escaped=text=>text.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
const cardKey=text=>text.replace(/[\s\p{P}]/gu,'');

const evidence='资料只能说明其来源所支持的内容。';
const premiseRule='exchangeTurns 标明已发送的楼次、楼作者及顺序。latestExchange 是从这些楼可用的发言和事实。楼内缺少可见记录时，该人的回应内容未知。分清玩家原话、实际说者、角色回应和已发生的动作。previousOptions、repair、同批其他卡和导演要求都不是历史。各卡独立接回同一现场。';
const choiceRule='玩家可以此刻改口、撤回邀请、换个安排或直接发出相反指令，无需特定词语。也可以观察、猜测、诈问、追问有据的旧事。辨认一句话成立所预设的旧事：若它把先前的要求、答复、拒绝或履行当成双方已知，核对实际说者、对象、内容与最新进展。问号不能替预设提供依据。刚提议试听，下一句可以直接要求暂停；若追问对方是否仍坚持播放，需要先有对方坚持或其他足以追问的情境。除非有试探意图或可见线索，不要把无端的确认问句解释成诈问。';
const purpose={
    context:'顺着对方刚留下的动作、话题或停顿走一步，保持场所与节奏。',
    character:'让一位确有进入此地途径的新人物与玩家发生可观察的联系，玩家决定如何接触。私密空间可由玩家主动对外发起联系。',
    twist:'从已有线索引出能改变玩家选择的决定、发现或阻碍，保留在场与场地约束。',
    director:'把 request 当作本批指定走向，所有选项推进同一意图，区别在玩家如何开口或行动；停在对方能够自由回应的位置。', 
    explicit:'承接此刻的亲密氛围，写玩家主动表达的欲望、邀请或亲近动作，按双方关系与现场节奏决定进展，让对方有回应的余地。',
};
export function povInstruction(pov) {
    return (views[pov]||views.follow)[1]+' 叙述人称与扮演权限分开；台词按说话者，不强行塞代词。';
}
export function batchPov(direction='',fallback='follow') {
    const choices={'第一人称':'first','第二人称':'second','第三人称':'third','省略主语':'omit'};
    const matches=[...outsideSpeech(direction).matchAll(/(?:请\s*)?(?:改用|使用|采用|改成|切到|以|用|本批[：:\s]*|人称[：:\s]*)(第一人称|第二人称|第三人称|省略主语)/gu)];
    return choices[matches.at(-1)?.[1]] || fallback;
}
// The ledger keeps offsets and independent fields for verification. The model
// receives each verified statement once, with exact speech only when available.
function wireMaterial(data) {
    const {authorReference,afterFloors,recent,knowledge,memory,current=[],latestExchange=[],categoryGoal,request,persona,partial,...rest}=data;
    function source(n) {
        const head={floor:n.floor,author:n.author,kind:n.kind,...(n.knowledge?{knowledge:n.knowledge}:{})};
        if (n.kind==='发言' && n.quote) return {...head,speaker:n.speaker,target:n.target,condition:n.condition,
            [n.whole?'utterance':'fragment']:n.quote,...(n.speakerNamed===false?{speakerNamed:false}:{})};
        if (!n.statement) return {...head,gist:n.gist,speaker:n.speaker,target:n.target,condition:n.condition};
        return {...head,fact:n.statement,subject:n.subject,...(n.item?{item:n.item}:{}),...(n.currentChange?{currentChange:true}:{})};
    }
    return {...rest,...(authorReference?{authorReference:{owner:authorReference.owner,character:authorReference.character,world:authorReference.world}}:{}),...(persona?{persona}:{}),...(memory?.length?{memory}:{}),
        ...(categoryGoal && categoryGoal!==data.category?{categoryGoal}:{}),...(request?{request}:{}),
        ...(partial?{partial}:{}),current:current.map(source),latestExchange:latestExchange.map(source)};
}
function actorInstruction(pov,player,character,subject) {
    if (pov==='second') return '旁白用第二人称描述'+player+'，行动主语“你”就是'+player+'，对方称'+character+'或其代词。直接对白里人物可自称我。';
    if (pov==='third' && subject) return '旁白第一处写玩家行动时沿用“'+subject+'”指'+player+'，后续可以省略。需要分清两人时点名'+character+'。';
    if (pov==='omit') return '旁白照原文直接从玩家动作或感知起笔，省去主语。直接对白按开口者自然称呼。';
    return '';
}

// The player is unambiguous at the start of these clauses. Normalize only
// that proper name before the same-batch reviewer sees the candidate.
export function playerOpening(body,pov,player,subject) {
    if (pov!=='third' || !['她','他'].includes(subject) || !player || !body.startsWith(player)) return body;
    const rest=body.slice(player.length);
    const action=/^(?:没有|没|不|先|又|才|只|还|也|便|慢慢|轻轻)*(?:把|将|抬|看|望|握|伸|停|走|转身|开口|急着|拿|递|站|放|的(?:目光|视线|指尖))/u;
    return action.test(rest)?subject+rest:body;
}

// The model also checks the whole card. Locally reject clear grammatical
// switches, leaving direct dialogue and ambiguous subjectless prose alone.
export function narrationMismatch(body,pov,player,subject) {
    if (!['second','third','omit'].includes(pov)) return false;
    const sections=outsideSpeech(body).split(/[。！？；，、,.!?;\n]/u).map(s=>s.trim()).filter(Boolean);
    const action=/^(?:没有|没|不|先|又|才|只|已经|还|也|便|轻轻|慢慢|低声|伸手|下意识地?)*(?:把|将|催|看|望|听|想|抬|低头|站|挪|蹲|靠|走|伸|收|摇|点头|转|接|递|拿|放|停|盯|握|捏|抿|压|摸|松|等|问|开口|的(?:目光|手指|指尖|视线))/u;
    const leads=[...new Set([player,'我','你','她','他'].filter(Boolean))];
    const actors=sections.map(s=>leads.find(w=>s.startsWith(w) && action.test(s.slice(w.length))));
    if (actors.includes('我') || sections.some(s=>/^I\s+(?:am|was|look|reach|take|put|hold|turn|step|walk|ask|[a-z]+ed)\b/iu.test(s))) return true;
    const first=actors[0];
    if (pov==='omit') return !!first && (first===player || first===subject || first==='你');
    if (pov==='second') return first===player;
    if (subject && subject!==player && player && sections[0]?.startsWith(player) && sections[0]!==player) return true;
    if (subject===player && ['他','她'].includes(first)) return true;
    return false;
}
function conflictsWithScene(card,data,pov) {
    const prose=outsideSpeech(card.body).trim();
    if (!prose) return '';
    if (pov==='first' && !prose.includes('我') && /^(?:他|她)(?:抬起|伸手|伸出|拿起|点头|走到|转身|握住|凑近|轻声说)/u.test(prose)) return '分类';
    // Acknowledging somebody's absence or suggesting a call is compatible
    // with their having left. Reject a positive, physical action in place.
    if (/若|假如|也许|想象|记得|回忆|希望|等到|电话|视频|消息|重新回来|返回后|回到家|换个地方/u.test(prose)) return '';
    const facts=[...(data.current||[]),...(data.latestExchange||[])];
    const fixtures=prose.match(/热水器|壁炉|浴缸|地暖|中央空调|燃气灶|洗碗机|电梯/gu)||[];
    const setting=[...facts.map(n=>n.quote||n.statement||''),...(data.authorReference?.world||[]).map(w=>w.text),
        data.authorReference?.character,data.persona].filter(Boolean).join('\n');
    for (const name of fixtures) {
        if (!setting.includes(name) && !/(?:有没有|没有|没装|不设|是否|如果|要是)/u.test(prose)) return '冲突';
    }
    for (const n of facts) {
        if (n.mode!=='state' || !n.subject || !['直接见闻','世界事实',undefined].includes(n.knowledge)) continue;
        const line=n.quote||'';
        if (n.kind==='在场' && !/(?:还没|没有|并未|不曾|打算|准备|如果|可能)(?:有)?(?:出门|离开|外出)/u.test(line) && /(?:已经?|刚刚?|先)?(?:出门|离开|外出)|不在(?:家|场|这里)/u.test(line)) {
            const action=escaped(n.subject)+'(?:正|还|正在|又)?(?:在(?:厨房|门口|客厅|屋里|房间)|推开门|端着|走进房间|从厨房|敲门|站在)';
            if (new RegExp(action,'u').test(prose)) return '冲突';
        }
        if (n.kind==='地点') {
            const missing=/(?:没有|未安装|没装|不设)([\p{Script=Han}]{2,10})(?=[，。、；！？\s]|$)/u.exec(line);
            if (missing && new RegExp('(?:打开|关掉|拧开|走向|伸手去摸|调高|调低|启动)(?:了|那台|墙上的)?'+escaped(missing[1]),'u').test(prose)) return '冲突';
        }
    }
    return '';
}
// A bare request for confirmation can carry a prior commitment even when
// the reviewer calls it a new choice. Apply the extra check to the speech
// construction, independently of the action, place, or polarity in the story.
function asksForReconfirmation(body) {
    const line=body.trim().replace(/^[“「『"]|[”」』"]$/gu,'');
    return /^(?:你(?:们)?|您|他|她|他们|她们)(?:真的?|当真|果真|果然|还是|仍然|依旧)(?:不|没|要|肯|打算|决定|准备|愿意|坚持)[^“”「」『』："！。；\n]{0,55}[？?]$/u.test(line);
}
function groundedPremises(anchors,material) {
    const sources=[...material.latestExchange,...material.current];
    return Array.isArray(anchors) && anchors.length>0 && anchors.every(a=>
        a && typeof a.owner==='string' && a.owner.trim() && typeof a.text==='string' && a.text.trim() &&
        sources.some(n=>n.floor===a.floor && n.kind===a.kind && (n.speaker||n.subject||n.author)===a.owner &&
            [n.utterance,n.fragment,n.fact,n.gist].some(line=>line?.includes(a.text))));
}
async function oneBatch(ask,context,settings,guard,repair) {
    const id=categoryFor(settings.category);
    const category=categories[id];
    const detected=settings.pov==='follow' ? context.playerWriting?.narration||'follow' : settings.pov;
    const pov=batchPov(settings.direction,detected);
    let perspective=povInstruction(pov);
    if(pov==='third' && context.playerWriting?.narration===pov && context.playerWriting.subject){
        const form=context.playerWriting.subject;
        perspective+=' 原文用“'+form+'”写玩家。第一处玩家行动沿用“'+form+'”，其后自然交替或省略；对方可以直呼“'+context.character+'”。';
    }
    const subject=context.playerWriting?.narration===pov?context.playerWriting.subject:undefined;
    const actorRule=actorInstruction(pov,context.player,context.character,subject);
    const data={...context,category,perspective,categoryGoal:purpose[id]||category,request:settings.direction||''};
    if (settings.writing?.cardStyle) data.writingStyle=settings.writing.cardStyle;
    if (pov!==context.playerWriting?.narration && actorRule) data.addressing=actorRule;
    if (id==='director' && !data.request.trim()) throw Error('请先写导演意图');
    if (repair) data.repair=repair;
    const previous=settings.previous||[];
    if (previous.length) data.previousOptions=previous.slice(0,4).map(({title,body})=>({title,opening:body.slice(0,200)}));
    if (Array.isArray(data.afterFloors)) {
        const current=data.current||[];
        data.latestExchange=current.filter(n=>data.afterFloors.includes(n.floor)).sort((a,b)=>a.floor-b.floor || a.start-b.start);
        data.current=current.filter(n=>!data.afterFloors.includes(n.floor));
    }
    const phrases=characterPhrases(data.authorReference?.voice);
    const ownSamples=data.playerWriting?.samples||[];
    const others=phrases.filter(p=>!data.persona?.includes(p) && !ownSamples.some(s=>s.text.includes(p)));
    const stored=(data.latestExchange||[]).filter(n=>n.item && /接回|收进|收好|收起|归.{0,12}保管|由.{0,12}持有/u.test(n.statement||''));
    const placement=stored.filter(n=>n.author!==data.player && n.item.length<=40).map(n=>new RegExp(
        '(?:把|将)[^，。！？；\\n]{0,16}'+escaped(n.item)+'[^，。！？；\\n]{0,9}(?:放回|交回|递回|收回|拿回来|从[^，。！？；\\n]{0,12}取出)','u'));
    const quantity=settings.writing?.count;
    const targetCount=quantity && quantity!=='auto'?Number(quantity):0;
    const length=settings.writing?.length;
    const material=wireMaterial(data);
    const raw=await ask([
        '【叙笺·候选】'+continuity,premiseRule,choiceRule,
        settings.language,
        '每张卡的叙事中心固定是 player，对方仍由角色回应。区分谁在看、谁在想、谁在行动。称谓逐人跟随原文、角色卡和世界书，保留我/你、你/他、她/姓名等组合及自然省略。role 的示例不能代替玩家视角。 先看玩家本批要求，再按 perspective、玩家人设与 playerWriting 写可以直接采用的玩家草稿。从玩家眼下能做的事出发。几张卡选下去，应让对方需要回应不同的事情，或让现场发生不同的变化。围绕同一手续连换几种问法只留最自然的一张。通常二至四张，合适的走法少就少给。即时接话或迟疑可以只有半句或一个动作；有多个连续动作、解释或情绪转变时可以分段铺开。每卡走到轮到对方反应处便收笔。标题简短，能辨认走法。',
        '以 latestExchange 的最新状态接上。已经递交、收妥或答清的事从结果之后起笔。关注未完约定、物品归属与实际权限。可以询问、提议、观察或开始自己能做的事，别把对方的行动、答应、披露或决定写成已经发生。获知物品位置并不构成取用许可。',
        repair && 'repair 列出上一批被退回的理由，从现有证据重新起草一至两条，保持原方向、人称与边界。',
        previous.length && 'previousOptions 是刚才的备选走法，从未送进故事。换一批时找不同的实际下一步，别把旧卡换个说法再给。',
        '资料只支持各自来源范围内的事。需要逐字引用时，照录有楼次和实际说者的核证 utterance。大意只可转述，人物示例只作口吻参考。',
        targetCount>0 && '本批最多给 '+targetCount+' 张互不重复的卡，实际走法少时按实给出。',
        length==='short' && '本批篇幅偏好为精简，每卡集中写一句对白或一个动作。',
        length==='expanded' && '本批篇幅偏好为展开，合适时用两三个自然段写玩家连续的动作和对白，在对方回应前收住。',
        data.writingStyle && 'writingStyle 是玩家跨聊天的候选文风偏好；与本批要求冲突时以 request 为准，知情边界和输出格式照常适用。',
        actorRule,
        '只返回 {"cards":[{"title":"标题","body":"玩家文本"}]}。现场留白时，写玩家此刻能说的一句话或做的一个动作。',
    ].filter(Boolean).join('\n'),material,settings.writing?.cardTokens||2400);
    guard();
    const parsed=cardsFrom(raw).map(card=>({...card,body:playerOpening(card.body,pov,data.player,subject)}));
    if (!parsed.length) return {keep:[],counts:{},reason:typeof raw.blockedReason==='string'?raw.blockedReason.slice(0,120):'',returned:raw.cards.length,parsed:0,pov};
    const review=await ask([
        '【叙笺·审卡】'+evidence,premiseRule,choiceRule,
        settings.language && settings.language+'符合说话人和现场的外语、夹用外语或多语对白均可保留。',
        '根据 latestExchange 检查是否承接已知的钟次、物品归属和进度。重演已完成的行动、把要求当结果或凭开场设定推断当前钟点标冲突。简短回顾和有据的新进展可保留。玩家自己的请求、提议或等待并未替别人行动；确实替别人行动、同意或决定才标越权。人物可凭观察、传闻、习惯或性格猜测、误会或诈问，语气笃定也可能是在试探。恰好猜中不构成泄底。捏造亲历、确知未获知的细节才标泄底。',
        '把每张卡归到它实际要解决的事。若目的和下一步结果都一样，哪怕换了动作描写或问法，也只保留较贴合的一张。previousOptions 里的走法一并比较。把没有根据的旧习、已办手续或既有站位当作事实标冲突；现场可观察的新动作可保留。按 categoryGoal 的具体进展逐卡核对。检查整张卡是谁的感知和行动，char 为主体或违背 perspective 改换玩家叙述人称时标分类。对话内“我”“你”按说话者判断。第三人称原文正常保留。已离场人物无据返场、在当前住所编造设施标冲突。按本批方向、人称和玩家口吻核对；正常省略主语可保留。自己的话借用他人独有习语标冲突。保留含 voiceCheck 词的卡时，用 attributedQuote 原样摘录卡内能证明说者归属的连续片段，包含该词。',
        actorRule && '审的是玩家下一条可选草稿，允许玩家行动。在判越权前，逐一辨认叙述主语和动作归属。'+actorRule+' 例如第二人称旁白“你推开门”只写玩家自己的选择，可以保留；“她随你进来并答应”才替对方作了决定。',
        '第三人称还要区分姓名起笔和代词起笔。依照 perspective 对应到玩家，台词中的我和你不算换视角。',
        '保留时填写 basis：新选择（仅玩家此刻说或做）、试探（玩家猜测或诈问，所问命题尚未证实）、承接旧事（成立须有特定旧事，包括带预设的问句）。若还把另一件旧事当事实写出，即使卡里有新决定或诈问，也用承接旧事。新选择和试探无需硬添解释。换成相反的上一句话或交换说者，检查这句追问的依据。',
        '承接旧事的每一项必要前提须在 anchors 给出 {floor,owner,kind,text}。从 current 或 latestExchange 的同一条材料取；发言 owner 是实际 speaker，其他事实用 subject，缺省才用 author。text 摘能支持前提的连续原文。核对含义、否定、条件和先后。发出指令不能证明已经行动。缺依据判冲突，不能拿同楼无关短语作证。单独一句反复确认某人打算的问句也须给出 anchors；确属玩家故意诈问时，可用 intentQuote 原样摘录标题或本批要求中表明试探意图的连续短语。退回时用 reason 简述缺的是谁的哪项依据。',
        '每卡一项，只返回 {"decisions":[{"id":1,"verdict":"保留/重复/分类/冲突/越权/泄底 选一","quote":"原卡正文连续短引","basis":"新选择/试探/承接旧事","anchors":[]}]}。',
    ].join('\n'),{...material,voiceCheck:{owner:data.character,phrases:others},cards:parsed.map((card,i)=>({id:i+1,...card}))},1400);
    guard();
    // Require checkable attribution for a retained use of an exclusive phrase.
    for (const d of review?.decisions||[]) {
        const card=parsed[d?.id-1];
        if (!card || d.verdict!=='保留') continue;
        const confirmation=asksForReconfirmation(card.body);
        const deliberateProbe=d.basis==='试探' && typeof d.intentQuote==='string' && d.intentQuote.trim() && !card.body.includes(d.intentQuote) &&
            [card.title,data.request].some(t=>t?.includes(d.intentQuote));
        if (d.basis==='承接旧事' || (confirmation && !deliberateProbe)) {
            if (!groundedPremises(d.anchors,material)) {
                d.verdict='冲突';d.reason='追问或旧事的引据无法对应可见楼次、说者或事实类型';continue;
            }
        } else if (!['新选择','试探'].includes(d.basis)) {
            d.verdict='冲突';d.reason='未辨明本卡成立所需的前提';continue;
        }
        if (previous.some(option=>cardKey(option.body)===cardKey(card.body))) {d.verdict='重复';continue;}
        if (narrationMismatch(card.body,pov,data.player,subject)) {d.verdict='分类';continue;}
        const violation=conflictsWithScene(card,data,pov);
        if (violation) {d.verdict=violation;continue;}
        const narration=outsideSpeech(card.body);
        if (placement.some(pattern=>pattern.test(narration)) || (stored.length && /趁[^，。！？；\n]{0,10}还(?:没|未)(?:被)?收走/u.test(narration))) {
            d.verdict='冲突';continue;
        }
        if (pov==='first' && data.player && narration.split(/[。！？；，,;.!?\n]/u).some(part=>{
            const clause=part.trimStart();
            return clause.startsWith(data.player) && /^(?:把|将|没|又|点|握|抬|站|伸|收|看|走|只是|还是|应了|问道|说完)/u.test(clause.slice(data.player.length));
        })) {
            d.verdict='分类';
            continue;
        }
        for (const phrase of others.filter(p=>card.body.includes(p))) {
            const quote=d.attributedQuote;
            if (typeof quote==='string' && card.body.includes(quote) && quote.includes(phrase) &&
                (quote.includes(data.character) || /(?:你|她|他)(?:刚才|方才|常|总|刚)?(?:说|讲|念|爱说)|学着|复述|模仿|那句/.test(quote))) continue;
            d.verdict='冲突';
            break;
        }
    }
    const result=reviewed(parsed,review);
    if (targetCount) result.keep=result.keep.slice(0,targetCount);
    const rejected=review.decisions.filter(d=>d.verdict!=='保留').map(d=>({
        body:parsed[d.id-1].body.slice(0,300),verdict:d.verdict,reason:String(d.reason||d.verdict).slice(0,120),
    }));
    return {...result,rejected,returned:raw.cards.length,parsed:parsed.length,pov};
}

export async function candidates(ask,context,settings,guard) {
    const first=await oneBatch(ask,context,settings,guard);
    if (first.keep.length || first.reason) return first;
    guard();
    const reasons=Object.entries(first.counts).filter(([,n])=>n>0).map(([key,n])=>key+' '+n);
    const second=await oneBatch(ask,context,settings,guard,{reasons:reasons.length?reasons:['没有收到可用草稿'],rejected:first.rejected||[]});
    return {...second,retried:true};
}
