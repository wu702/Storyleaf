import {characterPhrases} from './voice.js';
import {instructedMode,outsideSpeech} from './context.js';
import {categories,categoryFor} from './genres.js';
import {views,cardsFrom,reviewed} from './state.js';
import {groundedPremises} from './candidate-review.js';
import {witnessedTransfers} from './transfer.js';
import {travelRule,routeConflict} from './geography.js';

const escaped=text=>text.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
const cardKey=text=>text.replace(/[\s\p{P}]/gu,'');

const premiseRule='latestExchange 为本人可见的最近言行，current 为可用旧依据。人物档案给出起点。按经历、条件和本人后来表态写此刻；可破例、改主意或坚持，单次行为只证当次。保留作者明确固定的创作决定。引语只证谁曾向谁说过，猜测仍是猜测。新决定可以第一次发生；声称已发生的往事需有依据。未发草稿不构成经历。';
const purpose={
    context:'顺着对方刚留下的动作、话题或停顿走一步，保持场所与节奏。',
    character:'让一位确有进入此地途径的新人物与玩家发生可观察的联系，玩家决定如何接触。私密空间可由玩家主动对外发起联系。',
    twist:'从已有线索引出能改变玩家选择的决定、发现或阻碍，保留在场与场地约束。',
    director:'把 request 当作本批指定走向，所有选项推进同一意图，区别在玩家如何开口或行动；停在对方能够自由回应的位置。',
    explicit:'承接此刻的亲密氛围，写玩家主动表达的欲望、邀请或亲近动作，按双方关系与现场节奏决定进展，让对方有回应的余地。',
};
export function povInstruction(pov) {
    if (pov==='unknown') return '还没有独立玩家旁白可供判断。先按自然对白或省去主语的动作起草；引号里的自称只属于开口者。';
    return (views[pov]||views.follow)[1]+' 叙述人称与扮演权限分开；台词按说话者，不强行塞代词。';
}
export function batchPov(direction='',fallback='follow',player='玩家',character='角色') {
    return instructedMode(direction,player,character,player,true)?.self || fallback;
}
// The ledger keeps offsets and independent fields for verification. The model
// receives each verified statement once, with exact speech only when available.
function wireMaterial(data) {
    const {authorReference,actor,afterFloors,recent,knowledge,memory,current=[],latestExchange=[],categoryGoal,request,persona,partial,...rest}=data;
    function source(n) {
        const head={floor:n.floor,author:n.author,kind:n.kind,...(n.historical?{status:'仅当时'}:{}),...(n.knowledge?{knowledge:n.knowledge}:{})};
        if (n.kind==='事项' && n.phase && n.quote) return {...head,phase:n.phase,topic:n.topic,subject:n.subject,
            speaker:n.speaker,target:n.target,condition:n.condition,fact:n.quote};
        if (n.kind==='发言' && n.quote) return {...head,speaker:n.speaker,target:n.target,condition:n.condition,
            [n.whole?'utterance':'fragment']:n.quote,...(n.speakerNamed===false?{speakerNamed:false}:{})};
        if (!n.statement && n.gist) return {...head,gist:n.gist,speaker:n.speaker,target:n.target,condition:n.condition};
        return {...head,fact:n.statement||n.quote,subject:n.subject,speaker:n.speaker,target:n.target,
            condition:n.condition,basis:n.basis,amendsFloor:n.amendsFloor,
            ...(n.basis && n.quote && !(n.statement||'').includes(n.quote)?{original:n.quote}:{}),
            ...(n.item?{item:n.item}:{}),...(n.currentChange?{currentChange:true}:{})};
    }
    function sources(rows) {
        // Do not collapse two speakers, recipients, conditions, floors or evidence types.
        const seen=new Set();
        return rows.map(source).filter(n=>{
            const key=JSON.stringify(n);
            if (seen.has(key)) return false;
            seen.add(key);return true;
        });
    }
    return {...rest,...(authorReference?.character || authorReference?.world?.length?{authorReference:{owner:authorReference.owner,character:authorReference.character,world:authorReference.world}}:{}),...(persona?{persona}:{}),...(memory?.length?{memory}:{}),
        ...(categoryGoal && categoryGoal!==data.category?{categoryGoal}:{}),...(request?{request}:{}),
        ...(partial?{partial}:{}),current:sources(current),latestExchange:sources(latestExchange)};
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

const wordSegments=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'word'}):null;
const commonWords=new Set(['自己','那天','当时','之前','以前','上次','那时候','已经','刚才','昨日','去年','一个','有人','看见','见到','看到','只有','那时','其实','我曾','后来',
    'then','that','time','last','yesterday','only','with','when','they','there','were','have','from','just','what']);
function contentWords(text) {
    const tokens=wordSegments?[...wordSegments.segment(text)].filter(t=>t.isWordLike).map(t=>t.segment):text.match(/[a-z]+|[\p{Script=Han}]{2}/giu)||[];
    return tokens.map(w=>w.toLowerCase()).filter(w=>w.length>1 && !commonWords.has(w));
}
function supportsNamedObject(basis,name) {
    if (basis.includes(name)) return true;
    const noun=name.split('的').at(-1);
    if (noun && noun!==name && basis.includes(noun)) return true;
    const terms=contentWords(name);
    return terms.length>0 && terms.every(term=>basis.includes(term));
}
const pastEvent=/(?:那天|那一晚|当时|昨天|昨日|当年|上次|曾经|那时候|从前|那晚|那时|当初|昨晚|刚才.{0,16}(?:时|的时候)|(?:答应|承诺|托付|见|经历|遇到|听|告诉|说|提|救|交付|交给|亲眼看)过|\b(?:yesterday|back then|last (?:time|night|week)|I (?:once|used to|promised|saw|heard|witnessed))\b)/iu;
function unsupportedPast(body,material,decision) {
    const witnessed=(Array.isArray(decision.anchors)?decision.anchors:[]).filter(a=>groundedPremises([a],material)).map(a=>a.text);
    const lines=[...witnessed,...(material.persona||'').split(/[。！？；\n]/u)].filter(t=>t && !/[?？]$/u.test(t));
    for (const sentence of body.split(/[。！？；!?;\n“”「」『』"]/u)) {
        let history=false, hypothetical=false,enquiry=false;
        for (const clause of sentence.split(/[,，—]/u)) {
            if (/^(?:若|如果|假如|谁.{0,5}问起来|万一|要是)/u.test(clause.trim())) hypothetical=true;
            const asking=/(?:想|请|能否|能不能|想先|先)(?:[^，。！？]{0,8})(?:问问|打听|听|核实|了解|说说)[^，。！？]{0,16}(?:情形|情况|经过|发生了什么|来龙去脉)$/u.test(clause.trim());
            if (hypothetical || asking) continue;
            enquiry ||= /(?:想|要|会|直接|当面|打算)(?:先|去)?(?:问|打听|核实)/u.test(clause);
            if (pastEvent.test(clause)) history=true;
            else if (/^(?:但|不过|可现在|我(?:现在|打算|想要|会|可以)|你(?:可以|要找)|now |but )/iu.test(clause.trim())) history=false;
            if (!history || /如果|假如|也许|可能|会不会|我猜|或许|是不是|whether|maybe/iu.test(clause)) continue;
            const words=contentWords(clause);
            if (!words.length) continue;
            // "Ask who passed last night" seeks the missing identity in a
            // witnessed report. The premise (including its date) must already
            // be present; the question cannot smuggle in new specific details.
            if (enquiry && /谁|哪(?:边|里|儿|个|一)|什么/u.test(clause) && !/我|亲眼|亲耳/u.test(clause)) {
                const terms=contentWords(clause.replace(/(?:是)?(?:一?[个位件种])?(?:什么样|怎样)(?:子)?(?:的)?(?:人|东西|情况|情形)?|哪(?:一边|边|里|儿|个)|什么|是谁|谁/gu,' '));
                const times=clause.match(/昨晚|昨天|昨日|上次|去年|今早|昨夜/gu)||[];
                const known=[...material.latestExchange,...material.current].flatMap(n=>
                    (n.utterance||n.fragment||n.fact||n.gist||'').match(/[^。！？.!?]+[。！？.!?]?/gu)||[]);
                if (terms.length && known.some(line=>!/[？?]$/u.test(line) &&
                    [...times,...terms].every(word=>line.includes(word)))) continue;
            }
            // One nearby question or an anchor elsewhere in the same card cannot
            // establish a witnessed detail. Each affirmative clause needs support.
            if (!lines.some(line=>words.every(word=>line.toLowerCase().includes(word)))) return true;
        }
    }
    return false;
}
function sceneBounds(material) {
    const current=[...material.current,...material.latestExchange].filter(n=>!n.status);
    const observed=current.filter(n=>['行动','在场','物品','地点','经历'].includes(n.kind) && (!n.knowledge || ['直接见闻','世界事实'].includes(n.knowledge)));
    const speakers=new Set([material.player].filter(Boolean));
    for (const n of material.latestExchange) {
        if (n.speaker && n.kind==='发言') speakers.add(n.speaker);
        if (n.kind==='在场' && n.subject) speakers.add(n.subject);
        if (n.kind==='行动' && [material.player,material.character].includes(n.subject)) speakers.add(n.subject);
    }
    const offers=[];
    for (const n of current.filter(n=>n.kind==='发言' && n.speaker!==material.player && (!n.target || n.target===material.player))) {
        const words=n.utterance||n.fragment||'';
        const offer=/(?:^|[，。：；])(?:这[把枚张本件根块个]|那[把枚张本件根块个])?([\p{Script=Han}]{1,8}?)(?:交给你|给你|递给你)(?:[，。！？；]|$)/u.exec(words);
        if (offer) {
            const object=offer[1].replace(/^(?:我把|把|我将|将)/u,'');
            const evidence=observed.filter(x=>x.floor>=n.floor && (x.fact||'').includes(object));
            const received=evidence.some(x=>(x.fact||'').includes(material.player) &&
                new RegExp(escaped(material.player)+'(?:[^，。；]{0,5})(?:接过|收下|接住|拿到|持有)|(?:交到|递到|放进)'+escaped(material.player)+'(?:的)?(?:手|掌)|由'+escaped(material.player)+'(?:持有|保管)','u').test(x.fact));
            if (!received) offers.push({floor:n.floor,object});
        }
    }
    const transfers=observed.filter(n=>n.kind==='行动' && n.fact).flatMap(n=>
        witnessedTransfers([{text:n.fact,name:n.author}],[],[material.player,material.character]).map(t=>({...t,floor:n.floor})));
    return {observed,speakers:[...speakers],offers,transfers};
}
function scenePrecondition(body,material,bounds) {
    const observed=bounds.observed.map(n=>n.fact||n.gist||'').join('\n');
    const prose=outsideSpeech(body);
    for (const clause of prose.split(/[。！？；，,;.!?\n]/u)) {
        // Approaching a named object or talking directly to someone presupposes
        // they are here. Looking for one or calling out leaves their presence open.
        if (/有没有|有无|是否|寻找|找找|若|假如|看看能否|能不能找到/u.test(clause)) continue;
        const location=/(?:走到|走近|站到|停在|来到|坐到|挪到)(?:这|那)?(?:个|座|把|扇)?([\p{Script=Han}]{1,8}?)(?:前面|旁边|边上|跟前|面前|旁|前|边)(?:站定|停步|停下)?$/u.exec(clause.trim());
        if (location && location[1].length>1 && !observed.includes(location[1]) && !bounds.speakers.includes(location[1]) &&
            ![material.authorReference?.character,...(material.authorReference?.world||[]).map(w=>w.text)].some(text=>text?.includes(location[1]))) return '移动的目的地尚未在当前可见现场出现，可寻找或当场询问';
        const address=/(?:^|转头|回头|抬头|低声|开口)(?:问|叫住|喊住)([\p{Script=Han}]{1,8})[：:]$/u.exec(clause.trim());
        if (address && !['他','她','你','对方','自己','道','了句','了一句','一声'].includes(address[1]) &&
            !bounds.speakers.includes(address[1]) && !observed.includes(address[1])) return '直接询问的对象尚未在场，可向眼前人物打听或出声招呼';
    }
    for (const {object} of bounds.offers) {
        const item=escaped(object);
        const already=new RegExp(item+'(?:已|还|正|被我)?(?:轻轻)?(?:捏|拿|握|攥|托|放|夹)在(?:自己|我)?(?:的)?(?:[左右]?手(?:心|里|中)|指间|指尖|掌心)|(?:手里|手中|掌心|指间)(?:的|那[把枚张本件根块个])[^，。！？；]{0,3}'+item,'u').exec(prose);
        if (already && !/(?:接过|接住|收下|拿过|接了过来)/u.test(prose.slice(0,already.index))) return '可知的是交付提议，开头不能预设玩家已经持有该物品';
    }
    return '';
}
function unsupportedFixture(body,material,decision) {
    const facts=[...material.current,...material.latestExchange].filter(n=>!n.status)
        .map(n=>n.fact||n.utterance||n.fragment||n.gist||'');
    const basis=[...facts,material.persona,material.authorReference?.character,
        ...(material.authorReference?.world||[]).map(w=>w.text)].filter(Boolean).join('\n');
    const requires=Array.isArray(decision.requires)?decision.requires:[];
    if (requires.some(term=>typeof term!=='string' || !term.trim() || !basis.includes(term))) return true;
    for (const clause of outsideSpeech(body).split(/[。！？；，,;.!?\n]/u)) {
        if (/有没有|是否|有无|寻找|找找|试着找|若|假如|找一找|自己的|对方的(?:眼|手|脸)|的(?:目光|眼睛|脸|手|背影|表情)/u.test(clause)) continue;
        // "Move to where I can see X" presupposes X, just like touching X.
        // Test the object named by the clause, not a list of expected props.
        const reach=/(?:站|挪|走|移|退|靠)到.{0,7}(?:能|可(?:以)?)(?:看清|看见|摸到|够到|触到)([\p{Script=Han}]{2,18}?)的(?:位置|地方|距离)/u.exec(clause);
        if (reach && !supportsNamedObject(basis,reach[1])) return true;
        const path=/(?:往|朝|向)(?:那处|这处)?([\p{Script=Han}]{2,14}?)(?:上|下|旁|边|里|内|外)(?:走|挪|迈|退)(?:了|出)?(?:几|一|两|半)步/u.exec(clause);
        if (path && !supportsNamedObject(basis,path[1])) return true;
        const definite=/(?:看了看|望向|摸到|找到了|推开|绕过|启动|踩上|迈上|拧开)[^，。！？]{1,18}的(?:[这那][根扇张台座盏道柄面口块])?([\p{Script=Han}]{1,12})$/u.exec(clause.trim());
        if (!definite) continue;
        const noun=definite[1].replace(/(?:旁边|前面|附近|边上|旁|上|下|里)$/u,'');
        if (noun && !basis.includes(noun)) return true;
    }
    return false;
}
// Plans point only into the already admitted player packet. They describe what
// choosing a card could change, never facts to write back into the ledger.
const planOf=new WeakMap();
const intentOf=new WeakMap();
const moves=[
    ['查验',/看|读|翻|细瞧|核对|核查|检查|查验|审阅|inspect|read|examine|check/iu],
    ['询问',/问|打听|请教|询|听取|ask|interview|question/iu],
    ['交付',/交|递|归还|送还|hand|return/iu],['告知',/说明|告诉|透露|澄清|解释|tell|explain|disclose/iu],
    ['等候',/等候|等着|等待|wait/iu],['离开',/离开|撤离|离场|leave/iu],
];
function firstMove(clause) {
    let closest=Infinity,found='';
    for (const [name,pattern] of moves) {
        const at=clause.search(pattern);
        if (at>=0 && at<closest) {closest=at;found=name;}
    }
    return found;
}
// A repeated question can hide behind different stage directions or a different
// plan ID. Only compare strongly worded questions. Distinct objects and a
// decision explicitly withheld until the answer remain meaningful alternatives.
const questionTypes=[
    ['place',/哪(?:里|儿|处|个地方|一处)|什么地方|何处|\bwhere\b/iu],
    ['duration',/多久|多长时间|\bhow long\b/iu],
    ['time',/什么时(?:候|间)|几(?:时|点)|哪(?:天|一天|一刻)|何时|\bwhen\b|\bwhat time\b/iu],
    ['person',/谁|哪(?:个人|位)|\bwhom?\b/iu],
    ['reason',/为什么|为何|什么原因|\bwhy\b/iu],
];
const transactions=[
    ['return',/归还|还给|交还|送还|交回|还你|还您|还他|还她|还到哪|在哪.{0,5}还|\breturn(?:ing)?\b/iu],
    ['meeting',/见面|等你|碰面|会合|碰头|\bmeet\b/iu],
    ['travel',/出发|启程|开船|起程|动身|赶车|乘车|搭车|\bleave\b|\bdepart\b/iu],
];
// Equate an unqualified clock question with a more detailed one only when
// the visible scene identifies a single arrangement in that time window.
const clockWindow=/明天(?:一早|早晨|早上)|明早|今天(?:一早|早晨|早上)|今早|明天晚上|明晚|今天晚上|今晚|明天|后天|今天|tomorrow morning|tomorrow evening|tonight|tomorrow|today/iu;
function canonicalWindow(text) {
    const found=text.match(clockWindow)?.[0].toLowerCase();
    return found?.replace(/明天(?:一早|早晨|早上)/u,'明早').replace(/今天(?:一早|早晨|早上)/u,'今早')
        .replace('今天晚上','今晚').replace('明天晚上','明晚');
}
function singleClockWindows(records) {
    const timed=new Map();
    for (const n of records) {
        if (n.status) continue;
        for(const clause of (n.utterance||n.fact||'').split(/(?<=[，,。！？!?；;])/u)) {
            const anchor=canonicalWindow(clause);
            if (!anchor || /[？?]$/u.test(clause.trim())) continue;
            if (!timed.has(anchor)) timed.set(anchor,new Set());
            timed.get(anchor).add(cardKey(clause).toLowerCase());
        }
    }
    return new Set([...timed].filter(([,clauses])=>clauses.size===1).map(([anchor])=>anchor));
}
function replyQuestion(body,objects) {
    const clauses=body.match(/[^“”「」『』"。！？!?\n]+[？?]/gu)||[];
    if (!clauses.length) return;
    const question=clauses.at(-1).trim();
    const slot=questionTypes.find(([,rx])=>rx.test(question))?.[0];
    if (!slot) return;
    const topic=transactions.find(([,rx])=>rx.test(question))?.[0];
    const wordKey=cardKey(question).toLowerCase();
    const waiting=/没(?:有)?急着接|先不(?:接|收|拿)|暂不(?:接|收|拿)|手没去碰|等.{0,16}(?:再接|再收|再决定)|问清.{0,12}再(?:接|收|决定)|再决定(?:要不要|是否|接不接)|before (?:I |we )?(?:take|accept)/iu.test(body);
    const refuses=/不(?:接了|收了|打算收|打算接)|(?:留|放)在你(?:那里|那儿|手里)|请你.{0,6}(?:保管|代管|收着)|keep it yourself/iu.test(body);
    const qObjects=objects.filter(name=>question.includes(name));
    const named=qObjects.length?qObjects:objects.filter(name=>body.includes(name));
    const pledge=/(?:我(?:愿意|负责|保证|来替|会替|可以替)|由我负责|I (?:promise to|will personally))([^，,。！？!?“”「」『』\n]{2,32})/iu.exec(body);
    const ifThen=/(?:如果|假如|只要|除非|要是)[^，,。！？!?“”「」『』\n]{1,24}[，,](?:那我|我|那就|就|才)[^，,。！？!?“”「」『』\n]{1,26}/u.exec(body);
    const change=/(?:签下|签好|签字|付清|垫付|交还给|当场退回|撕掉|交出)/u.exec(outsideSpeech(body))?.[0];
    const clock=slot==='time'?canonicalWindow(question):undefined;
    const bareClock=!!clock && /^(?:请问|那|最早|最晚|到|是|大约|具体|大概|算|早|what time|when|exactly|at|on|about|几点(?:钟)?|几时|何时|什么时候|什么时间|前|后|\s)*$/iu
        .test(question.replace(clockWindow,'').replace(/[\p{P}\s]/gu,' ').trim());
    return {slot,topic,backgroundTopic:topic||transactions.find(([,rx])=>rx.test(body))?.[0],wordKey,named,clock,bareClock,
        pledge:pledge?.[1],condition:ifThen?.[0],change,decision:refuses?'decline':waiting?'conditional':'ordinary'};
}
function orderedIntent(body,sceneText,objects) {
    const steps=new Set();
    for (const link of body.matchAll(/随后|然后|再|才去|\bthen\b/giu)) {
        const before=body.slice(Math.max(0,link.index-140),link.index);
        const first=/(?:先|\bfirst\b)(?!前)([^先]{1,135})$/iu.exec(before)?.[1] ||
            /([^，。！？；]{1,10}?)(?:过|完)(?:以后|之后)?$/u.exec(before)?.[1];
        if (!first) continue;
        const next=body.slice(link.index+link[0].length).split(/[。！？；，,;.!?\n]/u)[0];
        const a=firstMove(first),b=firstMove(next.slice(0,24));
        if (a && b && a!==b) steps.add(a+'→'+b);
    }
    const subjects=new Set(contentWords(body).filter(w=>sceneText.includes(w)));
    return {steps,subjects,question:replyQuestion(body,objects)};
}
function sameOutcome(a,b,singleWindows) {
    const q=a.question,p=b.question;
    if (q && p && (q.decision!==p.decision || q.condition!==p.condition || q.change!==p.change || q.pledge!==p.pledge ||
        q.named.length && p.named.length && !q.named.some(object=>p.named.includes(object)))) return false;
    if (q && p && q.slot===p.slot) {
        if (q.clock && p.clock && (q.clock!==p.clock ||
            q.backgroundTopic && p.backgroundTopic && q.backgroundTopic!==p.backgroundTopic)) return false;
        if (q.clock && q.clock===p.clock && (q.bareClock||p.bareClock)) {
            if (singleWindows.has(q.clock)) return true;
            if (!q.topic || q.topic!==p.topic) return false;
        }
        if (q.wordKey===p.wordKey) return true;
        if (q.topic && q.topic===p.topic && [...a.subjects].some(term=>b.subjects.has(term))) return true;
    }
    if (a.action && b.action && cardKey(a.action)===cardKey(b.action) &&
        a.effect && b.effect && cardKey(a.effect)===cardKey(b.effect)) return true;
    return [...a.steps].some(step=>b.steps.has(step)) && [...a.subjects].some(term=>b.subjects.has(term));
}

function actionPlans(data,bounds,used,limit) {
    const lineOf=n=>n.utterance||n.fragment||n.fact||n.gist||'';
    const plans=new Map();
    const add=(id,act,effect,source,score)=>{
        if (used.has(id)) return;
        const current=plans.get(id);
        if (!current || current.score<score) plans.set(id,{id,act,effect,
            ...(source?{floor:source.floor,kind:source.kind}:{}),score});
    };
    // Earlier exchanges remain available as history. A question that preceded
    // the player's latest sent turn is no longer a menu of pending answers.
    const lastPlayer=data.exchangeTurns?.findLast(row=>row.role==='玩家')?.floor??-Infinity;
    const refs=[...(data.latestExchange||[])].reverse().filter(n=>lastPlayer===-Infinity || n.floor>=lastPlayer);
    const external=refs.find(n=>n.kind==='发言' && n.speaker!==data.player && (!n.target || n.target===data.player));
    const inspectionOffered=/(?:看|读|翻|查看|inspect |read ).{0,20}(?:还是|或者|\bor\b)/iu.test(external && lineOf(external));
    for (const n of refs) {
        const line=lineOf(n);
        if (!line || n.status) continue;
        if (n.kind==='发言' && (n.speaker||n.author)!==data.player) {
            if (n.target && !n.target.split('、').includes(data.player)) {
                add('inquire','就自己确实听到的内容询问可说的部分','原听者及说者各自决定是否说明',n,6);continue;
            }
            const handed=bounds.transfers.filter(t=>t.floor===n.floor && t.holder===data.player && t.giver===n.speaker);
            const offer=bounds.offers.find(o=>o.floor===n.floor && line.includes(o.object));
            if (handed.length===1 && n.target===data.player && !/[？?]/u.test(line) &&
                /还我|归还|还给我|交回|送回|return/iu.test(line)) {
                add('answer','按已经给出的条件答应下一步如何处理「'+handed[0].subject+'」，直接表态','对方得到明确承诺，不需解释时间',n,14);
                add('clarify','只问一项尚未明确、会影响履行的条件','对方需要补一个具体条件',n,13);
                add('propose','提出不同的保管或当面核实交付的办法，由对方定夺','等对方接受或调整办法，不再索要同一项条件',n,12);
            } else if (offer && n.target===data.player && !/[？?]/u.test(line)) {
                add('answer','主动接下'+offer.object+'，回应已知条件','本轮接手，承担后续安排',n,14);
                add('boundary','暂缓接手，先弄清一个相关条件','对方需答复，持有人暂时不变',n,13);
                add('decline','请对方暂时留存'+offer.object+'，提出不同安排','原交付暂停，改议后续责任',n,12);
            } else if (/还是|或者|由你选|whether|\bor\b/iu.test(line)) {
                const alternatives=line.split(/还是|或者|\bor\b/iu);
                const first=alternatives[0].split(/[。！？!?：:]/u).at(-1)?.trim().replace(/[，,]$/u,'');
                const second=alternatives[1]?.split(/[。！？!?，,]/u)[0]?.trim();
                add('choose','选当面邀约的前一项'+(first?'（'+first.slice(-24)+'）':''),'当前决定生效，接下一项具体行动',n,10);
                add('condition','选另一项'+(second?'（'+second.slice(0,24)+'）':'或给出不同条件'),'走向另一个结果，留出相应回应',n,9);
            } else if (/[？?]|请|告诉我|交给我|还我|could you|please/iu.test(line)) {
                add('answer','对当面的问题或请求给出自己的答复','明确玩家愿意做或透露的部分',n,10);
                add('boundary','提出一个实际限制或保留','让对方回应这个限制',n,8);
            } else add('inquire','就对方已说出的一个细节发问','引出解释，由对方决定说多少',n,7);
        } else if (['行动','物品','在场','地点','经历'].includes(n.kind)) {
            const explicit=/(?:把|将)(?:一[张本份件枚把只根盏面]|那[张本份件枚把只根盏面])?([\p{Script=Han}]{1,12}?)(?:放在|交到|递到|递给|交给|放进|推到|拿到)/u.exec(line)?.[1];
            const subject=n.item || explicit || (![data.player,data.character,'现场','开场'].includes(n.subject)?n.subject:'');
            const anchor=subject?'「'+subject+'」':'「'+line.slice(0,44)+'」中的可见事物';
            if (inspectionOffered) add('inspect','暂不查阅，问眼前说话人'+anchor+'的来源或用途','请眼前说者补充依据，玩家仍保留查验选择',n,8);
            else add('inspect','观察'+anchor+'，待查的细节写成寻找','取得核实的机会，发现什么留待回应',n,8);
            add('position','采取一项会改变接触机会的行动','改变可接近的目标或由谁先行动',n,5);
        }
    }
    const pending=[...refs,...data.current].find(n=>n.kind==='事项' && !n.status && [n.subject,n.target].includes(data.player) &&
        ['答应','许可','执行','部分履行','改期','待办'].includes(n.phase));
    if (pending) add('commit','按已有约定做自己这一方能做的一步','推进履行，保留还需对方决定的部分',pending,8);
    if (data.category===categories.director && data.request) {
        add('direct','直接提出一种能推进 request 的做法','对方当场作选择',null,24);
        add('stake','用本人可承担的时间、行动或条件推进 request','玩家承担具体代价，改变后续责任',null,23);
        add('disclose','只透露眼前相关且本人确知的一点来推进 request','对方多得一条信息，保留自己的决定',null,22);
        add('negotiate','请对方在可行的条件中作选择来推进 request','对方可商量条件与时机',null,21);
    }
    if (data.request) add('direct','按本批意图提出一个具体做法','以行动、条件或代价推进指定意图',null,9);
    add('ask','询问当下尚不清楚的一点','把一个具体问题交给对方',null,3);
    add('offer','提出自己能够承担的小事','让对方决定是否接受',null,2);
    add('pause','暂缓决定或留出回应的时间','保留选择，改变此刻的节奏',null,1);
    add('express','表达自己的取舍或顾虑','让对方得知玩家的立场',null,1);
    return [...plans.values()].sort((a,b)=>b.score-a.score).slice(0,limit).map(({score,...plan})=>plan);
}
async function oneBatch(ask,context,settings,guard,repair) {
    const id=categoryFor(settings.category);
    const category=categories[id];
    const detected=settings.pov==='follow' ? context.playerWriting?.narration||'follow' : settings.pov;
    const pov=batchPov(settings.direction,detected,context.player,context.character);
    let perspective=povInstruction(pov);
    if(pov==='third' && context.playerWriting?.narration===pov && context.playerWriting.subject){
        const form=context.playerWriting.subject;
        perspective+=' 原文用“'+form+'”写玩家。第一处玩家行动沿用“'+form+'”，其后自然交替或省略；对方可以直呼“'+context.character+'”。';
    }
    const subject=context.playerWriting?.narration===pov?context.playerWriting.subject:undefined;
    const actorRule=actorInstruction(pov,context.player,context.character,subject);
    const data={...context,category,perspective,categoryGoal:purpose[id]||category,request:settings.direction||''};
    if (settings.writing?.cardStyle) data.writingStyle=settings.writing.cardStyle;
    if (pov!==context.playerWriting?.narration) {
        delete data.addressing;
        if (data.playerWriting) data.playerWriting={owner:data.player,narration:pov,samples:[]};
    }
    else if (data.addressing && actorRule) delete data.addressing;
    if (actorRule) data.perspective=actorRule;
    if (data.expression) {
        const facts=data.expression.split('\n').filter(line=>/第\s*\d+\s*楼/u.test(line));
        if (facts.length) data.expression=facts.join('\n');
    }
    if (id==='director' && !data.request.trim()) throw Error('请先写导演意图');
    if (repair) data.repair=repair;
    const previous=settings.previous||[];
    const comparison=previous.slice(-8);
    const reviewOptions=comparison.map((card,i)=>({id:'P'+(i+1),title:card.title,opening:card.body.slice(0,360),
        ...(intentOf.get(card)?.action?{action:intentOf.get(card).action,effect:intentOf.get(card).effect}:{})}));
    if (previous.length) data.previousOptions=reviewOptions.map(({title,opening,action,effect},i)=>{
        const clock=intentOf.get(comparison[i])?.question?.clock;
        return {title,plan:planOf.get(comparison[i]),action:action?.slice(0,100)||opening.slice(0,72),effect:effect?.slice(0,100),
            ...(clock?{alreadyAsked:clock+'的具体时刻'}:{})};
    });
    if (Array.isArray(data.afterFloors)) {
        const current=data.current||[];
        data.latestExchange=current.filter(n=>data.afterFloors.includes(n.floor)).sort((a,b)=>a.floor-b.floor || a.start-b.start);
        data.current=current.filter(n=>!data.afterFloors.includes(n.floor));
    }
    const phrases=characterPhrases(data.authorReference?.voice);
    const ownSamples=context.playerWriting?.samples||[];
    const others=phrases.filter(p=>!data.persona?.includes(p) && !ownSamples.some(s=>s.text.includes(p)));
    const stored=(data.latestExchange||[]).filter(n=>n.item && /接回|收进|收好|收起|归.{0,12}保管|由.{0,12}持有/u.test(n.statement||''));
    const placement=stored.filter(n=>n.author!==data.player && n.item.length<=40).map(n=>new RegExp(
        '(?:把|将)[^，。！？；\\n]{0,16}'+escaped(n.item)+'[^，。！？；\\n]{0,9}(?:放回|交回|递回|收回|拿回来|从[^，。！？；\\n]{0,12}取出)','u'));
    const targetCount=settings.remaining;
    const usedPlans=new Set(previous.map(c=>planOf.get(c)).filter(Boolean));
    const avoid=new Set([...usedPlans,...(settings.attemptedPlans||[])]);
    const length=settings.writing?.length;
    const material=wireMaterial(data);
    const bounds=sceneBounds(material);
    const fresh=actionPlans(material,bounds,avoid,targetCount||4);
    const slots=targetCount||4;
    const plans=fresh.length===slots?fresh:[...fresh,...actionPlans(material,bounds,usedPlans,slots)
        .filter(p=>!fresh.some(f=>f.id===p.id))].slice(0,slots);
    material.actionPlans=plans;
    material.sceneLimits={addressable:bounds.speakers,observedFloors:[...new Set(bounds.observed.map(n=>n.floor))],
        ...(bounds.offers.length?{offeredWithoutReceipt:bounds.offers}:{})};
    const draftPrompt=[
        '【叙笺·候选】写 player 可以发出的草稿。'+premiseRule,
        material.travel && travelRule,
        settings.language,
        '按 perspective、playerWriting 及本批 request 写。用 actionPlans 先定玩家选择及下一楼要回应的事，每张一条路。两卡若只换起手动作、仍在问同一个问题，换一项有不同后果的选择。停在对方可以自由回应处，标题点明决定。',
        '动作依赖的地点、人物、能力及许可须有对应依据。未写明的设施可寻找，往事只用已知细节。实际交付后接续新持有人；提议、问题和待答请求仍待回应。台词用实际说者口吻，完整原话只引 utterance。',
        bounds.offers.length && 'offeredWithoutReceipt 是提议，玩家可接下、先问再决定或另议安排。',
        previous.length && 'previousOptions 是未发送的旧草稿；避开已经用过的决定与回应。',
        repair && '只补缺额。根据退回理由另选新方向。',
        targetCount?'恰好 '+targetCount+' 张有效新稿。':'随现场给一至四张。',
        length==='short'?'每卡一句话或一个动作。':length==='expanded'?'适合时分段写连续行动与对白。':'篇幅随当下场景。',
        data.writingStyle && '文风参考 writingStyle，本批 request 优先。',
        '只返回 {"cards":[{"plan":"行动ID","title":"简短标题","body":"可发送正文"}]}。',
    ].filter(Boolean).join('\n');
    const raw=await ask(draftPrompt,material,settings.writing?.cardTokens||2400);
    guard();
    const parsed=cardsFrom(raw).map(card=>{
        const id=raw.cards.find(c=>c?.title?.trim?.()===card.title && c?.body?.trim?.()===card.body)?.plan;
        card.body=playerOpening(card.body,pov,data.player,subject);
        if (usedPlans.has(id) || plans.some(plan=>plan.id===id)) planOf.set(card,id);
        return card;
    });
    if (!parsed.length) return {keep:[],counts:{},reason:typeof raw.blockedReason==='string'?raw.blockedReason.slice(0,120):'',returned:raw.cards.length,parsed:0,pov};
    const repeat=card=>previous.some(prior=>cardKey(prior.body)===cardKey(card.body));
    if (parsed.every(repeat)) {
        return {keep:[],counts:{重复:parsed.length},rejected:parsed.map(c=>({verdict:'重复',reason:'与已显示走法原文相同',body:c.body.slice(0,64)})),
            attemptedPlans:parsed.map(c=>planOf.get(c)).filter(Boolean),returned:raw.cards.length,parsed:parsed.length,pov};
    }
    // The reviewer judges grounded output, not the planner's proposed labels
    // or an earlier rejected draft. Actual prior choices and their effects are needed.
    const {actionPlans:unusedPlans,inquiry,addressing,writingStyle,repair:refill,previousOptions,...check}=material;
    const reviewData={...check,...(reviewOptions.length?{previousOptions:reviewOptions}:{}),
        ...(others.length?{voiceCheck:{owner:data.character,phrases:others}}:{}),cards:parsed.map((card,i)=>({id:i+1,...card}))};
    const reviewPrompt=[
        '【叙笺·审卡】逐张只读正文，核对玩家权限、人称、request、现场与归属。允许新行动或有根据的猜测，退回越权、泄密和虚构的旧事、设施、权限。'+premiseRule,
        material.travel?'核对每段移动、方向和通行权限。把未经证实的捷径、地标或他人放行承诺写成既有保证时退回；把用到的具体地标列入 requires。'+travelRule:'',
        'action 写玩家实际作出的决定；effect 写下一楼要回答的具体问题或谁获得了什么。前面保留的 C 卡和 previousOptions 的 P 卡逐一比。同一决定及结果只留一张；换标题、姿势或说法仍算重复。若一张已答应承担，另一张明确等答复后再决定，则结果不同。',
        '保留时 quote 只摘可定位的原卡短引。basis 取新选择、试探或承接旧事。声称过去或追问对方既有态度时逐分句核证，anchors 填 {floor,owner,kind,text}，按 speaker 或 subject 标 owner，缺省用 author，text 摘同条连续原文；自己的档案用 {source:"persona",owner:玩家姓名,text}。问句不能证明答案。故意诈问用 intentQuote 摘本批要求或标题。',
        'requires 摘必须已经存在的具体设施、能力或权限；寻找或询问可留空。'+(others.length?'使用 voiceCheck 专属措辞须用 attributedQuote 摘清楚说者的原卡片段。':''),
        '每张一项 JSON：{"decisions":[{"id":1,"verdict":"保留/重复/分类/冲突/越权/泄底","quote":"原卡短引","basis":"新选择","anchors":[],"requires":[],"action":"一句短语","effect":"一句短语","sameAs":""}]}。重复填 sameAs（如 P1、C1），退回写 reason。',
    ].join('\n');
    const review=await ask(reviewPrompt,reviewData,Math.min(2800,500+parsed.length*430));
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
        if (unsupportedPast(card.body,material,d)) {
            d.verdict='冲突';d.reason='草稿中的旧经历细节缺少对应原楼或玩家档案依据';continue;
        }
        const precondition=scenePrecondition(card.body,material,bounds);
        if (precondition) {d.verdict='冲突';d.reason=precondition;continue;}
        const invalidRoute=routeConflict(card.body,material.geography,material);
        if (invalidRoute) {d.verdict='冲突';d.reason=invalidRoute;continue;}
        if (unsupportedFixture(card.body,material,d)) {
            d.verdict='冲突';d.reason='所用的具体设施、能力或约束缺少现场依据；可改为寻找或询问';continue;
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
    const seenPlans=new Set(usedPlans);
    const records=[...material.current,...material.latestExchange];
    const sceneText=records.map(n=>n.fact||n.gist||n.utterance||n.fragment||'').join(' ');
    const objects=[...new Set([...bounds.offers.map(o=>o.object),...bounds.transfers.map(t=>t.subject),
        ...records.filter(n=>!n.status && n.kind==='物品').map(n=>n.item||n.subject).filter(Boolean)])];
    const singleWindows=singleClockWindows(records);
    const keptIds=new Set(comparison.map((_,i)=>'P'+(i+1)));
    const intents=comparison.map(c=>intentOf.get(c)||orderedIntent(c.body,sceneText,objects));
    result.keep=result.keep.filter(card=>{
        const idx=parsed.indexOf(card)+1,d=review.decisions.find(d=>d.id===idx);
        const intent={...orderedIntent(card.body,sceneText,objects),action:d.action,effect:d.effect};
        const plan=planOf.get(card);
        const duplicate=intents.find(other=>sameOutcome(intent,other,singleWindows));
        if (keptIds.has(d.sameAs) || duplicate || (plan && seenPlans.has(plan))) {
            d.verdict='重复';d.reason=duplicate?.question?.clock && duplicate.question.clock===intent.question?.clock?
                '要对方回答的时刻（'+intent.question.clock+'）与已留卡重合，可直接表态或改变履行办法':
                '实际行动和下一步影响与已保留卡重合，改用另一种行动或改变要解决的事';
            result.counts.重复++;return false;
        }
        if (plan) seenPlans.add(plan);
        keptIds.add('C'+idx);intents.push(intent);intentOf.set(card,intent);return true;
    }).slice(0,targetCount||4);
    const rejected=review.decisions.filter(d=>d.verdict!=='保留').map(d=>({
        body:parsed[d.id-1].body.slice(0,80),verdict:d.verdict,reason:String(d.reason||d.verdict).slice(0,100),
    }));
    return {...result,rejected,attemptedPlans:parsed.map(card=>planOf.get(card)).filter(Boolean),returned:raw.cards.length,parsed:parsed.length,pov};
}

export async function candidates(ask,context,settings,guard,onProgress) {
    const fixed=Number(settings.writing?.count)||0, target=fixed||1;
    const keep=[...(settings.accepted||[])];
    let last={}, attempts=0,limit=2;
    const attemptedPlans=settings.attemptedPlans||new Set();
    // Give a partially successful fixed batch one extra chance to fill its gap.
    while (attempts<limit && keep.length<target) {
        if (attempts) guard();
        const deficit=target-keep.length;
        const refill=attempts>0 || settings.refill;
        const reasons=Object.entries(last.counts||{}).filter(([,n])=>n).map(([reason,n])=>reason+' '+n);
        const rejected=[...new Set((last.rejected||[]).map(c=>c.reason||c.verdict))];
        const repair=refill?{missing:deficit,reasons,rejected}:undefined;
        last=await oneBatch(ask,context,{...settings,attemptedPlans,remaining:fixed?deficit:refill?1:0,
            previous:[...(settings.previous||[]),...keep]},guard,repair);
        guard();
        for (const id of last.attemptedPlans||[]) attemptedPlans.add(id);
        keep.push(...last.keep);
        if (fixed && last.keep.length) limit=3;
        attempts++;
        if (last.keep.length) onProgress?.(keep.slice(),last.pov);
        if (last.reason) break;
    }
    return {...last,keep,retried:attempts>1 || !!settings.refill,complete:keep.length>=target,target};
}
