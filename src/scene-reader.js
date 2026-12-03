import {exchangeRows,recallRows,localScene} from './exchange.js';
import {literalSpeech,accessSpans,sourceAllows,delegatedSpeaker,shownMaterial} from './attribution.js';
import {readerText} from './author.js';
import {completeUtterance} from './situation.js';
import {witnessedTransfers} from './transfer.js';
import {observedPlaces} from './spatial-observations.js';
import {routeQuestion} from './geography.js';
import {evidenceRelation} from './evidence-query.js';
import {taskLanguage} from './task-language.js';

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

// Only an author's own short, unquoted physical actions qualify. The other
// participant still needs independently attributed evidence for this same text.
function ownAction(row,viewer) {
    if (row.name!==viewer || row.text.length>200 || readerText(row.text)!==row.text ||
        /["“”「」『』()（）:：?？！!;；\n]|如果|好像|仿佛|曾经|听说|梦|想象|\b(?:if|once|heard|imagined|dreamt|would)\b/iu.test(row.text)) return;
    const cn=/^我(?:轻轻|慢慢|抬手|伸手)?(?:握住|松开|看向|望向|递给|接过|拿起|放下|推开|拉开|合上|收起|停下|站起|坐下)[\p{Script=Han}的]{0,20}[。.]?$/u;
    const en=/^I (?:take|took|hold|held|release|open|close|fold|lift|lower|put down|pick up|look at) (?:your|my|the|a|an) [\p{L} -]{1,48}\.?$/iu;
    if (!(cn.test(row.text)||en.test(row.text)) || !sourceAllows(row,viewer,0,row.text.length)) return;
    return {floor:row.index,author:viewer,start:0,kind:'行动',mode:'event',subject:viewer,
        known:[viewer],knowledge:'直接见闻',quote:row.text,statement:row.text};
}

function covered(piece,spans) {
    const length=piece.text.replace(/[。！？；，,;.!?]+$/u,'').length;
    return spans.some(({start,quote})=>Number.isInteger(start) && start<=piece.start &&
        start+quote.length>=piece.start+length);
}

// The cache belongs to one chat in memory. In-flight reads cannot overwrite
// newer revisions. Committed ledger evidence always controls overlapping spans.
export function sceneReader() {
    const cache=new Map(), locations=new Map(), inFlight=new Map();
    // Offsets belong to the original host row. Audience decisions never enter this shared cache.
    function locate(row,previous) {
        const key=JSON.stringify([row.id,row.index,row.rev,previous?.rev]);
        if (locations.has(key)) return locations.get(key);
        // Work against the original UTF-16 offsets. Repeated sentences are
        // separate pieces; the audience check is made at their own location.
        const plain=row.text, pieces=[];
        const speech=literalSpeech([previous,row].filter(Boolean));
        const units=/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"|[^“”「」『』"，,。！？；：:.!?\n]+[，,。！？；：:.!?]?/gu;
        for (const m of plain.matchAll(units)) {
            const text=m[0].trim(), start=m.index+m[0].indexOf(text);
            if (!text || text.length>1200) continue;
            const overlaps=speech.filter(n=>n.source===row.id && start<n.quoteStart+n.quote.length && n.quoteStart<start+text.length);
            pieces.push({part:row.index+'.'+pieces.length,text,start,overlaps});
        }
        if (locations.size>=64) locations.delete(locations.keys().next().value);
        locations.set(key,pieces);
        return pieces;
    }
    function key(row,previous,viewer,player,character,fence) {
        return JSON.stringify([row.id,row.index,row.rev,previous?.rev,viewer,player,character,fence]);
    }
    function put(k,v) {
        if(cache.has(k)) cache.delete(k);
        else if(cache.size>=24) cache.delete(cache.keys().next().value);
        cache.set(k,v);
    }
    function read(k,lookup,before) {
        const hit=cache.get(k);
        if(!hit || !hit.sources.every(r=>lookup(r.id)?.rev===r.rev && r.index<before)) return;
        return hit;
    }
    const publicText=row=>readerText(row.text).replace(/（(?:心声|内心|心理活动|心想|暗想)[：:][^（）]*）/gu,'').trim();
    async function prepare(s,viewer,player,character,before,submitted,ask,guard,question) {
        const exchange=exchangeRows(s.rows,before), recall=recallRows(s.rows,before,question,viewer);
        const rows=[...new Set([...exchange,...recall])],missing=[];
        const current=new Set([...exchange.slice(-2),...recall]);
        const routeFocus=routeQuestion(question||'') && !/还想问|另外|顺便|还记得|\balso\b|\bbesides\b/iu.test(question);
        const relation=evidenceRelation(question||'');
        for(const row of rows) {
            if(row.id===submitted || !s.mayUseOwnLine(row.id)) continue;
            const previous=s.previousRow(row);
            const k=key(row,previous,viewer,player,character,s.wireFence);
            const prior=read(k,s.lookup,before);
            const notes=s.notesAt?.(row)??rows.flatMap(r=>s.records[r.id]?.notes||[]).filter(n=>n.source===row.id);
            // Older, already verified turns remain available through the ledger. Fetch
            // unresolved prose again when an explicit recall points back to that floor.
            if (!current.has(row) && notes.some(n=>s.visible(n.id,viewer,before))) continue;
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
                for (const n of shownMaterial(row)) if (n.known.includes(viewer) && sourceAllows(row,viewer,n.start,n.quote.length)) {
                    items.push({...n,floor:row.index,author:row.name,kind:'行动',mode:'event',knowledge:'当面转告',statement:n.quote});
                }
                const observation=ownObservation(row,viewer)||ownAction(row,viewer);
                if (observation) items.push(observation);
                for (const n of witnessedTransfers([row],[],[player,character])) {
                    if (!n.known.includes(viewer) || !sourceAllows(row,viewer,n.quoteStart,n.quote.length)) continue;
                    items.push({floor:row.index,author:row.name,...n,kind:'行动',mode:'event',start:n.quoteStart,statement:n.quote});
                }
            }
            const spatial=(s.spatialAt?.(row,viewer,before)??observedPlaces(row,[player,character],previous))
                .filter(n=>n.known.includes(viewer) && !notes.some(note=>n.quoteStart<note.quoteStart+note.quote.length &&
                    note.quoteStart<n.quoteStart+n.quote.length && !s.visible(note.id,viewer,before)));
            const record=prior||{items:[],covered:new Set(),sources:[row,previous].filter(Boolean).map(({id,rev,index})=>({id,rev,index}))};
            const addItem=item=>{
                if(!record.items.some(n=>n.start===item.start && n.quote===item.quote && n.kind===item.kind && n.subject===item.subject)) record.items.push(item);
            };
            for(const item of items) addItem(item);
            put(k,record);
            const resolved=[...record.items,...local,...notes.map(n=>({start:n.quoteStart,quote:n.quote})),
                ...spatial.map(n=>({start:n.quoteStart,quote:n.quote}))];
            let pending=parts.filter(p=>!record.covered.has(p.part) && !covered(p,resolved) && sourceAllows(row,viewer,p.start,p.text.length) && s.sceneAllows?.(row,viewer,p.start,p.text.length,before)!==false && !notes.some(n=>p.start<n.quoteStart+n.quote.length && n.quoteStart<p.start+p.text.length && !s.visible(n.id,viewer,before)) && !limits.some(n=>p.start<n.start+n.quote.length && n.start<p.start+p.text.length &&
                (n.fragment || !n.known.includes(viewer))) && !p.overlaps.length && !named.some(n=>
                row.text.slice(p.start+p.text.length,n.quoteStart).trim().length<=1 &&
                (/[说问道语][：:]$/u.test(p.text) || /\b(?:said to|told|whispered to)\b[^,.!?]*[,:]$/iu.test(p.text))));
            // The witnessed movement is already available via immediateScene.
            // A route-only request need not classify unrelated fragments from the same floor.
            // Keep uncertain spatial facts for the reader and allow a full read on a later topic.
            if(routeFocus && spatial.length && pending.length) {
                const relevant=pending.filter(p=>/门|路|巷|廊|桥|道|梯|方向|东|西|北|南|入口|出口|通行|到达|抵达|离开|\b(?:gate|door|path|route|way|street|bridge|gallery|stairs?|entrance|exit|north|south|east|west|arriv\w*|left|return\w*)\b/iu.test(p.text));
                pending=relevant;
            }
            if (relation==='recipient' && recall.length && resolved.some(item=>item.holder)) {
                pending=pending.filter(p=>/交|递|接|收|给|取|\b(?:receiv\w*|took|take|gave|give|hand(?:ed)?|pass(?:ed)?)\b/iu.test(p.text));
            }
            if(pending.length) missing.push({k,row,plain,record,addItem,pending});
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
        const english=taskLanguage([...sources].reverse().flatMap(source=>source.parts.map(p=>p.text)),question)==='en';
        async function readSources(batch) {
            const prompt=english?
                'Select source fragments that this viewer actually witnessed or heard. Start with the latest decision, response and action on each of the newest two messages. Distinguish the author, speaker and listener. Private speech, thoughts and recollections are not public. Return JSON {"spans":[{"part":"0.0","kind":"place/action/speech","subject":"name or place"}],"unseenParts":[],"unseenFloors":[]}. Use a part ID for a fully visible piece; only supply an exact consecutive quote for partial hearing. Mark explicitly invisible parts or wholly invisible floors. Leave uncertain parts unmarked. Select at most eight spans.':
                '【叙笺·现场】为 viewer 从新到旧取证。先从最新两楼分别选出本人亲见的最新决定、当面回应及行动，再用余量补旧楼。明确不可见的片段填 unseenParts，整楼不可见填 unseenFloors，未判明的片段留空。楼作者、说者和听者分别判断；秘密对话、独白及回忆不自动公开。只返回 {"spans":[{"part":"0.0","kind":"地点/行动/发言","subject":"人物或地点"}],"unseenParts":[],"unseenFloors":[]}。整段可见只填原文编号，部分听见才填逐字连续 quote。最多八段，新楼优先。';
            const identity=JSON.stringify([s.session,viewer,player,character,s.wireFence,routeFocus,relation,english,
                batch.map(r=>[missing.find(m=>m.row.index===r.floor).k,r.parts.map(p=>p.part)])]);
            const shared=inFlight.get(identity);
            if(shared) {
                try {const value=await awaitShared(shared,guard.signal);guard();return value;}
                catch(error) {
                    guard();
                    if(error?.name!=='AbortError') throw error;
                    // The originating request was stopped; a live subscriber can retry independently.
                }
            }
            const work=(async()=>{
                const value=await ask(prompt,{viewer,player,character,sources:batch},650);
                if(!Array.isArray(value?.spans)) throw Error('现场摘录格式不完整');
                return value;
            })();
            inFlight.set(identity,work);
            try {const value=await work;guard();return value;}
            finally {if(inFlight.get(identity)===work) inFlight.delete(identity);}
        }
        function admit(raw,batch) {
            const answered=new Set(),skipped=new Set(Array.isArray(raw.unseenParts)?raw.unseenParts:[]);
            const invisible=new Set(Array.isArray(raw.unseenFloors)?raw.unseenFloors:[]);
            const kinds={place:'地点',location:'地点',action:'行动',event:'行动',speech:'发言'};
            for(const source of batch) {
                const entry=missing.find(m=>m.row.index===source.floor);
                const {row,plain,record,addItem}=entry;
                if(!record.sources.every(r=>s.lookup(r.id)?.rev===r.rev && r.index<before)) continue;
                const permitted=new Set(source.parts.map(p=>p.part));
                for(const n of raw.spans.slice(0,24)) {
                    const piece=pieces.get(n?.part),kind=kinds[n?.kind]||n?.kind;
                    if(piece?.row!==row || !permitted.has(n.part) || !['地点','行动','发言'].includes(kind) ||
                        typeof n.subject!=='string' || !n.subject.trim() || n.subject.length>80) continue;
                    let quote=n.quote===undefined?piece.text:n.quote;
                    if(typeof quote!=='string' || !quote.trim() || !piece.text.includes(quote)) continue;
                    if(kind==='发言' && /^(?:“[^”]+”|「[^」]+」|『[^』]+』|"[^"]+")$/u.test(quote)) quote=quote.slice(1,-1);
                    if(quote.length>360 || piece.text.indexOf(quote)!==piece.text.lastIndexOf(quote)) continue;
                    const start=piece.start+piece.text.indexOf(quote);
                    if(!sourceAllows(row,viewer,start,quote.length)) continue;
                    const subject=[viewer,player,character].includes(n.subject) || plain.includes(n.subject)?n.subject:'';
                    if(kind==='发言' && !subject) continue;
                    addItem({floor:row.index,author:row.name,start,kind,mode:'event',subject:subject||'现场',
                        known:[viewer],knowledge:kind==='发言'?'说者声称':'直接见闻',quote,statement:quote,
                        ...(kind==='发言'?{speaker:subject,whole:completeUtterance(row.text,start,quote)}:{})});
                    record.covered.add(n.part);answered.add(row.index);
                }
                for(const part of permitted) {
                    if(skipped.has(part) || (invisible.has(row.index) && !answered.has(row.index))) record.covered.add(part);
                }
                if(invisible.has(row.index) || [...permitted].every(p=>record.covered.has(p))) answered.add(row.index);
                put(entry.k,record);
            }
            return answered;
        }
        const raw=await readSources(sources);
        // Commit the first result before asking for omitted current floors. A
        // failed follow-up must leave the already verified fragments available.
        const answered=admit(raw,sources);
        const newest=new Set(rows.slice().sort((a,b)=>b.index-a.index).slice(0,2).map(row=>row.index));
        const gaps=sources.filter(src=>{
            const original=missing.find(m=>m.row.index===src.floor)?.row;
            return newest.has(src.floor) && !answered.has(src.floor) && s.lookup(original.id)?.rev===original.rev;
        });
        if(gaps.length && answered.size && gaps.length<sources.length) admit(await readSources(gaps),gaps);
    }
    return {prepare,read:(row,previous,viewer,player,character,lookup,before,fence)=>
        read(key(row,previous,viewer,player,character,fence),lookup,before)?.items||[]};
}

function awaitShared(work,signal) {
    if(!signal) return work;
    signal.throwIfAborted();
    return new Promise((resolve,reject)=>{
        const stop=()=>reject(signal.reason);
        signal.addEventListener('abort',stop,{once:true});
        work.then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop));
    });
}
