export const NS = 'storyleaf';
export const views = Object.freeze({
    follow: ['跟随原文', '沿用玩家最近实发文字的叙述方式，首次按自然口吻写。'],
    first: ['第一人称', '以玩家第一人称叙述，可用“我”或省略主语。'],
    second: ['第二人称', '叙述者用第二人称指玩家；“你”在叙述部分指玩家，对方沿用原文的他、她、姓名或身份。'],
    third: ['第三人称', '用玩家姓名、身份或第三人称叙述玩家；不要把玩家写成叙述里的“我”或“你”。'],
    omit: ['省略主语', '叙述尽量省略主语，以动作或对白起笔；只在可能混淆时点名。'],
});
export const kinds = new Set(['行动','发言','意图','约定','物品','地点','在场','职责','能力','姿态','衣着','健康','关系','态度','习惯','性格','原则','经历','判断','情绪','心事','喜好','厌恶','禁忌','抉择','事项','时间','未知']);
export function storyText(m) {
    if (!m || m.is_system || m.is_hidden || m.extra?.[NS]?.partial) return '';
    const s = String(m.mes || '').trim();
    if (/^(?:\[(?:error|错误)\]|error:|generation failed\b|api (?:request )?error\b|<!doctype html|<html[\s>])/i.test(s) || s === '...') return '';
    // TauriTavern may store a failed API request as an assistant message.
    if (!m.is_user && /^\[API\s*(?:Error|错误|錯誤)\](?:\s|$)/iu.test(s)) return '';
    return s;
}
export function hash(text) {
    let a=2166136261, b=5381;
    for (let i=0;i<text.length;i++) {
        a=Math.imul(a ^ text.charCodeAt(i),16777619);
        b=Math.imul(b,33) ^ text.charCodeAt(i);
    }
    return (a>>>0).toString(36)+'.'+(b>>>0).toString(36)+'.'+text.length;
}
const revisions=new WeakMap();
export function frames(chat,assign=false) {
    let previous='start';
    const result=[];
    for (const [index,m] of chat.entries()) {
        const text=storyText(m);
        if (!text) continue;
        if (assign) {
            m.extra ??= {};
            m.extra[NS] ??= {id:crypto.randomUUID()};
        }
        if (assign && !m.extra[NS].id) m.extra[NS].id=crypto.randomUUID();
        const id=m.extra?.[NS]?.id || 'pending-'+index;
        const narration=m.extra?.[NS]?.narration || 'follow';
        const cached=revisions.get(m);
        let rev=cached?.rev;
        if (!cached || cached.previous!==previous || cached.id!==id || cached.user!==!!m.is_user || cached.name!==m.name || cached.text!==text || cached.narration!==narration) {
            rev=hash(JSON.stringify([previous,id,!!m.is_user,m.name,text,narration]));
            revisions.set(m,{previous,id,user:!!m.is_user,name:m.name,text,narration,rev});
        }
        result.push({id,rev,index,name:m.name||'',user:!!m.is_user,narration,text});
        previous=rev;
    }
    return result;
}
export function newSession() {return {version:3,id:crypto.randomUUID(),records:{},foreshadow:null};}
export function jsonAnswer(raw) {
    return JSON.parse(String(raw).trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,''));
}
export function cueState(cue,rows) {
    if (!cue) return 'empty';
    const base=rows.findIndex(r=>r.id===cue.anchor && r.rev===cue.revision);
    if (base<0) return 'stale';
    const replies=rows.slice(base+1).filter(r=>!r.user).length;
    if (replies>=cue.after) return 'done';
    return replies+1===cue.after?'due':'waiting';
}
export function cardsFrom(raw) {
    if (!Array.isArray(raw?.cards)) throw Error('候选格式不完整');
    return raw.cards.slice(0,12).filter(c=>c && typeof c.title==='string' && typeof c.body==='string')
        .map(c=>({title:c.title.trim(),body:c.body.trim()})).filter(c=>c.title && c.body && c.body.length<=8000);
}
export function reviewed(cards,result) {
    if (!Array.isArray(result?.decisions)) throw Error('审查格式不完整');
    const byId=new Map();
    for (const d of result.decisions) {
        if (!d || !Number.isInteger(d.id) || d.id<1 || d.id>cards.length || byId.has(d.id)) throw Error('审查卡号不匹配');
        byId.set(d.id,d);
    }
    if (byId.size!==cards.length) throw Error('审查未完成');
    const keep=[],seen=new Set();
    const counts={重复:0,分类:0,冲突:0};
    cards.forEach((card,i)=>{
        const d=byId.get(i+1), key=card.body.replace(/[\s\p{P}]/gu,'');
        if (d.verdict==='重复' || seen.has(key)) counts.重复++;
        else if (d.verdict==='分类') counts.分类++;
        else if (['冲突','越权','泄底'].includes(d.verdict)) counts[d.verdict]=(counts[d.verdict]||0)+1;
        else if (d.verdict==='保留' && typeof d.quote==='string' && d.quote.trim() && card.body.includes(d.quote)) {keep.push(card);seen.add(key);}
        else counts['核证不足']=(counts['核证不足']||0)+1;
    });
    return {keep,counts};
}
