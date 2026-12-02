import {evidenceLimits} from './preferences.js';

// This projection is transient. Only grounded notes are persisted.
export const inward=n=>n.kind==='情绪' || n.kind==='心事';
const factors=new Set(['关系','态度','意图','习惯','性格','健康','行动','喜好','禁忌','厌恶']);
export function focusedAnswer(text) {
    if (/心情|情绪|感受|动机|心事|口吻|展开|续写|接着写|为什么生气/u.test(text)) return false;
    return /逐字|原话|消息来源|谁告诉|几点|钟次|哪一刻|只(?:查|核对|核实|报时|报出)/u.test(text);
}
const words=text=>new Set((String(text||'').match(/[\p{Script=Han}]+|[a-z0-9]+/giu)||[])
    .flatMap(w=>w.length<=2?[w]:[...Array(w.length-1)].map((_,i)=>w.slice(i,i+2))));
const general=new Set(['自己','觉得','有些','还是','时候','这个','那个','刚刚','已经','现在','后来','一点','当时','心里','的是','有点']);
function overlap(keys,text) {
    let score=0;
    for (const word of words(text)) if (word.length>1 && !general.has(word) && keys.has(word)) score++;
    return score;
}
const sceneBreak=/(?:次日|翌日|第二天|隔天|几天后|数日后|多年后|回到家后|换班以后|转场到|转场至|几小时后|数小时后)/u;
export function innerLife(s,actor,question,refs,{before=Infinity,precise=false,other=''}={}) {
    const end=s.rows.findLast(r=>r.index<before);
    if (!end || !actor) return [];
    if (precise) return [];
    const privateNotes=s.interior?.(actor,before)||[];
    if (!privateNotes.length && !refs.some(r=>inward(r) || factors.has(r.kind))) return [];
    const recent=refs.filter(r=>r.floor>=end.index-1 && ['行动','地点','在场','发言','时间','物品'].includes(r.kind));
    const directKeys=words(question.replaceAll(actor,' ').replaceAll(other||actor,' '));
    const keys=words([question,...recent.map(r=>r.gist||r.statement||r.quote)].join(' ').slice(-1100));
    const currentPlace=refs.filter(r=>['地点','时间'].includes(r.kind));
    const narration=text=>text.replace(/“[^”]*”|「[^」]*」/gu,'');
    const shifted=sceneBreak.test(narration(question));
    const ownBreak=s.rows.slice(-7).findLast(r=>r.index<before && r.name===actor && sceneBreak.test(narration(r.text)));
    const chosen=[],taken=new Set(),topics=new Set();
    function add(label,n,floor) {
        if (taken.has(n.id)) return;
        taken.add(n.id);chosen.push({label,n,floor});
    }
    // A more recent reaction to the same matter supersedes the old one for
    // expression purposes, while both remain in the character's chronology.
    const thoughts=[],old=[];
    const relatedPrivate=refs.filter(r=>inward(r) && r.subject===actor && (r.kind==='情绪' || r.mode==='state'))
        .map(r=>s.entry?.(r.id)?.note).filter(Boolean);
    const ordered=[...new Map([...privateNotes,...relatedPrivate].map(n=>[n.id,n])).values()]
        .sort((a,b)=>(s.lookup(b.source)?.index??-1)-(s.lookup(a.source)?.index??-1) || b.quoteStart-a.quoteStart);
    for (const n of ordered) {
        const source=s.lookup(n.source);
        if (!source || !s.visible(n.id,actor,before)) continue;
        const age=end.index-source.index, topic=n.slot||n.condition||n.value;
        const score=overlap(keys,[topic,n.condition,n.value].join(' '));
        if (n.kind==='心事') {
            if (score || age<=2 && !shifted) thoughts.push({n,source,score});
            continue;
        }
        if (topics.has(topic)) continue;
        topics.add(topic);
        const changedPlace=(ownBreak && ownBreak.index>source.index) || currentPlace.some(r=>r.floor>source.index && (r.kind==='时间'?sceneBreak.test(r.quote||''):r.mode==='state' && /搬到|转到|转场|离开|抵达|回到/u.test(r.quote||'')));
        if (!shifted && !changedPlace && age<=4 && chosen.length<2) add('当下感受',n,source.index);
        else if (score) old.push({n,source,score});
    }
    for (const group of [thoughts,old]) {
        const hit=group.sort((a,b)=>b.score-a.score || b.source.index-a.source.index)[0];
        if (hit && chosen.length<3) add(group===thoughts?'仍在意的事':'被提起的往事',hit.n,hit.source.index);
    }
    const context=[];
    for (const r of refs) {
        if (!factors.has(r.kind)) continue;
        const n=s.entry?.(r.id)?.note;
        if (!n || n.knowledge==='猜测' || (['说者声称','当面转告'].includes(n.knowledge) && n.speaker!==actor && n.kind!=='行动') || (n.subject!==actor && !(n.kind==='行动' && n.known.includes(actor)))) continue;
        if (other && ['关系','态度'].includes(n.kind) && n.target && n.target!==other && !question.includes(n.target)) continue;
        const keysForNote=recent.some(item=>item.id===n.id)?directKeys:keys;
        const score=overlap(keysForNote,[n.matter,n.condition,n.value].filter(Boolean).join(' ').replaceAll(actor,' ').replaceAll(other||actor,' '));
        if (!score) continue;
        context.push({n,floor:r.floor,score});
    }
    const hit=context.sort((a,b)=>b.score-a.score || b.floor-a.floor)[0];
    if (hit && chosen.length<4) add('影响表达的经历',hit.n,hit.floor);
    return chosen;
}
function previousView(s,n,actor,before) {
    if (!n.revises || !['喜好','厌恶','禁忌','习惯','原则','态度','关系','性格','判断'].includes(n.kind) || !s?.visible(n.revises,actor,before)) return '';
    const previous=s.entry(n.revises)?.note;
    if (!previous || previous.subject!==n.subject || (previous.kind!==n.kind && (!n.matter || previous.matter!==n.matter)) ||
        previous.target!==n.target || previous.value===n.value) return '';
    const source=s.lookup(previous.source);
    if (!source || source.index>=before) return '';
    return '此前第'+source.index+'楼的'+previous.kind+'为「'+previous.value+'」，此后依本条更新';
}
export function expressionGuide(entries,actor,depth='standard',s,before=Infinity) {
    if (!entries.length) return '';
    const lines=[];
    let remaining=evidenceLimits[depth].characters;
    for (const {label,n,floor} of entries) {
        const cause=n.condition && !n.value.includes(n.condition)?'（'+n.condition+'）':'';
        const expression=n.expression && !n.value.includes(n.expression)?'，当时的表现「'+n.expression+'」':'';
        const target=n.target?'（对'+n.target+'）':'';
        const basis=n.knowledge?' · '+n.knowledge:'';
        const scope=[n.matter && !n.value.includes(n.matter) && '事项 '+n.matter,n.permission && '许可 '+n.permission].filter(Boolean).join('，');
        const fact=label+' · 第'+floor+'楼'+basis+'：'+n.value+target+cause+(scope?'（'+scope+'）':'');
        if (fact.length>remaining) continue;
        const line=fact.length+expression.length<=remaining?fact+expression:fact;
        lines.push(line);remaining-=line.length+1;
        const change=previousView(s,n,actor,before);
        if (change && change.length<=remaining) {lines.push(change);remaining-=change.length+1;}
    }
    if (!lines.length) return '';
    return [actor+'此刻可用的表达依据：',...lines,
        ...(lines.some(line=>line.startsWith('想主动说的事 · '))?['见到原先打算告知的人，即使对方没有先问，也可以主动提起。能说到哪一步取决于自己确知的内容、此前的约定与在场者。']:[]),
        ...(lines.some(line=>line.startsWith('自己的安排 · '))?['人物已有自己的安排。邀约或空当出现时，可以主动去做、推迟、商量或拒绝，依眼下的条件选择。未写出的离场经过保持未知；计划要等实际行动才算完成。']:[]),
        '从这些依据里选此刻真正影响决定的一两件，落在一句具体的话或一个动作上。两件事无法两全时，把人物究竟先保住什么、愿意为此失去什么写清楚；目光、停顿和准备动作之后，要让读者看得出决定。心事可以只改变语气；角色可以试探、诈问、猜错，也可以在听到新证据后改口。当事人后来亲自看见、听到或查证的结果，可以改变早先判断；回答现况用最近的亲历，旧传闻留在当时。转告保留来源，往事供联想。'].join('\n');
}
