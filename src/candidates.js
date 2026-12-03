import {characterPhrases} from './voice.js';
import {taskLanguage} from './task-language.js';
import {addressGuide,addressInstruction,instructedMode,outsideSpeech} from './context.js';
import {categories,categoryFor,genreCriteria,rankedGenrePlans} from './genres.js';
import {hash,views,cardsFrom,reviewed} from './state.js';
import {groundedPremises,reviewMaterial,readReviewLabels} from './candidate-review.js';
import {witnessedTransfers} from './transfer.js';
import {travelRule,routeConflict} from './geography.js';
import {nearbyTerms,positionConflict} from './scene-locations.js';
import {exitReviewInputs,checkExitClaims} from './exit-evidence.js';

const escaped=text=>text.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
const cardKey=text=>text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');

const premiseRule='latestExchange 为本人可见的最近言行，current 为可用旧依据。人物档案给出起点。按经历、条件和本人后来表态写此刻；可破例、改主意或坚持，单次行为只证当次。保留作者明确固定的创作决定。引语只证谁曾向谁说过，猜测仍是猜测。新决定可以第一次发生；声称已发生的往事需有依据。未发草稿不构成经历。';
const purpose={
    context:'顺着对方刚留下的动作、话题或停顿走一步，保持场所与节奏。',
    character:'让一位确有进入此地途径的新人物与玩家发生可观察的联系，玩家决定如何接触。私密空间可由玩家主动对外发起联系。',
    twist:'先在心中补完最顺理成章的下一步，再写一个让那一步当场失效的意外。允许此刻才发生的环境动静、线索显出相反含义，或玩家亲自承担有分量的代价。把变化直接写进正文，随后留下可回应的后果。只把东西换手、推迟决定、观察同一疑点、去问另一个人，读起来仍是顺势调查。',
    director:'把 request 当作本批指定走向，所有选项推进同一意图，区别在玩家如何开口或行动；停在对方能够自由回应的位置。',
    explicit:'依双方关系写玩家具体而清晰的成年亲密邀请、欲望或互动意向；读者能从正文认出所邀何事。停在对方可以自由回应的地方。',
};
const enPurpose={
    context:'Continue the action or conversation at its current pace.',
    twist:'Overturn an established expectation now. Show the change and its immediate consequence in the card.',
    character:'Bring a recognizable new participant into direct contact through a plausible entrance or connection.',
    explicit:'Express a concrete consensual adult intimate request or desire from the player and leave the partner free to answer.',
    director:'Follow the requested direction. Distinguish options by the player’s actual choice and what the partner can do next.',
};
const enPlans={
    choose:'Choose the first offered alternative',condition:'Choose a different alternative or negotiate a condition',
    answer:'Give the player’s answer to the present offer or question',boundary:'Set a limit or defer the decision',
    clarify:'Clarify an unresolved condition',propose:'Propose another arrangement',decline:'Decline the offer',
    inquire:'Ask about something the player actually heard',inspect:'Inspect visible evidence; leave discoveries open',
    position:'Change the player’s position or opportunity to act',commit:'Take the player’s next step under an existing agreement',
    direct:'Advance the stated request directly',stake:'Commit a cost the player can bear',disclose:'Share something the player knows',
    negotiate:'Negotiate an available condition',ask:'Ask one open question',offer:'Offer the player’s own help',
    pause:'Leave time for a reply',express:'Express the player’s preference or concern',
    'twist-clue':'An existing clue contradicts an expectation now','twist-cost':'An unexpected cost changes an existing opportunity',
    'twist-obstacle':'An existing constraint produces a new obstacle','twist-reversal':'The player reverses their expected choice',
    'cast-contact':'Connect to a new person through an established channel and show that they have answered','cast-entry':'Show a new person physically appearing at the established entrance before the player addresses them',
    'cast-introduce':'A recognizable new participant appears in person','cast-reach':'Establish live contact with a new participant',
    'intimacy-invite':'Make a concrete adult intimate invitation','intimacy-desire':'Express the player’s intimate desire',
    'intimacy-pace':'Set a boundary or preference for a specific adult interaction','intimacy-initiate':'Initiate intimacy while leaving participation open',
};

const enPerspective={first:'first person',second:'second person',third:'third person',omit:'subjectless narration',
    unknown:'natural dialogue or subjectless action until the player establishes a narrative voice',follow:'the established player narration'};
function englishPerspective(pov,subject,address) {
    return ['Use '+(enPerspective[pov]||enPerspective.follow)+' for the player’s narration.',
        subject && 'Use '+subject+' for the player where needed.',
        address==='you'?'Address the partner as you outside dialogue.':address==='third'?'Refer to the partner in third person outside dialogue.':'',
        'Quoted speech follows its speaker.'].filter(Boolean).join(' ');
}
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
    const setting=[...nearbyTerms(data.sceneLocation),...facts.map(n=>n.quote||n.statement||''),...(data.authorReference?.world||[]).map(w=>w.text),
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
// An open question about the other person's present wishes is a new action.
// A wh-question about a specific earlier offer presupposes that offer.
function missingEarlierOffer(text,material) {
    const pastAsk=/\b(?:what|where|when|which|why|how)\b[^.?!\n]{0,30}?\bdid you (?:want|plan|intend|offer|promise|ask|agree)(?: me| us)? to ([a-z]+)\b/giu;
    const pastStatement=/\byou (?:said|told (?:me|us)|mentioned|promised)(?: earlier| before)? (?:that )?(?:you (?:wanted|planned|intended|had agreed) to |you (?:would|could) |to )([a-z]+)\b/giu;
    const zhAsk=/你(?:们)?(?:刚才|先前|之前|方才|早些时候)(?:不是|还)?(?:说要|想要?|打算|准备|答应|提过要|说过要|要)(?:给我|让我|带我|跟我|和我)?(展示|介绍|告诉|说|看|带|去|见|送|给|拿|找|做|谈)(?:[^。？！\n]{0,26})(?:什么|哪|谁|怎么|多久|何时|几时|几号)[^。？！\n]{0,15}[？?]/gu;
    const actions=[...text.matchAll(pastAsk),...text.matchAll(pastStatement),...text.matchAll(zhAsk)].filter(m=>
        !/(?:如果|假如|假设)|\b(?:if|suppose|imagine)\b/iu.test(text.slice(0,m.index).split(/[。？?！!.；;\n]/u).at(-1))).map(m=>m[1].toLowerCase());
    if (!actions.length) return false;
    const sources=[...material.latestExchange,...material.current].filter(n=>!n.status && n.kind==='发言' && n.speaker &&
        n.speaker!==material.player && (!n.target || n.target===material.player)).flatMap(n=>
        (n.utterance||n.fragment||'').split(/[。！？.!?；;\n]/u));
    const offered=/(?:我|咱|让(?:我|我们))(?:[^，。]{0,6})(?:想|要|可以|打算|准备|答应)|我.{0,5}(?:给你看|带你|告诉你)|\b(?:I(?:'d|’d| would)? (?:want|like|plan|intend|offer|promise|can|will|should)|let me|shall I|can I|may I|I'll|I’ll)\b/iu;
    const negative=/不(?:想|打算|准备|会)|没有(?:打算|答应)|\b(?:not|never|won't|won’t|don't|don’t)\b/iu;
    const equivalents=[['show','展示','看'],['tell','告诉','说'],['meet','见'],['give','送','给'],['go','去'],['take','带'],['find','找'],['do','做'],['discuss','谈']];
    return actions.some(action=>{
        const choices=equivalents.find(group=>group.includes(action))||[action];
        return !sources.some(line=>offered.test(line) && !negative.test(line) &&
            choices.some(verb=>/^[a-z]+$/u.test(verb)?new RegExp('\\b'+verb+'\\b','iu').test(line):line.includes(verb)));
    });
}

function titleOverstatesAction(title,body) {
    const attempt=/打算|想要|试(?:着|图|试|探|开)|问|能否|是否|尝试|\b(?:tr(?:y|ies|ied|ying)|attempt(?:s|ed|ing)?|plan(?:s|ned|ning)?|intend(?:s|ed)?|hope(?:s|d)?|ask(?:s|ed)?|whether|check|test|might|could)\b/iu;
    if (attempt.test(title)||!attempt.test(body)) return false;
    const actions=[/推(?:开|门)|打开|\bopen(?:s|ed)?\b/iu,/进(?:入|去|门)|穿过|\b(?:enter(?:s|ed)?|go (?:in|through)|step through)\b/iu,
        /上楼|下楼|抵达|到达|\b(?:arrive(?:s|d)?|go (?:upstairs|downstairs)|reach(?:es|ed)? the (?:room|floor))\b/iu,
        /搬|挪|移(?:动|走|开)|摆正|\b(?:move|shift|reposition|straighten|carry|drag)\b/iu];
    const clauses=body.split(/[。；;.！!？，,\n]|(?:然后|终于|终于成功|\band then\b|\band manage(?:s|d)? to\b)/iu);
    return actions.some(action=>action.test(title) && clauses.some(c=>attempt.test(c) && action.test(c)) &&
        !clauses.some(c=>action.test(c) && !attempt.test(c)));
}

function unsupportedPast(body,material,decision) {
    const witnessed=(Array.isArray(decision.anchors)?decision.anchors:[]).filter(a=>groundedPremises([a],material)).map(a=>a.text);
    const lines=[...witnessed,...(material.persona||'').split(/[。！？；\n]/u)].filter(t=>t && !/[?？]$/u.test(t));
    for (const sentence of body.split(/[。！？；!?;\n“”「」『』"]/u)) {
        let history=false, hypothetical=false,enquiry=false;
        for (const clause of sentence.split(/[,，—]/u)) {
            if (/^(?:若|如果|假如|谁.{0,5}问起来|万一|要是)/u.test(clause.trim())) hypothetical=true;
            const asking=/(?:想|请|能否|能不能|想先|先)(?:[^，。！？]{0,8})(?:问问|打听|听|核实|了解|说说)[^，。！？]{0,16}(?:情形|情况|经过|发生了什么|来龙去脉)$/u.test(clause.trim());
            if (hypothetical || asking) continue;
            if (unfoundedBackstory(clause,material)) return true;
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

// A new signal can occur now; its alleged age or former use is a separate premise.
// Match the time and event in one visible source, not two unrelated memories.
function unfoundedBackstory(clause,material) {
    const when=clause.match(/(?:[零〇一二两三四五六七八九十百千半几数多\d]+\s*(?:个)?(?:年|月|星期|周|天|小时|分钟)(?:以|之)?前|\b(?:\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|several)\s+(?:years?|months?|weeks?|days?|hours?|minutes?)\s+ago\b)/iu);
    const history=clause.match(/停(?:用|运|办|产)|废(?:弃|止)|封(?:闭|存|停)|拆(?:除|毁)|退役|弃用|撤销|改名|更名|失踪|建成|启用|关闭|搬走|离世|去世|\b(?:retired|closed|decommissioned|abandoned|dismantled|renamed|vanished|opened|built|died)\b/iu);
    if (!history) return false;
    const marker=when||clause.match(/早已|早就|早在|早被|原先|曾被|已经|曾经|一度|多年|已久|\b(?:formerly|already|once|long[- ]since|previously)\b/iu)||
        (/^(?:停用|废弃|废止|拆除|弃用|退役)的/u.test(clause.slice(history.index))?history:null);
    if (!marker || /(?:是否|是不是|有没有|不知|也许|有可能|might have|may have|could have)\s*[^。！？.!?]{0,20}$/iu.test(clause.slice(0,Math.min(marker.index,history.index)))) return false;
    const start=Math.min(marker.index,history.index),end=Math.max(marker.index+marker[0].length,history.index+history[0].length);
    const tail=clause.slice(end);
    const subject=/^的.{2}/u.test(tail)?tail.slice(1):
        clause.slice(0,start).replace(/^.*(?:而是|原来是|竟是|却是)/u,'')+' '+tail;
    const words=contentWords(subject).filter(w=>!['而是','原来','竟然','那个','这个','was','been','had','this','which','the'].includes(w));
    const sources=[...material.latestExchange,...material.current].flatMap(n=>[n.fact,n.utterance,n.original,n.gist]).concat(material.persona||'',
        material.authorReference?.character||'',...(material.authorReference?.world||[]).map(n=>n.text));
    const negative=s=>/(?:从未|没有|并未|并非|未曾|未被|不曾|\bnever\b|\bnot\b)/iu.test(s);
    return !sources.some(s=>typeof s==='string' && s.split(/[。！？.!?\n]/u).some(line=>
        (!when || line.toLowerCase().includes(when[0].toLowerCase())) && line.toLowerCase().includes(history[0].toLowerCase()) &&
        negative(line)===negative(clause) && words.every(w=>line.toLowerCase().includes(w))));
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
    const present=material.sceneLocation?.here?material.sceneLocation.present:[...speakers];
    return {observed,speakers:present,offers,transfers};
}
function householdConflict(body,material,pov) {
    const owners=material.sceneLocation?.surroundings?.exits.filter(e=>e.owner?.relation==='parents' && e.destination).map(e=>e.owner.of)||[];
    if (!owners.length || new Set(owners).size!==1) return '';
    const owner=owners[0],self=material.player,listener=material.character;
    if (self===listener || ![self,listener].includes(owner)) return '';
    const common=[material.persona,material.authorReference?.character,...material.current.map(n=>n.fact||n.gist),...material.latestExchange.map(n=>n.utterance||n.fact||n.gist)].join(' ');
    if (/同父母|同一对父母|亲兄妹|亲姐弟|(?:我们|咱们)的父母|\bour parents\b|\b(?:twin siblings|share (?:the same |both )?parents)\b/iu.test(common)) return '';
    const quoted=[...body.matchAll(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu)];
    const kin="(?:parents[’']?s?|folks[’']?s?|mother[’']s|father[’']s|mum[’']s|mom[’']s|dad[’']s)";
    const en=new RegExp("\\b(my|your|"+escaped(self)+"[’']s|"+escaped(listener)+"[’']s)\\s+"+kin+"\\s+(?:bedroom|room|door)\\b",'giu');
    const cn=new RegExp('(我|你|您|'+escaped(self)+'|'+escaped(listener)+')(?:的|家(?:的)?)?(?:父母|爸妈|爸爸妈妈|双亲)(?:的|住的)?(?:卧室|房间|屋子|房|门)','gu');
    for (const mention of [...body.matchAll(cn),...body.matchAll(en)]) {
        const clause=body.slice(0,mention.index).split(/[。.!！？?\n]/u).at(-1)+' '+body.slice(mention.index).split(/[。.!！？?\n]/u)[0];
        if (!/这|那|此处|这里|门|通向|通往|敲|走近|\b(?:this|that|here|one|leads?|door|knock|beyond|enter|approach)\b/iu.test(clause)) continue;
        const direct=quoted.some(q=>q.index<=mention.index && mention.index<q.index+q[0].length) ||
            !quoted.length && /[？?]|(?:^|\s)(?:this|that|it) (?:is|leads|must|looks)|(?:^|[，,])(?:这是|那是|这扇门)/iu.test(clause);
        const possessor=mention[1].replace(/[’']s$/iu,'');
        const referent=/^(?:my|我)$/iu.test(possessor)?self:/^(?:your|你|您)$/iu.test(possessor)?
            (!direct && pov==='second'?self:listener):possessor;
        if (referent!==owner) return '门后房间所属的家人已核实为 '+owner+' 的父母。按说话者与听话者重新确定人称，或直接点明 '+owner+' 的父母。';
    }
    return '';
}
function nearbyConflict(body,material) {
    const scene=material.sceneLocation,area=scene?.surroundings;
    if (!area) return '';
    const doors=area.exits.filter(e=>e.kind==='door'),normalize=value=>String(value||'').toLowerCase();
    const sides={w:/西|\bwest(?:ern)?\b/iu,e:/东|\beast(?:ern)?\b/iu,n:/北|\bnorth(?:ern)?\b/iu,s:/南|\bsouth(?:ern)?\b/iu};
    const uncertain=/要是|如果|也许|可能|未必|不知道|不确定|能否|是否|试(?:试|着|图)|想知道|等.{0,8}(?:回答|回应)|\b(?:try|tries|trying|whether|might|if|wonder|perhaps|could|wait(?:s|ing)? for|not sure|don't know)\b|[?？]/iu;
    const state=text=>/没锁|未锁|\bunlocked\b/iu.test(text)?'unlocked':/锁着|上了锁|\blocked\b/iu.test(text)?'locked':
        /关着|关上了|闭着|紧闭|\b(?:closed|shut)\b/iu.test(text)?'closed':/敞开着?|开着|\b(?:open|ajar)\b/iu.test(text)?'open':'';
    const facts=[...material.current,...material.latestExchange].filter(n=>!n.status && n.knowledge!=='猜测').map(n=>n.fact||n.utterance||'');
    let aboutDoor=false;
    for (const sentence of body.match(/[^。！？.!?\n]+[。！？.!?]?/gu)||[]) {
        if (!/(?:寻找|试着找|问问|是否|能否)|\b(?:looking? for|check whether|ask whether|see if)\b|[?？]/iu.test(sentence) &&
            /(?:应该|肯定|显然|一定|想必|必然|大概|似乎)(?:也|还)?有.{0,12}(?:另|别|第二).{0,10}(?:出口|门|通道)|(?:改走|从|要走)(?:那|从)?(?:另|第二).{0,7}(?:出口|通道)|\b(?:must|surely|ought to|should) (?:be|have) (?:an? |some )?(?:other|another|second|additional) (?:exit|door|passage)\b|\b(?:probably|take|use) (?:the )?(?:other|another|second) (?:exit|door|passage)\b/iu.test(sentence) &&
            area.exits.length<2) return '只证实了当前列出的出口。可以试着寻找或向人打听，其他出口的存在仍待确认。';
        if (uncertain.test(sentence)) continue;
        aboutDoor=/门|[这那](?:一)?扇|\bdoor(?:way)?\b/iu.test(sentence) || aboutDoor && /^\s*[“「"' ]*(?:现在|它|眼下|it\b|that one\b)/iu.test(sentence);
        if (doors.length && aboutDoor) {
            const named=doors.filter(e=>normalize(sentence).includes(normalize(e.label)) || e.side && sides[e.side]?.test(sentence));
            const local=named.length?named:doors;
            const leaf=/(?:门扇?|它|现在|此刻)(?:现在|此刻|已经|仍然?|还)?(?:是)?(?:敞开(?:着)?|关(?:着|上了)|闭着|上了锁|锁着|没锁|未锁|紧闭|开着)|\b(?:door|doorway|it)(?:\s+(?:is|was|stands|remains|looks|seems|appears|now|firmly|tightly|wide|still|already))*\s+(?:open|closed|shut|locked|unlocked|ajar)\b/iu.test(sentence);
            const observed=leaf && facts.some(line=>state(line)===state(sentence) && /门|\bdoor(?:way)?\b/iu.test(line) &&
                (doors.length===1 || local.some(e=>line.includes(e.label) || sides[e.side]?.test(line))));
            if (leaf && !observed && local.every(e=>e.access==='unknown')) return '只看清有门，门扇开闭及锁况尚未确认。可用确有的外观或一次试探动作接续。';
            if (local.every(e=>!e.actions.includes('knock')) && /敲(?:了|响|打|击)?(?:[^，。]{0,8})门|\bknock(?:s|ed)? (?:on|at) (?:the |this |that )?[^.!?]{0,22}\bdoor\b/iu.test(sentence))
                return '该出口在视野内，材料尚未证实从这里可以触到。可观察，或先找到能接近它的位置。';
            const identifies=/(?:认出|认得|一看就知道|知道).{0,26}(?:的(?:房)?门|通往|通向|是谁的|是哪间|门后是)|(?:这扇门|那扇门|门后)(?:就是|正是|通往|通向|是)(?!否)|(?:敲|推|朝|向|走近|走到|摸|站在).{0,24}(?:[\p{Script=Han}]{1,10}(?:房间|室|库房|客房)|[\p{Script=Han}]{2,10}(?:房|厅|库)的)(?:的)?门|\b(?:recogniz[es]*|know)[^.!?]{0,32}\b(?:door (?:to|of)|room (?:beyond|behind)|whose room)\b|\b(?:door (?:opens (?:onto|into)|leads to)|behind (?:this|that|the) door (?:is|lies)|(?:room|bedroom|study|office|vault|storeroom)['’]?s? door|(?:knock(?:s|ed)? on|approach(?:es|ed)?|touch(?:es|ed)?) (?:the )?door (?:to|of) (?:the |my |their |his |her |[\p{Lu}]))\b/iu.test(sentence);
            if (identifies && local.every(e=>!e.destination))
                return '这里有门，但这个视角尚未认出门后地点。可照外观称呼、敲问或向知情者询问。';
            const completed=/推开(?:了)?(?:这|那|西|东|南|北)?(?:侧|边|面)?(?:扇|道|侧)?(?:的)?(?:房|木|大)?门|开门(?:进|穿|走|便|后看)|推门(?:而入|走进|进去)|\b(?:open(?:s|ed)? (?:the |this |that )?(?:(?:west|east|south|north|wooden|plain) )?door(?:way)?|step(?:s|ped)? through (?:the |this |that )?door(?:way)?)\b/iu.test(outsideSpeech(sentence));
            if (completed && local.every(e=>e.access!=='open' || !e.actions.includes('pass')))
                return '眼前的门可依已列动作接近或试开；成功通行尚缺当下依据。';
            const permission=/我(?:本来|当然|已经)?(?:有权|获准|有许可|得到许可)(?:进|入)|\bI (?:have permission|am (?:allowed|authorized)) to (?:enter|go in|pass)\b/iu;
            if (permission.test(sentence) && ![...material.current,...material.latestExchange].some(n=>
                /允许|同意.{0,10}(?:进去|入内)|获准|许可|\b(?:permission|allow(?:ed)?|authori[sz](?:e|ed|ation)|may enter)\b/iu.test(n.fact||n.utterance||'')))
                return '物理出口的状态与个人获准进入分别确认。目前的材料支持向人询问许可。';
        }
        for (const object of area.objects) {
            const name=normalize(object.name);
            const nouns=[name];
            if (/^[a-z][a-z -]+$/u.test(name)) nouns.push(name.split(/[\s-]/u).at(-1));
            const furniture=[['凳','bench','stool'],['柜','cabinet','cupboard'],['椅','chair'],['架','rack','shelf'],['桌','desk','table'],['沙发','sofa','couch']];
            const equivalents=furniture.find(group=>group.some(w=>nouns.some(n=>n.includes(w))));
            if (equivalents) nouns.push(...equivalents);
            if (!name || !nouns.some(n=>normalize(sentence).includes(n))) continue;
            const physical=outsideSpeech(sentence);
            if (!object.actions.includes('touch') && /摸|触碰|拿起|抓住|移动|抱起|碰了碰|\b(?:touch|lift|grab|move|pick up|tap)(?:s|es|ed)?\b/iu.test(physical))
                return '这个物件从现址可以看见，手目前够不到。可先观察或改变位置。';
            const moved=/搬(?:起|走|到|开)|挪(?:正|了?走|开|回|到|近|动)|移(?:走|开|回|到)|(?:摆|扶)正|提起来|推(?:近|远|到|回原位)|\b(?:straighten(?:s|ed)?|reposition(?:s|ed)?|realign(?:s|ed)?|shift(?:s|ed)?|(?:carry|drag|haul|push|slide|pull|nudge)(?:s|d|ed|ged)?)\b/iu;
            if (!object.actions.includes('move') && physical.split(/[，,；;：:]/u).some(clause=>{
                const match=moved.exec(clause);
                if (!match || !nouns.some(n=>normalize(clause).includes(n))) return false;
                if (/试(?:着|图|试)|看看(?:能否|是否|稳不稳)|\b(?:try|tried|trying|test(?:s|ed)?|see (?:if|whether))\b/iu.test(clause)) return false;
                if (/^[a-z]/iu.test(match[0])) {
                    const objectPhrase=clause.slice(match.index+match[0].length).split(/\b(?:beside|against|near|by|at|over|under|on|in|to|with|next|and|while|past|towards?)\b/iu)[0];
                    if (!nouns.some(n=>normalize(objectPhrase).includes(n))) return false;
                }
                const effect=/^(?:push|pull|nudge|drag|haul|slide|carry)/iu.test(match[0]);
                return !effect||/\b(?:away|across|aside|closer|back|over|straight|to|into)\b/iu.test(clause.slice(match.index+match[0].length));
            })) return material.promptLocale==='en'?'This item supports touch, but a completed change of its placement needs move evidence. Touch its exterior or test it without asserting it moved.':
                '此物可触碰，成功改变摆放位置仍需可移动的依据。可以接触外表或试稳，保留尝试的实际结果待确认。';
            if (!/(?:从|打开|拉开|翻开|伸手进|掀开).{0,30}(?:掏出|取出|拿出|拿到|摸出|翻出|找出|露出)|(?:里面|内层|夹层|抽屉里|柜里|箱里)(?:装着|藏着|放着|有)|\b(?:take(?:s)?|took|pull(?:s|ed)?|retriev(?:e|es|ed)|grab(?:s|bed)?)\b[^.!?]{1,55}\b(?:from|out of|inside)\b|\breach(?:es|ed)? into\b[^.!?]{1,42}\bfor (?:the|my)\b|\b(?:inside|drawer|compartment)\b[^.!?]{0,36}\b(?:contains?|holds?|reveals?|find|lies?)\b/iu.test(sentence)) continue;
            const contents=[...area.objects,...(scene.roomObjects||[])].filter(item=>item!==object && normalize(item.container)===name);
            if (!contents.some(item=>normalize(sentence).includes(normalize(item.name))))
                return '可见的是这个物件的外部位置；草稿直接指定了里面的具体东西。可以先察看，取得独立依据后再写发现。';
        }
    }
    return '';
}
function surfacePhrases(decision,material,body) {
    const area=material.sceneLocation?.surroundings;
    if (!area || !Array.isArray(decision.visibleUses)) return [];
    const items=[...area.exits,...area.objects];
    return decision.visibleUses.flatMap(proof=>{
        if (typeof proof?.quote!=='string' || !proof.quote.trim() || proof.quote.length>75 || !body.includes(proof.quote)) return [];
        return items.some(item=>(item.label||item.name)===proof.target && item.actions.includes(proof.action))?[proof.quote]:[];
    });
}
function scenePrecondition(body,material,bounds,surfaces) {
    const observed=[...nearbyTerms(material.sceneLocation),...surfaces,...bounds.observed.map(n=>n.fact||n.gist||'')].join('\n');
    const prose=outsideSpeech(body);
    const location=material.sceneLocation;
    if (location?.here && location.lastConfirmed?.length && !/电话|无线电|对讲机|呼叫|短信|通话|视频|再次走进|重新走进|回到|走回来|赶到|\b(?:phone|call|text|radio|video|returns?|arrives?|enters?|rejoin\w*)\b/iu.test(prose)) {
        for (const {person} of location.lastConfirmed) {
            if (person===material.player||location.present.includes(person)) continue;
            const named=escaped(person);
            const physical=new RegExp('(?:伸手|碰|摸|握住|拉住|递给|拍了拍|拉了拉|看向身边的)'+named+
                '|(?:\\btouch(?:es|ed)?|\\bhug(?:s|ged)?|\\btap(?:s|ped)?|\\bshake hands with|\\bhand (?:the|my) [^,.!?]{1,24} to)\\s+'+named+'\\b','iu');
            if (physical.test(prose)) return '这位人物只有上次见到的位置，实际接触需要先建立会合或联系。';
        }
    }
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
function unsupportedLocalLayout(body,material,surfaces) {
    const scene=material.sceneLocation;
    if (!scene?.here) return '';
    const near=nearbyTerms(scene),local=[scene.here.place,...near,...surfaces,...(scene.roomObjects||[]).map(o=>[o.name,o.at].join(' ')),scene.here.relativeTo,
        ...[...material.current,...material.latestExchange].filter(n=>!n.status && !['猜测','说者声称'].includes(n.knowledge))
            .flatMap(n=>[n.fact,n.original,n.utterance,n.fragment]),
        ...(material.authorReference?.world||[]).map(e=>e.text).filter(s=>s?.includes(scene.here.place))].filter(Boolean);
    const fixture=/鞋柜|衣柜|书柜|橱柜|储物柜|置物架|鞋架|边几|扶手|栏杆|楼梯平台|楼梯口|过道|走廊|门框|房门|门口|门(?=在|就|位于)|木凳|长凳|椅子|沙发|桌子|书桌|\b(?:banister|bannister|balustrade|handrail|railing|landing|stairwell|corridor|hallway|door|doorway|doorframe|cabinet|cupboard|shoe rack|side table|bookshelf|workbench|bench|chair|sofa|desk)\b/giu;
    const side=/前方|面前|正前面|在前面|[左右](?:手边|手侧|手旁|边|侧)|\b(?:ahead|(?:on|to|at) (?:my|his|her|our|the) (?:left|right))\b/iu;
    const contact=/触|碰|扶|握住|倚|靠[在着]|坐在|坐上|站在|来到|走到|停[在于]|踩|伸手|搭在|贴[着在]|[边旁]站|就在|从|\b(?:at|by|on|from|inside|against|beside|hold|holding|rest(?:s|ed|ing)?|touch(?:es|ed)?|lean(?:s|ed|ing)?|grip(?:s|ped)?|sit(?:s)?|stand(?:s)?|stay(?:s)?)\b/iu;
    const inquiry=/有无|有没有|是否|能否|试着找|看看有没|想知道|\b(?:whether|look(?:s|ed|ing)? for|see if|check if|is there|anywhere to|wonder if)\b|[？?]/iu;
    const oldPath=scene.completedJourney?[scene.completedJourney.from,...scene.completedJourney.through].filter(Boolean):[];
    const returnAlong=/原路|走回|返回|折返|回到|\b(?:retrace|walk back|return to|head back|go back)\b/iu;
    const radioDistance=/(?:对讲机|无线电|电话|听|声音|音量|回声).{0,24}(?:听起来|听着|好像|看来|应该|似乎).{0,13}(?:离.{0,6}(?:近|远)|就在附近)|\b(?:radio|voice|echo|volume|signal)\b.{0,45}\b(?:sound(?:s)?|seem(?:s)?|means?|suggests?)\b.{0,28}\b(?:close by|nearby|not far|far away|close to me)\b/iu;
    for (const part of body.split(/[。.!！；;\n]/u)) {
        if (radioDistance.test(part) && /对讲机|无线电|通话|\b(?:radio|phone|intercom)\b/iu.test([part,...local,material.request].join(' ')))
            return material.promptLocale==='en'?'A transmitted voice does not establish physical distance. Respond to what was said or ask where the other person is.':'不能根据远程话音估算物理距离。可回应收到的话或直接询问所在地。';
        if (inquiry.test(part)) continue;
        for (const m of part.matchAll(fixture)) {
            const name=m[0].toLowerCase();
            const bearing=side.exec(part)?.[0];
            if (!bearing && !contact.test(part)) continue;
            if (!bearing && returnAlong.test(part) && oldPath.some(p=>p.toLowerCase().includes(name))) continue;
            const grounded=local.some(text=>text.toLowerCase().includes(name) && (!bearing || text.toLowerCase().includes(bearing.toLowerCase())));
            if (grounded) continue;
            // A projected surface may have an ordinary translation in a
            // mixed-language turn. The existing per-item/action review handles
            // that case; absence of a verbatim match across scripts proves nothing.
            if (!bearing && near.length && near.some(label=>/\p{Script=Han}/u.test(label)!==/\p{Script=Han}/u.test(name))) continue;
            // A directly supplied author setup may introduce a feature now.
            // Merely walking through a place on an earlier leg does not place
            // a fixture or another passage at the current endpoint.
            if (/(?:本轮设定|新增|加入|设一处)|\b(?:introduce|add|establish)\b/iu.test(material.request||'') &&
                (material.request||'').toLowerCase().includes(name)) continue;
            return material.promptLocale==='en'?'Only '+scene.here.place+' is established here; the use or bearing of '+name+' has no local evidence. Begin at that position with speech, a gesture or a known item.':
                '现址只支持「'+scene.here.place+'」及已列近物；此处使用「'+m[0]+'」或给它确定方位缺现场依据。可直接说话、做自身动作或用已知物件。';
        }
    }
    return '';
}
function unsupportedFixture(body,material,decision,surfaces) {
    const facts=[...material.current,...material.latestExchange].filter(n=>!n.status)
        .map(n=>n.fact||n.utterance||n.fragment||n.gist||'');
    const visible=nearbyTerms(material.sceneLocation);
    const basis=[...visible,...surfaces,...facts,material.persona,material.authorReference?.character,
        ...(material.authorReference?.world||[]).map(w=>w.text)].filter(Boolean).join('\n');
    const requires=Array.isArray(decision.requires)?decision.requires:[];
    if (requires.some(term=>typeof term!=='string' || !term.trim() ||
        !basis.toLowerCase().includes(term.trim().replace(/^(?:the |an? )/iu,'').toLowerCase()))) return true;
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
const checkedOptionOf=new WeakMap();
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
    const straightforward=body.trim().replace(/^[“「『"]|[”」』"]$/gu,'').replace(/[。.!！]$/u,'').trim();
    const wait=/^(?:(?:那|好[，,]?)?我(?:就|先|再|决定|想)?(?:在这(?:里|儿))?(?:再)?等(?:待)?(?:下[一趟辆班艘]+|一班)([\p{Script=Han}]{0,5})|I(?:’ll|'ll| will| can)? (?:just )?wait (?:here )?for (?:the )?next (one|bus|train|boat|ferry))$/iu.exec(straightforward);
    const waitingFor=wait?(wait[1]||wait[2]||'').toLowerCase():undefined;
    return {steps,subjects,question:replyQuestion(body,objects),waitingFor};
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
    if(a.waitingFor!==undefined && b.waitingFor!==undefined &&
        (a.waitingFor===b.waitingFor || !a.waitingFor || !b.waitingFor || a.waitingFor==='one' || b.waitingFor==='one')) return true;
    if (a.action && b.action && cardKey(a.action)===cardKey(b.action) &&
        a.effect && b.effect && cardKey(a.effect)===cardKey(b.effect)) return true;
    return [...a.steps].some(step=>b.steps.has(step)) && [...a.subjects].some(term=>b.subjects.has(term));
}

// Small speech acts and choices copied from this particular question have
// verifiable semantics. Unknown assertions remain with the independent reader.
const freeChoiceForms=[
    ['accept',/^(?:好(?:啊|呀|的)?|我(?:愿意|同意|答应|想试试)|那就一起吧|我陪你(?:走走|聊聊)|yes(?:,? (?:please|i would like to|i'd like to))?|i(?:'d| would) like to|i agree)$/iu,
        ['choose','answer'],'接受当下的提议','玩家明确同意'],
    ['pause',/^(?:让我(?:再)?想(?:一想|想)|我想(?:先)?考虑一下|给我一点时间|我想先等等|let me (?:think|think about it)|i need (?:a little|some) time)$/iu,
        ['pause','boundary','condition'],'暂缓决定','选择保持待定'],
    ['decline',/^(?:我(?:不愿意|不想去|不想答应)|我想一个人待一会儿|不了[，,]?谢谢|no[ ,]+thank you|i(?:'d| would) rather not)$/iu,
        ['decline','boundary','condition','express'],'婉拒当下的提议','玩家明确谢绝'],
];
const generalSpeech=[
    [/^(?:我(?:想|愿意)?(?:继续)?听(?:听|你说|下去)?|我在听(?:着)?|你(?:可以)?(?:继续说|接着说|慢慢说)|请(?:继续|说下去)|(?:我)?想听听你的(?:想法|看法)|I(?:['’]m| am) listening|(?:please )?(?:go on|tell me more|take your time)|I(?:['’]d| would) like to hear (?:more|what you think))$/iu,'listen','invite the speaker to continue'],
    [/^(?:你(?:怎么想|怎么看|觉得呢)|你(?:还)?想说(?:些)?什么|你想怎么做|你有什么想法|what do you think|how (?:do you feel|would you like to proceed)|what would you like to do)$/iu,'ask','invite the speaker’s present preference'],
    [/^(?:谢谢(?:你)?|多谢|好(?:的|呀|啊)?|我明白了|我知道了|thank(?:s| you)(?: so much)?|I (?:see|understand)|okay|all right)$/iu,'acknowledge','acknowledge what was said'],
    [/^(?:请(?:你)?再说一遍|能(?:请你)?再说一遍吗|你能再说一遍吗|could you (?:say that again|repeat that)|would you mind repeating that)$/iu,'repeat','ask for repetition'],
];
function optionName(text) {
    return text.toLowerCase().replace(/^[\s“「『"]+|[\s”」』"？?。.!！]+$/gu,'')
        .replace(/(?:[，,]?\s*(?:谢谢(?:你)?|多谢|please|thanks|thank you))$/iu,'').trim()
        .replace(/(?:就好|吧|呢|吗)$/u,'').trim()
        .replace(/^(?:那就|那我就|那我|那)?(?:你(?:更喜欢|想要|更想|要不要|想|要|选)|我(?:比较喜欢|更喜欢|更想|想要|选择|就要|就选|想|要|选))|^(?:would you (?:like|prefer)|do you want to|do you (?:want|prefer)|i(?:['’]d| would) (?:like|prefer)|i(?:['’]ll| will) (?:have|take|choose|go (?:with|for))|i (?:prefer|choose|want))\s+/iu,'').trim()
        .replace(/^(?:那就|就选|来(?:一杯|一份)|喝(?:一杯|杯)?|吃(?:一份)?|读|看|听|选|the\s+|some\s+|a cup of\s+)/iu,'').trim();
}
function offeredOptions(question) {
    if (!/还是|或者|\bor\b/iu.test(question) || !/[？?]/u.test(question) ||
        /答应|承诺|许可|允许|秘密|瞒|偷|以前|当时|记得|明天|如果|承认|归还|保管|\b(?:promise|permission|secret|remember|tomorrow|if|return|admit|allowed)\b/iu.test(question)) return [];
    const cn=/[\p{Script=Han}]/u.test(question);
    const options=question.split(/还是|或者|\bor\b/iu);
    if (options.length!==2) return [];
    const names=options.map(optionName);
    return names[0]!==names[1] && names.every(x=>cn?/^[\p{Script=Han}A-Za-z ]{1,16}$/u.test(x):/^[a-z][a-z '’-]{0,35}$/iu.test(x))?names:[];
}
function speechWithOptionalGesture(body) {
    const named=/^(.*?)\s*(?:“([^“”]+)”|「([^「」]+)」|『([^『』]+)』|"([^"]+)")\s*(.*?)$/u.exec(body);
    if(!named) return /[“”「」『』"]/u.test(body)?null:body;
    const gesture=[named[1],named[6]].map(s=>s.replace(/^[\s.。，,：:]+|[\s.。，,：:]+$/gu,'')).filter(Boolean);
    const voluntary=/^(?:我(?:朝你|对你)?(?:轻轻|微微)?(?:点(?:了点|点)?头|摇(?:了摇|摇)?头|笑了笑|笑着|想了想|微笑)(?:(?:轻声)?(?:说|问|答|说道|问道))?|I (?:nod(?:ded)?|smile[d]?|pause[d]?)(?: (?:gently|slightly|at you))?(?: and (?:say|ask|reply|said|asked|replied))?)$/iu;
    if(gesture.length>1 || gesture.some(s=>!voluntary.test(s))) return null;
    return named.slice(2,6).find(Boolean);
}
function openPreference(words,question) {
    const subject=/想(?:喝|吃)(?:些|点)?什么|(?:喝|吃)(?:些|点)?什么|\bwhat (?:would you like|do you (?:want|feel like)) (?:to (?:drink|eat)|for (?:breakfast|lunch|dinner))\b/iu;
    if(!subject.test(question) || !/[？?]/u.test(question)) return;
    const choice=words.trim().replace(/[。.!！]+$/u,'').replace(/(?:[，,]\s*)?(?:谢谢(?:你)?|please|thank you|thanks)$/iu,'').trim()
        .replace(/^(?:我(?:想(?:吃|喝|要)?|要|选)|给我|来(?:一杯|一份)?|I(?:['’]d| would) like |I(?:['’]ll| will) (?:have|take) |I (?:want|prefer) )/iu,'')
        .replace(/(?:就好|好了|吧)$/u,'').trim();
    // Requesting a drink or meal of one's own creates no assertion that a
    // particular object already exists. Only a noun phrase may fill this slot.
    if(!/^(?:(?:一[杯碗份个]|点|些)?[\p{Script=Han}]{0,6}(?:茶|水|汁|奶|汤|饭|粥|面|饼|包子|面包|沙拉|咖啡)|(?:(?:a |an |some |cup of |glass of |hot |iced |cold |mint |green |black |herbal |vegetable |plain |fresh )*)(?:tea|coffee|water|juice|milk|soup|rice|bread|eggs?|salad|porridge))$/iu.test(choice) ||
        /我|你|他|她|谁|给|拿|送|偷|说|过|的|了|下药|昨天|早就/u.test(choice)) return;
    return {action:'request '+choice,effect:'request '+choice};
}
function localChoice(card,planId,id,plans,material) {
    const body=card.body.trim();
    const plan=plans.find(p=>p.id===planId);
    if (!plan) return null;
    const invite=material.latestExchange.findLast(n=>n.kind==='发言' && n.speaker===material.character &&
        (!n.target || n.target===material.player));
    const wordsOfOffer=invite?.utterance||invite?.fragment||'';
    if (!wordsOfOffer || !invite.utterance || (Number.isInteger(plan.floor) && plan.floor!==invite.floor)) return null;
    if (pastEvent.test(wordsOfOffer) || asksForReconfirmation(wordsOfOffer) ||
        /秘密|知情|交付|归还|授权|承诺|答应过|改期|托付|保管|私语|私下|谁拿走|谁知道|\b(?:entrusted|promis(?:e|ed)|secret|overheard|permission|return it|who knows|who took|reschedule)\b/iu.test(wordsOfOffer)) return null;
    const ready=(action,effect)=>({id,verdict:'保留',quote:body,basis:'新选择',action,effect});
    const speech=speechWithOptionalGesture(body)?.trim();
    if (!speech || body.length>135) return null;
    const clauses=speech.split(/[，,。.!！?？]+/u).map(x=>x.trim()).filter(Boolean);
    const one=optionName(speech);
    if(offeredOptions(wordsOfOffer).includes(one)) return {...ready('choose '+one,'select '+one),offered:one};
    const choice=openPreference(speech,wordsOfOffer);
    if(choice) return ready(choice.action,choice.effect);
    if (clauses.length && clauses.length<=2) {
        const acts=clauses.map(clause=>generalSpeech.find(([pattern])=>pattern.test(clause)));
        if (acts.every(Boolean)) return ready(acts.map(a=>a[1]).join('+'),acts.at(-1)[2]);
    }
    // A generic yes/no is meaningful for a simple invitation. A commitment,
    // multi-part request or open question still needs contextual review.
    if (!/^(?:你(?:愿意|想不想|要不要|想|可以|要)?(?:和我|跟我|陪我|一起|一块儿?){0,2}(?:去)?(?:走走|散(?:个)?步|聊聊|坐(?:一)?会儿?|喝(?:杯)?茶)(?:吗|么|吧)?|(?:would you like|do you want) to (?:walk|take a walk|talk|sit|have tea)(?: with me| together)?)[?？。.!！]?$/iu.test(wordsOfOffer.trim())) return null;
    const words=speech.replace(/[。！？.!?]+$/u,'');
    const form=freeChoiceForms.find(([,pattern,ids])=>ids.includes(planId) && pattern.test(words));
    return form?{id,verdict:'保留',quote:body,basis:'新选择',anchors:[],requires:[],action:form[3],effect:form[4],sameAs:''}:null;
}
function addressMismatch(body,mode,material,bounds,newArrival) {
    if (!mode) return '';
    let prose=outsideSpeech(body);
    if (mode==='you' && newArrival) {
        // In “the clerk answers and I greet him”, the clerk is introduced by
        // this card and therefore has no record in the preceding cast yet.
        const named=new RegExp(escaped(newArrival)+'[^。！？.!?你您]{0,46}?(?:[他她](?!们)|\\b(?:him|her|his|their|them)\\b)','giu');
        prose=prose.replace(named,part=>part.replace(/(?:[他她](?!们)|\b(?:him|her|his|their|them)\b)$/iu,()=>newArrival));
    }
    // Pronouns for a witnessed third person are legitimate. The semantic reader
    // gets all of these forms with their referents and resolves ambiguous cases.
    const others=[...bounds.speakers,...(material.scenePeople||[]).map(p=>p.name),
        ...(material.latestExchange||[]).flatMap(n=>[n.speaker,n.target])].filter(n=>n && ![material.player,material.character].includes(n));
    // An explicit reference to another participant can be grammatical even
    // when that person is offstage or their cast record was not fetched.
    if (others.length || /(?:那位|那名|这位|这名|另一位|另一个|第三位|第三个|另一名|一名|一位|另有一人|the other (?:man|woman|person)|someone else)\s*\p{L}/iu.test(prose)) return '';
    if (mode==='you' && /(?:你|您|\byou(?:r|rs)?\b)/iu.test(prose) && /(?:[他她]|\b(?:him|his|her|hers|them|their|theirs)\b)/iu.test(prose)) return '';
    const target=mode==='you'?'(?:[他她](?![们人])|(?:him|his|her|hers|them|their|theirs)\\b)':'(?:你(?!们)|您(?!们)|(?:you|your)\\b)';
    const cn=new RegExp('(?:握住|握紧|抓住|碰了碰|拉住|牵起|牵住|看着|望向|看向|走向|贴近|凑近|递给|问|挽住|扶住|靠近|回应|打量|望着|拥抱|凝视|朝|向)'+target,'iu');
    const en=new RegExp('\\b(?:I (?:look(?:ed)? (?:at|toward)|take|took|hold|held|turn(?:ed)? to|ask(?:ed)?|reach(?:ed)? (?:toward|for))|my (?:hand|gaze) (?:meets|follows)) '+target,'iu');
    const zhPronoun=mode==='you'?'[他她]':'[你您]';
    const possession=new RegExp('(?:我|我的(?:目光|手|指尖))[^。！？；，,;.!?\\n]{0,20}'+zhPronoun+'的(?:手(?:背|心|指|臂)?|指尖|臂弯|眼(?:睛|角|眸)?|脸(?:颊)?|掌(?:心)?|肩(?:膀)?|袖(?:口)?|衣角|声音|怀(?:里|抱))','u');
    if (cn.test(prose) || en.test(prose) || possession.test(prose)) return '旁白对当前搭档的称谓与本线约定不符，请按 playerWriting.address 写；对白和第三人另判';
    return '';
}
const genreReceipt={
    twist:{expected:'现场已知的逐字短引',turn:'本卡打破预期的逐字短引',result:'本卡改变下一步的另一段逐字短引'},
    explicit:{intent:'本卡清楚表达成年亲密意图的逐字短引'},
    character:{contact:'本卡中实际露面或在线的新人物的姓名或身份原文',entry:'本卡证明这人已经在场或已经接通的连续原文'},
};
function missingGenreReceipt(decision,shape) {
    return decision.verdict==='保留' && Object.keys(shape).some(key=>
        typeof decision.categoryEvidence?.[key]!=='string' || !decision.categoryEvidence[key].trim());
}
function unansweredCall(body) {
    const summons=/有人[^，。！？]{0,12}(?:吗|么|没有)|有(?:没|沒有|没有)人|有谁在|\b(?:is anyone (?:there|here)|anybody there|I (?:call|shout)(?: out)? (?:toward|into|through|to))\b/iu;
    const appearance=/探[出身头]|露面|走出|迎上|伸出|推门而|从门.{0,6}(?:出来|出现)|接起|接听了|传来.{0,10}(?:声音|招呼)|\b(?:appears?|emerges?|steps? (?:out|into)|leans? (?:out|over)|answers?|answered|comes? (?:into view|from)|voice (?:replies|responds))\b/iu;
    return summons.test(body) && !appearance.test(body);
}
function genreFailure(id,decision,body,material) {
    const proof=decision.categoryEvidence;
    const excerpt=(key,source)=>typeof proof?.[key]==='string' && proof[key].trim().length>=2 && source.includes(proof[key].trim());
    if (id==='explicit') {
        const vague=/^(?:[“「"])?(?:我想|我可以|能不能|让我|我)?(?:再)?(?:靠近|靠近你|离你近|走近|挨近)(?:你)?(?:一点|些)?(?:吗|么)?[。？！!?]?[”」"]?$/u;
        const ordinary=text=>vague.test(String(text||'').replace(/[\s，,]/gu,'').trim()) ||
            /^(?:[“「"])?(?:我想|我可以|能不能|让我|我)?(?:轻轻|慢慢|轻轻地|再)?(?:牵牵手|牵(?:起|住)?你的手|坐到你身边|抱一抱|抱抱你|陪你散散步)(?:吗|么)?[。？！!?]?[”」"]?$/u.test(String(text||'').replace(/\s/gu,''));
        if (ordinary(body) || ordinary(proof?.intent) || !excerpt('intent',body)) return '成人方向须从本卡正文摘出明确的成年亲密意图，普通靠近不构成此类';
    } else if (id==='character') {
        if (!excerpt('contact',body) || !excerpt('entry',body)) return '请摘出已登场的第三人和实际出现或接通的原文。';
        const who=proof.contact.trim(),entry=proof.entry.trim();
        if (unansweredCall(body) || who.length>70 || /[“”「」"?？!！]/u.test(who) || [material.player,material.character].includes(who) ||
            /(?:室|房间|大门|门口|柜台|电话|频道|对讲机|值班处|办公室|走廊)$|^(?:谁|有人|哪位|某处|who|someone|(?:the )?(?:door|office|desk|room|radio|phone))$/iu.test(who))
            return '请让一个可辨认的人进入本幕，再摘取其姓名或身份；地点和联络工具不能充当人物。';
        const preparation=/(?:敲|叩|拍).{0,8}门|拨(?:打|号|通|出)|去问|(?:帮我|请.{0,10})(?:接通|介绍|转告)|打算|准备|要去|等(?:待)?.{0,10}(?:接听|回应|开门)|\b(?:knock|dial|plan to|wait for|going to)\b/iu;
        const present=/(?:露出|探出|推门|开门的|站在|走出|迎面|面前的|抬眼|点头|现身|应[了声答]|接听了|已(?:经)?接通|接起|接了|传来|正对着|映入眼帘|招手|向我|递来|\b(?:appeared|emerged|answered|connected|stepped out|in front of me|standing|waves?)\b)/iu;
        if (entry===who || /^(?:等到|等他|等她|打算|准备|如果|要是|I plan to|if |waiting for)/iu.test(entry) ||
            (preparation.test(entry) && !present.test(entry)))
            return '现在只有寻人或联络的准备。请写出第三人已出现或在线的当场依据。';
    } else if (id==='twist') {
        const facts=[...material.latestExchange,...material.current].flatMap(n=>[n.utterance,n.fragment,n.fact,n.original,n.gist]).filter(Boolean);
        if (!facts.some(f=>excerpt('expected',f)) || !excerpt('turn',body) || !excerpt('result',body) || proof.turn===proof.result)
            return '意外转折须能从已知现场定位预期，并在成稿中指出意外变化及其对下一步的影响';
        if (/^(?:要是|如果|假如|倘若|万一|若是|if\b|what if\b)/iu.test(proof.result.trim()))
            return '后果尚是假设，请写一个当场已经改变局面的意外。';
        // A trace may suggest a recent visitor. It cannot establish that person's current whereabouts.
        const unseen=body.match(/(?:有人|那人|那个人|对方|来人)[^。！？“”\n]{0,26}?(?:没(?:有)?走(?:远|多久)|刚离开|还在附近|就在附近)|\b(?:they|the visitor|whoever it was) (?:can't have gone far|just left|is still nearby)\b/iu);
        if (unseen && !/(?:也许|可能|好像|或许|恐怕|我猜|看起来|会不会|maybe|perhaps|might|could)/iu.test(
            body.slice(Math.max(0,unseen.index-12),unseen.index)+unseen[0]) && !facts.some(f=>f.includes(unseen[0])))
            return '眼前的痕迹不能证明来人的行踪。把结论留作推测，或只写本卡实际看见的变化。';
    }
    return '';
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
    const designed=rankedGenrePlans(Object.keys(categories).find(id=>categories[id]===data.category),data.request,refs,data.current,used,limit);
    if (designed) return designed;
    const nearby=data.sceneLocation?.surroundings;
    if (nearby && !external) {
        const door=nearby.exits.find(e=>e.actions.includes('knock') || e.actions.includes('approach'));
        const object=nearby.objects.find(o=>o.actions.includes('touch') || o.actions.includes('look'));
        if (door) add('position','走近眼前的「'+door.label+'」，在这一侧作出选择','留给门内回应或下一步探查',null,7);
        if (object) add('inspect','在现址察看「'+object.name+'」的可见部分','新发现等实际察看后再确定',null,6);
    }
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
async function oneBatch(ask,context,settings,guard,repair,onLocal,attempt) {
    const id=categoryFor(settings.category);
    const category=categories[id];
    const detected=settings.pov==='follow' ? context.playerWriting?.narration||'follow' : settings.pov;
    const pov=batchPov(settings.direction,detected,context.player,context.character);
    const fixedAddress=['you','third'].includes(settings.playerAddress)?settings.playerAddress:'';
    const address=addressInstruction(settings.direction) || fixedAddress || context.playerWriting?.address || '';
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
    if (address && pov!=='second') {
        data.playerWriting={...data.playerWriting,owner:data.player,narration:pov,address};
        // The concise rule must survive even if size trimming removed the prose guide.
        data.perspective+=' '+addressGuide(address,data.character);
        if (fixedAddress || addressInstruction(settings.direction)) delete data.addressing;
    } else if (data.playerWriting?.address) {
        const {address:ignored,...writing}=data.playerWriting;
        data.playerWriting=writing;
    }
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
    const locale=settings.taskLanguage||taskLanguage([...material.current,...material.latestExchange]
        .map(n=>n.utterance||n.fragment||n.fact||n.gist||''),settings.direction);
    const english=locale==='en';
    material.promptLocale=locale;
    const choiceScene=hash(JSON.stringify([settings.sceneKey||'',material.player,material.character,material.current,
        material.latestExchange,material.exchangeTurns,material.sceneLocation,material.scenePeople,material.playerWriting?.narration,material.playerWriting?.address]));
    const priorChoices=previous.map(card=>{
        const checked=checkedOptionOf.get(card);
        return checked?.scene===choiceScene && checked.body===card.body?checked:null;
    });
    const certifiedPrior=previous.length>0 && priorChoices.every(Boolean);
    const usedOptions=new Set(certifiedPrior?priorChoices.flatMap(c=>c.used):[]);
    const reusable=certifiedPrior && id==='context' && !repair && !data.travel && !data.request && !material.inquiry &&
        !settings.writing?.cardStyle && (!targetCount || targetCount===1);
    const offer=material.latestExchange.findLast(n=>n.kind==='发言' && n.speaker===data.character && (!n.target || n.target===data.player));
    const options=offeredOptions(offer?.utterance||'');
    const remainingOptions=reusable?options.filter(option=>!usedOptions.has(option)):[];
    const bounds=sceneBounds(material);
    const fresh=actionPlans(material,bounds,avoid,targetCount||4);
    const slots=targetCount||4;
    let plans=fresh.length===slots?fresh:[...fresh,...actionPlans(material,bounds,usedPlans,slots)
        .filter(p=>!fresh.some(f=>f.id===p.id))].slice(0,slots);
    if (!plans.length) plans=actionPlans(material,bounds,new Set(),slots);
    material.actionPlans=plans;
    material.sceneLimits={...(id==='character'?{alreadyPresent:bounds.speakers}:{addressable:bounds.speakers}),observedFloors:[...new Set(bounds.observed.map(n=>n.floor))],
        ...(bounds.offers.length?{offeredWithoutReceipt:bounds.offers}:{})};
    if (!plans.length && genreCriteria[id]) return {
        keep:[],counts:{},reason:'当前方向已试完。可换一批，或补充这次希望发生的事。',returned:0,parsed:0,pov,
    };
    const packet=english?{...material,category:id,categoryGoal:enPurpose[id],
        perspective:englishPerspective(pov,subject,address),
        actionPlans:plans.map(({id,floor,kind})=>({id,act:enPlans[id]||id,...(Number.isInteger(floor)?{floor,kind}:{})}))}:material;
    if(remainingOptions.length===1) {
        const option=remainingOptions[0];
        // The previous card was only a draft. Offer the other actual choice;
        // don't present the player as changing their mind in the story.
        packet.remainingOffer={floor:offer.floor,option};
        packet.actionPlans=packet.actionPlans.map((plan,i)=>i===0?{...plan,act:english?
            'Choose the remaining offered option directly: '+option:'直接选择原问题里尚未写过的这一项：'+option,
            effect:english?'The speaker receives the player’s choice.':'对方得到玩家此刻的选择。'}:plan);
    }
    if(english) delete packet.addressing;
    const draftPrompt=(english?[
        '[Storyleaf · Candidates] Draft the next message the player could send. Write only the player’s thoughts, speech or actions. Never decide the partner’s response.',
        'Use the narration and dialogue language of the scene, including intentional code-switching. Explicit writing instructions take precedence. The visible title and body share the same evidence. Name the action the body actually takes. Ask open questions freely; referring to something the listener previously wanted, offered or promised requires their actual earlier words.',
        material.sceneLocation?.here && 'Begin at sceneLocation.here.place. completedJourney is finished: its origin and transit points are behind the player. plannedOnly is unperformed. Only present lists physically confirmed companions. A new movement starts here and shows the steps before arrival. Observe only what is visible here; an unobserved route, room, or exit can be sought or asked about.',
        material.sceneLocation?.layoutEvidence==='positionOnly' && 'Only the name of the current site is known. Use that exact precision and the actor’s own gesture, words, or evidenced personal item. Do not furnish the site, assign a side or sightline, or convert a traversed passage into a feature visible at the destination.',
        material.sceneLocation?.surroundings && 'surroundings describes what this player can perceive now. Use its listed actions. Touch allows pressing or testing an object; changing its placement or carrying it needs move. An unidentified destination stays unnamed. Attempted opening, entry, consent and a view inside are separately evidenced. familiar is personal.',
        material.sceneLocation?.surroundings?.exits.some(e=>e.identity==='unknown') && 'For identity=unknown, use the appearance or ask who uses the room. An anonymous exit gives no owner, function, earlier informant, sign or lack of a sign. Do not fill this gap with a specific guessed occupant or an invented account.',
        material.sceneLocation?.surroundings?.exits.some(e=>e.owner) && 'An owner entry names the person whose relatives own that room. Speaking to a visitor, a resident referring to their own relatives says “my parents” or names the family. Resolve each possessive from the actual speaker and addressee.',
        enPurpose[id],'Use a supplied action plan as direction. An option should change the decision or the response needed. An offer leaves possession unchanged until accepted. A claim about the past needs visible evidence. Only quote an utterance as verbatim.',
        material.travel && 'Respect witnessed routes and present access. Ask about unknown directions or permissions.',
        id==='twist' && 'Ground the expected outcome in a visible source. Make a contradiction or a real cost happen now; a hunch or an invented history cannot establish it.',
        id==='character' && 'Begin the card with an observable entrance or answered connection by a third person. Name their role or a visible feature, show what signals their presence, then write the player’s choice. This category permits a brief external arrival. Leave the newcomer’s answer and feelings open. A player calling out alone cannot fulfill it.',
        previous.length && 'previousOptions are unsent drafts. Give the player a substantively different choice.',
        remainingOptions.length===1 && 'Use the remainingOffer in a brief, natural reply. There is no need to justify choosing it. Do not invent habits, health conditions, past experiences or a sensory observation.',
        repair && 'Fill only the deficit. Address rejection reasons with a different choice.',
        targetCount?'Return exactly '+targetCount+' valid new option(s).':'Return one to four as the scene warrants.',
        length==='short'?'One sentence or action per card.':length==='expanded'?'Develop the action and dialogue where appropriate.':'Match the natural length of the exchange.',
        'For a simple direct question, a natural answer in the player’s voice can stand on its own. Follow the requested style when supplied.',
        id==='character'?'Return only {"cards":[{"plan":"plan ID","title":"short title","arrival":"one short original sentence showing the previously absent third person visibly entering or answering","body":"the player’s words or action directed at that newcomer"}]}. The two fields form one sendable option.':
            'Return only {"cards":[{"plan":"plan ID","title":"short title","body":"sendable text"}]}.',
    ]:[
        '【叙笺·候选】写 player 可以发出的草稿。标题和正文都呈现给玩家，共用同一现场依据。标题概括正文实际做的事。可以第一次发问；若追问别人先前想做、提议或答应的事，需要此前确实说过的原话。'+premiseRule,
        material.sceneLocation?.here && '起笔站在 sceneLocation.here.place。completedJourney 已经走完，起点和经过处都在身后；plannedOnly 还是打算，原地尚未出发。present 列眼前已确认人物，lastConfirmed 仅为上次见到。允许玩家此刻从现址出发，写清移动后再落脚。只观察此处确有的事物；未见的通道、房间、出口可以寻找或询问。',
        material.sceneLocation?.layoutEvidence==='positionOnly' && '现有证据只到当前地点名。按这一级精度写自身动作、说话或已经持有的物品；不补具体设施、左右方位、视线或新的落脚点。途经处不能当成终点处眼前的去路。',
        material.sceneLocation?.surroundings && 'surroundings 是玩家此刻亲眼看得到的近处环境，首次写进这楼也可直接用。按各项 actions 察看、走近、触碰、敲门。touch 可按压、试稳；移走、挪正等已改变摆放的动作需要 move。没有 destination 的门沿用可见称呼；试开、打开、获准进入、看见里面各有自己的依据。familiar 是本人的日常经验。',
        material.sceneLocation?.surroundings?.exits.some(e=>e.identity==='unknown') && 'identity 为 unknown 只说明看得见这扇门，可以问门后是谁的房间。不要给它编具体屋主或用途、过去的介绍、门牌文字或没有门牌等依据。',
        material.sceneLocation?.surroundings?.exits.some(e=>e.owner) && '出口 owner.of 点名了是谁的亲属。居民对访客提自己的父母时，按说话关系说“我父母”或点明所属人物。叙述者、说者和听者的人称分别判断。',
        material.travel && travelRule,
        settings.language,
        genreCriteria[id] && 'categoryGoal 描述本批必须实现的效果。选定 actionPlans 中不同的 ID，各用一个具体行动兑现计划；若本场确实无从成立，可返回空 cards 和 blockedReason。',
        id==='twist' && '把意外写在本卡发生的那一刻：本应静止、缺席或已确定的事物出现相反信号，或原本唾手可得的机会确实丧失。落笔时先给读者看见这个变化，再用本聊天人称写玩家的回应。可让环境有新动静，不替搭档发言，不替尚未查明的事定案。草稿若只剩观察、转交、猜测、追问或去调查，重新挑一个变化。',
        id==='twist' && '先挑出现在应该发生什么，再让玩家亲眼看到或听到相反变化；两件已有线索在此刻对不上就足够。不要用“早已废弃”、某段旧传说、某人过去的经历给新事物补履历，除非能原样引到前文。痕迹不能证明谁做的或那人现在在哪，人物猜测应显出不确定。',
        id==='character' && '本卡第一句就让第三人实际露面或真正接通，例如门内探出一个佩工牌的人。可描写这一次外部入场动作，然后写玩家如何回应；对方的答复和心情留给下一楼。玩家单方面喊人、问有人吗、叩门待答或拨号未接都不算入场。',
        '按 perspective、playerWriting 及本批 request 写。用 actionPlans 先定玩家选择及下一楼要回应的事，每张一条路。两卡若只换起手动作、仍在问同一个问题，换一项有不同后果的选择。停在对方可以自由回应处，标题点明决定。',
        '动作依赖的地点、人物、能力及许可须有对应依据。未写明的设施可寻找，往事只用已知细节。实际交付后接续新持有人；提议、问题和待答请求仍待回应。台词用实际说者口吻，完整原话只引 utterance。',
        bounds.offers.length && 'offeredWithoutReceipt 是提议，玩家可接下、先问再决定或另议安排。',
        previous.length && 'previousOptions 是未发送的旧草稿；避开已经用过的决定与回应。',
        remainingOptions.length===1 && '用简短自然的回答选择 remainingOffer。可带一句礼貌用语，无须另添过去习惯、身体状况、感官判断或解释选择的理由。',
        repair && '只补缺额。根据退回理由另选新方向。',
        targetCount?'恰好 '+targetCount+' 张有效新稿。':'随现场给一至四张。',
        length==='short'?'每卡一句话或一个动作。':length==='expanded'?'适合时分段写连续行动与对白。':'篇幅随当下场景。',
        data.writingStyle && '文风参考 writingStyle，本批 request 优先。',
        !data.writingStyle && '简单问答可直接用玩家的口吻回答当下的问题，顺着现场细写或留白。',
        id==='character'?'只返回 {"cards":[{"plan":"行动ID","title":"简短标题","arrival":"写一句此刻真正出现或接通的新人物，句子以这位第三人的身份开头","body":"玩家接下来直接对这位新人说的话或行动"}]}。两个字段将合成一张可发送的卡。':
            '只返回 {"cards":[{"plan":"行动ID","title":"简短标题","body":"可发送正文"}]}。',
    ]).filter(Boolean).join('\n');
    const raw=await ask(draftPrompt,packet,settings.writing?.cardTokens||2400);
    guard();
    if (!Array.isArray(raw?.cards)) throw new SyntaxError('候选格式不完整');
    attempt.requestFormatErrors+=raw.requestFormatErrors||0;
    const parsed=[],traces=[];
    for (const [index,source] of raw.cards.entries()) {
        const arrival=id==='character' && typeof source?.arrival==='string'?source.arrival.trim():'';
        const sendable=arrival && arrival.length<=500 && typeof source.body==='string' && !source.body.trimStart().startsWith(arrival)
            ?{...source,body:arrival+(english?' ':'')+source.body.trim()}:source;
        const card=cardsFrom({cards:[sendable]})[0];
        const trace={index:index+1,outcome:!card?'format-error':index>=12?'overflow':'pending',review:'none'};
        attempt.cards.push(trace);
        if (!card || index>=12) continue;
        const planId=source.plan;
        card.body=playerOpening(card.body,pov,data.player,subject);
        if (usedPlans.has(planId) || plans.some(plan=>plan.id===planId)) planOf.set(card,planId);
        parsed.push(card);traces.push(trace);
    }
    attempt.parsed=parsed.length;
    if (!parsed.length) return {keep:[],counts:{},reason:typeof raw.blockedReason==='string'?raw.blockedReason.slice(0,120):'',returned:raw.cards.length,parsed:0,pov};
    const repeat=card=>previous.some(prior=>cardKey(prior.body)===cardKey(card.body));
    if (parsed.every(repeat)) {
        for (const trace of traces) {trace.outcome='duplicate';trace.reason='与已显示走法原文相同';}
        return {keep:[],counts:{重复:parsed.length},rejected:parsed.map(c=>({verdict:'重复',reason:'与已显示走法原文相同',body:c.body.slice(0,64)})),
            attemptedPlans:parsed.map(c=>planOf.get(c)).filter(Boolean),returned:raw.cards.length,parsed:parsed.length,pov};
    }
    // The reviewer judges grounded output, not the planner's proposed labels
    // or an earlier rejected draft. Actual prior choices and their effects are needed.
    const reviewData=reviewMaterial(packet,parsed,reviewOptions,others);
    const exitChecks=exitReviewInputs(parsed,packet);
    if (exitChecks.length) reviewData.exitChecks=exitChecks;
    const receipt=genreReceipt[id];
    const proofExample=receipt?Object.fromEntries(Object.keys(receipt).map(k=>[k,english?'exact short quote':receipt[k]])):null;
    const example={id:1,verdict:english?'keep':'保留',quote:english?'short card quote':'卡文短引',basis:english?'new':'新选择',
        action:english?'act':'决定',effect:english?'consequence':'影响',...(receipt?{categoryEvidence:proofExample}:{})};
    const reviewPrompt=(english?[
        '[Storyleaf · Review] Check both the visible title and body for the player’s viewpoint, narration, agency, this request and the sources. Reject a title adding a location or successful result beyond the body. Open questions are valid. A question presupposing that the other person previously wanted, offered or promised something needs a matching earlier statement from that person, even if basis=new.',
        exitChecks.length && 'Check every exitChecks entry, including hedges, words between dashes, and recalled remarks. For check=surface read the whole draft: simple touching, looking, or open questions may be kept without an identity proof. A harmless touch cannot certify ownership in another clause. A claimed owner/use needs exit.destination. Earlier disclosure needs the same speaker and destination in exit.report or a personally received quote. A sign or its absence needs observed evidence. Otherwise return conflict and name the unsupported claim. For an evidenced substantive claim include exitProof:[{id,kind,label,claim,destination,rendered,speaker,floor,evidence}]. Copy the exit label, draft claim and established destination; rendered is its exact translated wording when applicable. Cite a continuous quote for a chat source.',
        material.sceneLocation?.here && 'Compare the opening physical stance and line of sight to sceneLocation.here.place. Reject a draft already standing at a former transit point, a planned stop, or an unverified exit. A new trip must start here and describe its intervening movement. Compare who is physically present separately from last confirmed sightings.',
        material.sceneLocation?.layoutEvidence==='positionOnly' && 'Check every spatial dependency, including incidental hand placement and a passage ahead. An ordinary action is valid; any fixed support, more precise landing point or local bearing needs its own present evidence. Reject ungrounded embellishment even when the floor is correct.',
        material.sceneLocation?.surroundings && 'Check each use against that item’s listed actions. Touch permits contact or testing; any completed relocation needs move, including straightening or sliding a little. Unknown access leaves the leaf, lock, access and occupancy unconfirmed. Other exits can be sought or asked about. For translated descriptions use the source label in requires, or visibleUses:[{target:"exact label/name",action:"listed action",quote:"short continuous card wording"}].',
        material.sceneLocation?.surroundings?.exits.some(e=>e.owner) && 'Resolve “my / your / their” in each claim about a room against the speaker, addressee and the named owner.of. A tag question can still attribute the household to the wrong person.',
        'Only JSON '+JSON.stringify({decisions:[example]})+'. Each id needs one verdict: keep, duplicate, genre, conflict, agency or private. Reject with a brief reason. For a kept card quote an exact short span and name its real action and consequence in a few words.',
        'basis: new, probe or past. A claim about a past event, commitment or attitude needs anchors [{floor,owner,kind,text}], using the exact source kind, its actual speaker/subject and continuous source text. A player profile uses {source:"persona",owner,text}. A deliberate probe quotes intentQuote from the brief or title. List physical or permission prerequisites in requires when needed. Omit unused fields.',
        (previous.length || parsed.length>1) && 'Compare the decision and the response it calls for across current and previous drafts. Duplicate verdicts name sameAs (C1 or P1). A shared plan label cannot prove duplication.',
        id==='twist' && 'categoryEvidence.expected quotes one visible source, turn quotes the actual new reversal and result quotes its immediate consequence. Guesses about old events do not create a reversal.',
        id==='character' && 'categoryEvidence.contact is a short noun phrase naming the third person in the card; entry quotes evidence they actually appeared or answered. A player calling out or a request addressed to an unseen person merits a genre rejection. The player’s speech cannot name the entrant by itself.',
        id==='explicit' && 'categoryEvidence.intent quotes a concrete consensual adult intimate intention. Ordinary closeness is insufficient.',
        material.travel && 'Validate each leg, landmark and access permission against visible travel evidence. An unverified shortcut cannot be guaranteed.',
        others.length && 'If quoting another character’s exclusive expression, demonstrate attribution in attributedQuote.',
    ]:[
        '【叙笺·审卡】逐张审可见标题和正文，核对玩家权限、人称、request、现场与归属。标题另加落脚处、把尝试写成成功，均应退回。新选择和开放问句可以第一次发生。问句若预设对方先前想做、提议或答应过某件事，须有其对应原话，哪怕此问本身是新动作。',
        exitChecks.length && '逐项审核 exitChecks，破折号、犹疑、简略所有格和回忆也须检查。surface 项读完整草稿；纯触碰、察看、开放询问可保留，无须身份凭证。一个动作成立不能替另一分句作证。屋主和用途须与 destination 相符；声称别人讲过须核对 exit.report 的说者、听者与目的地或一则实际接收的原话；有无标牌需独立观察。缺依据即判冲突并点明错句。有据的实质断言填 exitProof:[{id,kind,label,claim,destination,rendered,speaker,floor,evidence}]，照录门的原称、草稿短引及已知原名；译名填草稿中的 rendered，按原楼举证时填连续 evidence。',
        material.sceneLocation?.here && '逐字核对草稿起手时站在哪里、视线能看到哪里，与 sceneLocation.here.place 比较。若把经过处、计划目的地、未经证实的出口写成立足点或可见现场，判冲突。新行动从现址写出实际移动后可以到别处。已在场与上次见到的人分别核对。',
        material.sceneLocation?.layoutEvidence==='positionOnly' && '位置名正确后仍须核对动作依赖的固定设施、具体落脚处和相对方位。手扶、倚靠、眺望的对象已由原据支持才可保留。普通自身动作和已持物照常成立。',
        material.sceneLocation?.surroundings && '逐个按本人此侧 actions 核对。touch 可接触、试稳；哪怕稍稍挪正，凡写成摆放已改变均需 move。待确认时，门扇开闭、锁况、能否通过和内侧是否有人均无定论。其他出口可以寻找或询问。遇到译名，requires 用材料原名，或填 visibleUses:[{target:"原 label/name",action:"所列动作",quote:"草稿连续短引"}]。门名、许可与柜内物分别核证。',
        material.sceneLocation?.surroundings?.exits.some(e=>e.owner) && '把每句中“我家/你家/某人的父母”还原为实际人物名，与 owner.of 核对。反问或附加问句中已经指认错家的，仍需退回修正。',
        genreCriteria[id] && ('只看每张正文与可知现场，独立核对所选分类。'+genreCriteria[id]+' 保留时逐字短引放在该判断的 categoryEvidence 对象，各键用上述英文键名。'),
        id==='twist' && '新变化允许当场发生。年代、旧用途、行踪须有同一对象的原楼依据。',
        material.travel?'核对每段移动、方向和通行权限。把未经证实的捷径、地标或他人放行承诺写成既有保证时退回；把用到的具体地标列入 requires。'+travelRule:'',
        (previous.length || parsed.length>1) && '按实际决定和下一楼应对的事比较 C 卡及旧草稿 P 卡。相同走向只留一张；计划标签本身不决定重复。',
        'basis 取新选择、试探或承接旧事。旧事、先前态度逐项填 anchors[{floor,owner,kind,text}]，照原楼的说者或主体和连续短引核对；个人档案用 {source:"persona",owner,text}。问句不证答案。诈问需 intentQuote 摘本批要求或标题。',
        'requires 摘必须已经存在的具体设施、能力或权限；寻找或询问可留空。'+(others.length?'使用 voiceCheck 专属措辞须用 attributedQuote 摘清楚说者的原卡片段。':''),
        '仅返回 JSON：'+JSON.stringify({decisions:[example]})+'。verdict 选保留、重复、分类、冲突、越权或泄底。重复填 sameAs（如 P1、C1），退回写短 reason。行动与后果各写一个短语，省略空字段。'+
            (receipt?'保留项必须带示例中 categoryEvidence 对象的全部键，填写可在原材料或本卡定位的原文，不能改写或省略。':''),
    ]).filter(Boolean).join('\n');
    // Exact low-risk dialogue forms can be verified locally. All other batches
    // keep the independent reader, including every category needing semantic proof.
    const simple=id==='context' && !data.travel && !data.request && !repair &&
        (!comparison.length || remainingOptions.length>0 && parsed.length===1) && !material.inquiry && !settings.writing?.cardStyle &&
        parsed.map((card,i)=>{
            if(others.some(phrase=>card.body.includes(phrase))) return null;
            const checked=localChoice(card,planOf.get(card),i+1,plans,material);
            if(!comparison.length) return checked;
            if(!checked?.offered) return null;
            if(usedOptions.has(checked.offered)) return {...checked,verdict:'重复',reason:'同一提议的该选项已在前批提供'};
            return remainingOptions.includes(checked.offered)?checked:null;
        });
    let receiptUnavailable=false;
    let shown=0;
    if (onLocal && simple && simple[0] && !simple.every(Boolean)) {
        // A leading independently verified choice can enter the composer before
        // the remaining cards finish review. Preserve order and use the same checks below.
        const firstGap=simple.findIndex(d=>!d);
        const provisional=simple.map((d,i)=>i<firstGap?{...d}:{id:i+1,verdict:'待审'});
        const ready=finalize({decisions:provisional}).keep;
        if (ready.length) {guard();shown=firstGap;onLocal(ready,pov);}
    }
    for (let i=0;i<traces.length;i++) traces[i].review=simple?.[i] && (i<shown || simple.every(Boolean))?'local':'model';
    const review=readReviewLabels(simple && simple.every(Boolean)?{decisions:simple}:
        await ask(reviewPrompt,reviewData,Math.min(2800,240+parsed.length*(receipt?340:285))));
    if(!Array.isArray(review?.decisions)) throw new SyntaxError('审卡缺少判断列表');
    attempt.requestFormatErrors+=review?.requestFormatErrors||0;
    guard();
    if (shown) review.decisions=review.decisions.map(d=>d.id<=shown?simple[d.id-1]:d);
    if (receipt) {
        if (id==='character') for (const decision of review.decisions) {
            const card=parsed[decision.id-1];
            if (card && unansweredCall(card.body)) {decision.verdict='分类';decision.reason='新的第三人还没有实际出现或接通';}
        }
        const missing=review.decisions.filter(d=>missingGenreReceipt(d,receipt) &&
            plans.some(p=>p.id===planOf.get(parsed[d.id-1])));
        if (missing.length) {
            // The draft and the original independent verdict already exist.
            // Repair the reviewer schema once, preserving the comparison IDs.
            const ids=missing.map(d=>d.id).join('、');
            attempt.requestFormatErrors++;
            const correction=english?'\nComplete categoryEvidence only for ids '+ids+'. Recheck the same cards; reject a genre mismatch. JSON ':
                '\n补齐上一答第 '+ids+' 张审卡记录。只审原卡，保留项必须包含 categoryEvidence；证据不成立时退回分类。最终格式 ';
            const supplement=readReviewLabels(await ask(reviewPrompt+correction+JSON.stringify({decisions:[example]}),
                reviewData,Math.min(2800,240+parsed.length*340)));
            attempt.requestFormatErrors+=supplement?.requestFormatErrors||0;
            guard();
            for (const original of missing) {
                const replacement=supplement?.decisions?.find(d=>d.id===original.id);
                if (replacement && replacement.verdict!=='保留') {
                    original.verdict=replacement.verdict;original.reason=replacement.reason;
                } else if (replacement && !missingGenreReceipt(replacement,receipt)) {
                    original.categoryEvidence=replacement.categoryEvidence;
                } else {
                    original.verdict='核证不足';original.reason='独立审卡未返回完整的分类引据';receiptUnavailable=true;
                }
            }
        }
    }
    const result=finalize(review);
    const kept=new Set(result.keep);
    for (let i=0;i<parsed.length;i++) {
        const d=review.decisions.find(d=>d.id===i+1);
        const trace=traces[i];
        if(kept.has(parsed[i])) {
            trace.outcome='kept';
            const option=trace.review==='local' && simple?.[i]?.offered;
            if(option) checkedOptionOf.set(parsed[i],{scene:choiceScene,body:parsed[i].body,used:[...usedOptions,option]});
        }
        else if(d?.verdict==='重复') trace.outcome='duplicate';
        else if(d?.verdict==='保留' && parsed.slice(0,i).some(c=>cardKey(c.body)===cardKey(parsed[i].body))) trace.outcome='duplicate';
        else if(d?.verdict==='保留' && typeof d.quote==='string' && d.quote.trim() && parsed[i].body.includes(d.quote)) trace.outcome='overflow';
        else trace.outcome=['分类','冲突','越权','泄底'].includes(d?.verdict)?'content-error':'format-error';
        if(d?.reason) trace.reason=String(d.reason).slice(0,100);
    }
    return result;

    function finalize(review) {
        // Require checkable attribution for a retained use of an exclusive phrase.
        for (const d of review?.decisions||[]) {
            const card=parsed[d?.id-1];
            if (!card || d.verdict!=='保留') continue;
            if(usedOptions.size && options.length) {
                const speech=speechWithOptionalGesture(card.body);
                const option=speech && optionName(speech);
                if(option && options.includes(option) && usedOptions.has(option)) {
                    d.verdict='重复';d.reason='同一提议的该选项已在前批提供';continue;
                }
            }
            if (genreCriteria[id]) {
                const planned=planOf.get(card);
                const categoryError=(!planned || !(usedPlans.has(planned)||plans.some(p=>p.id===planned)))?'候选没有选用本批已分配的分类方向':
                    genreFailure(id,d,card.body,material);
                if (categoryError) {d.verdict='分类';d.reason=categoryError;continue;}
            }
            const wrongAddress=addressMismatch(card.body,data.playerWriting?.address,material,bounds,
                id==='character'?d.categoryEvidence?.contact:null);
            if (wrongAddress) {d.verdict='分类';d.reason=wrongAddress;continue;}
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
            const published=[card.title,card.body].filter(Boolean).join('\n');
            if (missingEarlierOffer(published,material)) {
                d.verdict='冲突';d.reason=english?'The question presupposes an earlier intention or offer from the listener without matching words. Ask a new open-ended question or state your own choice.':
                    '问题预设对方先前想做或提议过某事，缺少对应原话。可开放地问此刻的想法，或写玩家自己的选择。';continue;
            }
            if (unsupportedPast(card.body,material,d)) {
                d.verdict='冲突';d.reason='草稿中的旧经历细节缺少对应原楼或玩家档案依据';continue;
            }
            if (titleOverstatesAction(card.title,card.body)) {
                d.verdict='冲突';d.reason=english?'The title asserts completion while the body only asks, plans or tries. Describe the actual choice in the title.':
                    '标题把正文里的询问、打算或试探写成了完成。请按正文实际行动改写标题。';continue;
            }
            const surfaces=surfacePhrases(d,material,card.body);
            const precondition=householdConflict(published,material,pov)||checkExitClaims(card,material,d)||nearbyConflict(published,material)||
                unsupportedLocalLayout(card.title,material,[])||unsupportedLocalLayout(card.body,material,surfaces)||scenePrecondition(card.body,material,bounds,surfaces);
            if (precondition) {d.verdict='冲突';d.reason=precondition;continue;}
            const wrongPosition=positionConflict(card.title,material.sceneLocation,material.player)||positionConflict(card.body,material.sceneLocation,material.player);
            if (wrongPosition) {d.verdict='冲突';d.reason=wrongPosition;continue;}
            const invalidRoute=routeConflict(card.body,material.geography,material,nearbyTerms(material.sceneLocation));
            if (invalidRoute) {d.verdict='冲突';d.reason=invalidRoute;continue;}
            if (unsupportedFixture(card.body,material,d,surfaces)) {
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
            const duplicate=intents.find(other=>sameOutcome(intent,other,singleWindows));
            if (keptIds.has(d.sameAs) || duplicate) {
                d.verdict='重复';d.reason=duplicate?.question?.clock && duplicate.question.clock===intent.question?.clock?
                    '要对方回答的时刻（'+intent.question.clock+'）与已留卡重合，可直接表态或改变履行办法':
                    '实际行动和下一步影响与已保留卡重合，改用另一种行动或改变要解决的事';
                result.counts.重复++;return false;
            }
            keptIds.add('C'+idx);intents.push(intent);intentOf.set(card,intent);return true;
        }).slice(0,targetCount||4);
        const rejected=review.decisions.filter(d=>d.verdict!=='保留').map(d=>({
            body:parsed[d.id-1].body.slice(0,80),verdict:d.verdict,reason:String(d.reason||d.verdict).slice(0,100),
        }));
        return {...result,...(receiptUnavailable?{reason:'独立审卡未返回完整分类引据，已保留通过的候选。'}:{}),localReview:!!(simple && simple.every(Boolean)),rejected,attemptedPlans:parsed.map(card=>planOf.get(card)).filter(Boolean),returned:raw.cards.length,parsed:parsed.length,pov};
    }
}

function diagnostics(attempts) {
    const result={raw:0,parsed:0,kept:0,duplicates:0,contentErrors:0,formatErrors:0,
        requestFormatErrors:0,overflow:0,local:0,independent:0,pending:0,cards:[]};
    const counts={kept:'kept',duplicate:'duplicates','format-error':'formatErrors',
        'content-error':'contentErrors',overflow:'overflow',pending:'pending'};
    for(const [i,attempt] of attempts.entries()) {
        result.requestFormatErrors+=attempt.requestFormatErrors;
        result.parsed+=attempt.parsed;
        for(const card of attempt.cards) {
            result.raw++;result[counts[card.outcome]]++;
            if(card.review==='local') result.local++;
            if(card.review==='model') result.independent++;
            result.cards.push({attempt:i+1,...card});
        }
    }
    return result;
}

export async function candidates(ask,context,settings,guard,onProgress,onDiagnostics) {
    const fixed=Number(settings.writing?.count)||0, target=fixed||1;
    const keep=[...(settings.accepted||[])];
    let last={}, attempts=0,limit=2;
    const attemptedPlans=settings.attemptedPlans||new Set();
    const receipts=[];
    // Give a partially successful fixed batch one extra chance to fill its gap.
    while (attempts<limit && keep.length<target) {
        if (attempts) guard();
        const deficit=target-keep.length;
        const refill=attempts>0 || settings.refill;
        const reasons=Object.entries(last.counts||{}).filter(([,n])=>n).map(([reason,n])=>reason+' '+n);
        const rejected=[...new Set((last.rejected||[]).map(c=>c.reason||c.verdict))];
        const repair=refill?{missing:deficit,reasons,rejected}:undefined;
        const attempt={cards:[],parsed:0,requestFormatErrors:0};receipts.push(attempt);
        try {
            last=await oneBatch(ask,context,{...settings,attemptedPlans,remaining:fixed?deficit:refill?1:0,
                previous:[...(settings.previous||[]),...keep]},guard,repair,
                onProgress?(ready,pov)=>onProgress([...keep,...ready],pov):undefined,attempt);
        } catch(error) {
            if(error instanceof SyntaxError) {
                attempt.requestFormatErrors+=error.requestFormatErrors||1;
                for(const card of attempt.cards) if(card.outcome==='pending') card.outcome='format-error';
            }
            throw error;
        } finally {onDiagnostics?.(diagnostics(receipts));}
        guard();
        for (const id of last.attemptedPlans||[]) attemptedPlans.add(id);
        keep.push(...last.keep);
        if (fixed && last.keep.length) limit=3;
        attempts++;
        if (last.keep.length) onProgress?.(keep.slice(),last.pov);
        if (last.reason) break;
    }
    return {...last,keep,retried:attempts>1 || !!settings.refill,complete:keep.length>=target,target,diagnostics:diagnostics(receipts)};
}
