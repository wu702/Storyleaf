import {delegatedSpeaker,groundDelegatedAudience,witnessDisclosure,literalSpeech} from './attribution.js';
import {kinds,hash} from './state.js';
import {completeUtterance} from './situation.js';
import {dimensions,judgmentSlot,personalJudgment,profileKinds,relationshipKinds} from './journal.js';

const modes = ['state','event','end','correction'];
const knowledgeKinds=['世界事实','直接见闻','当面转告','说者声称','猜测'];
const journalKind=n=>personalJudgment(n) || n.kind==='抉择';
const offersChoice=/(?:还是|也可|也能|或是|或者|二选一|任选|由[^，。！？]{0,8}(?:选|决定|作主|定夺)|(?:你|玩家)[^，。！？]{0,6}(?:自己选|决定|拿主意|来选|来定)|把[^，。！？]{0,14}(?:选择|决定)[^，。！？]{0,5}留给|\b(?:or|choose|your choice|up to you|you decide)\b)/iu;

const sceneKinds=new Set(['时间','物品','在场','约定','职责','能力','行动']);
const quotations=/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/gu;
const witnessedHandoff=/(?:^|[。！？\n])\s*(我(?:在[^，。！？；\n]{1,14}[，,]\s*)?(?:亲眼)?(?:看见|看到|见到)([\p{L}〔〕]{1,12}?)(?:亲手)?从([\p{L}〔〕]{1,12}?)(?:手中|手里)(?:接回|接过|接下)了?([\p{L}\p{N}]{1,16}))(?=[，。！；,;\n]|$)/gu;
function bounded(value, max) {
    if (typeof value !== 'string' || value.length > max) throw Error('记录字段超长或缺失');
    return value.trim();
}
// Match typographic variants while retaining the actual source substring.
function sourceQuote(text, quote, offset) {
    if (!quote) return '';
    if (offset!==undefined) {
        return Number.isSafeInteger(offset) && offset>=0 && text.startsWith(quote,offset) ? quote : '';
    }
    const match=text.indexOf(quote);
    if (match>=0) return text.indexOf(quote,match+1)<0?quote:'';
    const punctuation={'“':'"','”':'"','‘':"'",'’':"'",'，':',','：':':','！':'!','？':'?','。':'.'};
    const norm=c=>punctuation[c] || c;
    const needle=Array.from(quote).filter(c=>!(/\s/u.test(c))).map(norm).join('');
    if (!needle) return '';
    let normalized='';
    const positions=[];
    for (let i=0;i<text.length;i++) {
        if (/\s/u.test(text[i])) continue;
        positions.push(i); normalized+=norm(text[i]);
    }
    const at=normalized.indexOf(needle);
    if (at<0 || normalized.indexOf(needle,at+1)>=0) return '';
    return text.slice(positions[at],positions[at+needle.length-1]+1);
}
function grounded(raw, sources, previous = [], collect = false) {
    if (!Array.isArray(raw?.notes) || raw.notes.length > 12) throw Error('记事格式不完整');
    const prior = new Set(previous.map(n => n.id));
    const seen = new Set();
    const notes=[], errors=[];
    for (const r of raw.notes) {
      try {
        const source = sources.find(s => s.id === r?.source);
        if (!source || !kinds.has(r.kind) || !modes.includes(r.mode)) throw Error('记录缺少来源或类型');
        const requested = bounded(r.quote,300), quote=sourceQuote(source.text,requested,r.quoteStart), value = bounded(r.value,240), subject = bounded(r.subject,80);
        if (!quote || !subject || !value) throw Error('记事引文与来源楼不符');
        if (source.user && /^(?:请)?(?:接写|续写|只写|只需写)(?:出)?[^“”「」。！？\n]{0,30}(?:回答|答复|台词|回应|对白|下一句(?:话)?|一个动作)[。.!！]?$/u.test(quote) &&
            /(?:^|[。！？\n]|[。！？][”」])\s*$/u.test(source.text.slice(0,r.quoteStart??source.text.indexOf(quote)))) throw Error('写作指令不能作为现场证据');
        if (!Array.isArray(r.known) || !r.known.length || !r.known.every(k => typeof k === 'string' && k.trim() && k.length <= 80)) throw Error('缺少知情范围');
        if (collect && r.known.includes('*')) throw Error('需要具体知情者');
        const revises = bounded(r.revises ?? '',160);
        if ((revises && (!prior.has(revises) || seen.has(revises))) || (['end','correction'].includes(r.mode) && !revises)) throw Error('被修订记录无效');
        
        const speaker = bounded(r.speaker ?? '',80);
        if (r.kind === '发言' && !speaker) throw Error('发言缺少说话人');
        if (collect && r.kind!=='发言' && subject===source.name && delegatedSpeaker(sources,source) &&
            /(?:^|[，。！？\s])(?:我|我们|这边)/u.test(quote) && !quote.includes(source.name)) throw Error('代写者的自述归错人物');
        // An omitted list on an independently verified observation does not make
        // every retrieved memory a premise. Keep the conservative fallback for
        // inferred and inherited material, and retain explicit dependencies.
        const expressedIntent=r.kind==='意图' && r.mode==='state' && r.known.length===1 && r.known[0]===subject &&
            quote.startsWith(subject) && /(?:心里|心中)(?:有了打算|打算|决定)|(?:打算|决定)等/u.test(quote);
        const standalone=collect && r.basis!=='累积' &&
            (r.knowledge==='直接见闻' || r.basis==='明示') &&
            (r.mode==='event' || r.basis==='明示' || expressedIntent || (r.kind==='判断' && revises));
        const dependsOn=r.dependsOn ?? (standalone?(revises?[revises]:[]):previous.map(n=>n.id));
        if (!Array.isArray(dependsOn) || dependsOn.length>48 || !dependsOn.every(id=>prior.has(id))) throw Error('依赖缺少证据');
        const parent=revises && previous.find(n=>n.id===revises && n.kind===r.kind && n.subject===subject);
        const slot=bounded(r.slot??'',120) || (r.kind==='判断' && parent?parent.slot:'') ||
            (r.kind==='原则' && !r.matter?(parent?.slot||'原则/'+hash(value)):'');
        const target=bounded(r.target??'',100), condition=bounded(r.condition??'',200);
        const matter=bounded(r.matter??'',100), dimension=bounded(r.dimension??'',12), permission=bounded(r.permission??'',160);
        const interior=r.kind==='情绪' || r.kind==='心事';
        if (r.kind==='判断') {
            const validBasis=r.mode==='state'?r.knowledge==='猜测':
                ['end','correction'].includes(r.mode) && ['猜测','直接见闻','当面转告'].includes(r.knowledge);
            if (!validBasis || !slot || !r.known.includes(subject)) throw Error('判断需要本人的推断或改口依据');
        }
        if (r.kind==='判断' && revises && !previous.some(n=>n.id===revises && n.kind===r.kind && n.subject===subject && n.slot===slot)) throw Error('判断的修订必须来自同一人物和事项');
        if (r.kind==='经历' && (r.knowledge!=='直接见闻' || r.mode!=='event' || !r.known.includes(subject))) throw Error('经历需要本人亲历的事件');
        if (interior) {
            if (!r.known.includes(subject) || r.knowledge==='猜测') throw Error('内心缺少本人的直接依据');
            if (r.kind==='情绪' && r.mode!=='event') throw Error('情绪按发生的时刻记录');
            if (r.kind==='心事' && (!slot || !['state','end','correction'].includes(r.mode))) throw Error('心事需要明确事项');
            if (revises && !previous.some(n=>n.id===revises && n.kind===r.kind && n.subject===subject && n.slot===slot)) throw Error('心事的修订对象不一致');
        }
        const relation=relationshipKinds.has(r.kind), personal=personalJudgment(r);
        const structured=!!(matter || dimension || permission);
        if (structured && (!matter || (!personal && r.kind!=='抉择') ||
            (relation ? !dimensions.has(dimension) : !!(dimension || permission)))) throw Error('事项、关系维度或许可范围无效');
        if (['喜好','厌恶','禁忌','抉择'].includes(r.kind) && !structured) throw Error('缺少具体事项');
        if (collect && r.kind==='抉择' && r.mode==='state' && !offersChoice.test(quote)) throw Error('原文没有可选的决定');
        if (collect && relation && (!target || target===subject)) throw Error('关系缺少方向');
        if (collect && structured && personal && r.mode!=='event' && !r.known.includes(subject)) throw Error('持续判断缺少本人知情');
        const durable=personal && r.mode!=='event' && (collect || !relation || structured);
        const basis=durable?r.basis:personal && r.mode==='event'?'行为':undefined;
        if (durable) {
            if ((!slot && !matter) || !['明示','累积'].includes(basis)) throw Error('长期变化缺少具体事项或依据');
            const otherFloor=previous.some(n=>dependsOn.includes(n.id) && n.source!==source.id &&
                (!structured || (n.subject===subject && (!relation || n.target===target) &&
                    (n.matter===matter || (n.kind==='行动' && n.quote?.includes(matter))))));
            if (basis==='累积' && !otherFloor) throw Error('累积变化缺少其他楼的依据');
        }
        const revised=revises && previous.find(n=>n.id===revises);
        if (revised && (personal || personalJudgment(revised) || r.kind==='抉择' || revised.kind==='抉择') &&
            (revised.kind!==r.kind || revised.subject!==subject || (revised.target||'')!==target ||
                ((matter || revised.matter) && judgmentSlot(revised)!==judgmentSlot({...r,subject,target,dimension,matter,condition})))) {
            throw Error('替换改变了人物、事项或条件');
        }
        const knowledge=r.kind==='发言' && (collect || r.knowledge) ? (r.knowledge==='当面转告' && target?'当面转告':'说者声称')
            : (knowledgeKinds.includes(r.knowledge)?r.knowledge:undefined);
        if (collect && knowledge==='猜测' && r.mode!=='event' && r.kind!=='判断') throw Error('猜测不能改变持续状态');
        const retention=['持续','淡化','普通'].includes(r.retention)?r.retention:undefined;
        const initial={kind:r.kind,mode:r.mode,subject,target,speaker,condition,known:interior || r.kind==='判断'?[subject]:[...new Set(r.known)],value,quote,
            ...(interior && typeof r.expression==='string' && r.expression.trim() && r.expression.length<=60 && quote.includes(r.expression)?{expression:r.expression}:{}),
            ...(basis?{basis}:{}),...(knowledge?{knowledge}:{}),...(retention?{retention}:{}),
            ...(matter?{matter}:{}),...(dimension?{dimension}:{}),...(permission?{permission}:{}),
            ...(r.kind==='发言' && ['措辞有用途','刻意记诵'].includes(r.wordingBasis)?{wordingBasis:r.wordingBasis}:{}),
            ...(r.kind==='发言' && typeof r.speakerNamed==='boolean'?{speakerNamed:r.speakerNamed}:{}),
            quoteStart:r.quoteStart??source.text.indexOf(quote),source:source.id,sourceRevision:source.rev,revises,slot,dependsOn:[...new Set(dependsOn)]};
        const note=witnessDisclosure(groundDelegatedAudience(initial,source,sources),source,sources);
        const id=source.id+'/'+hash(JSON.stringify([note.kind,note.mode,note.subject,note.target,note.value,note.speaker,note.condition,
            [...note.known].sort(),[...note.dependsOn].sort(),slot,...(structured?[matter,dimension,permission,note.quoteStart]:[])]));
        if (notes.some(n=>n.id===id)) continue;
        notes.push({id,...note});
        if (revises) seen.add(revises);
      } catch(e) {
        if (!collect) throw e;
        errors.push(e.message);
      }
    }
    return {notes,rejected:errors.length};
}

export function validateNotes(raw,sources,previous=[]) {
    return grounded(raw,sources,previous).notes;
}

// The first completed exchange also grounds the greeting at no extra model cost.
export function exchangeSources(rows, position) {
    let start=position;
    while (start>0 && rows[start-1].user) start--;
    if (start===1 && !rows[0].user) start=0;
    return rows.slice(start,position+1);
}

function witnessedTransfers(sources,previous) {
    const names=new Set([...sources.map(r=>r.name),...previous.flatMap(n=>n.known)]);
    return sources.filter(r=>r.user).flatMap(r=>{
        const outside=r.text.replace(quotations,quote=>'\u0000'.repeat(quote.length));
        return [...outside.matchAll(witnessedHandoff)].flatMap(match=>{
            const [,quote,holder,giver,item]=match;
            if (!names.has(holder) || !names.has(giver) || holder===giver) return [];
            return [{kind:'物品',mode:'state',subject:item,slot:item+'持有人',value:'由'+holder+'持有',
                known:[...new Set([r.name,holder,giver])],source:r.id,quote,quoteStart:match.index+match[0].indexOf(quote),
                knowledge:'直接见闻',retention:'持续',dependsOn:[]}];
        });
    }).slice(0,3);
}

export async function extract(ask, recent, sources, previous, guard) {
    const pool=previous.slice(-48);
    const sourceKeys=new Map(sources.map((row,i)=>[row.id,'S'+(i+1)]));
    const priorKeys=new Map(pool.map((note,i)=>[note.id,'P'+(i+1)]));
    const sourceIds=new Map([...sourceKeys].map(([id,key])=>[key,id]));
    const priorIds=new Map([...priorKeys].map(([id,key])=>[key,id]));
    const prior=pool.map(n=>({id:priorKeys.get(n.id),kind:n.kind,mode:n.mode,subject:n.subject,target:n.target,
        condition:n.condition,value:n.value,known:n.known,slot:n.slot,knowledge:n.knowledge,
        matter:n.matter,dimension:n.dimension,permission:n.permission,basis:n.basis}));
    const anchors=witnessedTransfers(sources,pool);
    const inputs=sources.map((source)=>{
        const {id,name,text,user,narration}=source;
        const floor={id:sourceKeys.get(id),name,text,role:user?'玩家':'角色',narration};
        if (user && anchors.some(a=>a.source===id) && /第[一二三四五六七八九十\d]+声钟(?:还|尚)?(?:未|没)响/u.test(text.replace(quotations,''))) {
            floor.timing='优先记本楼真实发生的交接时间。第一条单列 kind=时间、mode=state、subject=现场钟次、slot=现场钟次，source 填本楼编号。引文覆盖原文明确尚未响的完整钟次，并在 value 联系同楼发生的到场或交接。只用明确给出的时间边界。';
        }
        const writtenAs=delegatedSpeaker(sources,source);
        if (writtenAs) {
            floor.writtenAs=writtenAs;
            floor.attribution='name 是楼作者。本楼代写 '+writtenAs+'。如果这次回答说出了一件已获知的事及其来源，只记一条本轮发言，即使其内容曾在别楼提过。先填写 "source":"'+floor.id+'" 和本楼自己的连续 quote，再填 speaker、target；第一人称归实际开口者。报道旧话时原说者没有在本楼重新开口。听者看同场称呼、实际听见或前楼点名谁向谁发问。只有“你”、楼作者身份或被提到的人时，target=""，known 只填说者。输出前核对每条都写 source。';
        }
        return floor;
    });
    const literal=literalSpeech(sources);
    const exact=grounded({notes:literal},sources,pool,true).notes;
    const spoken=exact.map(n=>({source:sourceKeys.get(n.source),quote:n.quote,speaker:n.speaker,target:n.target,known:n.known}));
    const data={prior,sources:inputs,...(spoken.length?{spoken}:{})};
    const schema='只返回 {"notes":[...]} JSON。每条先填 source（S1、S2 等）、连续原文 quote、known（至少一个有据知情者），再填 kind、mode、subject、value、knowledge；kind 限 '+[...kinds].join('/')+'，mode 限 state/event/end/correction，knowledge 限 世界事实/直接见闻/当面转告/说者声称/猜测。发言用 speaker=真正开口者，target=实际听者，听者未明留空。长期变化必填 basis=明示或累积。其他按需填 speaker、target、condition、slot、matter、dimension、permission、retention、dependsOn、revises。引用已给的笔记只用 P 编号；同楼原文是 quote，无需放入 dependsOn。';
    const raw=await ask([
        '【叙笺·记事】逐楼记录能影响后续的进展。最近一问一答里的邀请、请求、拒绝、改口即使简短，也分别保留原话、实际说话人和有据的听者。有人提出要求只记这次发言，实际行动另据原文。每条必须有连续 quote 和 source。此轮若有明确偏好、定向信任变化、许可、边界或留给玩家的选择，分别列为对应类型的状态；人物出门、离场、返回按在场状态记具体人物及地点；地点明示的布局、固定设施和明确缺失的设施记地点状态，保留否定与适用房间，未提到的事留空。另保留有据的时间、交接、在场和未完约定。最多10条，可为空。',schema,
        spoken.length && 'spoken 已代记点名的当面发言。在 notes 优先另记发言中明确立下的人物状态、边界、实际许可和具体抉择。原文如说“我信你会替我看桥。你可以查桥簿”，分别记信任、托付两条；“柜门只许我开”另记边界。授权在 permission，事项在 matter，只有原话限定的时机或前提放 condition。',
        '定向关系实例 {"source":"S2","quote":"我信你会替我看桥。","known":["甲","乙"],"kind":"关系","mode":"state","subject":"甲","speaker":"甲","target":"乙","dimension":"信任","matter":"看桥","condition":"","value":"信任乙能看桥","basis":"明示","knowledge":"当面转告","retention":"持续","dependsOn":[]}。同一事项后来明确降低信任时保留 kind、dimension、matter、condition，加 revises。明确给对方任选的当面对白用 kind=抉择、subject=作决定的人、target=提供选择的人、mode=state、matter=要决定的具体事，quote 用足以确认选项的完整连续原文。',

        '听到转述本身就是新事件：记为一条发言/event。speaker、subject 是此刻开口的人，target 是此刻听的人，value 写谁告诉谁什么、说者把消息归给谁。听者只见证这次披露。以本轮问答和逐字引文即可核实时 dependsOn=[]，别引用最初私语或同场无关旧事。保留原私语的知情范围。角色拒答、询问或作者希望透露，都不等于已经透露。',
        '原文明示角色在两难中坚持或放弃的准则时，用 kind=原则，mode=state，matter 写具体取舍，basis=明示或有跨楼依据的累积。原则可以改变。影响此人决定的一次亲历，可记 kind=经历、mode=event、knowledge=直接见闻，subject 为亲历者。由人转述的经历只记转述。发生一次动作一般用行动 event。原文明示当事人发现自己猜错或收回猜测，单列判断 end，revises 指向该人该问题的 P 编号，slot 原样抄对应旧判断，revises 填单个 P 编号，knowledge 填促使改口的亲历或转告。原文明确写出本人尚未核实的怀疑或误判，用 kind=判断、mode=state、knowledge=猜测、known=[本人]、slot=判断的具体问题。后来当事人改口，复用 slot 更新或用 end 和 revises 结束旧判断。不要根据结果补写动机。三种均为可选。',
        '优先捕捉改变下一句答话的内在转折。kind=情绪、mode=event，subject=真正体验者，known=[本人]。喜悦、怒气、哀伤、释然、好奇、矛盾或暂时平静均可，用原文的具体感受。slot 用触动这段感受的具体事项，同一事由缓和或转变时复用它。condition 只写有据的缘由或场合，target 只在指向某个人时填。原文同时写了如何开口、沉默或收住时，expression 原样摘引。明示一直挂念、压着没说或决意做的事可另记 kind=心事、mode=state，解决用 end/revises。独白与公开表态分别记，只有外部动作或旁人猜测时，只记所见。无需每轮凑齐上述记录。',
        '人物内心的愿望、私下记忆和未说出口的想法只归当事人知情；别人可记自己真正看到的表情动作，有推断就另记为猜测。双方关系、楼作者身份或身在同一房间都不是共享内心的依据。同楼旁白可能写多人说话，发言按真实说者和听者拆分。转述只概括确实说了什么；地点答复不能概括为许可或请对方取物。speakerNamed 表示有专名；wordingBasis 只在措辞本身有用途或实际刻意记诵时分别填“措辞有用途”“刻意记诵”。每条必须同时有 subject、value 与原文连续 quote；重句用 UTF-16 quoteStart。',
        '本轮能独立核实的行动或观察也填 dependsOn=[]。需要旧前提的推断或累积变化，只关联不可缺的旧笔记。区分提问、打算、猜测和完成。按实际主客、事件顺序、持有人、左右、地点、日期条件填写；同名按原文可辨身份区分，勿猜，known 禁用通配符。',
        '着重记录已知的钟点或班次、物品现在由谁持有、谁到场或离开、未完约定、角色职责和明确的能力边界。交付动作和接手后的状态各有明确用途才都记。如果原文明确说明某件事尚未做，把该事项的未完成状态另记（如 kind=行动，mode=state，subject 为该事项，slot 为其进度），即使它与另一条未完约定有关。未发生的暗处经过留空；班次过去不推算具体时长。“说已送到”只记为声称。对外部世界的推测只作 event；本人明确抱有的判断可单列为私有状态。',
        'state 为持续状态，event 为经历、话语或一次推测；替换同一事项用 state 加 revises 并复用原 slot，全部兑现或明确终止才用 end；多次约定只完成其中一次，保留余下次数、时限和收交双方。撤正用 correction。重要状态优先于重复台词。某人明确按具体条件把核对、看管等事项托给某人，记一条 subject→target 的关系状态，保留事项、条件与依据。一次反应仅记 event；持续变化用 basis=明示或累积，累积关联不同楼的行为。勿推反向关系，勿推相邻物品、职责或未授权权限。',
        '人物档案优先记能指导后续的明示喜好、厌恶、禁忌、习惯、职责、能力、当前意图，兼记姿态、衣着、健康。喜好、厌恶、禁忌的 matter 填简短事项名（如“苦茶”）；分别列出“值夜”“白天”等 condition。明确说“我值夜爱喝苦茶”用 basis=明示、speaker=实际说话人、kind=喜好、mode=state；仅点一杯或喝了一次用 kind=行动、mode=event。观察与持续判断分开；同一杯的几次描写不算累积。动作可单独记证据。剧情中未选的具体选项可记 kind=抉择、subject=保留选择的玩家名、matter=选择的事项名、mode=state，保留限制和谁把决定留给玩家；决定作出后用相同事项和条件的 end。不要把续写要求或设想当作已发生的情节。',
        '对于关系与态度，尽量填写 dimension（信任、好感、亲密、戒备、边界、托付之一）、matter（短而稳定的具体事项名）、permission（实际许可及限制，缺省为空）和 condition。并存的信任、戒备与边界分别成条。贴近或暧昧的单次举止只作事件；亲密或好感的持续变化需要本人表达、明确叙述或不同事件的累积证据。“我自己忌讳什么”是该人物的禁忌，对别人说“你别打开我的抽屉”是定向关系，kind=关系、dimension=边界。清楚说愿意亲近时可另记亲密；允许某个动作的条目仍有自己的条件。反向只在原楼另有独立证据时记。对同一方向、维度、事项与条件的后续变化沿用这些字段，引用 revises。交班托付不会许可查阅私人抽屉。',
        '逐条取用策略：仍有效的约定、明确职责和边界、稳定而后续相关的事实是持续；有用的新经历是普通；随手的小反应等必要时记为淡化，并用自己的话写可追溯大意。须保留准确表达的发言标措辞依据。输出前检查每条有 source、quote 和 known。'
    ].filter(Boolean).join('\n'),data,3000);
    guard();
    if (!Array.isArray(raw?.notes) || raw.notes.length>12) throw Error('记事格式不完整');
    function utterance(n) {
        const row=sources.find(r=>r.id===n.source);
        const quote=row && typeof n.quote==='string' && sourceQuote(row.text,n.quote.trim(),n.quoteStart);
        if (!quote) return;
        const start=n.quoteStart??row.text.indexOf(quote);
        return exact.find(s=>s.source===row.id && start>=s.quoteStart && start+quote.length<=s.quoteStart+s.quote.length);
    }
    function expand(rawNote) {
        const reference=Array.isArray(rawNote?.revises) && rawNote.revises.length===1?rawNote.revises[0]:rawNote?.revises;
        const n={...rawNote,source:sourceIds.get(rawNote?.source)??rawNote?.source,
            revises:priorIds.get(reference)??reference};
        if (!n.source && typeof n.quote==='string') {
            const matches=sources.filter(r=>sourceQuote(r.text,n.quote.trim(),n.quoteStart));
            if (matches.length===1) n.source=matches[0].id;
        }
        if (Array.isArray(n.dependsOn)) n.dependsOn=n.dependsOn.filter(key=>sourceIds.get(key)!==n.source || !sourceIds.has(key))
            .map(key=>priorIds.get(key)??key);
        let speech=utterance(n);
        if (!speech && n.matter && n.quoteStart!==undefined) {
            // Some models return an offset inside spoken.quote. A unique
            // match in the owning floor recovers the required UTF-16 offset.
            const withoutOffset={...n,quoteStart:undefined};
            speech=utterance(withoutOffset);
            if (speech) n.quoteStart=undefined;
        }
        if (speech && journalKind(n) && n.matter) {
            const declaredToListener=speech.speaker===n.subject && n.target===speech.target;
            if (declaredToListener && ['许可','边界'].includes(n.dimension)) {
                if (n.kind==='禁忌') n.kind='关系';
                if (relationshipKinds.has(n.kind)) n.dimension='边界';
            }
            if (personalJudgment(n) && speech.speaker===n.subject && (!n.speaker || n.speaker===speech.speaker) && n.mode==='state') {
                n.speaker=speech.speaker;
                n.basis??='明示';
            }
            if (n.kind==='抉择' && speech.target===n.subject) n.target||=speech.speaker;
        }
        if (profileKinds.has(n.kind) && Array.isArray(n.known) && !n.known.length &&
            sources.some(r=>!r.user && r.id===n.source && r.name===n.subject)) n.known=[n.subject];
        return n;
    }
    const drafts=raw.notes.map(expand).filter(n=>!anchors.some(a=>n.source===a.source && n.kind===a.kind && n.mode==='state' &&
        (n.slot===a.slot || (n.subject===a.subject && /持有|保管|归属/u.test(n.slot||'')))) &&
        !literal.some(a=>{
            if (n.kind!=='发言' || n.source!==a.source || !n.quote || typeof n.quote!=='string') return false;
            const source=sources.find(s=>s.id===n.source);
            const at=n.quoteStart??source.text.indexOf(n.quote);
            if (at<0 || at+n.quote.length<=a.quoteStart || at>=a.quoteStart+a.quote.length) return false;
            return (n.speaker===a.speaker && n.target===a.target) || a.quote.includes(n.quote.trim());
        }));
    // A draft occasionally supplies the speaker only as subject. Ask the
    // independent verifier to identify them before admitting this quotation.
    const pendingSpeakers=new Set();
    for (const n of drafts) {
        if (n.kind!=='发言' || n.speaker || !n.subject || !n.target || n.subject===n.target ||
            !Array.isArray(n.known) || !n.known.includes(n.subject) || !n.known.includes(n.target)) continue;
        const source=sources.find(s=>s.id===n.source);
        if (!source || source.user || delegatedSpeaker(sources,source) || typeof n.quote!=='string') continue;
        const start=n.quoteStart??source.text.indexOf(n.quote);
        if (start<0 || !completeUtterance(source.text,start,n.quote)) continue;
        n.speaker=n.subject;
        pendingSpeakers.add(JSON.stringify([n.source,start,n.quote,n.speaker]));
    }
    const expanded=[...anchors,...drafts].slice(0,12);
    const verified=grounded({notes:expanded},sources,pool,true);
    const notes=verified.notes.filter(n=>n.known.every(who=>!['*','@ledger',...knowledgeKinds].includes(who)));
    const rejected=verified.rejected+verified.notes.length-notes.length;
    const checkJournal=spoken.some(s=>/喜欢|爱喝|最爱|习惯|每次|讨厌|嫌|禁忌|信你|不.{0,5}信|信任|托付|只许|不许|不要|不得|可以|愿意|靠近|坐近|你选|你定|由你/u.test(s.quote));
    if (!notes.length && !checkJournal) return {notes:exact,rejected};
    const reviewNotes=notes.map(({id,sourceRevision,source,revises,dependsOn,...fields},i)=>({
        checkId:"N"+(i+1),
        ...fields,source:sourceKeys.get(source),revises:priorKeys.get(revises)||'',dependsOn:dependsOn.map(key=>priorKeys.get(key)),
    }));
    const confirm=notes.flatMap((n,i)=>pendingSpeakers.has(JSON.stringify([n.source,n.quoteStart,n.quote,n.speaker])) ? [reviewNotes[i].checkId] : []);
    const trendDependencies=new Set(reviewNotes.filter(n=>n.basis==='累积').flatMap(n=>n.dependsOn));
    const comparison=pool.filter(n=>trendDependencies.has(priorKeys.get(n.id))).map(n=>({
        id:priorKeys.get(n.id),quote:n.quote,
    }));
    const priorUsed=new Set(reviewNotes.flatMap(n=>[n.revises,...n.dependsOn]).filter(Boolean));
    const priorJournal=checkJournal?prior.filter(journalKind).slice(-6):[];
    const reviewData={sources:data.sources,prior:[...new Set([...prior.filter(n=>priorUsed.has(n.id)),...priorJournal])],notes:reviewNotes,
        ...(checkJournal?{spoken}:{})};
    const review=await ask([
        '【叙笺·核证】逐条对照原文，返回 JSON {"keep":[通过的 checkId],"add":[]}。若玩家楼的叙述明确发生了到离、时间跨班、物品易手、职责或未完约定却漏记，可在 add 补至多三条同格式现场记录。该类补记的 quote 必须是玩家楼对白外连续原文，known 只列原文有据的亲历者，dependsOn=[]。',
        checkJournal && '另查 spoken 中的明确人物状态和选择是否漏记。在 add 补至多四条，依次核对信任或不再信任、具体托付、许可或禁令、当面给出的选择、明示偏好。分别立条，不能只保留“发言”。source、known 沿用对应 spoken，quote 取同一段内的连续原文，明示用 mode=state、basis=明示、dependsOn=[]。关系 subject/speaker=开口者，target=听者，填 dimension、稳定的 matter、许可限制 permission 和原文明示的 condition；选择 subject=有决定权的听者、target=开口者、kind=抉择、mode=state、matter=要决定的事。已经有通过条目的事项勿重加。勿把请求、推测、虚构举例或临时动作升级成关系或偏好。',
        '情绪和心事逐条核对体验者、触发缘由和表达。旁人看到动作不等于知道心情；没有内心依据就只保留可见动作。不得根据语气猜出过去的创伤或愿望。',
        '披露按两次说话分别核对。本楼若确实说给新听者听，可独立证明新听者听到此人这样说；检查当下说者、听者、转述内容与原话归属，允许随问答明确的省略。此类事件 dependsOn=[]；无需新听者见证最初私语。只问、想说、拒答都不能证明听到秘密；额外推断仍须证据。',
        '引文省略物品名称时，核对上文持有人和交付对象；缺少依据的宾语不可补写。分次约定还剩一次时仍有效。核对整段引文可见，姓名、主客、条件、时间、左右、位置和持有人无误；所说与事实、计划与完成要分清。核对依赖、同一事项的替换、状态范围和措辞用途。长期变化须有明示或不同事件的累积证据。相同事件不因换种说法而形成长期趋势。',
        '楼作者不自动成为听者；代写问答没有明确听者时可保留发言及说者。对时间跳转、物品接手、到离现场、未完约定检查是否确有动作或条件。职责与能力须有明确边界；只能沿用有证据的单向、特定事项关系。不要把传闻、猜测、许可请求或一次反应核成已经发生的事或持续改变。',
        '专门核对人物档案、关系和抉择。用原楼确认说者、体验者、知情者、事项、变化维度及条件。亲密仅描述原文的亲近，不能推出许可、对等或今后意愿；不能把过往履行推广至其他事项。单次选择饮料或履职不能推出长期习惯。只有往后确有可选的具体决定，才保留抉择。玩家只可在正文已执行或明确决定时才算选定。',
        confirm.length && 'confirmSpeaker 中的编号缺少独立说者字段。重新从原文判断是谁对谁说；若两者均有据，把编号、说者、听者写入 speakers 数组，每项为 {"id":"N1","speaker":"乙","target":"甲"}，并在 keep 中保留。任一不明就略过该条。',
    ].filter(Boolean).join('\n'),{...reviewData,...(confirm.length?{confirmSpeaker:confirm}:{}),...(comparison.length?{comparison}:{})},checkJournal?1800:950);
    guard();
    if (!Array.isArray(review?.keep) || new Set(review.keep).size !== review.keep.length ||
        !review.keep.every(key=>reviewNotes.some(n=>n.checkId===key))) throw Error('核证结果格式不完整');
    const kept=notes.filter((n,i) => {
        const id=reviewNotes[i].checkId;
        return review.keep.includes(id) && (!confirm.includes(id) || (Array.isArray(review.speakers) &&
            review.speakers.some(s=>s?.id===id && s.speaker===n.speaker && s.target===n.target)));
    });
    const additions=Array.isArray(review?.add)?review.add.slice(0,checkJournal?7:3).map(expand):[];
    const recovery=additions.filter(n=>sceneKinds.has(n.kind) && ['世界事实','直接见闻'].includes(n.knowledge) &&
        (n.mode==='event' || (n.mode==='state' && n.slot)) && !n.revises && !n.dependsOn?.length && typeof n.quote==='string' &&
        sources.some(s=>s.id===n.source && s.user && s.text.replace(quotations,'\u0000').includes(n.quote) &&
            Array.isArray(n.known) && n.known.every(who=>who===s.name || n.quote.includes(who))) &&
        !kept.some(x=>x.source===n.source && x.kind===n.kind && x.mode===n.mode && (x.subject===n.subject || (n.slot && x.slot===n.slot)))).slice(0,3);
    const recoveredJournal=checkJournal?additions.filter(n=>{
        if (!journalKind(n) || n.mode!=='state' || !n.matter || n.dependsOn?.length) return false;
        const speech=utterance(n);
        if (!speech || !Array.isArray(n.known) || n.known.some(who=>!speech.known.includes(who))) return false;
        if (n.kind==='抉择' ? n.subject!==speech.target || n.target!==speech.speaker :
            n.subject!==speech.speaker || (relationshipKinds.has(n.kind) && n.target!==speech.target)) return false;
        return !kept.some(existing=>existing.source===n.source && judgmentSlot(existing)===judgmentSlot(n));
    }).slice(0,4):[];
    const restored=grounded({notes:[...recovery,...recoveredJournal].map(n=>({...n,dependsOn:[]}))},sources,pool,true);
    return {notes:[...exact,...kept,...restored.notes],rejected:rejected+notes.length-kept.length+additions.length-restored.notes.length};
}

