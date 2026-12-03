import {witnessedTransfers} from './transfer.js';
import {delegatedSpeaker,groundDelegatedAudience,witnessDisclosure,literalSpeech,playerDeclaration,thoughtSpans} from './attribution.js';
import {stage} from './exchange.js';
import {kinds,hash} from './state.js';
import {completeUtterance} from './situation.js';
import {dimensions,judgmentSlot,personalJudgment,profileKinds,relationshipKinds} from './journal.js';
import {isOpenObligation,linkObligation,openReturnItem,proposedChange} from './obligations.js';
import {spatialMetadata,spatialInstruction} from './geography.js';
import {observedPlaces} from './spatial-observations.js';
import {normalizeCast,castInstruction,literalCast} from './cast.js';
import {taskLanguage} from './task-language.js';
import {extractionInstruction,reviewInstruction,memoryTerms} from './memory-language.js';

const impacts=new Set(['后续选择','知情','边界','归属','未完事项','进度']);
const routine=/^(?:你好|您好|早安|晚安|早上好|晚上好|点(?:了点|点)?头|挥(?:了挥)?手|转过身|笑了笑)[。！.!]?$/u;
const speechWithConsequences=/口令|暗号|密码|禁止|不许|只许|请把|记得.{0,16}(?:还|交|带)|(?:明早|明晚|今晚|后天).{0,16}(?:还|交|见|等)|归还|我(?:答应|保证|决定)|我听说|告诉我|跟我说|托付|谁也别说|由你选|\b(?:passcode|password|pledge|promise|decided|forbid|entrust|tomorrow|tonight|told me|heard that|your choice)\b/iu;
function keepEvidence(n,selected=false) {
    if (n.cast?.length || (n.spatial && (n.spatial.type!=='place' || n.mode==='state' || n.impact))) return true;
    const plain=n.quote.replace(/^[“「"]|[”」"]$/gu,'').trim();
    if (n.revises || n.phase || n.wordingBasis) return true;
    if (n.kind==='发言') {
        if (routine.test(plain)) return !!n.impact;
        return selected || !!n.impact || n.retention==='持续' ||
            ['私下','贴耳','当面回答'].includes(n.condition) || speechWithConsequences.test(plain);
    }
    if (n.kind==='行动' && n.knowledge==='直接见闻' && /亲眼(?:看见|看到|目睹)|亲手(?:发现|验明|查清)|saw for (?:my|her|him)self/iu.test(plain)) return true;
    if (['地点','行动','发言'].includes(n.kind) && (routine.test(plain) || stage.test(plain))) return !!n.impact;
    return !(['行动','地点'].includes(n.kind) && !n.impact && n.mode==='event' && !n.dependsOn.length);
}
const modes = ['state','event','end','correction'];
const knowledgeKinds=['世界事实','直接见闻','当面转告','说者声称','猜测'];
const journalKind=n=>personalJudgment(n) || n.kind==='抉择';
const offersChoice=/(?:还是|也可|也能|或是|或者|二选一|任选|由[^，。！？]{0,8}(?:选|决定|作主|定夺)|(?:你|玩家)[^，。！？]{0,6}(?:自己选|决定|拿主意|来选|来定)|把[^，。！？]{0,14}(?:选择|决定)[^，。！？]{0,5}留给|\b(?:or|choose|your choice|up to you|you decide)\b)/iu;

const sceneKinds=new Set(['时间','物品','在场','约定','职责','能力','行动']);
const quotations=/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/gu;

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
    // A single extraction covers both halves of an exchange. Resolve successive
    // matter stages in story order even if the extractor starts with the reply.
    const issueOrder=r=>{
        const row=sources.find(s=>s.id===r?.source);
        return [sources.indexOf(row),r?.quoteStart??row?.text.indexOf(r?.quote)??-1];
    };
    const issues=raw.notes.filter(r=>r?.kind==='事项').sort((a,b)=>{
        const x=issueOrder(a),y=issueOrder(b);
        return x[0]-y[0] || x[1]-y[1];
    });
    for (const r of [...raw.notes.filter(n=>n?.kind!=='事项'),...issues]) {
      try {
        const source = sources.find(s => s.id === r?.source);
        if (!source || !kinds.has(r.kind) || !modes.includes(r.mode)) throw Error('记录缺少来源或类型');
        const requested = bounded(r.quote,300), quote=sourceQuote(source.text,requested,r.quoteStart), value = bounded(r.value,240);
        let subject=bounded(r.subject,80),target=bounded(r.target??'',100),condition=bounded(r.condition??'',200);
        if (!quote || !subject || !value) throw Error('记事引文与来源楼不符');
        if (source.user && /^(?:请)?(?:接写|续写|只写|只需写)(?:出)?[^“”「」。！？\n]{0,30}(?:回答|答复|台词|回应|对白|下一句(?:话)?|一个动作)[。.!！]?$/u.test(quote) &&
            /(?:^|[。！？\n]|[。！？][”」])\s*$/u.test(source.text.slice(0,r.quoteStart??source.text.indexOf(quote)))) throw Error('写作指令不能作为现场证据');
        if (!Array.isArray(r.known) || !r.known.length || !r.known.every(k => typeof k === 'string' && k.trim() && k.length <= 80)) throw Error('缺少知情范围');
        if (collect && r.known.includes('*')) throw Error('需要具体知情者');
        let topic=bounded(r.topic??'',100), phase;
        if (r.kind==='事项' && (!topic || !r.phase || r.mode!=='state')) throw Error('事项缺少稳定名称或当前阶段');
        const impact=impacts.has(r.impact)?r.impact:undefined;
        let revises = bounded(r.revises ?? '',160);
        if ((revises && (!prior.has(revises) || (r.kind!=='事项' && seen.has(revises)))) || (['end','correction'].includes(r.mode) && !revises)) throw Error('被修订记录无效');
        let issue;
        if (r.kind==='事项') {
            issue=linkObligation({subject,target,topic,condition,source:source.id,quote,quoteStart:r.quoteStart??source.text.indexOf(quote),
                phase:r.phase,remaining:r.remaining},[...notes].reverse().concat(previous),revises);
            ({subject,target,topic,phase}=issue);
            condition=issue.condition||condition;
            if (proposedChange(issue) || phase==='再次发起') revises='';
        }

        const speaker = bounded(r.speaker ?? '',80);
        if (r.kind === '发言' && !speaker) throw Error('发言缺少说话人');
        if (collect && r.kind!=='发言' && subject===source.name && delegatedSpeaker(sources,source) &&
            /(?:^|[，。！？\s])(?:我|我们|这边)/u.test(quote) && !quote.includes(source.name)) throw Error('代写者的自述归错人物');
        const expressedIntent=r.kind==='意图' && r.mode==='state' && r.known.length===1 && r.known[0]===subject &&
            quote.startsWith(subject) && /(?:心里|心中)(?:有了打算|打算|决定)|(?:打算|决定)等/u.test(quote);
        const at=r.quoteStart??source.text.indexOf(quote);
        const ownThought=['判断','心事','情绪','意图'].includes(r.kind) && thoughtSpans(source).some(part=>
            part.known.includes(subject) && ((part.start<=at && at+quote.replace(/[.。!?！？]+$/u,'').length<=part.start+part.quote.length) ||
            (at<=part.start && part.start+part.quote.length<=at+quote.length)));
        const standalone=r.basis!=='累积' &&
            (r.knowledge==='直接见闻' || r.basis==='明示') &&
            (r.mode==='event' || r.basis==='明示' || expressedIntent || (r.kind==='判断' && revises) ||
            (r.mode==='state' && r.slot && quote.includes(subject)));
        // Retrieved records are candidates, never an implied conjunction. The
        // utterance of a thought can be witnessed by its owner independently
        // of whether its proposition is true.
        if (r.dependsOn==null && previous.length && !revises && !issue && !standalone && !ownThought &&
            (r.basis==='累积' || r.knowledge==='猜测' || (collect && r.mode==='state'))) throw Error('依赖缺少证据');
        const dependsOn=r.dependsOn ?? (revises?[revises]:[]);
        if (!Array.isArray(dependsOn) || dependsOn.length>48 || !dependsOn.every(id=>prior.has(id))) throw Error('依赖缺少证据');
        const parent=revises && previous.find(n=>n.id===revises && n.kind===r.kind && n.subject===subject);
        const slot=r.kind==='事项'?topic:bounded(r.slot??'',120) || (r.kind==='判断' && parent?parent.slot:'') ||
            (r.kind==='原则' && !r.matter?(parent?.slot||'原则/'+hash(value)):'');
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
            if (r.knowledge==='猜测' || (speaker && speaker!==subject && ['说者声称','当面转告'].includes(r.knowledge))) throw Error('旁人的主张或猜测不能替本人定性');
            if (basis==='明示' && /只此一次|仅此一次|就这一次|just (?:this |the )?once|only this once/iu.test(quote) &&
                !/从今|往后|今后|以后|from now on|going forward/iu.test(quote)) throw Error('本次例外只记当楼行为');
            const otherFloor=previous.some(n=>dependsOn.includes(n.id) && n.source!==source.id &&
                (!structured || (n.subject===subject && (!relation || n.target===target) &&
                    (n.matter===matter || (n.kind==='行动' && n.quote?.includes(matter))))));
            if (basis==='累积' && !otherFloor) throw Error('累积变化缺少其他楼的依据');
        }
        const revised=revises && previous.find(n=>n.id===revises);
        // A change of position may use another dossier heading. Preserve the
        // explicit predecessor and its witnesses; parallel conditions coexist.
        const dispositions=['喜好','厌恶','习惯','禁忌','原则'];
        const changedPosition=revised && dispositions.includes(r.kind) && dispositions.includes(revised.kind) &&
            revised.subject===subject && (revised.target||'')===target && matter && matter===revised.matter &&
            (revised.condition||'')===condition && basis==='明示';
        if (revised && (personal || personalJudgment(revised) || r.kind==='抉择' || revised.kind==='抉择') &&
            !changedPosition &&
            (revised.kind!==r.kind || revised.subject!==subject || (revised.target||'')!==target ||
                ((matter || revised.matter) && judgmentSlot(revised)!==judgmentSlot({...r,subject,target,dimension,matter,condition})))) {
            throw Error('替换改变了人物、事项或条件');
        }
        let knowledge=r.kind==='发言' && (collect || r.knowledge) ? (r.knowledge==='当面转告' && target?'当面转告':'说者声称')
            : (knowledgeKinds.includes(r.knowledge)?r.knowledge:undefined);
        if (r.kind==='地点' || r.spatial) {
            const start=r.quoteStart??source.text.indexOf(quote);
            if ([...source.text.matchAll(quotations)].some(m=>m.index<=start && start+quote.length<=m.index+m[0].length) &&
                !['猜测','当面转告'].includes(knowledge)) knowledge='说者声称';
        }
        if (collect && knowledge==='猜测' && r.mode!=='event' && r.kind!=='判断') throw Error('猜测不能改变持续状态');
        const retention=['持续','淡化','普通'].includes(r.retention)?r.retention:undefined;
        const initial={...issue,...(topic?{topic}:{}),...(impact?{impact}:{}),kind:r.kind,mode:r.mode,subject,target,speaker,condition,known:interior || r.kind==='判断'?[subject]:[...new Set(r.known)],value,quote,
            ...(interior && typeof r.expression==='string' && r.expression.trim() && r.expression.length<=60 && quote.includes(r.expression)?{expression:r.expression}:{}),
            ...(basis?{basis}:{}),...(knowledge?{knowledge}:{}),...(retention?{retention}:{}),
            ...(matter?{matter}:{}),...(dimension?{dimension}:{}),...(permission?{permission}:{}),
            ...(r.kind==='发言' && ['措辞有用途','刻意记诵'].includes(r.wordingBasis)?{wordingBasis:r.wordingBasis}:{}),
            ...(r.kind==='发言' && typeof r.speakerNamed==='boolean'?{speakerNamed:r.speakerNamed}:{}),
            quoteStart:r.quoteStart??source.text.indexOf(quote),source:source.id,sourceRevision:source.rev,revises,slot,dependsOn:[...new Set(dependsOn)],
            ...(dependsOn.length?{dependencyRevisions:Object.fromEntries(previous.filter(n=>dependsOn.includes(n.id)).map(n=>[n.id,n.sourceRevision]))}:{})};
        const spatial=spatialMetadata(r.spatial,initial);
        if (spatial) initial.spatial=spatial;
        const people=normalizeCast(r.cast,initial);
        if (people.length) initial.cast=people;
        const note=witnessDisclosure(groundDelegatedAudience(initial,source,sources),source,sources);
        const id=source.id+'/'+hash(JSON.stringify([note.kind,note.mode,note.subject,note.target,note.value,note.speaker,note.condition,
            [...note.known].sort(),[...note.dependsOn].sort(),slot,...(phase?[phase,topic,note.quoteStart,source.rev]:[]),...(structured?[matter,dimension,permission,note.quoteStart]:[]),
            ...(spatial?[spatial,note.quoteStart]:[]),...(people.length?[people,note.quoteStart]:[])]));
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

// Resolve a narrowly worded deadline negotiation directly from the actual
// speakers, their one shared outstanding task, and matching times on both
// sides. A proposal can stand alone; only the originating party can accept.
function explicitDeadlines(sources,previous,spoken) {
    const result=[];
    for (const [i,row] of sources.entries()) {
        if (delegatedSpeaker(sources,row)) continue;
        const named=spoken.filter(s=>s.source===row.id);
        const standalone=row.user && /^(?:“[^“”]+”|「[^「」]+」|"[^"]+")$/u.test(row.text) ?
            [{speaker:row.name,quote:row.text,quoteStart:0}]:[];
        for (const speech of [...named,...standalone]) {
            const plain=speech.quote.replace(/^[“「"]|[”」"]$/gu,'');
            const ask=/^(?:能否|能|可以|可不可以)(?:把时间)?(?:改在|改到|改为|改成)(今晚|今夜|明早|明天|明晚|后天|周[一二三四五六日])(?:归还|还|交|送|去|来|办)?(?:吗|么)?[？?]$/u.exec(plain);
            if (!ask) continue;
            const open=previous.filter(n=>isOpenObligation(n) && !proposedChange(n) && n.target===speech.speaker &&
                n.subject!==n.target && (!speech.target || speech.target===n.subject) &&
                [n.subject,n.target].every(person=>n.known.includes(person)));
            if (open.length!==1) continue;
            const old=open[0], next=sources[i+1];
            const addressed=spoken.filter(s=>s.source===next?.id && s.speaker===old.subject && s.target===old.target);
            const reply=addressed.length===1 && addressed[0];
            const accept=reply && /^(?:可以|好|行|同意|没问题)[，,。]\s*(?:那就)?(?:改在|改到|改成|改为)(今晚|今夜|明早|明天|明晚|后天|周[一二三四五六日])[。.!！](?:([^，。！？；]{1,18})不变[。.!！]?)?$/u.exec(reply.quote);
            const agreed=accept && accept[1]===ask[1];
            const base={kind:'事项',mode:'state',subject:old.subject,target:old.target,topic:old.topic,
                revises:old.id,dependsOn:[],knowledge:'说者声称'};
            result.push({...base,phase:'改期请求',source:row.id,quote:speech.quote,quoteStart:speech.quoteStart,value:speech.quote,
                speaker:old.target,known:speech.known||(agreed?[old.target,old.subject]:[old.target]),condition:ask[1]});
            if (agreed) {
                const condition=accept[1]+(accept[2] && old.condition?.includes(accept[2])?'，'+accept[2]+'不变':'');
                result.push({...base,phase:'改期',source:next.id,quote:reply.quote,quoteStart:reply.quoteStart,value:reply.quote,
                    speaker:reply.speaker,known:reply.known,condition});
            }
        }
    }
    return result;
}

function withDeadlines(verified,exact) {
    const same=(a,b)=>a.source===b.source && ['事项','约定'].includes(b.kind) &&
        a.quoteStart<b.quoteStart+b.quote.length && b.quoteStart<a.quoteStart+a.quote.length;
    // Preserve richer vetted paraphrases when every stage and audience agrees.
    // Recover the whole linked pair when any stage was omitted or misread.
    if (exact.every(a=>verified.some(b=>same(a,b) && b.kind==='事项' && b.mode==='state' && b.phase===a.phase &&
        a.topic===b.topic && b.known.every(name=>a.known.includes(name)) && a.known.every(name=>b.known.includes(name))))) return verified;
    return [...verified.filter(n=>!exact.some(a=>same(a,n))),...exact];
}

// These literal constructions establish a narrow set of speech acts even if
// the extractor overlooks them. A handoff command never establishes custody.
function explicitReturnStages(sources,previous,spoken,transfers) {
    const result=[];
    const open=previous.filter(n=>openReturnItem(n));
    function add(row,quote,start,origin,phase,who,known,condition='') {
        result.push({kind:'事项',mode:'state',source:row.id,quote,quoteStart:start,subject:origin.subject,
            target:origin.target,topic:origin.topic,phase,condition,known,speaker:who,value:quote,
            knowledge:who?'说者声称':'直接见闻',dependsOn:[]});
    }
    const returnDemand=/^(?:(?:请|记得|务必|要)\s*)?(明早|明晚|今晚|明天|后天)(?:在([^，。！？；]{1,20}?))?(?:亲手)?(?:还我|还给我|归还给我)[。！.!]?$/u;
    for (const [i,row] of sources.entries()) {
        const direct=spoken.filter(n=>n.source===row.id && n.target && !n.target.includes('、'));
        for (const speech of direct) {
            const offer=/^(?:这(?:个|把|本|张|件))?([\p{L}\p{N}]{1,16}?)给你[，,]\s*(.+)$/u.exec(speech.quote);
            const request=returnDemand.exec(offer?offer[2]:speech.quote);
            if (!request) continue;
            let item=offer?.[1], origin;
            if (item) {
                const prior=sources[i-1];
                const asked=prior?.user && prior.name===speech.target &&
                    /^[“「"]?([\p{L}\p{N}]{1,18}?)(?:什么时候|何时)(?:要|该|应)?(?:还|归还)[？?][”」"]?$/u.exec(prior.text)?.[1];
                if (asked && asked.endsWith(item)) item=asked;
                origin={subject:speech.speaker,target:speech.target,topic:'归还'+item};
            } else {
                const matches=open.filter(n=>n.subject===speech.speaker && n.target===speech.target);
                if (matches.length===1) origin=matches[0];
            }
            if (origin) add(row,speech.quote,speech.quoteStart,origin,offer?'请求':'补充条件',speech.speaker,speech.known,
                request[1]+(request[2]?'在'+request[2]:''));
        }
        if (row.user && !delegatedSpeaker(sources,row)) {
            // First sentence of a standalone, explicitly promised action.
            const pledge=/^[“「"]((?:好[的啊]?[，,]\s*)?我(?:会|保证|答应)(?:按时|准时|如期)(?:还|归还)[。！.!])[^“”「」"]*[”」"]$/u.exec(row.text);
            const matches=open.filter(n=>n.target===row.name);
            if (pledge && matches.length===1) {
                const old=matches[0];
                const witnessed=spoken.some(n=>n.source===sources[i+1]?.id && n.speaker===old.subject &&
                    n.target===row.name && returnDemand.test(n.quote));
                add(row,pledge[1],row.text.indexOf(pledge[1]),old,'答应',row.name,witnessed?[row.name,old.subject]:[row.name]);
            }
        }
        for (const transfer of transfers.filter(n=>n.source===row.id)) {
            const matches=open.filter(n=>openReturnItem(n)===transfer.subject && transfer.known.includes(n.target) &&
                transfer.value==='由'+n.subject+'持有');
            if (matches.length!==1) continue;
            const origin=matches[0];
            add(row,transfer.quote,transfer.quoteStart,origin,'执行','',transfer.known);
            const confirmation=spoken.find(n=>n.source===sources[i+1]?.id && n.speaker===origin.subject && n.target===origin.target &&
                /^(?:收到了|收妥了)[，,](?:这次)?(?:归还|交接)(?:办完了|完成了|结束了)[。！.!]?$/u.test(n.quote));
            if (confirmation) add(sources[i+1],confirmation.quote,confirmation.quoteStart,origin,'完成',confirmation.speaker,confirmation.known);
        }
    }
    return result;
}

export async function extract(ask, recent, sources, previous, guard,submittedTo) {
    const greeting=/^[“「"]?(?:你好|您好|(?:早上|上午|中午|下午|晚上)好|早安|晚安|hello|good (?:morning|afternoon|evening))[。！.!]?[”」"]?$/iu;
    if(sources.length && sources.every(r=>greeting.test(r.text.trim()))) return {notes:[],rejected:0};
    const pool=previous.slice(-48);
    const english=taskLanguage(sources.map(row=>row.text))==='en';
    const sourceKeys=new Map(sources.map((row,i)=>[row.id,'S'+(i+1)]));
    const priorKeys=new Map(pool.map((note,i)=>[note.id,'P'+(i+1)]));
    const sourceIds=new Map([...sourceKeys].map(([id,key])=>[key,id]));
    const priorIds=new Map([...priorKeys].map(([id,key])=>[key,id]));
    const prior=pool.map(n=>({id:priorKeys.get(n.id),kind:n.kind,mode:n.mode,subject:n.subject,target:n.target,
        condition:n.condition,value:n.value,known:n.known,slot:n.slot,knowledge:n.knowledge,
        topic:n.topic,phase:n.phase,remaining:n.remaining,matter:n.matter,dimension:n.dimension,permission:n.permission,basis:n.basis,spatial:n.spatial}));
    const anchors=witnessedTransfers(sources,pool);
    const inputs=sources.map((source)=>{
        const {id,name,text,user,narration}=source;
        const floor={id:sourceKeys.get(id),name,text,role:english?(user?'player':'character'):(user?'玩家':'角色'),narration};
        if (user && anchors.some(a=>a.source===id) && /第[一二三四五六七八九十\d]+声钟(?:还|尚)?(?:未|没)响/u.test(text.replace(quotations,''))) {
            floor.timing=english?'Record the witnessed handoff and the complete exact clock boundary as a separate time/state with this source. Only use the stated time.':'优先记本楼真实发生的交接时间。第一条单列 kind=时间、mode=state、subject=现场钟次、slot=现场钟次，source 填本楼编号。引文覆盖原文明确尚未响的完整钟次，并在 value 联系同楼发生的到场或交接。只用明确给出的时间边界。';
        }
        const writtenAs=delegatedSpeaker(sources,source);
        if (writtenAs) {
            floor.writtenAs=writtenAs;
            floor.attribution=english?'The author is named in name; the actual writer speaks as '+writtenAs+'. Reported words are not a new utterance by their original speaker. Quote this message exactly. Only include listeners directly supported by the exchange.':'name 是楼作者。本楼代写 '+writtenAs+'。如果这次回答说出了一件已获知的事及其来源，只记一条本轮发言，即使其内容曾在别楼提过。先填写 "source":"'+floor.id+'" 和本楼自己的连续 quote，再填 speaker、target；第一人称归实际开口者。报道旧话时原说者没有在本楼重新开口。听者看同场称呼、实际听见或前楼点名谁向谁发问。只有“你”、楼作者身份或被提到的人时，target=""，known 只填说者。输出前核对每条都写 source。';
        }
        return floor;
    });
    const declared=sources.map(row=>playerDeclaration(row,submittedTo?.(row))).filter(Boolean);
    const literal=[...declared,...literalSpeech(sources)].slice(0,12);
    const exact=grounded({notes:literal},sources,pool,true).notes;
    const deadlines=grounded({notes:explicitDeadlines(sources,pool,exact).slice(0,12)},sources,pool,true).notes;
    const stages=grounded({notes:explicitReturnStages(sources,pool,exact,anchors).slice(0,12)},sources,pool,true).notes;
    const authors=[...new Set(sources.map(r=>r.name))];
    // Simple room presence is replayed directly from its source. Keep the
    // durable route/departure evidence used by older journal and travel tools.
    const moves=sources.flatMap((row,i)=>observedPlaces(row,authors,sources[i-1])).filter(n=>
        n.spatial.type==='route' || n.spatial.movement==='depart' || n.spatial.type==='position' &&
            /到达|抵达|走到|回到|来到|位于|站到了|\b(?:arriv\w*|reach\w*|return\w* to|is now at)\b/iu.test(n.quote));
    const durableExact=[...exact.filter(n=>keepEvidence(n)),...stages,...grounded({notes:literalCast(sources).slice(0,12)},sources,pool,true).notes,
        ...grounded({notes:moves.slice(-12)},sources,pool,true).notes];
    const spoken=exact.map(n=>({source:sourceKeys.get(n.source),quote:n.quote,speaker:n.speaker,target:n.target,known:n.known}));
    const data={prior:english?prior.map(n=>memoryTerms(n,true)):prior,sources:inputs,...(spoken.length?{spoken}:{})};
    const schema='只返回 {"notes":[...]} JSON。每条先填 source（S1、S2 等）、连续原文 quote、known（至少一个有据知情者），再填 kind、mode、subject、value、knowledge；kind 限 '+[...kinds].join('/')+'，mode 限 state/event/end/correction，knowledge 限 世界事实/直接见闻/当面转告/说者声称/猜测。发言用 speaker=真正开口者，target=实际听者，听者未明留空。长期变化必填 basis=明示或累积。其他按需填 speaker、target、condition、slot、matter、dimension、permission、retention、dependsOn、revises。引用已给的笔记只用 P 编号；同楼原文是 quote，无需放入 dependsOn。';
    const raw=await ask(english?extractionInstruction:[
        '【叙笺·记事】本轮现场另有短期原文。地点、行动、问候需有具体后效才能保留，impact 取 后续选择/知情/边界/归属/未完事项/进度；普通布景不给 impact。只提取会改变以后选择、知情、权限、关系或进度的事实；普通问答、点头、重复提及和布景可略过。没有长期变化返回空数组。重要原话、披露和关键决定可独立保留。最多10条，不凑数。',schema,
        castInstruction,spatialInstruction,
        spoken.length && 'spoken 已有确切说者，无需重抄。另取其中明确的偏好、信任、托付、边界、许可和留给玩家的选择。本人已作出的决定记意图或相关持续档案，保留具体事项及条件；抉择只用于仍留给对方的选项。',
        '尚待行动的事项用 kind=事项、mode=state。topic 写具体对象与行动；subject=最初发起人、target=相对人、speaker=实际说话者。阶段 phase 取 请求/答应/许可/拒绝/改期请求/改期/拒绝改期/执行/部分履行/完成/撤回/失效/再次发起。对同一行动的改述、改期、履行和确认沿用 prior 的双方及 topic，revises 指直接对应的 P 编号。新条件仅被提议时保留原有约束。部分履行用 remaining 摘原句剩余量。新一轮委托与并行事项分开；原文明说整个事项结清或取消才关闭。交接物品、归还物品是两个动作。不要同时再造同义的约定或行动/state。',
        '按事实的主客、先后、条件记录。交付意愿只是发言；真正接手才改变物品持有人。记录已知钟次、到离、场所布局、固定设施和明示缺失、职责及能力边界。明确未完成的事项可记行动/state。分次约定完成一部分须保留余量、时限及双方，结束或纠正用 end/correction 和 revises。',
        '传闻只证明听到这一说法。披露建独立发言/event，speaker 和 target 是本轮实际说听者，value 交代上游来源，当场有据则 dependsOn=[]。提问、拒答、转述者或楼作者身份均不扩大知情。重句给 UTF-16 quoteStart。措辞有用途或刻意记诵才设 wordingBasis。',
        '持续档案或定向关系用稳定 matter、明确 subject/target、basis=明示或累积。明示的新决定可以第一次发生；偶尔破例只记实际行动。积累看独立经历的内容、条件、相反证据与后来的主动选择，不能按次数定性。旁人转述或猜测仍是说者的主张。发生转折时沿用相同 matter 并用 revises 引明确取代的旧态度（类别可以改变）；并行条件保留。dimension 限信任/好感/亲密/戒备/边界/托付，可并存。permission 写实际授权，condition 写适用前提。给玩家选择用抉择/state，subject 为决定人。',
        '取舍可记原则，亲历转折可记经历/event。情绪/event、未了心事/state、判断/state 只归本人，情绪 slot 取触发事项，expression 摘实际表达。判断用 knowledge=猜测，查明后用 end、原 slot 与 revises。旁人只见动作。独立事实 dependsOn=[]，推断只关联必要旧笔记。保留有后效的事件与开放承诺，实际长期状态 retention=持续。'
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
    function expand(proposal) {
        const rawNote=memoryTerms(proposal);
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
        // A speech span proves what was requested or reported. Physical
        // possession requires a witnessed act; dialogue alone cannot move it.
        const origin=sources.find(row=>row.id===n.source);
        if (n.kind==='约定' && n.mode==='state' && n.phase && (n.topic||n.matter)) {
            n.kind='事项';n.topic ||= n.matter;delete n.matter;
        }
        if (speech && n.kind==='事项') {
            if (!Array.isArray(n.known) || !n.known.length) n.known=speech.known;
            if (n.known.some(who=>!speech.known.includes(who))) n.kind='';
            n.speaker=speech.speaker;
            if (/^(?:请(?:你|您|将|把|在|于)?|烦请|劳烦|务必|记得|please\s)/iu.test(n.quote) &&
                ['答应','承诺','许可','执行','完成','兑现'].includes(n.phase)) {
                n.phase='请求';n.value=n.quote;n.knowledge='说者声称';
            }
        }
        if(origin && typeof n.quote==='string' && n.quote.trim()) {
            const quote=sourceQuote(origin.text,n.quote.trim(),n.quoteStart);
            const at=quote?(n.quoteStart??origin.text.indexOf(quote)):-1;
            const spoken=at>=0 && (speech || [...origin.text.matchAll(quotations)].some(m=>m.index<=at && at+quote.length<=m.index+m[0].length));
            if(spoken && n.kind==='事项' && ['执行','结果','兑现','完成','部分履行'].includes(n.phase)) {
                if (n.knowledge==='当面转告' && speech?.speaker) n.knowledge='说者声称';
                if (n.knowledge!=='说者声称') n.kind='';
            }
            if(spoken && n.kind==='物品' && /持有|保管|归属|交给|接过|接手|归还/u.test([n.slot,n.value].join(' '))) n.kind='';
            if(spoken && n.kind==='约定' && /还我|交给我|送来|送回/u.test(quote) && !/我(?:会|答应|保证)|说定|一言为定/u.test(quote)) {
                n.value=(n.speaker||speech?.speaker||'说者')+'要求：'+quote;
            }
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
    const drafts=raw.notes.map(expand).filter(n=>!stages.some(a=>a.source===n.source && ['事项','约定'].includes(n.kind) &&
        typeof n.quote==='string' && (a.quote.includes(n.quote) || n.quote.includes(a.quote))) &&
        !(n.retention==='淡化' && n.mode==='event' && n.kind==='行动' && !n.revises && !n.dependsOn?.length) &&!anchors.some(a=>n.source===a.source && n.kind===a.kind && n.mode==='state' &&
        (n.slot===a.slot || (n.subject===a.subject && /持有|保管|归属/u.test(n.slot||'')))) &&
        !literal.some(a=>{
            if (n.kind!=='发言' || n.source!==a.source || !n.quote || typeof n.quote!=='string') return false;
            if ((impacts.has(n.impact) || n.wordingBasis || n.retention==='持续') && n.speaker===a.speaker &&
                n.target===a.target && n.known?.every(who=>a.known.includes(who))) return false;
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
    const checkJournal=spoken.some(s=>/喜欢|爱喝|最爱|习惯|每次|讨厌|嫌|禁忌|信你|不.{0,5}信|信任|托付|只许|不许|不要|不得|可以|愿意|靠近|坐近|你选|你定|由你|\b(?:prefer|favourite|favorite|usually|always|hate|detest|trust|entrust|allow|forbid|only you|your choice|you decide)\b/iu.test(s.quote));
    const checkIssue=exact.some(s=>/^(?:烦请|劳烦|务必|请(?:把|将|在|于|替|帮)|我(?:答应|保证)|取消(?:委托|任务)|please (?:deliver|return)|I promise)/iu.test(s.quote) &&
        ![...stages,...notes].some(n=>n.kind==='事项' && n.source===s.source && s.quote.includes(n.quote)));
    if (!notes.length && !checkJournal && !checkIssue) return {notes:withDeadlines(durableExact,deadlines),rejected};
    const reviewNotes=notes.map(({id,sourceRevision,source,revises,dependsOn,dependencyRevisions,obligationKey,cycle,issueRevision,conditionSource,inheritsIssue,linkedTo,...fields},i)=>({
        checkId:"N"+(i+1),
        ...fields,source:sourceKeys.get(source),revises:priorKeys.get(revises||linkedTo)||'',dependsOn:dependsOn.map(key=>priorKeys.get(key)),
    }));
    const confirm=notes.flatMap((n,i)=>pendingSpeakers.has(JSON.stringify([n.source,n.quoteStart,n.quote,n.speaker])) ? [reviewNotes[i].checkId] : []);
    const trendDependencies=new Set(reviewNotes.filter(n=>n.basis==='累积').flatMap(n=>n.dependsOn));
    const comparison=pool.filter(n=>trendDependencies.has(priorKeys.get(n.id))).map(n=>({
        id:priorKeys.get(n.id),quote:n.quote,
    }));
    const priorUsed=new Set(reviewNotes.flatMap(n=>[n.revises,...n.dependsOn]).filter(Boolean));
    const priorJournal=checkJournal?prior.filter(journalKind).slice(-6):[];
    const reviewData={sources:data.sources,prior:[...new Set([...prior.filter(n=>priorUsed.has(n.id)),...priorJournal])]
        .map(n=>n.kind==='事项'?{...n,quote:pool.find(old=>priorKeys.get(old.id)===n.id)?.quote}:n),notes:reviewNotes,
        ...(checkJournal || checkIssue?{spoken}:{})};
    if(english) {
        reviewData.prior=reviewData.prior.map(n=>memoryTerms(n,true));
        reviewData.notes=reviewData.notes.map(n=>memoryTerms(n,true));
    }
    const review=await ask(english?reviewInstruction(checkJournal,checkIssue,confirm):[
        '【叙笺·核证】逐条对照原文，返回 JSON {"keep":[通过的 checkId],"add":[]}。若玩家楼的叙述明确发生了到离、时间跨班、物品易手、职责或未完约定却漏记，可在 add 补至多三条同格式现场记录。该类补记的 quote 必须是玩家楼对白外连续原文，known 只列原文有据的亲历者，dependsOn=[]。',
        checkJournal && '另查 spoken 中的明确人物状态和选择是否漏记。在 add 补至多四条，依次核对信任或不再信任、具体托付、许可或禁令、当面给出的选择、明示偏好。分别立条，不能只保留“发言”。source、known 沿用对应 spoken，quote 取同一段内的连续原文，明示用 mode=state、basis=明示、dependsOn=[]。关系 subject/speaker=开口者，target=听者，填 dimension、稳定的 matter、许可限制 permission 和原文明示的 condition；选择 subject=有决定权的听者、target=开口者、kind=抉择、mode=state、matter=要决定的事。已经有通过条目的事项勿重加。勿把请求、推测、虚构举例或临时动作升级成关系或偏好。',
        checkIssue && '若 spoken 中有明确委托或承诺尚未登记，可在 add 补 kind=事项、mode=state、topic、phase、source、quote、subject、target、value、known。限这些原句证实的任务，说听双方及阶段分别核对，题材和行动取自原文。',
        '核对实际说者、知情者、否定、先后、条件及依赖。楼作者不是自动听者。内心只归本人；传闻只证明本轮听见。关系只能单向、有明确事项。修订的双方、原委托对象、未尽余量与 prior 原句须相符。改期提议待同意、部分履行仍开放、再次发起算新一轮。拒绝替代安排不能取消原约。只有对白中的愿望、邀请或交付指示不能证明实际履行。答应、许可、完成或改口要有对应原句。普通布景、寒暄与点头没有具体后果则退回；重要发现、披露与关键原话可保留。',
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
    const recoveredIssues=checkIssue?additions.filter(n=>{
        if (n.kind!=='事项' || n.mode!=='state' || n.dependsOn?.length) return false;
        const speech=utterance(n);
        return speech && n.subject!==n.target && [n.subject,n.target].every(name=>[speech.speaker,speech.target].includes(name)) &&
            ![...stages,...kept].some(a=>a.kind==='事项' && a.source===n.source && a.quote.includes(n.quote));
    }).slice(0,3):[];
    const restored=grounded({notes:[...recovery,...recoveredJournal,...recoveredIssues].map(n=>({...n,dependsOn:[]}))},sources,pool,true);
    const unique=new Set();
    const accepted=[...durableExact,...kept,...restored.notes].filter(n=>{
        if (!keepEvidence(n,kept.includes(n) || restored.notes.includes(n))) return false;
        const key=JSON.stringify([n.source,n.quoteStart,n.quote,n.kind,n.subject,n.target,n.slot,n.phase,
            n.condition,[...n.known].sort(),n.permission,n.revises,n.matter,n.dimension,n.knowledge,
            [...n.dependsOn].sort(),n.mode,n.speaker,n.basis,n.wordingBasis,
            n.kind==='事项'?n.topic:n.value.replace(/[\s。.!！]/gu,'')]);
        if (unique.has(key)) return false;
        unique.add(key);return true;
    });
    // A verified physical state already carries the exact event evidence.
    // Retain independent witnesses and any distinct proposition on the floor.
    const physical=accepted.filter(n=>n.mode==='state' && n.kind==='物品' && anchors.some(a=>
        a.source===n.source && a.subject===n.subject && a.quote===n.quote));
    const sameTransfer=(a,n)=>a.source===n.source && a.quoteStart===n.quoteStart &&
        a.quote.replace(/[。.!！]+$/u,'')===n.quote.replace(/[。.!！]+$/u,'') && n.known.every(who=>a.known.includes(who));
    const compact=accepted.filter(n=>!physical.some(a=>{
        if (a===n || !sameTransfer(a,n) || n.condition) return false;
        if (n.mode==='event' && ['行动','物品'].includes(n.kind) && !n.revises) return true;
        if (n.kind!=='物品' || n.subject!==a.subject || !['end','correction'].includes(n.mode)) return false;
        const prior=pool.find(old=>old.id===n.revises);
        return prior?.kind==='物品' && prior.subject===a.subject && /持有|保管人|归属/u.test(prior.slot);
    }));
    return {notes:withDeadlines(compact,deadlines),rejected:rejected+notes.length-kept.length+additions.length-restored.notes.length};
}
