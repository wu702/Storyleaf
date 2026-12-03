import {mapProjection,uniqueNotes} from "./map-projection.js";
import {placeNames,placeKey,locationScope} from './place-names.js';

// Spatial labels describe an original quotation. They never supply an
// unwritten witness, journey, reverse direction or connecting edge.
const firstHand=n=>!n.speaker && !['说者声称','当面转告','猜测'].includes(n.knowledge);
const imagined=/打算|计划|想要|想(?:去|走|回)|准备(?:去|走|回)|如果|假如|也许|据说|听说|据称|传言|曾听|回忆起|没有(?:到达|抵达|走到)|还没(?:到|去)|\b(?:if|maybe|might|would|plans? to|intends? to|wants? to|heard that|rumou?r|never reached|did not arrive)\b/iu;
const closure=/封(?:闭|住|死|锁)|不通|堵住|塌方|坍塌|断行|禁止通行|不能(?:走|通过)|closed|blocked|bolted|locked|shut|impassable|sealed|collapsed/iu;
const opening=/解封|重新开放|开通|畅通|通行无阻|恢复通行|开放|已打通|\b(?:open|reopened|passable|unblocked|clear)\b/iu;
const conditional=/除非|只有|凭.{1,12}(?:才能|可)|须先|必须先|only (?:if|with)|requires? (?:a|the)|unless/iu;
const locator=/位置|所在|所在地|落脚点|current (?:location|position)|whereabouts|^location$/iu;
const road=/路线|连通|通路|通行|道路|入口|出口|通道|route|passage|access|connection|pathway/iu;
const directDirection=/东南|东北|西南|西北|向东|向西|向南|向北|往东|往西|往南|往北|朝东|朝西|朝南|朝北|north(?:east|west)?|south(?:east|west)?|west|east/iu;
const spatialKinds=new Set(['地点','行动','在场','经历','发言','意图','判断','物品']);
const cleaned=s=>typeof s==='string'?s.trim().replace(/[。.!！]+$/u,''):'';
const norm=s=>cleaned(s).toLowerCase();
const limited=s=>typeof s==='string' && s.trim().length>0 && s.trim().length<=48;
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');

export const spatialInstruction='地点可附 spatial={type:position/visit/route/place,place,from,to,via,direction,access:open/blocked/conditional/unknown,way:forward/both}。名称摘自 quote，未知字段省略。现址记 state，到访或离开记 event；通路封开、方位、条件分清见证，明示双向才填 both。意图和转述不证抵达。';

function supportedAccess(quote) {
    if (conditional.test(quote)) return 'conditional';
    if (/不再封闭|并未封闭|没有封闭|no longer (?:closed|blocked)|not (?:closed|blocked)/iu.test(quote)) return 'unknown';
    if (opening.test(quote) && !/尚未|没有|还没|未曾|not (?:yet )?(?:open|passable)|never (?:open|clear)/iu.test(quote)) return 'open';
    if (closure.test(quote)) return 'blocked';
    return 'unknown';
}
function legacySpatial(n) {
    const quote=cleaned(n.quote),slot=n.slot||'';
    if (n.kind==='地点' && (road.test(slot) || (n.subject && quote.includes(n.subject) && (closure.test(quote)||opening.test(quote))))) {
        return {type:'route',via:n.subject,access:supportedAccess(quote)};
    }
    if (n.kind==='地点' && locator.test(slot)) {
        const match=/(?:目前(?:位于|在)|现在(?:位于|在)|位于|回到|抵达|到达|站到了|来到|走到|现位于|在)\s*([^，。；！？“”\n]{1,24})$|\b(?:arrived at|returned to|is (?:now )?at|reached)\s+([^,.!?;\n]{1,42})$/iu.exec(quote);
        return {type:n.mode==='event'?'visit':'position',place:cleaned(match?.[1]||match?.[2])};
    }
    return n.kind==='地点'?{type:n.mode==='event'?'visit':'place'}:null;
}

export function spatialMetadata(raw,n) {
    if (!spatialKinds.has(n.kind) || !raw || !['position','visit','route','place','object','landmark'].includes(raw.type)) return;
    const spatial={type:raw.type};
    for (const k of ['place','from','to','via','direction','floor','building','position','container','object','relativePosition']) {
        if (raw[k] && limited(raw[k]) && norm(n.quote).includes(norm(raw[k]))) spatial[k]=cleaned(raw[k]);
    }
    if (raw.type==='route') {
        if (!(spatial.from && spatial.to && norm(spatial.from)!==norm(spatial.to)) && !spatial.via) return;
        const access=supportedAccess(n.quote);
        spatial.access=['open','blocked','conditional'].includes(raw.access) && access===raw.access?raw.access:access;
        spatial.way=raw.way==='both' && /双向|往返|两个方向|来回均可|both ways|either direction|two[ -]way|bidirectional/iu.test(n.quote)?'both':'forward';
        if (raw.through && /穿过|经过|沿着|经由|\b(?:through|via|along)\b/iu.test(n.quote)) spatial.through=true;
        if (!spatial.from || !spatial.to || norm(spatial.from)===norm(spatial.to)) {delete spatial.from;delete spatial.to;}
    } else if (raw.type==='landmark'?!spatial.relativePosition:raw.type!=='place' && !spatial.place) return;
    if (raw.type==='object' && (!spatial.object || !spatial.position)) return;
    if (raw.type==='visit' && raw.movement==='depart' && /离开|离去|走出|\b(?:left|leaves?|depart|walk(?:ed|s)? out)/iu.test(n.quote)) spatial.movement='depart';
    if (raw.type==='visit' && raw.movement==='pass' && /穿过|经过|路过|走过|通过|沿|\b(?:through|along|pass(?:ed|es)?|cross(?:ed|es)?)\b/iu.test(n.quote)) spatial.movement='pass';
    if (raw.type==='position' && raw.movement==='stairs' && /上|下|楼|\bstairs?\b|upstairs|downstairs/iu.test(n.quote)) spatial.movement='stairs';
    return spatial;
}

const classified=new WeakMap();
export function spatialFact(n) {
    if (!n || typeof n!=='object') return null;
    if (classified.has(n)) return classified.get(n);
    if (n.mapLegend && ['map','plan','report'].includes(n.mapStanding) && n.spatial) {
        const standing=n.mapFamiliarity==='visited'?'visited':n.mapFamiliar && n.mapStanding!=='report'?'familiar':n.mapStanding;
        const fact={...n.spatial,standing,access:'unknown'};
        classified.set(n,fact);return fact;
    }
    // Locally replayed rows may join two separately quoted clauses, or resolve
    // “my room”/an omitted building against the actor's immediately prior row.
    const spatial=n.sceneGrounded?n.spatial:spatialMetadata(n.spatial,n)||legacySpatial(n);
    let fact=null;
    if (spatial) {
        const reported=!firstHand(n) || n.kind==='判断' || /据说|听说|据称|传言|\b(?:rumou?r|heard that|was told)\b|^(?:[“「『"])[\s\S]*[”」』"]$/iu.test(n.quote);
        const proposed=n.kind==='意图'||imagined.test(n.quote)||/是否|能否|[?？]|\bwhether\b/iu.test(n.quote);
        fact={...spatial,standing:reported?'report':proposed?'plan':'observed'};
    }
    classified.set(n,fact);return fact;
}
export function spatialSlot(n) {
    const f=spatialFact(n);
    if (!f || f.standing!=='observed') return;
    if ((f.type==='position' && n.mode==='state') || f.movement==='depart') return JSON.stringify(['人物所在',n.subject]);
    if (f.type==='route' && n.mode==='state') return JSON.stringify(['通路',norm(f.via)||'',...[norm(f.from),norm(f.to)].filter(Boolean).sort()]);
}
const labels={current:'当前位置',lastSeen:'上次确认',visited:'曾到地点',route:'路线与通行',place:'地点记录',objects:'房内物品',legend:'玩家地图与设定图例',reported:'听说与设想'};
const accessLabels={blocked:'已封闭',open:'已通行',conditional:'有条件通行',unknown:'通行待确认'};
export function spatialItem(n,current) {
    const f=spatialFact(n);
    if (!f) return;
    let group='place',display='地点依据';
    if (n.mapLegend) {group='legend';display=n.mapLayout?'原图连线':f.standing==='visited'?'曾经到访':f.standing==='familiar'?(f.type==='route'?'平常走法':'熟悉地点'):
        f.standing==='plan'?'规划路线':f.standing==='report'?(f.type==='place'?'听说的地点':'转述路线'):f.type==='place'?'图示地点':'图示路线';}
    else if (f.standing!=='observed') {group='reported';display=f.standing==='plan'?'尚未发生':'仅为说法';}
    else if (f.type==='object') {group='objects';display='物品位置';}
    else if (n.lastSeen && f.type==='position') {group='lastSeen';display='上次确认';}
    else if (f.type==='position' && current) {group='current';display='当前所在';}
    else if (f.type==='visit' || f.type==='position') {group='visited';display='曾经到访';}
    else if (f.type==='route') {group='route';display=accessLabels[f.access||'unknown'];}
    return {group,item:{...n,current,display,spatial:f}};
}
const groupedMaps=new WeakMap();
export function mapGroups(entries,page=0) {
    let grouped=groupedMaps.get(entries);
    if (!grouped) {
        const names=placeNames(travelMaterial(entries).filter(r=>!locationScope(r)));
        const records=groupMapEntries(entries,names);
        for (const key of Object.keys(records)) records[key]=uniqueNotes(records[key]);
        grouped={records,atlas:mapProjection(records,names)};
        groupedMaps.set(entries,grouped);
    }
    const groups=Object.entries(grouped.records).flatMap(([key,list])=>{
        const items=list.slice(page*12,page*12+12);
        return items.length?[{title:labels[key],items}]:[];
    });
    return {groups,atlas:grouped.atlas,more:Object.values(grouped.records).some(list=>list.length>(page+1)*12)};
}
function groupMapEntries(entries,names) {
    const grouped={current:[],lastSeen:[],visited:[],route:[],place:[],objects:[],legend:[],reported:[]};
    const roadRows=[];
    for (const {note,current,floor} of entries) {
        const row=spatialItem(note,current);
        if (!row || (['route','place','objects'].includes(row.group) && note.mode==='state' && !current)) continue;
        if (Number.isInteger(floor)) row.item.sourceFloor=floor;
        if (row.group==='route') roadRows.push(row.item);
        else grouped[row.group].push(row.item);
    }
    if (roadRows.length) {
        const byId=new Map(roadRows.map(n=>[n.id,n]));
        const material=travelMaterial(entries.filter(r=>byId.has(r.note.id)));
        for (const route of knownRoutes(material,names).sort((a,b)=>(b.statusFloor??b.floor)-(a.statusFloor??a.floor))) {
            const n=byId.get(route.statusId||route.id);
            const endpoints=route.from&&route.to?route.from+(route.way==='both'?' ↔ ':' → ')+route.to:'';
            grouped.route.push({...n,display:accessLabels[route.access||'unknown'],spatial:route,
                value:endpoints?endpoints+' · '+n.value:n.value,...(route.statusId?{routeOrigin:byId.get(route.id)}:{})});
        }
    }
    return grouped;
}

export function routeQuestion(text) {
    return /沿(?:着|原路|来时|途|路)|怎么[走去到]|如何(?:去|到|走)|前往|去往|别的(?:路|入口)|哪条路|路线|往返|返回|回去|绕行|通往|岔路|方向|去过|来过|在哪(?:儿|里)|通行|通勤|校门|熟悉.{0,15}(?:学校|校园|街区|附近|路)|(?:学校|校园|街区|附近).{0,10}熟悉|封[闭住死]|重开|which way|another way|route|return (?:to|walk)|how (?:to|do (?:we|I)|can (?:we|I)) get|commut(?:e|ing)|school gate|know your way|familiar with (?:the |this )?(?:area|campus|school|neighbou?rhood)|closed|reopened|bolted|back to|direction/iu.test(text);
}
export function travelMaterial(entries,viewer) {
    return entries.flatMap(({note,current,floor})=>{
        const row=spatialItem(note,current);
        if (!row) return [];
        // “floor” on travel evidence has always meant the chat message index.
        // A building's floor is a distinct property of a point or an endpoint.
        const {floor:level,...spatial}=row.item.spatial;
        return [{id:note.id,floor,start:note.quoteStart,subject:note.subject,speaker:note.speaker||undefined,condition:note.condition||undefined,
            ...(note.mapLegend?{mapLegend:true,...(note.mapLayout?{mapLayout:true}:{}),...(note.mapFamiliar?{familiarity:note.mapFamiliarity}:{}),
                source:note.source,sourceRevision:note.sourceRevision,sourceTitle:note.title,sourceType:note.sourceType,
                ...(locationScope(note)?{mapScope:locationScope(note)}:{})}:{}),
            ...spatial,...(level?{level}:{}),status:row.item.display,quote:note.quote}];
    });
}
export function currentTravel(stored,immediate) {
    const rows=[...stored];
    for (const n of immediate) {
        if (!n.spatial || !n.quote || rows.some(r=>r.floor===n.floor && r.quote===n.quote && r.type===n.spatial.type && r.subject===n.subject)) continue;
        rows.push(...travelMaterial([{note:n,current:n.mode==='state',floor:n.floor}]));
    }
    const ordered=rows.sort((a,b)=>later(b,a));
    const located=new Set();
    const resolved=ordered.filter(r=>r.type!=='route' || r.standing!=='observed').map(row=>{
        if (row.type==='visit' && ['depart','pass'].includes(row.movement) && row.standing==='observed') located.add(row.subject);
        if (row.type!=='position' || row.standing!=='observed') return row;
        if (located.has(row.subject)) return {...row,status:'曾经到访'};
        located.add(row.subject);return row;
    });
    return [...resolved,...knownRoutes(ordered,placeNames(ordered.filter(r=>!locationScope(r))))].sort((a,b)=>later(b,a));
}

export function spatialKeys(n) {
    const f=spatialFact(n);
    if (!f || f.standing!=='observed') return [];
    if (f.type==='position' || f.type==='visit') return ['actor/'+norm(n.subject)];
    if (f.type!=='route') return [];
    return [...new Set([f.via && 'via/'+norm(f.via),f.from && 'place/'+norm(f.from),f.to && 'place/'+norm(f.to)].filter(Boolean))];
}
const later=(a,b)=>(a.statusFloor??a.floor??-1)-(b.statusFloor??b.floor??-1) || (a.statusStart??a.start??0)-(b.statusStart??b.start??0) ||
    (a.quote?.length||0)-(b.quote?.length||0) || Number(a.type==='position')-Number(b.type==='position');
// A later witness may identify the gate but omit the endpoints stated when
// it was first crossed. Resolve only a unique connection of that name.
export function knownRoutes(rows, names) {
    const keyFor = names?.key || placeKey;
    const named=new Map();
    for (const r of rows) {
        if (r.type!=='route' || r.standing!=='observed') continue;
        const name=keyFor(r.via);
        if (!named.has(name)) named.set(name,{links:new Map(),statuses:[]});
        const group=named.get(name);
        if (r.from && r.to) {
            const end=side=>[keyFor(r[side]),keyFor(r[side+'Floor']||r.level),r[side+'Side']||'',r[side+'Port']||''];
            const key=JSON.stringify([locationScope(r),keyFor(r.building),...[JSON.stringify(end('from')),JSON.stringify(end('to'))].sort()]),old=group.links.get(key);
            if (!old || later(r,old)>0) group.links.set(key,r);
        } else group.statuses.push(r);
    }
    const edges=[];
    const applies=(s,e)=>(!s.building||keyFor(s.building)===keyFor(e.building)) &&
        (!s.level||[e.level,e.fromFloor,e.toFloor].some(f=>keyFor(f)===keyFor(s.level))) && (!locationScope(s)||locationScope(s)===locationScope(e));
    for (const {links,statuses} of named.values()) {
        statuses.sort((a,b)=>later(b,a));
        if (!links.size && statuses.length) edges.push(statuses[0]);
        for (const e of links.values()) {
            const status=statuses.find(s=>applies(s,e));
            if (!status || later(status,e)<=0 || status.access==='unknown') {edges.push(e);continue;}
            const uncertain=[...links.values()].filter(link=>applies(status,link)).length>1;
            edges.push({...e,access:uncertain?'unknown':status.access,status:accessLabels[uncertain?'unknown':status.access],statusId:status.id,statusFloor:status.floor,statusStart:status.start,
                statusQuote:status.quote,uncertain});
        }
    }
    return edges;
}

// Return a path in the character's known directed graph. The second pass can
// identify blocking evidence; its edges never become a usable itinerary.
function routePath(edges,names,from,to,onlyOpen,origin) {
    const links=new Map(),endpoints=new Map();
    function point(name,edge,side) {
        const level=edge[side+'Floor']||edge.level;
        const id=JSON.stringify([locationScope(edge),placeKey(edge.building),placeKey(level),names.key(name)]);
        if (!endpoints.has(names.key(name))) endpoints.set(names.key(name),new Map());
        endpoints.get(names.key(name)).set(id,{id,scope:locationScope(edge),building:placeKey(edge.building),level:placeKey(level)});
        return id;
    }
    function connect(a,b,id,next,edge) {
        if (!links.has(id)) links.set(id,[]);
        links.get(id).push({from:a,to:b,edge,prior:id,next});
    }
    for (const edge of edges) {
        if (!edge.from || !edge.to || (onlyOpen && (edge.access!=='open' || edge.condition))) continue;
        const a=point(edge.from,edge,'from'),b=point(edge.to,edge,'to');
        connect(edge.from,edge.to,a,b,edge);
        if (edge.way==='both') connect(edge.to,edge.from,b,a,edge);
    }
    function endpoint(name,isStart) {
        const options=[...(endpoints.get(names.key(name))?.values()||[])];
        const scope=locationScope(origin),building=placeKey(origin?.building),level=placeKey(origin?.level);
        if (isStart) {
            const match=options.filter(o=>(!scope||o.scope===scope) && (!building||o.building===building) && (!level||o.level===level));
            if (match.length===1) return match[0].id;
            if (options.some(o=>o.scope||o.building||o.level) && (scope||building||level)) return;
        }
        return options.length===1?options[0].id:undefined;
    }
    const start=endpoint(from,true),goal=endpoint(to,false);
    if (!start || !goal) return [];
    const queue=[start],parents=new Map([[start,null]]);
    for (let i=0;i<queue.length && !parents.has(goal);i++) {
        for (const step of links.get(queue[i]) || []) {
            const id=step.next;
            if (parents.has(id)) continue;
            parents.set(id,step);
            queue.push(id);
        }
    }
    if (!parents.has(goal)) return [];
    const steps=[];
    for (let at=goal;at!==start;) {
        const step=parents.get(at);
        steps.push(step);
        at=step.prior;
    }
    return steps.reverse();
}

export function travelSelection(stored,immediate,actor,question,limit=12) {
    const rows=currentTravel(stored,immediate),names=placeNames(rows.filter(r=>!locationScope(r))),edges=rows.filter(r=>r.type==='route' && r.standing==='observed');
    const here=rows.find(r=>r.type==='position' && r.status==='当前所在' && r.standing==='observed' && r.subject===actor);
    const locations=new Set();
    for (const row of rows) {
        if (row.standing!=='observed' && !row.mapLegend) continue;
        for (const name of [row.place,row.from,row.to].filter(Boolean)) {
            locations.add(name);
            for (const label of names.labels(name)) locations.add(label);
        }
    }
    const mentions=placeKey(question);
    let destination,firstMatch=Infinity;
    for (const place of locations) {
        if (!mentions.includes(placeKey(place))) continue;
        const cue='(?:返回|回到|折返|前往|去往|走回|想回|怎么到|如何到|回|去|return to|back to|reach|go to|get to|way to)';
        const match=new RegExp(cue+'\\s*(?:the\\s+)?'+escape(place),'iu').exec(question);
        if (match && (match.index<firstMatch || match.index===firstMatch && place.length>destination.length)) {
            destination=place;firstMatch=match.index;
        }
    }
    let trip, path=[], obstacles=[];
    if (here?.place && destination && names.key(here.place)!==names.key(destination)) {
        path=routePath(edges,names,here.place,destination,true,here);
        if (!path.length) {
            const indicated=rows.filter(r=>r.mapLegend && !r.mapLayout && r.type==='route' && locationScope(r)===locationScope(here));
            obstacles=routePath([...edges,...indicated],names,here.place,destination,false,here).filter(s=>
                s.edge.access!=='open' || s.edge.condition || s.edge.standing!=='observed');
        }
        trip={from:here.place,to:destination,legs:path.map(({from,to,edge})=>({from,to,via:edge.via,floor:edge.floor,statusFloor:edge.statusFloor}))};
        if (!path.length) trip.status='缺少已核实且当前可通的连续路线';
    }
    const required=new Set();
    if (here) required.add(here);
    for (const {edge} of [...path,...obstacles]) required.add(edge);
    for (const name of [here?.place,destination,...path.flatMap(s=>[s.from,s.to])].filter(Boolean)) {
        const proof=names.evidence(name);
        if (proof) required.add(proof);
    }
    const pertinent=rows.filter(r=>!r.mapLayout && [r.via,r.from,r.to,r.place,r.area,...(r.aliases||[])].some(name=>name && mentions.includes(placeKey(name))));
    const topical=/学校|校园|校门|school|campus/iu.test(question)?'school':/通勤|commut/iu.test(question)?'commute':'';
    const familiar=topical?rows.filter(r=>r.standing==='familiar' && r.familiarity===topical).slice(0,3):[];
    const nearby=edges.filter(e=>here?.place && [e.from,e.to].some(place=>place && names.key(place)===names.key(here.place)));
    const seen=new Set(),items=[];
    for (const item of [...required,...pertinent,...familiar,...nearby,...rows.filter(r=>!r.mapLayout && !r.mapLegend)]) {
        const id=JSON.stringify([item.id,item.floor,item.start,item.subject,item.type,item.statusId]);
        if (seen.has(id)) continue;
        seen.add(id);items.push(item);
        if (items.length>=limit) break;
    }
    return {items,trip,evidence:[...required]};
}

export function itinerary(rows,actor,question) {
    return travelSelection(rows,[],actor,question).trip;
}
export const travelRule='问路、返程从执笔者当前知道的位置、通路和最后一次变化出发。以前走过只证明当时的经历；封闭、单向、条件以本人最新见证为准。没有一条可核实的完整归路时，角色可以直说不知道，或提议询问、原地察看、尝试寻找。不能把未见过的近道、侧门、楼梯、地标、方向或第三人的放行权限说成早已确知、必可通行；地名相似也不证明相连。只有当下实际目击或作者明确指定的新发现才建立新路；先寻找时仍待发现。';

const traversing=/穿过|穿行|穿越|通过|径直走过|走过|越过|经由|取道|沿.{0,22}(?:抵达|回到|来到|到达)|(?:cross(?:ed|es)?|travers(?:e|ed)|walk(?:ed)? through|through|take)\b/iu;
const notCompleted=/没有|并未|没能|无法|不能|不再|不走|避开|绕开|不经|没穿过|不穿过|未穿过|如果|假如|要是|试着|试图|想试|查看|看看|确认|询问|打听|能否|是否|能不能|[?？]|\b(?:avoid|cannot|can't|couldn't|didn't|not|if|whether|try|check|ask)\b/iu;
export function routeConflict(body,routes=[],material={},visibleLandmarks=[]) {
    const prose=body.replace(/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/gu,' ');
    for (const sentence of prose.split(/[。！？!?;；\n.]+/u)) {
        if (!sentence) continue;
        for (const r of knownRoutes(routes)) {
            if (!r.via || !norm(sentence).includes(norm(r.via))) continue;
            const local=sentence.split(/[,，]/u).find(part=>norm(part).includes(norm(r.via)))||sentence;
            if (notCompleted.test(local) || /(?:如果|假如|要是|\bif\b)[^，,]*(?:开|通|open|clear)/iu.test(sentence)) continue;
            if (r.access==='blocked' && traversing.test(local)) return '原楼已表明「'+r.via+'」封闭；可先确认或另寻去处。';
            if (!r.from || !r.to || !traversing.test(sentence)) continue;
            const reverse=new RegExp('(?:从|自|from\\s+)'+escape(r.to)+'.{0,50}(?:到|回|向|往|to\\s+)'+escape(r.from),'iu');
            if (r.way!=='both' && /单向|只能从|只许从|one[ -]way|one direction only/iu.test(r.quote) && reverse.test(sentence)) return '移动方向与原楼明确的单向通路相反。';
            const forward=new RegExp('(?:从|自|from\\s+)'+escape(r.from)+'.{0,60}(?:到|回|向|往|to\\s+)'+escape(r.to),'iu');
            const compass=w=>({东:'east',西:'west',南:'south',北:'north'}[w?.replace(/^[向往朝]/u,'')]||w?.toLowerCase());
            const expected=compass(r.direction),actual=compass(sentence.match(directDirection)?.[0]);
            const opposite={north:'south',south:'north',west:'east',east:'west'};
            if (expected && actual && forward.test(sentence) && opposite[expected]===actual) return '所写方位与这段已知路线的明确方向相反。';
        }
    }
    if (!routes.length && !routeQuestion(material.request||'')) return '';
    if (/明确(?:新增|建立)|(?:发现|设定|添加)(?:一条|一处|一个)?新(?:路|通道|入口)|(?:establish|introduce|discover) a new (?:route|passage|entrance)/iu.test(material.request||'')) return '';
    const known=[...visibleLandmarks,...routes.flatMap(r=>[r.quote,r.statusQuote]),...(material.current||[]).concat(material.latestExchange||[]).map(n=>n.fact||n.utterance||n.fragment||n.gist),
        material.authorReference?.character,...(material.authorReference?.world||[]).map(w=>w.text),material.persona].filter(Boolean).join(' ').toLowerCase();
    for (const line of body.split(/[。！？!?;；\n.]+/u)) {
        if (notCompleted.test(line) || /寻找|会不会|问问|不清楚|不知道|\b(?:look for|see if|find out|wonder|might|could ask|don't know)\b/iu.test(line)) continue;
        const landmarks=[...line.matchAll(/\b(?:at|past|by|beside|through|toward|follow|take|use|via|beneath|under|near|along)\s+(?:the\s+)?((?:east|west|north|south|service|side|hidden|private|staff)(?:ern)?\s+(?:stairs?|staircase|doors?|passage|entrance|windows?|corridor|gate|path|tunnel))\b/giu),
            ...line.matchAll(/(?:沿着?|穿过|绕过|经过|走向|贴着|通过|取道)(?:那(?:扇|条|处))?((?:东|南|西|北|侧|暗|隐蔽|备用|员工)(?:边的|侧的|面的|边|侧|面)?(?:窗户?|门洞|门廊|门|楼梯|阶梯|通道|小径|暗道|长廊))/gu)];
        if (landmarks.some(m=>!known.includes(m[1].toLowerCase()))) return '作为确定路线使用的地标缺少可见依据，可以先确认、寻找或问路。';
    }
    return '';
}
