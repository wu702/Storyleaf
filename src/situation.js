import {journalLine} from './journal.js';
import {focusedAnswer,expressionGuide} from './interior.js';
import {responseFrame,inquiryRoutes,ownPlan} from './decision.js';

const evolving=new Set(['态度','关系','习惯','性格','喜好','厌恶','禁忌','抉择']);

export function useWording(note,age) {
    if (note.wordingBasis || note.retention==='持续' || note.mode==='state') return true;
    return age < (note.retention==='淡化' ? 8 : note.kind==='发言'?16:Infinity);
}

// Inspect only delimiter boundaries locally. Never enlarge a visible span.
export function completeUtterance(text,start,quote) {
    const pairs={'“':'”','「':'」','『':'』','‘':'’','"':'"'};
    const end=pairs[text[start-1]];
    return !!end && text[start+quote.length]===end && !quote.includes(end);
}

export function references(s,viewer,question,before=Infinity,priority=[]) {
    const end=before===Infinity?s.rows.length:s.rows.findLastIndex(r=>r.index<before)+1;
    const tail=s.rows.slice(Math.max(0,end-2),end);
    if (!tail.length) return {refs:[],partial:false};
    const latest=tail.at(-1)?.text||'';
    const previous=tail.at(-2)?.text.slice(-260)||'';
    const query=[previous,latest.slice(-740),question?.trim()===latest?'':question?.trim()].filter(Boolean).join(' ');
    const refs=[];let used=0;
    const hits=s.select(viewer,query,before);
    const anchors=s.select(viewer,'在场 离开 回来 地点 住所 设施',before)
        .filter(({note})=>['在场','地点'].includes(note.kind) && note.mode==='state').slice(0,4);
    const immediate=question?.trim();
    const topical=immediate && immediate!==query?s.select(viewer,immediate,before,6):[];
    const selected=new Map();
    for (const hit of [...priority,...anchors,...topical.filter(hit=>hit.score>0).slice(0,4),...hits]) {
        if (!selected.has(hit.note.id) || hit.score>selected.get(hit.note.id).score) selected.set(hit.note.id,hit);
    }
    for (const {note:n,score} of selected.values()) {
        // A reply with nobody else identified supplies no independent route by
        // which the speaker could regain facts mentioned in that reply.
        if (n.audienceStatus==='未明') continue;
        const r=s.lookup(n.source);
        if (!r) continue;
        const start=n.quoteStart??r.text.indexOf(n.quote);
        if (start<0 || !r.text.startsWith(n.quote,start) ||
            (n.quoteStart===undefined && r.text.indexOf(n.quote,start+1)>=0)) continue;
        const item={id:n.id,kind:n.kind,subject:n.subject,mode:n.mode,knowledge:n.knowledge,...(n.mode==='state' && evolving.has(n.kind)?{currentChange:true}:{}),
            ...(n.mode==='state' && n.kind==='物品'?{item:n.subject}:{}),statement:journalLine(n),floor:r.index+1,author:r.name,
            start,quote:n.quote,...(n.kind==='发言'?{value:n.value,whole:completeUtterance(r.text,start,n.quote)}:{}),speaker:n.speaker||undefined,speakerNamed:n.speakerNamed,target:n.target||undefined,condition:n.condition||undefined};
        if (!useWording(n,tail.at(-1).index-r.index)) {
            // Old, incidental wording is omitted from the wire. Keep only
            // an independently phrased, verified gist when it is relevant.
            if (!score || !n.value) continue;
            let gist=n.value;
            if (gist.includes(n.quote)) {
                // Older records sometimes stored the full line as their only
                // summary. A marked hearsay proposition can survive as reported
                // content; never supply a faded utterance as verbatim dialogue.
                const claim=/^(?:我听说|听说|据说)([^，。！？,!?]{2,100})(?:[，,]我(?:也)?(?:没|没有|未)(?:开|拆|看|见|验)(?:过|到)?)?[。！？.!?]?$/u.exec(n.quote);
                if (n.kind!=='发言' || !claim) continue;
                gist='传闻涉及'+claim[1]+'，说者未提供亲见依据';
            }
            delete item.quote;
            delete item.statement;
            delete item.value;
            item.gist=gist;
        }
        const size=JSON.stringify(item).length;
        if (used+size>3600) continue;
        refs.push(item);used+=size;
    }
    return {refs,partial:!!(hits.partial || topical.partial)};
}
// World facts are committed in the ledger. This is a transient actor's view
// at a particular floor; it never publishes a lead as an observed outcome.
export function characterSituation(s,actor,question,{other='',before=Infinity,precise=focusedAnswer(question),material,includePlans=false}={}) {
    const {refs,partial}=material??references(s,actor,question,before);
    const available=(!precise || includePlans)?s.decisions?.(actor,before,refs.map(r=>r.id)):undefined;
    const selection=responseFrame(s,actor,question,refs,{other,before,precise,available});
    const plans=includePlans?(available||[]).filter(n=>ownPlan(n,other))
        .sort((a,b)=>s.lookup(b.source).index-s.lookup(a.source).index).slice(0,3):[];
    const routes=precise?[]:inquiryRoutes(actor,question,refs,selection);
    const inquiry=routes.length?'可追查的线索：'+routes.map(r=>'第'+r.floor+'楼 · '+r.description).join('；')+
        '。按自己的目的、性格和关系决定是否行动。去问、推断和亲自查实分别写；对方愿意透露多少、能查到什么，等有实际回应或发现再确定。':'';
    return {refs,partial,selection,plans,routes,inquiry,expression:expressionGuide(selection,actor,s.writing?.evidence)};
}

export function accountGuidance(question) {
    if (!/说到什么程度|能确认(?:到哪|哪些|什么)|(?:写|给|向).{0,12}(?:回信|汇报|查验报告)|report (?:your|what you) (?:findings|found)/iu.test(question)) return '';
    return '交代调查结果时，把每项结论落到具体对象。别人确认的应保留消息来处，亲眼或亲手检查的只及实际检查的部位；从局部推及其余只能写成猜测，未检查的可以直说未知。';
}

export function sharingGuidance(speech,refs) {
    const restricted=[...speech,...refs].some(r=>(r.kind==='发言' || r.speaker) &&
        /只限组内|只在.{1,12}之间|别往外说|不能外传|不要告诉外人|只许说/u.test(r.quote||r.gist||''));
    return restricted?'此处有明确的传话范围。按当事人实际答应的对象和内容说。可以拒答、只说获准公开的部分，或请对方去问当事人；面对圈外人，动作、旁白和暗示也守住保密的具体内容。':'';
}
