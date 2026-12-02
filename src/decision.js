import {evidenceLimits} from './preferences.js';
import {sceneTerms,mentionsMatter} from './journal.js';
import {innerLife,focusedAnswer} from './interior.js';

const facets=new Map([
    ['原则','取舍依据'],['性格','取舍依据'],['禁忌','取舍依据'],['职责','取舍依据'],
    ['喜好','当下偏好'],['厌恶','当下偏好'],['习惯','处事习惯'],
    ['意图','眼下打算'],['抉择','眼下打算'],['约定','尚待兑现'],['关系','对眼前的人'],['态度','对眼前的人'],
    ['经历','亲身经历'],['判断','尚待证实'],
]);

export function decisionFacet(note) {
    const facet=facets.get(note.kind);
    if (!facet) return '';
    if (note.kind==='判断') {
        if (note.mode==='state' && note.knowledge==='猜测') return facet;
        return ['end','correction'].includes(note.mode)?'后来得知':'';
    }
    if (note.kind==='经历') return note.mode==='event' && note.knowledge==='直接见闻'?facet:'';
    if (note.knowledge==='猜测' || (['说者声称','当面转告'].includes(note.knowledge) && note.speaker!==note.subject)) return '';
    return note.mode==='state'?facet:'';
}
export const decisionFacets=[...new Set(facets.values()),'后来得知'];

const common=new Set(['自己','一个','没有','知道','可以','这个','现在','当时','还是','不能','已经','要是','如果','于是','因为','觉得','时候','the','and','for','with']);
function hits(keys,text) {
    let score=0;
    for (const word of sceneTerms(text)) if (!common.has(word) && keys.has(word)) score++;
    return score;
}

// A possible inquiry uses only material already visible to this actor. Its
// text is a writing aid; it creates neither an event nor a new witness.
export function inquiryRoutes(actor,question,refs,selection=[]) {
    const motives=selection.filter(row=>['意图','判断','心事'].includes(row.n.kind));
    const intent=motives.map(row=>row.n.value).join(' ');
    const unresolved=motives.some(row=>row.n.kind==='判断' && row.n.knowledge==='猜测');
    const seek=/打听|查证|查清|向谁问|从哪(?:里)?查|弄清|探探口风|追查|找.{0,9}核对|investigate|look into/iu;
    if (!seek.test(question+' '+intent) && !unresolved) return [];
    const keys=sceneTerms(question+' '+intent);
    const routes=[];
    for (const r of refs) {
        const words=r.gist||r.quote||r.statement||'';
        const score=hits(keys,words);
        if (!score) continue;
        const report=r.kind==='发言' && r.speaker && r.speaker!==actor && r.target?.split('、').includes(actor);
        let kind,description;
        if (report) {
            kind='询问消息来处';
            description='可以找曾向自己说过此事的'+r.speaker+'核对';
        } else if (r.kind==='能力' && r.subject===actor && r.knowledge==='直接见闻') {
            kind='用自己的本领核实';
            description='可以按自己已展现的本领检查现场';
        } else if (['行动','经历','物品'].includes(r.kind) && r.knowledge==='直接见闻') {
            kind='复查亲历线索';
            description='可以从自己见过的线索着手，先确认此刻是否还能接触';
        } else continue;
        routes.push({id:r.id,floor:r.floor,kind,description,score});
    }
    routes.sort((a,b)=>b.score-a.score || b.floor-a.floor);
    const selected=[];
    for (const route of routes) {
        if (!selected.some(other=>other.kind===route.kind)) selected.push(route);
        if (selected.length===2) break;
    }
    return selected;
}

// Carry one topical perception or disclosure into the final writing turn.
export function knowledgeAnswer(question,refs,viewer) {
    if (!/(?:你(?:知不知道|知道|见过|看见|听过|听说)|里面(?:装的)?是什么|告诉我.{0,20}是什么|do you know|did you (?:see|hear))/iu.test(question)) return '';
    const terms=sceneTerms(question);
    const candidates=[];
    for (const r of refs) {
        const told=r.kind==='发言' && r.target?.split('、').includes(viewer) && r.speaker && ['当面转告','说者声称'].includes(r.knowledge);
        const saw=['行动','经历'].includes(r.kind) && r.knowledge==='直接见闻' && r.subject===viewer &&
            /看见|看到|亲眼|见到|亲手|验过|听见|witnessed|saw|heard/iu.test(r.quote||'');
        if (!told && !saw) continue;
        const evidence=r.gist||r.quote;
        if (!evidence || evidence.length>180) continue;
        const score=hits(terms,evidence);
        if (score>0) candidates.push({r,told,evidence,score});
    }
    const hit=candidates.sort((a,b)=>b.score-a.score || b.r.floor-a.r.floor)[0];
    if (!hit) return '';
    const source=hit.told?'听'+hit.r.speaker+'转述':'本人亲历';
    return '与眼前问题相关的第'+hit.r.floor+'楼记录（'+source+'）：'+hit.evidence.replace(/[。.!?！？]+$/u,'')+'。按这个来源和角色愿意透露的程度回答。';
}

// Open invitations and pauses leave room for ongoing work outside this pair.
const openMoment=/(?:有空|留下(?:来)?(?:坐|吃|喝|聊|歇|陪|等)|留一会|留一會|坐一会|坐一會|要不要(?:一起|来|去)|陪我|你(?:接下来|打算|想去哪里|还有事)|先走了|各自散去|四下安静下来|独处|有一段空闲|空下来的|stay (?:a while|for)|do you have (?:time|plans)|what will you do|some time to (?:herself|himself|themselves))/iu;
export function ownPlan(note,other) {
    return note.mode==='state' && ['意图','约定'].includes(note.kind) && (!note.target || note.target!==other);
}

// The index brings back durable motives even when routine turns occupy the
// ordinary retrieval window. A score only ranks material the actor may use.
export function responseFrame(s,actor,question,refs,{before=Infinity,other='',precise=focusedAnswer(question),available}={}) {
    if (precise || !actor) return [];
    const feelings=innerLife(s,actor,question,refs,{before,other});
    const latest=s.rows.findLast(row=>row.index<before);
    if (!latest || !s.decisions) return feelings;
    const recent=refs.filter(r=>r.floor>=latest.index-1 && !['情绪','心事','判断'].includes(r.kind));
    const scene=[question,...recent.map(r=>r.quote||r.gist||'')].join(' ').slice(-1600);
    const keys=sceneTerms(scene.replaceAll(actor,' ').replaceAll(other||actor,' '));
    const options=new Map();
    const opening=openMoment.test(question);
    const present=opening?sceneTerms([question,...recent.filter(r=>['行动','地点','时间'].includes(r.kind) &&
        r.knowledge==='直接见闻').map(r=>r.quote||r.gist)].join(' ')):null;
    for (const n of available??s.decisions(actor,before,refs.map(r=>r.id))) {
        const personal=opening && ownPlan(n,other);
        const notify=other && ['意图','约定'].includes(n.kind) && (n.target===other || n.value.includes(other))
            && /告诉|转告|通知|报个信|捎句话|提醒|let .{1,20} know|notify/iu.test(n.value)
            && /回来|回到|走进|进门|碰面|见面|碰见|再见到|returns?|walks? in/iu.test(question);
        const facet=notify?'想主动说的事':personal?'自己的安排':decisionFacet(n);
        if (facet==='后来得知' && !n.revises) continue;
        const floor=s.lookup(n.source)?.index;
        if (!Number.isInteger(floor)) continue;
        const directed=facet==='对眼前的人' || facet==='尚待兑现';
        if (directed && n.target && n.target!==other && !question.includes(n.target)) continue;
        const relevance=hits(keys,[n.matter,n.slot,n.value,n.condition].filter(Boolean).join(' '))+(mentionsMatter(n.matter,scene)?2:0);
        if (n.condition && !hits(personal?present:keys,n.condition)) continue;
        const specific=n.matter || n.condition || ['经历','判断','禁忌','关系','态度','抉择','约定'].includes(n.kind);
        if (!notify && !personal && !relevance && (specific || !['原则','职责','意图'].includes(n.kind))) continue;
        const score=Math.min(10,relevance)*2+(personal || notify || (directed && n.target===other)?3:0);
        const current=options.get(facet);
        if (!current || score>current.score || score===current.score && floor>current.floor) options.set(facet,{label:facet,n,floor,score});
    }
    const emotions=feelings.filter(x=>x.label!=='影响表达的经历');
    const currentEvidence=refs.filter(r=>r.kind==='行动' && r.subject===actor && r.knowledge==='直接见闻' &&
        r.floor>=latest.index-3 && r.quote && hits(keys,r.quote.replaceAll(actor,' '))>0)
        .sort((a,b)=>b.floor-a.floor)[0];
    if (currentEvidence && (options.has('尚待证实') || options.has('后来得知'))) {
        const n=s.entry(currentEvidence.id)?.note;
        if (n) options.set('近期亲历',{label:'近期亲历',n,floor:currentEvidence.floor,score:25});
    }
    const drivers=[...options.values()].sort((a,b)=>b.score-a.score || b.floor-a.floor);
    const chosen=[],seen=new Set(),limit=evidenceLimits[s.writing?.evidence||'standard'].items;
    // Leave seats for both inward pressure and external stakes.
    for (const row of [...emotions.slice(0,2),...drivers.slice(0,3),...emotions.slice(2),...(limit>5?drivers.slice(3):[]),...feelings]) {
        if (chosen.length===limit) break;
        if (!seen.has(row.n.id)) {chosen.push(row);seen.add(row.n.id);}
    }
    return chosen;
}

