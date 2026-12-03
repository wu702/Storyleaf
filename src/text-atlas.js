import {hash} from './state.js';
import {accessSpans,sourceAllows} from './attribution.js';
import {familiarityRules} from './map-familiarity.js';
import {authoredInterior} from './physical-atlas.js';
import {featureTraits} from './space-features.js';

// A label or a hierarchy proves that a place was named. An edge needs its
// own arrow, adjacency or route wording; it never proves live access.
const geographic=/地图|地理|地形|区域图|地点表|地点列表|位置图|平面图|交通图|城镇布局|\b(?:map|atlas|geography|floor\s*plan|gazetteer|layout of (?:the )?(?:town|city|station))\b/iu;
const metaphor=/情绪|心情|思维|思想|心理|心灵|心智|知识|人物关系|感情|思路|思考|概念|技能树|剧情流程|故事线|关系网|(?:emotion(?:al)?|mood|mind|concept|mental|skill|relationship|journey of feelings)\s+(?:map|atlas|tree)|\broadmap\b/iu;
const headings=/^(?:路线|通路|道路|路径|连接|连线|邻接(?:表)?|相邻地点|地点|地名|地理|区域|节点|图例|方位|位置|地区|交通|routes?|roads?|paths?|connections?|exits?|neighbou?rs?|adjacency(?: list)?|places?|locations?|districts?|regions?|nodes?|landmarks?|legend|directions?)$/iu;
const placeList=/^(?:地点|地名|区域|节点|地区|places?|locations?|districts?|regions?|nodes?|landmarks?)$/iu;
const report=/据说|听说|传闻|传说中|据传|\b(?:rumou?red|rumou?r|allegedly|reportedly|heard that)\b/iu;
const plan=/打算|计划|拟建|规划|预定路线|设想|提议|\b(?:planned|proposed|plan to|intended|suggested|hypothetical)\b/iu;
const excluded=/没有(?:通路|连接|道路)|互不相通|不相邻|并不相连|尚未连接|未连通|并无通路|\b(?:not (?:connected|adjacent|linked)|no (?:road|path|route|connection) (?:to|between)|does not (?:lead|connect))\b/iu;
const directions='东北|西北|东南|西南|东|西|南|北|上|下|northeast|northwest|southeast|southwest|north|south|east|west|upstairs|downstairs';
const punctuation=/^[\s"'“「『‘【\[]+|[\s"'”」』’】\].。!！;；]+$/gu;
const tree=/^([\s│┃|]*)([├└╰┬┣┗][─━-]*\s*|(?:[-*•]+|\d+[.)、])\s+)?/u;

function name(value) {
    const text=String(value||'').trim().replace(punctuation,'').trim().replace(/^\*{1,2}|\*{1,2}$/gu,'').trim();
    if(!text || text.length>48 || !/[\p{L}\p{N}]/u.test(text) ||
        /[=:：，,;；。!?？<>→↔←│├└\n]|我(?:们)?(?:想|在|会)|听说|情绪|心情|(?:^| )(?:I|you|we|they|he|she) (?:am|are|is|might|will|would|was|were|want|feel)\b/iu.test(text)) return '';
    return text;
}
function namedPlace(value) {
    const text=name(value),pair=/^(.+?)\s*[（(](.+?)[）)]$/u.exec(text);
    if(!pair) return {place:text};
    const alias=name(pair[2]),place=name(pair[1]);
    if(!place || !alias || /\p{Script=Han}/u.test(alias)===/\p{Script=Han}/u.test(place)) return {place:text};
    return {place,aliases:[alias]};
}

function standing(text,inherited='map') {
    return report.test(text)?'report':plan.test(text)?'plan':inherited;
}

function connections(text,active) {
    const roads=[];
    const edge=(a,b,way='forward',via='',direction='')=>{
        const from=name(a),to=name(b);
        if(!from || !to || from===to) return;
        roads.push({type:'route',from,to,way,access:'unknown',...(name(via)?{via:name(via)}:{}),...(direction?{direction}:{})});
    };
    let m;
    const line=text.trim().replace(punctuation,'').trim();
    if(!line || excluded.test(line) || /[?？]/u.test(text)) return roads;
    const arrows=line.split(/\s*(<[-=]+>|↔|⇄|⇆|⟷|[-=]+>|→|➜|➡|⟶|<[-=]+|←|⟵)\s*/gu);
    if(arrows.length>1) {
        for(let i=1;i+1<arrows.length;i+=2) {
            const op=arrows[i],parts=arrows[i-1].match(/^(.*?)\s*[-—]?\s*[\[(（](.+?)[\])）]$/u);
            const from=parts?.[1]||arrows[i-1],dir=parts?.[2]||'';
            const destination=arrows[i+1];
            const explicit=/^(.*?)\s+(?:via|through)\s+(.+)$/iu.exec(destination) ||
                /^(.*?)\s*[（(]\s*(?:经(?:由)?|途经|via\s+)([^()（）]{1,48})\s*[）)]$/iu.exec(destination) ||
                /^(.*?)\s*[（(]\s*([^()（）]*?(?:廊|巷|桥|道|街|路|径|门|梯|隧|隧道|corridor|lane|bridge|passage|canal|street|road|path|trail|gate|tunnel|stairs))\s*[）)]$/iu.exec(destination);
            const to=explicit?.[1]||destination,via=explicit?.[2]||'';
            if(/^(?:←|⟵|<[-=]+)$/u.test(op)) edge(to,from,'forward',via,dir);
            else edge(from,to,/^(?:↔|⇄|⇆|⟷|<[-=]+>)$/u.test(op)?'both':'forward',via,dir);
        }
        return roads;
    }
    if((m=/^从(.+?)(?:出发)?(?:经过|经由|途经|穿过|经)(.+?)(?:可(?:以)?(?:抵达|到达|到)|通往|到达|抵达|到)(.+)$/u.exec(line))) edge(m[1],m[3],'forward',m[2]);
    else if((m=/^(?:从)?(.+?)(?:向|往|朝)(东北|西北|东南|西南|东|西|南|北)(?:走)?(?:可(?:以)?(?:抵达|到达|到)|通往|连接到|直达|到达|抵达|到)(.+)$/u.exec(line))) edge(m[1],m[3],'forward','',m[2]);
    else if((m=/^(.+?)(?:与|和|同)(.+?)(?:之间)?(?:双向(?:相连|连通|通行)|相连|互通|相通|相邻|毗邻|紧邻)$/u.exec(line))) edge(m[1],m[2],'both');
    else if((m=/^(.+?)(?:毗邻|紧邻|邻接)(.+)$/u.exec(line))) edge(m[1],m[2],'both');
    else if((m=/^(?:从)?(.+?)(?:通往|直通|通向|连接至|接通|直达)(.+)$/u.exec(line))) edge(m[1],m[2]);
    else if((m=/^(?:the (?:path|route|road) )?from (.+?) (?:via|through) (.+?) to (.+)$/iu.exec(line))) edge(m[1],m[3],'forward',m[2]);
    else if((m=/^(?:the (?:path|route|road) )?from (.+?) to (.+?) (?:via|through) (.+)$/iu.exec(line))) edge(m[1],m[2],'forward',m[3]);
    else if((m=/^(.+?) (?:is|lies) (?:next|adjacent) to (.+)$|^(.+?) (?:borders|adjoins) (.+)$/iu.exec(line))) edge(m[1]||m[3],m[2]||m[4],'both');
    else if((m=/^(.+?) and (.+?) (?:are|lie) (?:adjacent|connected|linked)(?: (?:by|via) (.+))?$/iu.exec(line))) edge(m[1],m[2],'both',m[3]);
    else if((m=/^(.+?) (?:leads|runs|connects) (north(?:east|west)?|south(?:east|west)?|east|west)?\s*to (.+?)(?: (?:via|through) (.+))?$/iu.exec(line))) edge(m[1],m[3],'forward',m[4],m[2]);
    else if(active && (m=/^(.+?)\s+(?:to|前往|至)\s+(.+)$/iu.exec(line))) edge(m[1],m[2]);
    if(/毗邻|紧邻|邻接|相邻|\b(?:adjacent|next to|borders|adjoins)\b/iu.test(line))
        for(const road of roads)road.relation='adjacent';
    return roads;
}

function relativePosition(text) {
    const line=text.trim().replace(punctuation,'');
    let m=new RegExp('^(.+?)(?:位于|坐落在|在)(.+?)(?:的|以)?('+directions+')(?:侧|边|面|方)?$','iu').exec(line);
    if(!m) m=/^(.+?) (?:is|lies|stands|sits) (?:to the )?(north(?:east|west)?|south(?:east|west)?|east|west) of (.+)$/iu.exec(line);
    if(!m) return;
    const english=/ of /iu.test(line);
    const place=name(m[1]),origin=name(english?m[3]:m[2]),direction=english?m[2]:m[3];
    if(place && origin && place!==origin) return {type:'place',place,from:origin,direction};
}

function atlas(source,viewer,initialAudience,authored=false,purpose='view') {
    const text=source.text;
    if(typeof text!=='string' || !source.id || !source.rev || text.length>1_000_000) return [];
    const title=String(source.title||'');
    if(metaphor.test(title)) return [];
    const row={...source,name:source.name||viewer};
    const limits=accessSpans(row);
    const notes=[],seen=new Set(),parents=[];
    let active=geographic.test(title),listMode=false,adjacency=false,sectionStanding=standing(title);
    const emit=(spatial,quote,at,scope=sectionStanding,area='',layout=false)=>{
        if(!quote || at<0 || notes.length>=512) return;
        if(authored)spatial={...spatial,...featureTraits(quote,spatial)};
        let audience=initialAudience;
        const limit=limits.find(p=>p.start<at+quote.length && at<p.start+p.quote.length);
        if(!authored && limit) audience=limit.known;
        const known=[...new Set(audience)].filter(who=>sourceAllows(row,who,at,quote.length));
        const browse=purpose==='catalog'?[viewer]:authored?(source.browse||known).filter(who=>sourceAllows(row,who,at,quote.length)):known;
        const usable=purpose==='writing'?known:[...known,...browse];
        if(!usable.length || (authored && !usable.includes(viewer)) || (purpose==='writing' && source.referenceOnly)) return;
        const id=source.id+'/atlas/'+hash(JSON.stringify([source.rev,at,spatial,scope]));
        if(seen.has(id)) return;
        seen.add(id);
        notes.push({id,source:source.id,sourceRevision:source.rev,quoteStart:at,quote,value:quote,subject:spatial.place||spatial.from,
            kind:spatial.type==='object'?'物品':'地点',mode:'event',known,knowledge:scope==='report'?'说者声称':scope==='plan'?'猜测':'世界事实',
            spatial:area?{...spatial,area}:spatial,mapLegend:true,mapStanding:scope,...(area?{mapArea:area}:{}),
            ...(spatial.access && spatial.access!=='unknown'?{authoredAccess:spatial.access}:{}),
            ...(source.authorPrivate?.some(([a,b])=>at<b && at+quote.length>a)?{authorOnly:true}:{}),
            ...(layout?{mapLayout:true}:{}),...(authored?{sourceType:source.type,title,browse,referenceOnly:!!source.referenceOnly || !known.length,
                ...(source.mapScope?{mapScope:source.mapScope}:{}),...(source.sameMapScope?{sameMapScope:source.sameMapScope}:{})}:{}),dependsOn:[]});
    };
    if(source.type==='atlas' || source.atlasStructure) {
        // Structured bound map data is authoritative for layout only. A label
        // elsewhere in the text cannot certify the aliases or ends of this row.
        function offset(record) {
            const q=record?.quote;
            if(typeof q!=='string' || !q.trim()) return -1;
            if(Number.isSafeInteger(record.quoteStart)) return record.quoteStart>=0 && text.startsWith(q,record.quoteStart)?record.quoteStart:-1;
            const at=text.indexOf(q);
            return at>=0 && text.indexOf(q,at+1)<0?at:-1;
        }
        for(const point of Array.isArray(source.points)?source.points:[]) {
            const at=offset(point),place=name(point?.name);
            if(at<0 || !place || !point.quote.includes(place)) continue;
            const aliases=[...new Set((Array.isArray(point.aliases)?point.aliases:[]).filter(a=>
                typeof a==='string' && name(a)===a && a!==place && point.quote.includes(a)))];
            const group=typeof point.group==='string'?point.group.trim():'';
            const ids={};
            for(const key of ['pointId','layerId']) if(typeof point[key]==='string' || Number.isSafeInteger(point[key])) ids[key]=point[key];
            if(source.schema>=2) {
                if(typeof ids.pointId==='string')ids.physicalId=ids.pointId;
                for(const key of ['town','building','floor','parent','kind'])if(name(point[key]))ids[key]=name(point[key]);
                if(['ew','ns'].includes(point.axis))ids.axis=point.axis;
                if(point.hidden===true)ids.hidden=true;
                for(const key of ['entryCondition','positionDescription']) if(typeof point[key]==='string' && point[key].length<=120 &&
                    offset(point[key+'Proof'])>=0 && point[key+'Proof'].quote.includes(point[key]))ids[key]=point[key];
            }
            if(point.public===true) ids.public=true;
            emit({type:'place',place,...(aliases.length?{aliases}:{}),...ids},point.quote,at,'map',group);
        }
        for(const link of Array.isArray(source.routes)?source.routes:[]) {
            const at=offset(link),from=name(link?.from),to=name(link?.to),via=name(link?.via);
            const inSource=token=>link.quote.includes(token) || (link.contextEndpoints?.[token]?.quote?.includes(token) && offset(link.contextEndpoints[token])>=0);
            const differentLanding=(link.fromId && link.toId && link.fromId!==link.toId) ||
                (link.fromFloor && link.toFloor && link.fromFloor!==link.toFloor);
            if(at<0 || !from || !to || (from===to&&!differentLanding) || !inSource(from) || !inSource(to)) continue;
            const extra={};
            if(source.schema>=2) {
                if(['door','stairs','passage','transit','route'].includes(link.kind))extra.kind=link.kind;
                if(link.layerId!=null)extra.layerId=String(link.layerId);
                for(const key of ['fromId','toId']) if(name(link[key]))extra[key]=name(link[key]);
                for(const key of ['fromSide','toSide','fromPort','toPort'])if(['n','s','e','w','middle','end'].includes(link[key]))extra[key]=link[key];
                for(const key of ['building','floor','fromFloor','toFloor'])if(name(link[key]))extra[key]=name(link[key]);
                if(link.hidden===true)extra.hidden=true;
                for(const key of ['entryCondition','appearance'])if(typeof link[key]==='string' && link[key].length<=120 &&
                    (link.quote.includes(link[key]) || (offset(link[key+'Proof'])>=0 && link[key+'Proof'].quote.includes(link[key]))))extra[key]=link[key];
                if(typeof link.condition==='string' && (link.quote.includes(link.condition) || (offset(link.conditionProof)>=0 && link.conditionProof.quote.includes(link.condition))))
                    extra.entryCondition=link.condition;
                if(['open','blocked','conditional'].includes(link.access) && featureTraits(link.quote,link).access===link.access)extra.access=link.access;
                if(name(link.direction)&&link.quote.includes(link.direction))Object.assign(extra,{direction:link.direction,
                    ...(['n','e','s','w'].includes(link.fromSide)?{fromSide:link.fromSide}:{}),...(['n','e','s','w'].includes(link.toSide)?{toSide:link.toSide}:{})});
            }
            emit({type:'route',from,to,...(via && link.quote.includes(via)?{via}:{}),way:link.way==='both'?'both':'forward',
                access:'unknown',...extra},link.quote,at,'map',typeof link.group==='string'?link.group:'');
        }
        for(const link of Array.isArray(source.layoutLinks)?source.layoutLinks:[]) {
            const at=offset(link),from=name(link?.from),to=name(link?.to);
            if(at<0 || !from || !to || from===to || !link.quote.includes(from) || !link.quote.includes(to)) continue;
            const via=name(link.via);
            emit({type:'route',from,to,...(via && link.quote.includes(via)?{via}:{}),
                ...(['string','number'].includes(typeof link.layerId)?{layerId:link.layerId}:{}),
                way:link.way==='forward'?'forward':'both',access:'unknown'},link.quote,at,'map',typeof link.group==='string'?link.group:'',true);
        }
        for(const object of source.objects||[]) {
            const at=offset(object),place=name(object?.room),item=name(object?.object);
            if(!place || !item || at<0 || !object.quote.includes(item) || !(object.quote.includes(place) ||
                (offset(object.contextRoomProof)>=0 && object.contextRoomProof.quote.includes(place))))continue;
            const fields={};
            for(const key of ['building','floor'])if(name(object[key]))fields[key]=name(object[key]);
            for(const key of ['position','container'])if(name(object[key])&&object.quote.includes(object[key]))fields[key]=name(object[key]);
            if(object.hidden===true)fields.hidden=true;
            emit({type:'object',place,object:item,...fields},object.quote,at,'map',typeof object.group==='string'?object.group:'');
        }
        return notes;
    }
    const indoor=authoredInterior(text),indoorSpans=new Set(indoor.map(f=>f.start));
    for(const fact of indoor)emit(fact.spatial,fact.quote,fact.start,standing(fact.quote,sectionStanding),fact.spatial.floor||fact.spatial.building||'');
    for(const match of text.matchAll(/[^\r\n]+/gu)) {
        if(notes.length>=512) break;
        const raw=match[0],prefix=tree.exec(raw),depth=prefix[1].length+Number(!!prefix[2]);
        let plain=raw.slice(prefix[0].length).trim().replace(/^#{1,6}\s*/u,'').trim();
        if(!plain || /^[|:\s-]+$/u.test(plain)) continue;
        if(metaphor.test(plain)) {if(/地图|图谱|map|atlas/iu.test(plain)) active=false;continue;}
        if(!active && !geographic.test(plain) && !/(?:通往|通向|毗邻|相邻|相连|位于|以[东西南北]|街|路|码头|大厅|城门|巷|堂|塔|区|楼|厅|桥|港|院|镇|家宅|↔|→|<-|->|\b(?:road|street|plaza|hall|pier|tower|gate|bridge|city|village|station|district|region|north|south|east|west)\b)/iu.test(plain)) continue;
        const split=/^([^:：]{1,72})[:：]\s*(.*)$/u.exec(plain);
        const head=(split?.[1]||plain).replace(/^[#*【\[\s]+|[*】\]\s]+$/gu,'');
        const category=head.replace(/^(?:计划(?:中的)?|规划|拟建|传闻|据传|planned\s+|proposed\s+|rumou?red\s+)/iu,'');
        if(geographic.test(head) || headings.test(category)) {
            active=true;listMode=placeList.test(category);parents.length=0;
            adjacency=/^(?:邻接(?:表)?|相邻地点|neighbou?rs?|adjacency(?: list)?)$/iu.test(category);
            sectionStanding=standing(head);
            if(!split || !split[2]) continue;
            plain=split[2];
        } else if(active && /^(?:#{1,6}\s|【[^】]+】$|\[[^\]]+\]$|[^\r\n:：]{1,24}[:：]\s*$)/u.test(raw.trim()) &&
            /性格|性别|外貌|人物|身世|剧情|习惯|写作|技能|appearance|personality|relationships?|background|traits?|instructions?/iu.test(head)) {
            active=false;listMode=false;adjacency=false;parents.length=0;continue;
        }
        const base=raw.indexOf(plain);
        if(base<0) continue;
        for(const part of plain.matchAll(/[^。！？;；.!?\n]+[。！？;；.!?]?/gu)) {
            const rawPart=part[0].trim();
            if(!rawPart) continue;
            const at=match.index+base+part.index+part[0].indexOf(rawPart);
            if(indoorSpans.has(at) || indoorSpans.has(match.index+raw.indexOf(raw.trim())))continue;
            const scope=standing(rawPart,sectionStanding);
            const body=rawPart.replace(/^(?:(?:据说|听说|传闻(?:称)?|计划|规划|拟建|预计)[:：，,\s]*|(?:(?:rumou?r(?:ed)?|planned|proposed)\s*(?:route)?\s*[:：]\s*))/iu,'');
            const roads=connections(body,active), placement=relativePosition(body);
            // A travel direction is a connection only when the text actually says so.
            if(roads.length || placement) {
                for(const r of roads) emit(r,rawPart,at,scope);
                if(placement) emit(placement,rawPart,at,scope);
                continue;
            }
            if(!active || !/[\p{L}\p{N}]/u.test(body) || /[?？]/u.test(body) || excluded.test(body)) continue;
            const pair=/^(.+?)\s*[:：]\s*(.+)$/u.exec(body);
            if(adjacency && pair) {
                const from=name(pair[1]);
                for(const rawName of pair[2].replace(/^\[|\]$/gu,'').split(/\s*[、,，|]\s*/u)) {
                    const to=name(rawName);
                    if(from && to && from!==to) emit({type:'route',from,to,way:'both',access:'unknown',relation:'adjacent'},rawPart,at,scope);
                }
                continue;
            }
            const direction=pair && new RegExp('^(?:向|往)?('+directions+')(?:边|侧|方|面|出口)?$','iu').exec(pair[1]);
            if(direction && parents.length && name(pair[2])) {
                emit({type:'place',place:name(pair[2]),from:parents.at(-1).place,direction:direction[1]},rawPart,at,scope);
                continue;
            }
            const list=(listMode || /[、，,|]/u.test(body))?body.split(/\s*[、，,|]\s*/u):[body];
            for(const item of list) {
                const named=namedPlace(item.replace(/[:：]\s*$/u,'').replace(/^(?:区域|地区|地点|节点|region|district|node|area)\s*[:：]\s*/iu,''));
                const label=named.place;
                if(!label || (!listMode && !prefix[2] && !depth && !/[:：]\s*$/u.test(body) && !/^[\p{L}\p{N}'’· -]{1,45}$/u.test(body))) continue;
                if(!listMode && /[。.!！]$/u.test(item)) continue;
                while(parents.length && parents.at(-1).depth>=depth) parents.pop();
                emit({type:'place',...named},rawPart,at,scope,parents.at(-1)?.place||'');
                if(list.length===1) parents.push({depth,place:label});
            }
        }
    }
    return notes;
}

export function textAtlasNotes(row,player) {
    if(!row || !row.name || !(geographic.test(row.text||'') ||
        /(?:^|\n)\s*(?:邻接表|地点列表|路线图|路线|adjacency list|route diagram)\s*[:：]/iu.test(row.text||''))) return [];
    const shown=/([\p{L}·]{1,24})(?:把|将)(?:这张|一张)?地图(?:摊开给|交给|递给|展示给)([\p{L}·]{1,24}?)(?:看|读|[，。:：])|([\p{Lu}][\p{L}'’-]*) (?:showed|gave|handed) ([\p{Lu}][\p{L}'’-]*) (?:the|a) map/gu;
    const parties=[row.name];
    const shownTo=[...row.text.matchAll(shown)].find(m=>sourceAllows(row,row.name,m.index,m[0].length));
    if(shownTo && !report.test(row.text.slice(0,shownTo.index)) && !plan.test(row.text.slice(0,shownTo.index))) {
        const giver=shownTo[1]||shownTo[3],reader=shownTo[2]||shownTo[4];
        if(giver===row.name || (row.user && giver==='我') || giver==='I') parties.push(reader==='我'?row.name:reader);
    }
    return atlas(row,player,parties);
}

// Keep the original offsets for call sites that compare the public remainder
// to quoted card/book fields. An ordinary public paragraph in a mixed entry
// can still be used by the host's prompt builder.
export function withoutMapLayout(text,title='') {
    if(typeof text!=='string' || !text || text.length>1_000_000)return text;
    const viewer='Storyleaf map reader';
    const rows=atlas({id:'layout-classification',rev:'1',name:viewer,title:String(title||''),text},viewer,[viewer]);
    if(!rows.length)return text;
    const chars=text.split('');
    for(const r of rows){
        const line=text.lastIndexOf('\n',r.quoteStart-1)+1,prefix=text.slice(line,r.quoteStart);
        const at=/^\s*(?:[#*]+\s*)?(?:地图|路线|图例|地点列表|地点|平面图|路线图|楼层图|map|floor plan|route(?:s| diagram)?|locations?|places?|legend)\s*[:：]\s*$/iu.test(prefix)?line:r.quoteStart;
        for(let i=at;i<r.quoteStart+r.quote.length;i++)if(!/[\n\r]/u.test(chars[i]))chars[i]=' ';
    }
    return chars.join('');
}

export function authoredAtlasNotes(sources,viewer,player,{purpose='view'}={}) {
    if(!viewer || !Array.isArray(sources)) return [];
    return sources.flatMap(s=>{
        if(!s || !['character','world','persona','atlas'].includes(s.type) || !Array.isArray(s.known)) return [];
        const canView=s.known.includes(viewer) || (purpose!=='writing' && s.browse?.includes(viewer));
        const notes=canView?atlas(s,viewer,s.known,true,purpose):[];
        const personal=[...familiarityRules([s],viewer,player),...(s.sightings||[]).filter(f=>f.person===viewer)];
        for(const f of personal) {
            if(!Number.isInteger(f.quoteStart) || !s.text.startsWith(f.quote,f.quoteStart) ||
                !sourceAllows({...s,name:viewer},viewer,f.quoteStart,f.quote.length)) continue;
            const spaces=f.routes?.length?f.routes.map(r=>({type:'route',...r,kind:'itinerary',relation:'itinerary',access:'unknown'})):f.places.map(place=>({type:'place',place}));
            for(const spatial of spaces) notes.push({id:s.id+'/familiar/'+hash(JSON.stringify([s.rev,f.quoteStart,viewer,spatial])),source:s.id,sourceRevision:s.rev,
                quoteStart:f.quoteStart,quote:f.quote,value:f.quote,subject:spatial.place||spatial.from,kind:'地点',mode:'event',known:[viewer],
                knowledge:f.relation==='heard'?'说者声称':'世界事实',spatial,mapLegend:true,mapStanding:f.relation==='heard'?'report':'map',
                mapFamiliar:true,mapFamiliarity:f.relation,referenceOnly:false,sourceType:s.type,title:s.title,
                ...(s.mapScope?{mapScope:s.mapScope}:{}),...(s.sameMapScope?{sameMapScope:s.sameMapScope}:{}),dependsOn:[]});
        }
        return notes;
    });
}

export function catalogAtlasNotes(sources,player) {
    return sources.flatMap(s=>atlas(s,player,[],true,'catalog'));
}
