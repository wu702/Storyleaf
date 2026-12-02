import {readerText} from './author.js';
import {sourceAllows} from './attribution.js';

export const castInstruction='新出现、在场、离开、首次听说的人可单列在场或行动笔记，保留叫法、连续原句和实际知情者。明确人物才加 cast:[{name,role,alias?}]；role 取 present（现在亲见）、left（亲见离开）、seen（过去见过）、mentioned（听说/消息/未证实）、identity（当楼直接核实同一人）。name、alias 原样摘自 quote，身份不明可沿用原称；猜测、自称和同名不合并。仅被提及者不自动在场，知情者也不自动在场。';
const report=/据说|听说|传闻|据传|自称|听.{0,8}说起|也许|大概|可能|好像|似乎|猜测|怀疑|假如|如果|未必|不是|并非|否认|假扮|误认|冒充|rumou?r|reportedly|might|maybe|perhaps|supposedly|allegedly|pretend|impersonat|claim(?:s|ed)?|does not|did not|was not|is not|if\b/iu;
const hypothetical=/(?:^|[，,。；;\s])(?:若(?:是)?|如果|假如|要是|万一)|要不是|假设|会不会|是否|难道|并没|没有|并未|未曾|看错了|才怪|幻想|梦见|想象|[？?]|(?:吗|么)[。！.]?$|\b(?:if|suppose|imagine(?:d)?|dreamt|dreamed|never|didn't|wasn't|would have)\b/iu;
const past=/曾经|当年|昨日|昨天|上次|上回|回忆|那时候|曾见|last (?:week|year|time)|yesterday|years? ago|once saw|used to/iu;
const remote=/电话|来信|信中|传讯|对讲机|通讯器|视频通话|录音|phone|over the radio|letter|voicemail|recording/iu;
const departure=/离开|离场|走出|走远|转身离去|告辞|走了|depart(?:s|ed)?|walk(?:s|ed)? (?:out|away)|leaves?\b|left\b/iu;
const arrival=/走[入进来]|进[入来]|出现|到场|来到|赶到|抵达|推门|站在|守在|走到|在场|亲眼|看见|会合|进门|抵达|抵港|enter(?:s|ed)?|arriv(?:e|es|ed)|appear(?:s|ed)?|walk(?:s|ed)? in|stand(?:s|ing)?|stood|saw|present\b/iu;
const concept=/^(?:[\d\p{P}\s]+|我|你|您|他|她|它|他们|她们|我们|对方|说话人|听者|提问者|玩家|角色|众人|大家|有人|某人|\*|现场|当前位置|地点|场景|开场|世界|旁白|unknown|someone|everyone|anyone|he|she|they|you|me|I)$/iu;
const humanKinds=new Set(['喜好','厌恶','禁忌','习惯','性格','原则','经历','职责','能力','意图','姿态','衣着','健康','情绪','心事','在场','关系','态度']);
const splitNames=t=>String(t||'').split(/[、|]/u).map(s=>s.trim());
function nameOf(v) {
    if (typeof v!=='string') return '';
    const n=v.trim();
    return n && n.length<=72 && !/[\r\n<>{}!?。！？：:]/u.test(n) && !concept.test(n)?n:'';
}
const escapeRx=t=>t.replace(/[.*+?^{}$()|[\]\\]/gu,'\\$&');
function literal(text,n) {
    if (!n) return false;
    if (/^[\p{Script=Latin}\p{N}]/u.test(n)) return new RegExp('(?<![\\p{L}\\p{N}])'+escapeRx(n)+'(?![\\p{L}\\p{N}])','u').test(text);
    return text.includes(n);
}
const direct=n=>n.knowledge==='直接见闻' || n.knowledge==='世界事实';
function confirmedPair(quote,a,b) {
    if (!a || !b || a===b || report.test(quote) || /[“”「」『』"？?]/u.test(quote)) return false;
    const link='\\s*(?:原名(?:是|为)?|别名(?:是|为)?|又名|也叫|就是|真实姓名(?:是|为)?|的本名(?:是|为)?|本名(?:是|为)?|亦称|AKA|also known as|is the same person as|is also called|was formerly named)\\s*';
    return [a,b].some((n,i)=>new RegExp(escapeRx(n)+link+escapeRx(i?a:b),'iu').test(quote));
}

export function normalizeCast(raw,note) {
    if (!Array.isArray(raw) || hypothetical.test(note.quote||'')) return [];
    const entries=[],seen=new Set(),quote=note.quote||'';
    for (const item of raw.slice(0,8)) {
        const name=nameOf(item?.name),alias=nameOf(item?.alias);
        if (!name || !literal(quote,name) || !['present','left','seen','mentioned','identity'].includes(item.role)) continue;
        let role=item.role;
        if (!direct(note) || report.test(quote) || remote.test(quote)) role='mentioned';
        if (['left','present'].includes(role) && past.test(quote)) role='seen';
        if (role==='identity' && !confirmedPair(quote,name,alias)) role='mentioned';
        if (role==='left' && !departure.test(quote)) role='seen';
        if (role==='present' && !arrival.test(quote) && note.kind!=='在场') role='seen';
        const key=JSON.stringify([name,role,role==='identity'?alias:'']);
        if (!seen.has(key)) {seen.add(key);entries.push({name,role,...(role==='identity'?{alias}:{})});}
    }
    return entries;
}

// Recover only a named observer seeing a particular person enter/leave. The
// scope of this direct quote supplies its witnesses; no host speaker is added.
export function literalCast(sources) {
    const result=[],authors=new Set(sources.map(r=>r.name));
    const zh=/^(?:([\p{Script=Han}]{2,5}?(?:(?:和|与|、)[\p{Script=Han}]{2,5}?)?)\s*)(?:亲眼)?(?:看见|看到)\s*([\p{Script=Han}]{2,6}?)(?:推门(?:进来|进入)|走进|走入|来到|走出|离开|离场|转身离去|进入)/u;
    const en=/^([\p{Lu}][\p{L}'’-]*(?: and [\p{Lu}][\p{L}'’-]*)?) (?:personally )?(?:saw|sees?) ([\p{Lu}][\p{L}'’-]*) (?:walk(?:ing)? (?:in|out)|enter(?:ing)?|arriv(?:e|ing)|leav(?:e|ing)|depart(?:ing)?)(?=\W|$)/u;
    for (const row of sources) {
        const raw=row.text||'';
        if (readerText(raw)!==raw) continue;
        for (const m of raw.matchAll(/(?:^|(?<=[。！？.!?\n]))[ \t]*([^。！？.!?\n]{2,190}(?:[。！？.!?]|(?=\n|$)))/gu)) {
            const quote=m[1].trim(),span=zh.exec(quote)||en.exec(quote);
            if (!span || /[“”「」『』"（）()]/u.test(quote) || report.test(quote) || hypothetical.test(quote) || past.test(quote) || remote.test(quote)) continue;
            const witnesses=span[1].split(/和|与|、| and /u).map(nameOf),name=nameOf(span[2]);
            const start=m.index+m[0].indexOf(quote);
            if (!name || witnesses.some(w=>!w || !authors.has(w) || !sourceAllows(row,w,start,quote.length))) continue;
            result.push({kind:'在场',mode:'event',source:row.id,subject:name,value:quote,quote,quoteStart:start,
                known:[...new Set(witnesses)],knowledge:'直接见闻',impact:'知情',dependsOn:[],
                cast:[{name,role:departure.test(span[0])?'left':'present'}]});
            if (result.length===8) return result;
        }
    }
    return result;
}

function participants(n) {
    const rows=normalizeCast(n.cast,n),names=new Set(rows.map(e=>e.name)),quote=n.quote||'';
    if (n.kind!=='发言' && hypothetical.test(quote)) return rows;
    function add(name,role) {
        name=nameOf(name);
        if (name && !names.has(name)) {rows.push({name,role});names.add(name);}
    }
    if (n.speaker) add(n.speaker,'speaker');
    // A first-person introduction gives listeners a name they heard. It
    // doesn't prove that a previously seen person or title is that identity.
    if (n.kind==='发言' && n.speaker) {
        const intro=/^[“「『"]?\s*(?:我(?:名叫|叫)|我的名字是|my name is\s+|I go by\s+)([\p{Script=Han}]{2,5}|[\p{Lu}][\p{L}’'-]*(?: [\p{Lu}][\p{L}’'-]*)?)\s*[。.!！“”」』"]*$/iu.exec(quote);
        if(intro) add(intro[1],'mentioned');
    }
    if (n.kind==='发言' || n.kind==='关系' || n.kind==='态度')
        for(const name of splitNames(n.target)) add(name,'record');
    const subject=nameOf(n.subject), directAct=direct(n) && !report.test(quote) && !remote.test(quote);
    if ((humanKinds.has(n.kind) && (n.known?.includes(subject) || literal(quote,subject))) || (['行动','地点'].includes(n.kind) && n.known?.includes(subject) && literal(quote,subject))) {
        let role=directAct?'record':'mentioned';
        if (directAct && n.kind==='在场' && literal(quote,subject)) {
            const head=quote.slice(quote.indexOf(subject)+subject.length).slice(0,12);
            role=departure.test(head)?'left':arrival.test(head)?'present':'seen';
            if (past.test(quote)) role='seen';
        } else if (directAct && literal(quote,subject) && /^(行动|地点|姿态|衣着)$/u.test(n.kind)) role='seen';
        add(subject,role);
    }
    // A logged witness isn't necessarily visible to the other witnesses.
    // A person actually named in their shared observation can join the index.
    for (const w of n.known||[]) if(literal(quote,w)) add(w,directAct?'record':'mentioned');
    return rows;
}

export function castIndex(lookup,ledger) {
    // Each person has separate stacks for presence, personal knowledge and
    // verified aliases. Newest-first reads don't have to search old chat text.
    const views=new Map(),owners=new Map();
    function group(viewer,name) {
        if (!views.has(viewer)) views.set(viewer,new Map());
        const groups=views.get(viewer);
        if(!groups.has(name)) groups.set(name,new Map());
        return groups.get(name);
    }
    function order(e) {return lookup(e.note.source)?.index??-1;}
    function add(n) {
        const rows=participants(n);
        if (!rows.length) return;
        const attached=[];
        for (const view of new Set(n.known||[])) for (const item of rows) {
            const name=item.name,role=item.role;
            const branches=group(view,name);
            if (!branches.has(role)) branches.set(role,[]);
            const list=branches.get(role),entry={...item,note:n};
            let end=list.length;
            while(end && order(list[end-1])>order(entry)) end--;
            list.splice(end,0,entry);attached.push({view,name,role,entry});
        }
        owners.set(n.id,attached);
    }
    function remove(n) {
        for(const {view,name,role,entry} of owners.get(n.id)||[]) {
            const groups=views.get(view),branches=groups.get(name),list=branches.get(role);
            const i=list.indexOf(entry);
            if(i>=0) list.splice(i,1);
            if(!list.length) branches.delete(role);
            if(!branches.size) groups.delete(name);
            if(!groups.size) views.delete(view);
        }
        owners.delete(n.id);
    }
    function applicable(entry,viewer,before) {
        const n=entry.note;
        if (!ledger.visible(n.id,viewer,before)) return false;
        if (entry.role!=='identity') return true;
        return n.mode==='state'?ledger.currentAt(n.id,viewer,before):n.mode!=='end' && !ledger.corrected(n.id,viewer,before);
    }
    function latest(items,viewer,before) {
        if(!items?.length) return;
        let lo=0,hi=items.length;
        while(lo<hi) {const m=(lo+hi)>>>1;if(order(items[m])<before) lo=m+1;else hi=m;}
        for(let i=lo-1;i>=0;i--) if(applicable(items[i],viewer,before)) return items[i];
    }
    function details(viewer,before,currentStart) {
        const cards=new Map(),aliases=new Map();
        for (const v of [viewer,'*']) for(const [name,branches] of views.get(v)||[]) {
            const hits=[];
            for (const list of branches.values()) {
                const e=latest(list,viewer,before);if(e) hits.push(e);
            }
            if (!hits.length) continue;
            if (!cards.has(name)) cards.set(name,[]);
            cards.get(name).push(...hits);
            const identities=branches.get('identity')||[];
            for (const e of identities) if (order(e)<before && applicable(e,viewer,before)) {
                if (!aliases.has(e.alias)) aliases.set(e.alias,new Set());
                aliases.get(e.alias).add(name);
            }
        }
        // A shared title can designate different people. Merge only across an
        // unambiguous, explicitly proved, viewpoint-visible alias.
        const links=new Map([...aliases].filter(([,v])=>v.size===1).map(([a,v])=>[a,[...v][0]]));
        const resolve=name=>{
            const seen=new Set();let owner=name;
            while (links.has(owner)) {if(seen.has(owner)) return name;seen.add(owner);owner=links.get(owner);}
            return owner;
        };
        const result=new Map();
        for (const [name,hits] of cards) {
            const owner=resolve(name);
            if (!result.has(owner)) result.set(owner,{name:owner,aliases:[],hits:[]});
            result.get(owner).hits.push(...hits);
        }
        for(const alias of links.keys()) {
            const owner=resolve(alias);if(owner!==alias && result.has(owner)) result.get(owner).aliases.push(alias);
        }
        for(const card of result.values()) {
            card.hits.sort((a,b)=>order(b)-order(a) || (b.note.quoteStart||0)-(a.note.quoteStart||0));
            const seen=card.hits.find(n=>['left','present','seen'].includes(n.role));
            const newest=seen||card.hits[0];
            card.lastSeen=seen?.note;
            card.heard=card.hits.find(e=>e.role==='mentioned')?.note;
            card.identity=card.hits.find(e=>e.role==='identity')?.note;
            card.status=seen?.role==='left'?'已离开':seen?.role==='present' && order(seen)>=currentStart?'在场':seen?'上次见过':
                card.heard?'听说过':'有记录';
            card.source=newest.note;
            delete card.hits;
        }
        return [...result.values()].sort((a,b)=>order({note:b.source})-order({note:a.source}) || a.name.localeCompare(b.name));
    }
    return {add,remove,details,names:()=>[...new Set([...views.values()].flatMap(map=>[...map.keys()]))]};
}
