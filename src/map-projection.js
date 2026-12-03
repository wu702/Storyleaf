// Create a per-viewer projection from the same validated records as the journal.
// The layout never assigns geographical coordinates without an explicit anchor.
import {placeKey,placeNames,locationScope} from './place-names.js';
import {isActionableNote} from './obligations.js';
import {placeKind} from './physical-atlas.js';
import {hash} from './state.js';
const norm = placeKey;

export function mapProjection(groups,names) {
    const nodes = new Map(), edges = [],layers=new Map(),memberships=new Map();
    const scopedRows=new Map(),scopeNames=new Map();
    const namedLayers=new Map();
    for (const record of groups.legend || []) {
        const scope=locationScope(record);
        const r=record.spatial,label=r?.area || record.mapArea;
        if (label && r?.layerId!=null && String(r.layerId).trim()) {
            const key=JSON.stringify([scope,placeKey(label)]);
            if (!namedLayers.has(key)) namedLayers.set(key,new Set());
            namedLayers.get(key).add(String(r.layerId));
        }
        if (!scope) continue;
        if (!scopedRows.has(scope)) scopedRows.set(scope,[]);
        scopedRows.get(scope).push({...record,...record.spatial});
    }
    for (const [scope,records] of scopedRows) scopeNames.set(scope,placeNames(records));
    const definitions=new Map(),objectRows=[],exitUpdates=[];
    const levelOf=r=>typeof r.floor==='string'?r.floor:r.level||'';
    function signature(r) {
        if(r.physicalId)return ['point',r.physicalId];
        if(r.building || r.sceneScope || levelOf(r))return ['local',norm(r.building||r.sceneScope),norm(levelOf(r))];
        return null;
    }
    for(const record of [...(groups.legend||[]),...groups.current,...groups.visited,...groups.place,...(groups.lastSeen||[])]) {
        const r=record.spatial,coord=r&&signature(r);
        if(!r?.place || !coord || r.type==='object')continue;
        const scope=locationScope(record);
        for(const label of [r.place,...(r.aliases||[]),...(r.physicalId?[r.physicalId]:[])]){
            const lookup=JSON.stringify([scope,norm(label)]);
            if(!definitions.has(lookup))definitions.set(lookup,new Map());
            definitions.get(lookup).set(JSON.stringify(coord),{coord,r});
        }
    }
    function labelKey(name,record,endpoint) {
        const scope=locationScope(record),resolver=scope?scopeNames.get(scope):names;
        let label=resolver?.key(name) || norm(name);
        const r=record.spatial || {},direct=endpoint && r[endpoint+'Id'];
        if(!direct && name!==r.place && (norm(name)===norm(r.building) || norm(name)===norm(r.town)) &&
            !definitions.has(JSON.stringify([scope,norm(name)])))return scope?JSON.stringify([scope,label]):label;
        let coord=direct?['point',direct]:r.place===name && r.type!=='object'?signature(r):null;
        if(!coord){
            const defs=[...(definitions.get(JSON.stringify([scope,norm(name)]))?.values()||[])];
            const floor=endpoint && r[endpoint+'Floor'] || levelOf(r);
            const match=defs.filter(v=>(!r.building || !v.r.building || norm(v.r.building)===norm(r.building)) &&
                (!floor || !v.r.floor || norm(v.r.floor)===norm(floor)));
            if(defs.length && !match.length && (r.building || floor))label=norm(name);
            if(match.length===1)coord=match[0].coord;
            else if(match.length>1 && name===r.building && match.some(v=>v.r.kind==='building' && v.r.physicalId===name))coord=['point',name];
            else if(r.building || r.sceneScope || floor)coord=['local',norm(r.building||r.sceneScope),norm(floor)];
        }
        if(coord)return JSON.stringify([scope,...coord,...(coord[0]==='local'?[label]:[])]);
        return scope?JSON.stringify([scope,label]):label;
    }
    function layerOf(record) {
        const r=record.spatial;
        if (!r?.area && !record.mapArea) return '';
        const rawLabel=r.area || record.mapArea;
        const label=r.building && !r.layerId && levelOf(r) && norm(rawLabel)===norm(levelOf(r))?r.building+' · '+rawLabel:rawLabel;
        const scope=locationScope(record),matches=namedLayers.get(JSON.stringify([scope,placeKey(label)]));
        // A prose row can name the same layer without its author's machine ID.
        // Resolve only one matching explicit ID in the very same source map.
        const id=r.layerId!=null && String(r.layerId).trim()?String(r.layerId):matches?.size===1?[...matches][0]:'';
        const key=JSON.stringify([scope,id?'id':'label',id||placeKey(label)]);
        if (!layers.has(key)) layers.set(key,{key,label,id,places:new Set(),source:record});
        else if (!layers.get(key).source.spatial?.layerId && r.layerId!=null) layers.get(key).source=record;
        return key;
    }
    for (const record of groups.legend || []) {
        const r=record.spatial,l=layerOf(record);
        if (!l || r.type!=='place' || !r.place) continue;
        const k=labelKey(r.place,record);
        if (!memberships.has(k)) memberships.set(k,new Set());
        memberships.get(k).add(l);
    }
    function node(name, record,layer,endpoint) {
        if (!name) return;
        const place=labelKey(name,record,endpoint),ambiguous=(memberships.get(place)?.size||0)>1,scope=locationScope(record);
        const explicit=record.spatial?.physicalId || endpoint && record.spatial?.[endpoint+'Id'] ||
            (scope && place.startsWith(JSON.stringify([scope,'point']).slice(0,-1)+','));
        const key=layer && ambiguous && !explicit?JSON.stringify([place,layer]):place;
        const resolver=scope?scopeNames.get(scope):names;
        const severalHomes=(definitions.get(JSON.stringify([scope,norm(name)]))?.size||0)>1;
        const rowSite=record.spatial?.building,defs=definitions.get(JSON.stringify([scope,norm(name)]));
        const foreignAlias=!!(rowSite && defs?.size && ![...defs.values()].some(d=>!d.r.building || norm(d.r.building)===norm(rowSite)));
        if (!nodes.has(key)) nodes.set(key, {key,name,scope,kind:placeKind(name),aliases:ambiguous||severalHomes||foreignAlias?[]:resolver?.labels(name)||[],
            people:[],groups:[],evidence:record,sources:[],objects:[]});
        const n=nodes.get(key);
        const r=record.spatial;
        if(r.type==='object' && name===r.place){if(r.building)n.building??=r.building;if(levelOf(r))n.floor??=levelOf(r);}
        const sourceKnowledge=record.mapFamiliar?({heard:'heard',visited:'visited',commute:'familiar'}[record.mapFamiliarity]||'familiar'):
            r.standing==='report'?'heard':r.standing==='plan'?'plan':record.mapLegend?'map':r.standing==='observed' && ['visit','position'].includes(r.type)?'visited':'seen';
        const rank={plan:0,heard:1,map:2,seen:3,familiar:4,visited:5};
        if(!n.knowledge || rank[sourceKnowledge]>rank[n.knowledge])n.knowledge=sourceKnowledge;
        if(name===r.place && r.type!=='object'){
            for(const field of ['kind','axis','town','building','floor','relativePosition','relativeTo','positionDescription','entryCondition','anonymous','hidden'])if(r[field])n[field]=r[field];
            if(r.physicalId && r.physicalId!==(n.canonical||''))n.canonical=r.physicalId;
            if(r.physicalId && norm(name)===norm(r.physicalId)){if(n.name!==name)n.aliases=[...new Set([...n.aliases,n.name])];n.name=name;}
            if(name!==n.name&&!n.aliases.includes(name))n.aliases.push(name);
        }else if(endpoint){
            if(r.building)n.building??=r.building;
            const level=r[endpoint+'Floor']||levelOf(r);
            if(level)n.floor??=level;
        }
        if (layer && !n.groups.includes(layer)) {n.groups.push(layer);layers.get(layer).places.add(key);}
        const same=s=>record.sourceType?s.source===record.source:s.mapLegend===record.mapLegend && !s.sourceType;
        if (record && n.sources.length<12 && !n.sources.some(same)) n.sources.push(record);
        if (record?.landmarkSource && n.sources.length<12 && !n.sources.some(s=>s.source===record.landmarkSource.source)) n.sources.push(record.landmarkSource);
        return n;
    }
    function edgeParts(r){
        const more={};
        for(const f of ['kind','fromSide','toSide','fromPort','toPort','fromFloor','toFloor','relativePosition','entryCondition','anonymous','hidden','appearance'])if(r[f])more[f]=r[f];
        if(r.reachable===false)more.reachable=false;
        if(Array.isArray(r.returnOptions))more.returnOptions=r.returnOptions;
        return more;
    }
    for (const record of groups.current) {
        const point = node(record.spatial.place, record);
        if (point && !point.people.includes(record.subject)) point.people.push(record.subject);
    }
    for (const record of groups.route) {
        const r = record.spatial;
        if(r.statusOnly){exitUpdates.push(record);continue;}
        const origin=record.routeOrigin || record;
        const from = node(r.from,origin,'','from'), to = node(r.to,origin,'','to');
        if (from && to) {
            const segment={...edgeParts(r),via:r.via,direction:r.direction,way:r.way,access:r.access||'unknown',evidence:record,origin:record.routeOrigin};
            if(r.through && r.via){
                const via=node(r.via,origin);
                if(via.key!==from.key)edges.push({...segment,from:from.key,to:via.key});
                if(via.key!==to.key)edges.push({...segment,from:via.key,to:to.key});
            }else edges.push({...segment,from:from.key,to:to.key});
        } else if (r.via) node(r.via, record);
    }
    for (const record of [...groups.visited,...groups.place,...(groups.lastSeen||[]),...(groups.object||[]),...(groups.objects||[])]) {
        if(record.spatial.type==='object'){objectRows.push(record);continue;}
        const n=node(record.spatial.place,record);
        if(n && (record.lastSeen || record.spatial.lastSeen || (groups.lastSeen||[]).includes(record))){
            (n.lastSeen||=[]).push({subject:record.subject,evidence:record});
        }
    }
    const hearsay=(groups.reported||[]).filter(record=>record.spatial.standing==='report' && record.spatial.place)
        .map(record=>({name:record.spatial.place,knowledge:'heard',evidence:record}));
    const edgeId=(a,b,via)=>JSON.stringify([[a,b].sort(),norm(via)]);
    const observed=new Set(edges.map(e=>edgeId(e.from,e.to,e.via)));
    const drawn=new Set();
    for (const record of groups.legend || []) {
        const r=record.spatial,layer=layerOf(record);
        if (r.type==='place') {
            const place=node(r.place,record,layer),relation=r.direction && r.from?'bearing':r.parent || (r.area && record.sourceType!=='atlas')?'area':'';
            if (place && r.aliases) place.aliases=[...new Set([...place.aliases,...r.aliases])];
            const anchor=relation && node(r.from || r.parent || r.area,record);
            if (place && anchor && anchor.key!==place.key) {
                if(relation==='area')place.parentKey=anchor.key;
                const id=JSON.stringify([anchor.key,place.key,relation,r.direction]);
                if (!drawn.has(id)) edges.push({from:anchor.key,to:place.key,relation,layer,standing:r.standing,direction:r.direction,evidence:record});
                drawn.add(id);
            }
            continue;
        }
        if(r.type==='object'){objectRows.push(record);continue;}
        if(r.statusOnly){exitUpdates.push(record);continue;}
        const from=node(r.from,record,layer,'from'),to=node(r.to,record,layer,'to');
        if (!from || !to || from.key===to.key) continue;
        const id=record.mapLayout?JSON.stringify(['layout',layer,from.key,to.key]):r.kind==='door'?
            JSON.stringify(['door',from.key,to.key,r.fromSide,r.toSide,r.fromPort,r.toPort]):edgeId(from.key,to.key,r.via);
        if (observed.has(id) || drawn.has(id)) continue;
        drawn.add(id);
        edges.push({from:from.key,to:to.key,via:r.via,way:r.way,direction:r.direction,layer,...edgeParts(r),
            ...(record.mapLayout?{relation:'layout'}:r.relation?{relation:r.relation}:{}),access:record.authoredAccess||'unknown',standing:r.standing,evidence:record});
    }
    const objectHomes=new Map();
    for(const record of objectRows.sort((a,b)=>(a.floor??a.sourceFloor??-1)-(b.floor??b.sourceFloor??-1)||(a.quoteStart??0)-(b.quoteStart??0))){
        const r=record.spatial,item=r.object||r.name;
        if(!item || !r.place)continue;
        const key=JSON.stringify([locationScope(record),r.building||r.sceneScope||'',norm(item)]);
        const home=node(r.place,record,layerOf(record));
        if(!objectHomes.has(key))objectHomes.set(key,new Map());
        const homes=objectHomes.get(key);
        if(r.relocated && homes.size===1 && !homes.has(home.key))homes.clear();
        homes.set(home.key,{name:item,position:r.position||r.placement||'',container:r.container||'',quote:record.quote,evidence:record,
            ...(r.hidden?{hidden:true}:{}),...(r.visibility?{sight:r.visibility}:{}),...(typeof r.movable==='boolean'?{movable:r.movable}:{})});
    }
    for(const homes of objectHomes.values())for(const [k,item] of homes)nodes.get(k).objects.push(item);
    const changed=new Set();
    for(const record of exitUpdates.sort((a,b)=>(b.sourceFloor??b.floor??-1)-(a.sourceFloor??a.floor??-1)||(b.quoteStart??0)-(a.quoteStart??0))){
        const r=record.spatial;
        const matches=edges.filter(e=>{
            if(e.relation || e.kind!=='door')return false;
            return [['from','fromSide'],['to','toSide']].some(([end,side])=>{
                const n=nodes.get(e[end]);
                return e[side]===r.fromSide && n && [n.name,...(n.aliases||[])].some(t=>norm(t)===norm(r.from)) &&
                    (!r.building || !n.building || norm(r.building)===norm(n.building)) && (!levelOf(r) || !n.floor || norm(levelOf(r))===norm(n.floor));
            });
        });
        if(matches.length===1 && !changed.has(matches[0])){
            matches[0].access=record.authoredAccess||r.access;matches[0].statusEvidence=record;
            if(r.entryCondition)matches[0].entryCondition=r.entryCondition;
            changed.add(matches[0]);
        }
    }
    return {nodes:[...nodes.values()],edges,hearsay,layers:[...layers.values()].map(({places,...l})=>({...l,places:[...places]}))};
}

const compass = ['n','ne','e','se','s','sw','w','nw'];
// Perspective alignment uses only already perceived places and doors. A
// reference-only name, room contents or source quote never enters this view.
export function alignPerspective(known,reference) {
    if(!known || !reference || known===reference || !known.nodes.length)return known;
    const mapped=new Map(),byKey=new Map(reference.nodes.map(n=>[n.key,n]));
    const titles=n=>[n.name,...(n.aliases||[])].map(norm);
    for(const n of known.nodes){
        if(n.anonymous)continue;
        const existing=byKey.get(n.key);
        if(existing){mapped.set(n.key,existing);continue;}
        const available=reference.nodes.filter(p=>titles(p).some(s=>titles(n).includes(s)) &&
            (!n.scope || n.scope===p.scope) && (n.scope===p.scope || (n.building && norm(n.building)===norm(p.building))) &&
            (!n.building || !p.building || norm(n.building)===norm(p.building)) && (!n.floor || !p.floor || norm(n.floor)===norm(p.floor)));
        if(available.length===1)mapped.set(n.key,available[0]);
    }
    for(const e of known.edges){
        if(!e.anonymous || !mapped.has(e.from) || !e.fromSide)continue;
        const from=mapped.get(e.from).key;
        const exits=reference.edges.filter(x=>!x.relation && !x.anonymous && x.kind==='door' &&
            ((x.from===from && x.fromSide===e.fromSide && (!e.fromPort || e.fromPort===x.fromPort)) ||
             (x.to===from && x.toSide===e.fromSide && (!e.fromPort || e.fromPort===x.toPort))));
        if(exits.length===1){
            const match=byKey.get(exits[0].from===from?exits[0].to:exits[0].from);
            if(match)mapped.set(e.to,match);
        }
    }
    if(!mapped.size)return known;
    // Keep the viewer's keys and names: they identify saved pins and must not
    // encode a hidden room name. The opaque physical anchor aligns geometry.
    const nodes=known.nodes.map(n=>{
        const p=mapped.get(n.key);
        if(!p)return n;
        return {...n,physicalAnchor:hash(p.key),...(n.kind==='corridor' && p.axis && n.axis?{axis:p.axis}:{})};
    });
    return {...known,nodes};
}

const bearings = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
const english = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export function routeBearing(direction, reverse = false) {
    const label = norm(direction).replace(/^(向|往|朝)|方$|[\s-]/gu,'');
    let index = bearings.indexOf(label);
    if (index < 0) index = english.indexOf(label);
    if (index < 0) index = compass.indexOf(label);
    return index < 0 ? '' : compass[(index + (reverse ? 4 : 0)) % 8];
}

export function uniqueNotes(items) {
    const seen = new Set();
    return items.filter(n => {
        const key = n.key || JSON.stringify([n.source || n.id, n.subject, n.target || '', n.quote || n.value, n.display || n.kind, n.spatial, n.phase]);
        if (seen.has(key)) return false;
        seen.add(key);return true;
    });
}

export function overviewRows(groups,viewer,sceneFacts={}) {
    const byGroup = new Map(groups.map(g=>[g.title,g.items || []]));
    const take = (...titles) => titles.flatMap(title=>byGroup.get(title) || []);
    const present = take('眼前','所在与在场');
    const identity = n=>n?.spatial?.place || n?.value || n?.quote;
    const ledger = sceneFacts?.locations?.find(g=>g.title==='当前位置')?.items || [];
    const located = present.filter(n=>n.kind==='地点' && n.current!==false &&
        (n.spatial?.type==='position' || (!n.spatial && /所在|位置|current (location|position)/iu.test(n.slot || ''))));
    const ownPlace = sceneFacts?.atlas?.nodes.find(n=>n.people.includes(viewer));
    const scene=sceneFacts?.sceneAt;
    const here = scene?scene.here?.note:[...ledger,...located].find(n=>n.subject===viewer) || ownPlace?.evidence;
    const witnessed = present.filter(n=>n.kind==='在场' && n.current!==false && n.mode!=='end' &&
        !/离开|已离场|不在场|left|absent/iu.test(n.value || n.quote || ''));
    const colocated = here?.spatial?.place ? ledger.filter(n=>n.spatial?.place===here.spatial.place) : [];
    const people = scene?scene.present||[]:[...new Set([...(sceneFacts?.people || []),...witnessed.map(n=>n.subject),...(ownPlace?.people || []),...colocated.map(n=>n.subject)].filter(Boolean))];
    const changed = uniqueNotes(take('本轮变化','最近发生','眼前')).find(n=>n.id!==here?.id);
    const pending = uniqueNotes(take('近期约定','自己的安排','未完的事','本轮变化')).find(isActionableNote);
    return [
        {label:'当前位置',items:here?[here]:[],value:scene?scene.here?.place:identity(here)},
        {label:'在场人物',items:scene?(scene.positions||[]).filter(r=>people.includes(r.subject)&&r.note).slice(0,1).map(r=>r.note):(witnessed.length?witnessed:colocated).slice(0,1),value:people.join(' · ')},
        {label:'刚刚发生',items:changed?[changed]:[]},
        {label:'待处理',items:pending?[pending]:[]}
    ];
}
