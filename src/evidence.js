// Per-generation provenance stays in memory. Validate the original row again when opening the inspector.
export function wireSourceLabels(messages,entries=[]) {
    // Match complete final text parts or complete, unambiguous blocks merged
    // by the host. Shared snippets and unevaluated macros cannot prove origin.
    if (messages.length>256 || entries.length>512) return [];
    const known=entries.filter(e=>typeof e?.text==='string' && e.text.length<=32000 && e.text.trim() && typeof e.source==='string')
        .map(e=>({...e,text:e.text.trim()})).sort((a,b)=>b.text.length-a.text.length);
    const unknown='来源未确认';
    return messages.map(m=>{
        const parts=Array.isArray(m.content)?m.content:[{text:m.content}];
        const labels=new Set();
        for (const part of parts) {
            let rest=typeof part?.text==='string' && part.text.length<=32000?part.text.trim():'';
            if (!rest) {labels.add(unknown);continue;}
            let blocks=0;
            while(rest && blocks++<64) {
                const matching=known.filter(e=>(!e.role || e.role===m.role) && rest.startsWith(e.text) &&
                    (rest.length===e.text.length || /^\s*\n/u.test(rest.slice(e.text.length))));
                const hit=matching[0];
                if (!hit) {labels.add(unknown);break;}
                const owners=new Set(matching.map(e=>e.source));
                labels.add(owners.size===1?hit.source:unknown);
                rest=rest.slice(hit.text.length).trimStart();
            }
            if (rest) labels.add(unknown);
        }
        const ordered=[...labels];
        return (ordered.length>8?[...ordered.slice(0,7),'其余归属省略']:ordered).join(' / ') || unknown;
    });
}
export function makeWireReceipt(messages,viewer,snapshot,sources=[]) {
    let first='',last='',length=0;
    const half=16_000;
    for (const [i,m] of messages.entries()) {
        const parts=Array.isArray(m.content)?m.content:[{text:m.content}];
        for (const chunk of ['〔'+(i+1)+' · '+m.role+(m.name?' · '+m.name:'')+'〕\n',...parts.map(p=>
            typeof p?.text==='string'?p.text:'〔非文本部分〕'),'\n\n']) {
            length+=chunk.length;
            if (first.length<half) first+=chunk.slice(0,half-first.length);
            last=(last+chunk.slice(-half)).slice(-half);
        }
    }
    const clipped=length>2*half;
    const text=clipped?first+'\n〔中间 '+(length-2*half)+' 个字符已省略〕\n'+last:
        first+(length>half?last.slice(2*half-length):'');
    return {session:snapshot.session,fence:snapshot.wireFence,viewer,count:messages.length,clipped,text,
        sources:messages.length>256?[]:messages.map((_,i)=>typeof sources[i]==='string' && sources[i].trim()?sources[i].slice(0,180):'来源未确认')};
}
export function readWireReceipt(receipt,viewer,snapshot) {
    return receipt?.viewer===viewer && receipt.session===snapshot.session && receipt.fence===snapshot.wireFence?receipt:null;
}
export function traceRows(s,viewer,refs) {
    const result=[],seen=new Set(),latest=s.rows.at(-1)?.index;
    for (const r of refs) {
        const entry=r.id && s.entry(r.id)?.note;
        const row=s.rowAt?.(r.floor) || s.rows.find(n=>n.index===r.floor);
        const quote=entry?.quote || r.quote;
        if (!row || !quote) continue;
        const start=entry?.quoteStart??r.start??row.text.indexOf(quote);
        if (start<0 || !row.text.startsWith(quote,start)) continue;
        const reason=r.reason || (r.partialHearing?'只听清的片段':r.historical?'追溯当时的记录':entry?.phase?'事项阶段 · '+entry.phase:
            latest-row.index>3?'所问旧事或仍有效的依据':r.kind==='发言'?'接续最近问答':r.kind==='抉择'?'保留给对方的选择':'本轮现场或动作');
        const key=JSON.stringify([row.id,start,quote]);
        if (seen.has(key)) continue;
        seen.add(key);
        result.push({viewer,source:row.id,rev:row.rev,floor:row.index,start,quote,id:r.id,reason,
            known:r.speaker && [r.speaker,...(r.target||'').split('、')].includes(viewer)?
                [...new Set([viewer,r.speaker,...(r.speaker===viewer?(r.target||'').split('、'):[])].filter(Boolean))].join('、'):viewer,
            wire:r.gist||r.statement||quote});
    }
    return result;
}
export function visibleTrace(s,viewer,items) {
    return (items||[]).filter(n=>{
        const row=s.lookup(n.source);
        return n.viewer===viewer && row?.rev===n.rev && row.index===n.floor && row.text.startsWith(n.quote,n.start) &&
            (n.id?s.visible(n.id,viewer):s.mayUseOwnLine(row.id) && !(s.notesAt?.(row)||[]).some(v=>
                n.start<v.quoteStart+v.quote.length && v.quoteStart<n.start+n.quote.length && !s.visible(v.id,viewer)));
    });
}

export function sentTrace(rows,messages=[]) {
    const fragments=messages.flatMap(m=>typeof m.content==='string'?[m.content]:
        Array.isArray(m.content)?m.content.map(p=>p?.text||''):[]);
    // A native preset can place the JSON packet in history or append it
    // after a task prompt. A quote inside a rejected draft or another floor
    // is not evidence that the selected floor was sent.
    const packets=[];
    for (const text of fragments) {
        if (!text.includes('"latestExchange"')) continue;
        const begin=text.indexOf('{'),end=text.lastIndexOf('}');
        const starts=[begin,...[...text.matchAll(/\n\s*(?=\{)/gu)].map(m=>m.index+m[0].length)];
        for (const start of starts) {
            if (start<0 || end<start) continue;
            try {
                const data=JSON.parse(text.slice(start,end+1));
                if (Array.isArray(data.current) && Array.isArray(data.latestExchange)) {packets.push(data);break;}
            } catch { /* Another part of the native message contains the packet. */ }
        }
    }
    if (packets.length) return rows.filter(row=>packets.some(data=>{
        const same=text=>typeof text==='string' && [row.wire,row.quote].some(value=>value && text.includes(value));
        if ((data.playerWriting?.samples||[]).some(n=>n.floor===row.floor && same(n.text))) return true;
        if (row.reason==='执笔人自己的心声' && same(data.expression)) return true;
        return [...data.current,...data.latestExchange].some(n=>n.floor===row.floor &&
            [n.fact,n.gist,n.utterance,n.fragment].some(same));
    }));
    return rows.filter(row=>[row.wire,row.quote].some(value=>value && fragments.some(part=>
        part.includes(value) || part.includes(JSON.stringify(value).slice(1,-1)))));
}
