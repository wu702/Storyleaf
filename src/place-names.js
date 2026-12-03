export const placeKey = name => String(name || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
export function locationScope(row) {
    if (typeof row?.sameMapScope==='string' && row.sameMapScope) return row.sameMapScope;
    if (typeof row?.mapScope==='string' && row.mapScope) return row.mapScope;
    return row?.sourceType==='atlas' || (row?.sourceType==='world' && row.referenceOnly)?row.source || '':'';
}

// Only pair names that the current viewer has seen explicitly equated on a
// spatial record. Similar translations or nearby mentions do not establish an alias.
export function placeNames(rows) {
    const supports = new Map();
    const han = /\p{Script=Han}/u;
    const latin = /^[A-Za-z][A-Za-z'’ .-]{0,46}[A-Za-z]$/u;
    const chinese = /^[\p{Script=Han}·]{1,24}$/u;
    let known;
    for (const row of rows) {
        if (row.standing !== 'observed' || !row.quote || !/[（(/]|也叫|又称|又名|英文名|中文名|\baka\b|also (?:called|known)/iu.test(row.quote)) continue;
        const text = row.quote.normalize('NFKC');
        for (const name of [row.place,row.from,row.to,row.via].filter(Boolean)) {
            const literal = name.normalize('NFKC').replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
            const englishTitle="([A-Z][A-Za-z'’-]*(?: (?:of |the |at )?[A-Z][A-Za-z'’-]*){0,5})";
            const other = han.test(name) ? englishTitle : '([\\p{Script=Han}·]{1,24})';
            const after = new RegExp(literal+'\\s*\\(\\s*'+other+'\\s*\\)', 'iu');
            const before = new RegExp(other+'\\s*\\(\\s*'+literal+'\\s*\\)', 'u');
            const declared = new RegExp(literal+'\\s*[,，]?\\s*(?:也叫|又称|又名|英文名(?:是|为)?|中文名(?:是|为)?|aka\\s+|also (?:called|known as)\\s+)'+other,'u');
            // A slash can also list different destinations. It is an alias
            // separator only on an explicitly labelled bilingual name.
            const sign=/双语|同一地点|地名|标牌|路牌|门牌|门匾|地图标注|bilingual|sign(?:post)?\b|aliases?\b/iu.test(text);
            const slash=sign && new RegExp(literal+'\\s*/\\s*'+other,'u').exec(text);
            const wrapped=text.match(after),preceding=text.match(before);
            const pair = wrapped || preceding || text.match(declared) || slash;
            if (!pair) continue;
            let label = pair[1].trim();
            if (!wrapped && preceding) {
                known??=new Set(rows.filter(r=>r.standing==='observed').flatMap(r=>[r.place,r.from,r.to,r.via]).filter(Boolean));
            }
            if (!wrapped && preceding && !known.has(label)) {
                const endings=[...known].filter(n=>han.test(n)!==han.test(name) && label.endsWith(n));
                const existing=endings.sort((a,b)=>b.length-a.length).find(n=>
                    /(?:到达|位于|抵达|走到|写着|标着|标注为|牌上|牌写|牌为|前往|位於|到達| at | named )$/iu.test(label.slice(0,-n.length)));
                if (existing) label=existing;
                else if (/(?:到达|位于|抵达|走到|写着|标着|牌上|牌写|牌为|前往|位於|到達|stands at|is at)/iu.test(label)) continue;
            }
            const zh = han.test(name) ? name : label;
            const en = han.test(name) ? label : name;
            if (!chinese.test(zh) || !latin.test(en)) continue;
            const k = placeKey(en), v = placeKey(zh);
            if (!supports.has(k)) supports.set(k,new Map());
            supports.get(k).set(v,{en:en.trim(),zh:zh.trim(),evidence:row});
        }
    }
    const aliases = new Map(), proof = new Map(), labels = new Map();
    for (const [en,choices] of supports) {
        if (choices.size !== 1) continue;
        const [zh,pair] = choices.entries().next().value;
        aliases.set(en,zh);
        proof.set(en,pair.evidence);
        if (!labels.has(zh)) labels.set(zh,new Set([pair.zh]));
        labels.get(zh).add(pair.en);
    }
    // Imported map labels are valid aliases only when they are explicitly
    // present on the same visible map point. They do not certify an arrival.
    const imported=new Map();
    for (const row of rows) {
        if (!row.mapLegend || !row.place || !Array.isArray(row.aliases)) continue;
        const target=aliases.get(placeKey(row.place)) || placeKey(row.place);
        for (const name of row.aliases || []) {
            const key=placeKey(name);
            if (key===target) continue;
            if (!imported.has(key)) imported.set(key,new Map());
            imported.get(key).set(target,{name,row});
        }
    }
    for (const [alias,targets] of imported) {
        if (targets.size!==1 || aliases.has(alias)) continue;
        const [target,{name,row}]=targets.entries().next().value;
        if (imported.has(target)) continue;
        aliases.set(alias,target);proof.set(alias,row);
        if (!labels.has(target)) labels.set(target,new Set([row.place]));
        labels.get(target).add(name);
    }
    const key = name => aliases.get(placeKey(name)) || placeKey(name);
    return {key, labels:name=>[...(labels.get(key(name)) || [])], evidence:name=>proof.get(placeKey(name))};
}
