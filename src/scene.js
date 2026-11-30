// Views are derived in story order, including when jobs finish out of order.
function entries(rows, records) {
    const all = [];
    for (const row of rows) {
        const record = records[row.id];
        if (record?.status !== 'done' || record.rev !== row.rev) continue;
        all.push(...record.notes);
    }
    return all;
}

export function scene(rows, records, viewer = null) {
    const visible = entries(rows, records).filter(n => (!n.withdrawn && (!viewer || n.known.includes('*') || n.known.includes(viewer))));
    const active = new Map();
    for (const note of visible) {
        if (note.revises) active.delete(note.revises);
        if (note.mode === 'state') active.set(note.id, note);
    }
    const current = [...active.values()];
    const superseded = new Set(visible.map(n => n.revises).filter(Boolean));
    const history = visible.filter(n => !superseded.has(n.id) && n.mode !== 'state');
    return {current, history, timeline:visible, sources:new Map(rows.map(r=>[r.id,r])), recent:rows.slice(-8).map(({name,user,text}) => ({name,role:user?'玩家':'角色',text:text.slice(-3200)}))};
}

export function line(n) {
    return [n.subject,n.target && '→ '+n.target,n.value,n.condition && '条件 '+n.condition,
        n.speaker && '发言人 '+n.speaker].filter(Boolean).join(' · ');
}

function terms(text) {
    const words=text.toLowerCase().match(/[a-z0-9]+|[\u3400-\u9fff]+/gu) || [];
    return new Set(words.flatMap(w => w.length>1 && /[\u3400-\u9fff]/u.test(w) ? Array.from(w.slice(1),(_,i)=>w.slice(i,i+2)) : [w]));
}
export function selectHistory(view, limit=16) {
    const query=terms(view.recent.slice(-2).map(r=>r.text).join(' '));
    const latest=view.history.slice(-Math.ceil(limit/2));
    const old=view.history.slice(0,view.history.length-latest.length).map((n,i)=>{
        let score=0;
        for(const term of terms(n.value+' '+n.subject+' '+n.target)) if(query.has(term)) score++;
        return {n,i,score};
    }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score || b.i-a.i).slice(0,limit-latest.length).sort((a,b)=>a.i-b.i);
    return [...old.map(x=>x.n),...latest];
}
export function project(view) {
    const brief = n => ({id:n.id,kind:n.kind,statement:line(n),evidence:n.quote});
    return {current:view.current.slice(-28).map(brief),memory:selectHistory(view,18).map(brief),recent:view.recent};
}

export function panels(view) {
    const byKind = kinds => view.current.filter(n => kinds.includes(n.kind));
    const days='日一二三四五六';
    const calendar=byKind(['时间','约定']).map(n=>{
        const relative=n.value.match(/(明[天早晚]|后天|昨[天晚])/);
        const clock=view.timeline.find(t=>t.kind==='时间' && t.source===n.source && t.sourceRevision===n.sourceRevision && /(?:星期|周)[一二三四五六日天]/.test(t.value));
        const source=view.sources.get(n.source);
        const day=clock?.value.match(/(?:星期|周)([一二三四五六日天])/) ||
            source?.text.match(/(?:^|[「“。！\n])(?:今天|今日)(?:是|为)?(?:星期|周)([一二三四五六日天])(?=[，。、,."”]|$)/);
        if (!relative || !day) return n;
        const anchor=day[1].replace('天','日');
        const delta=relative[0][0]==='后'?2:relative[0][0]==='昨'?-1:1;
        return {...n,display:'按原楼推算 周'+days[(days.indexOf(anchor)+delta+7)%7]+' · '+n.kind};
    });
    return {地图:byKind(['地点']),日历:calendar,健康:byKind(['健康']),
        现场:view.current,摘要:view.timeline};
}
