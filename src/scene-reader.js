import {materialRows,localScene} from './exchange.js';
import {literalSpeech,accessSpans,sourceAllows,delegatedSpeaker} from './attribution.js';
import {readerText} from './author.js';
import {completeUtterance} from './situation.js';
import {witnessedTransfers} from './transfer.js';

// A literal, first-hand perception belongs to its named observer. Restrict
// this shortcut to a single, affirmative sentence starting on the original
// floor, with no quoted/reported, imagined or conditional observation.
function ownObservation(row,viewer) {
    if (!viewer || !row.text.startsWith(viewer) || /[「『“"（(\[]/u.test(row.text.split(/[。！？\n]/u)[0])) return;
    const tail=row.text.slice(viewer.length);
    const m=/^(?:(?:走到|来到|站在|走进)([\p{L}\p{N}]{1,12})[，,]\s*)?(?:亲眼)?(?:看到|看见|亲耳听见)([^“”「」『』"'（）()<>\[\]，,：:；;。！？?!\n]{1,100})[。！!]/u.exec(tail);
    if (!m || /如果|假如|听说|据说|心想|误以为|仿佛|好像|也许|似乎|过去|曾经|回忆|梦里|没有|没看见/u.test(m[0])) return;
    const quote=viewer+m[0];
    if (!sourceAllows(row,viewer,0,quote.length)) return;
    return {floor:row.index,author:row.name,start:0,kind:'行动',mode:'event',subject:viewer,
        known:[viewer],knowledge:'直接见闻',quote,statement:quote};
}

function covered(piece,spans) {
    const length=piece.text.replace(/[。！？；，,;.!?]+$/u,'').length;
    return spans.some(({start,quote})=>Number.isInteger(start) && start<=piece.start &&
        start+quote.length>=piece.start+length);
}

// The cache belongs to one chat in memory. In-flight reads cannot overwrite
// newer revisions. Committed ledger evidence always controls overlapping spans.
export function sceneReader() {
    const cache=new Map(), locations=new Map();
    // Offsets belong to the original host row. Audience decisions never enter this shared cache.
    function locate(row,previous) {
        const key=JSON.stringify([row.index,row.rev,previous?.rev]);
        if (locations.has(key)) return locations.get(key);
        const plain=publicText(row), pieces=[];
        const speech=literalSpeech([previous,row].filter(Boolean));
        const units=/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"|[^“”「」『』"，,。！？；：:.!?\n]+[，,。！？；：:.!?]?/gu;
        let cursor=0;
        for (const m of plain.matchAll(units)) {
            const text=m[0].trim(), start=row.text.indexOf(text,cursor);
            if (!text || start<0) continue;
            cursor=start+text.length;
            if (text.length>1200 || row.text.indexOf(text)!==row.text.lastIndexOf(text)) continue;
            const overlaps=speech.filter(n=>n.source===row.id && start<n.quoteStart+n.quote.length && n.quoteStart<cursor);
            pieces.push({part:row.index+'.'+pieces.length,text,start,overlaps});
        }
        if (locations.size>=64) locations.delete(locations.keys().next().value);
        locations.set(key,pieces);
        return pieces;
    }
    function key(row,previous,viewer,player,character,fence) {
        return JSON.stringify([row.index,row.rev,previous?.rev,viewer,player,character,fence]);
    }
    function put(k,v) {
        if(cache.size>=24) cache.delete(cache.keys().next().value);
        cache.set(k,v);
    }
    function read(k,lookup,before) {
        const hit=cache.get(k);
        if(!hit || !hit.sources.every(r=>lookup(r.id)?.rev===r.rev && r.index<before)) return;
        return hit.items;
    }
    const publicText=row=>readerText(row.text).replace(/（(?:心声|内心|心理活动|心想|暗想)[：:][^（）]*）/gu,'').trim();
    async function prepare(s,viewer,player,character,before,submitted,ask,guard,question) {
        const rows=materialRows(s.rows,before,question,viewer),missing=[];
        for(const row of rows) {
            if(row.id===submitted || !s.mayUseOwnLine(row.id)) continue;
            const previous=s.previousRow(row);
            const k=key(row,previous,viewer,player,character,s.wireFence);
            if(read(k,s.lookup,before)) continue;
            const notes=s.notesAt?.(row)??rows.flatMap(r=>s.records[r.id]?.notes||[]).filter(n=>n.source===row.id);
            // Existing verified material remains authoritative for this view.
            const plain=publicText(row);
            const local=localScene([previous,row].filter(Boolean),row,viewer,player,character,s.submittedTo?.(row));
            const residue=notes.reduce((left,n)=>n.quote?left.replace(n.quote,''):left,plain);
            if(notes.length && !/[\p{L}\p{N}]/u.test(residue)) continue;
            if (!plain || local.some(n=>n.quote===plain || plain==='“'+n.quote+'”' || plain==='「'+n.quote+'」' ||
                plain===n.speaker+'对'+n.target+'说：“'+n.quote+'”')) continue;
            const parts=locate(row,previous);
            const named=literalSpeech([previous,row].filter(Boolean)).filter(n=>n.source===row.id);
            const items=named.filter(n=>n.known.includes(viewer) && sourceAllows(row,viewer,n.quoteStart,n.quote.length)).map(n=>({
                floor:row.index,author:row.name,start:n.quoteStart,kind:'发言',mode:'event',subject:n.speaker,
                speaker:n.speaker,target:n.target,known:n.known,knowledge:'当面转告',quote:n.quote,whole:true
            }));
            const limits=accessSpans(row);
            const heard=limits.filter(n=>n.fragment && n.known.includes(viewer) && sourceAllows(row,viewer,n.start,n.quote.length));
            for (const n of heard) items.push({floor:row.index,author:row.name,start:n.start,kind:'行动',
                mode:'event',subject:viewer,known:[viewer],partialHearing:true,quote:n.quote,statement:viewer+'只听清片段「'+n.quote+'」',knowledge:'直接见闻'});
            if (!delegatedSpeaker([previous,row].filter(Boolean),row)) {
                const observation=ownObservation(row,viewer);
                if (observation) items.push(observation);
                for (const n of witnessedTransfers([row],[],[player,character])) {
                    if (n.quoteStart!==0 || !n.known.includes(viewer) || !sourceAllows(row,viewer,n.quoteStart,n.quote.length)) continue;
                    items.push({floor:row.index,author:row.name,...n,kind:'行动',mode:'event',start:n.quoteStart,statement:n.quote});
                }
            }
            const resolved=[...items,...local,...notes.map(n=>({start:n.quoteStart,quote:n.quote}))];
            const pending=parts.filter(p=>!covered(p,resolved) && sourceAllows(row,viewer,p.start,p.text.length) && !notes.some(n=>p.start<n.quoteStart+n.quote.length && n.quoteStart<p.start+p.text.length && !s.visible(n.id,viewer,before)) && !limits.some(n=>p.start<n.start+n.quote.length && n.start<p.start+p.text.length &&
                (n.fragment || !n.known.includes(viewer))) && !p.overlaps.length && !named.some(n=>
                p.start+p.text.length===n.quoteStart-1 && /[说问道语][：:]$/u.test(p.text)));
            if (!pending.length) {
                put(k,{items,sources:[row,...(previous?[previous]:[])]});
                continue;
            }
            missing.push({k,row,plain,items,pending});
        }
        if(!missing.length) return;
        // Ask the reader to select numbered pieces. Reprinting a sentence
        // made the model silently drop words, then exact-match validation
        // discarded the entire reference. Keep offsets in the source text.
        const pieces=new Map();
        const sources=missing.slice().sort((a,b)=>b.row.index-a.row.index).map(({row,pending})=>{
            const parts=pending;
            // Keep the actual addressee beside quoted words. Do not submit secret text to another reader.
            const essential=parts.filter(p=>/[？?]|还是|由你|你选|交到|递到|接过|改口|只听|只对|耳语|低声|说[：:]|问[：:]/u.test(p.text));
            const context=new Set();
            for (const part of essential.slice(-14)) {
                const at=parts.indexOf(part);
                for(const near of parts.slice(Math.max(0,at-1),at+2)) context.add(near);
            }
            const ordered=[...new Set([...parts.slice(0,4),...parts.slice(-12),...context])];
            let left=3600;
            const selected=[];
            for(const part of [...ordered].reverse()){
                if(part.text.length>left) continue;
                selected.push(part);pieces.set(part.part,{row,text:part.text,start:part.start});left-=part.text.length;
            }
            return {floor:row.index,author:row.name,parts:selected.sort((a,b)=>a.start-b.start).map(({part,text})=>({part,text}))};
        });
        async function readSources(batch) {
            const prompt='【叙笺·现场】为 viewer 从新到旧取证。先从最新两楼分别选出本人亲见的最新决定、当面回应及行动，再用余量补旧楼。每个完全没有可见片段的楼，将其楼号填到 unseenFloors。楼作者、说者和听者分别判断；秘密对话、独白及回忆不自动公开。只返回 {"spans":[{"part":"0.0","kind":"地点/行动/发言","subject":"人物或地点"}],"unseenFloors":[]}。整段可见只填原文编号，部分听见才填逐字连续 quote。最多八段，新楼优先。';
            const raw=await ask(prompt,{viewer,player,character,sources:batch},650);
            guard();
            if (!Array.isArray(raw?.spans)) throw Error('现场摘录格式不完整');
            return raw;
        }
        const raw=await readSources(sources);
        const unseen=new Set(Array.isArray(raw.unseenFloors)?raw.unseenFloors:[]);
        const newest=rows.slice().sort((a,b)=>b.index-a.index).slice(0,2).map(row=>row.index);
        const gaps=sources.filter(source=>newest.includes(source.floor) &&
            !raw.spans.some(n=>pieces.get(n?.part)?.row.index===source.floor) &&
            !unseen.has(source.floor));
        // A model may spend its reply on the older exchange and stop there.
        // Retry only the omitted current floors, once. Explicitly unseen
        // floors cannot be turned into testimony by repeating the request.
        if (gaps.length && raw.spans.length && gaps.length<sources.length) {
            const more=await readSources(gaps);
            const allowed=new Set(gaps.flatMap(source=>source.parts.map(part=>part.part)));
            raw.spans.push(...more.spans.filter(n=>allowed.has(n?.part)));
            for (const floor of Array.isArray(more.unseenFloors)?more.unseenFloors:[]) unseen.add(floor);
        }
        for(const {k,row,plain,items} of missing) {
            const restricted=literalSpeech([s.previousRow(row),row].filter(Boolean)).filter(n=>n.source===row.id && !n.known.includes(viewer));
            for(const n of raw.spans) {
                const piece=pieces.get(n?.part);
                if(piece?.row!==row || !['地点','行动','发言'].includes(n.kind) || typeof n.subject!=='string' ||
                    !n.subject.trim() || n.subject.length>80) continue;
                let quote=n.quote===undefined?piece.text:n.quote;
                if(typeof quote!=='string' || !quote.trim() || !piece.text.includes(quote)) continue;
                if(n.kind==='发言' && /^(?:“[^”]+”|「[^」]+」|『[^』]+』|"[^"]+")$/u.test(quote)) quote=quote.slice(1,-1);
                if(quote.length>360 || piece.text.indexOf(quote)!==piece.text.lastIndexOf(quote)) continue;
                const start=piece.start+piece.text.indexOf(quote);
                if(restricted.some(r=>start<r.quoteStart+r.quote.length && r.quoteStart<start+quote.length)) continue;
                const subject=[viewer,player,character].includes(n.subject) || plain.includes(n.subject)?n.subject:'';
                if(n.kind==='发言' && !subject) continue;
                items.push({floor:row.index,author:row.name,start,kind:n.kind,mode:'event',subject:subject||'现场',
                    known:[viewer],knowledge:n.kind==='发言'?'说者声称':'直接见闻',quote,statement:quote,
                    ...(n.kind==='发言'?{speaker:subject,whole:completeUtterance(row.text,start,quote)}:{})});
                if(items.filter(n=>!n.whole).length>=6)break;
            }
            if (items.length || unseen.has(row.index)) {
                put(k,{items,sources:[row,s.previousRow(row)].filter(Boolean).map(({id,rev,index})=>({id,rev,index}))});
            }
        }
    }
    return {prepare,read:(row,previous,viewer,player,character,lookup,before,fence)=>read(key(row,previous,viewer,player,character,fence),lookup,before)||[]};
}
