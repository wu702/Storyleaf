import {hash} from './state.js';
import {placeKey} from './place-names.js';
import {objectVisibility} from './space-features.js';

const equal=(a,b)=>placeKey(a)===placeKey(b);
const matches=(n,s)=>[n.name,...(n.aliases||[])].some(label=>equal(label,s));
const compatible=(n,place)=>!(place.building && n.building && !equal(place.building,n.building)) &&
    !((place.level||place.floorName) && n.floor && !equal(place.level||place.floorName,n.floor));
const opposite={e:'w',w:'e',n:'s',s:'n'};
const directionName={zh:{e:'东',w:'西',n:'北',s:'南'},en:{e:'east',w:'west',n:'north',s:'south'}};
const geometric=new Set(['door','passage','stairs']);

const directions={'东':'e','西':'w','北':'n','南':'s',east:'e',west:'w',north:'n',south:'s'};
export function doorReports(rows,viewer,positionsAt,allows) {
    const reports=[];
    const name=(p,row)=>p==='我'||p==='I'?row.name:p.trim();
    for(const row of rows){
        if(!row || !/门|door/iu.test(row.text) || !/说|告诉|耳语|said|told|whispered/iu.test(row.text))continue;
        const pattern=/([\p{Script=Han}·]{1,15}?)(?:单独|私下|悄悄)?(?:对|向|告诉)([\p{Script=Han}·]{1,15}?)(?:低声|轻声)?(?:说道|说|耳语|道)?[：:,，]\s*[“「"]([^”」"]+)[”」"]|([\p{L}’'-]+) (?:said to|told|whispered to) ([\p{L}’'-]+)[,:]\s*["“]([^"”]+)["”]/giu;
        for(const utterance of row.text.matchAll(pattern)){
            const sender=name(utterance[1]||utterance[4],row),listener=name(utterance[2]||utterance[5],row),spoken=utterance[3]||utterance[6];
            if(!equal(listener,viewer) && !equal(sender,viewer))continue;
            const start=utterance.index+utterance[0].indexOf(spoken);
            if(!allows(row,viewer,start,spoken.length)||/[?？]|听说.{0,4}也许|并非|不通往|\b(?:if|not|might)\b/iu.test(spoken))continue;
            const zh=/^(?:在)?(?:(.{1,22}?(?:房间|走廊|长廊|门厅|玄关|客厅|书房|大厅))(?:的|内的)?)?(?:这(?:一)?扇|那扇)?(?:中段|尽头)?([东西南北])(?:边|侧|面)?(?:的)?(?:木门|房门|门)(?:后面|后|里面)?(?:通往|通向|就是|是|开向)([^。！；，]{1,32})/u.exec(spoken);
            const en=/^(?:the |this |that )?(north|south|east|west)(?:ern)? (?:wooden |plain )?door(?: (?:in|of) (?:the )?(.+?))? (?:leads to|opens into|is (?:the door )?to) (?:the )?([^.!?;,]{1,44})/iu.exec(spoken);
            if(!zh&&!en)continue;
            const room=zh?zh[1]:en[2],side=directions[(zh?zh[2]:en[1]).toLowerCase()],destination=(zh?zh[3]:en[3]).trim();
            const current=positionsAt(row.index,viewer),from=room||current?.place;
            if(!from || (!room && (!current || !current.present?.includes(sender) || !current.present?.includes(listener))))continue;
            reports.push({from,side,destination,sender,listener,source:row.id,sourceRevision:row.rev,quote:spoken,
                ...(current?.building?{building:current.building}:{}),...(current?.level?{level:current.level}:{})});
        }
    }
    return reports;
}

function uniquePlace(nodes,where) {
    if(where.unresolvedOwner)return null;
    const ownerMatch=n=>{
        if(!where.roomOwner)return false;
        const owner=placeKey(where.roomOwner),roomType=placeKey(where.roomType||'room');
        const nouns=/书房|study/iu.test(roomType)?['书房','study']:['房间','卧室','room','bedroom'];
        return [n.name,...(n.aliases||[])].some(raw=>{
            const label=placeKey(raw).replaceAll('’',"'");
            return nouns.some(noun=>label===owner+'的'+noun || label===owner+noun || label===owner+"'s "+noun);
        });
    };
    const matchesHere=nodes.filter(n=>(matches(n,where.place)||ownerMatch(n))&&compatible(n,where) && !n.hidden);
    if(where.roomOwner){
        const exact=matchesHere.filter(n=>equal(n.name,where.place)&&ownerMatch(n));
        if(exact.length===1)return exact[0];
    }
    if(matchesHere.length===1)return matchesHere[0];
    const qualified=matchesHere.filter(n=>where.building && equal(n.building,where.building) && (!where.level || equal(n.floor,where.level)));
    return qualified.length===1?qualified[0]:null;
}
export function namedRoomMatch(nodes,where){
    const place=where?.place||'',owner=where?.roomOwner;
    if(!owner || where.unresolvedOwner)return null;
    return uniquePlace(nodes,{...where,place});
}
function sideAt(edge,origin){return edge.from===origin?edge.fromSide||opposite[edge.toSide]:edge.toSide||opposite[edge.fromSide];}
function inferredPort(e,origin){return e.from===origin?e.fromPort:e.toPort;}
function doorLabel(edge,side,port,en){
    const label=directionName[en?'en':'zh'][side]||'';
    const finish=edge.appearance||'';
    const feature=finish && !/隐藏|暗|密|锁|closed|locked|secret|hidden|concealed/iu.test(finish)?finish:'';
    const part=port==='middle'?(en?'middle':'中段'):port==='end'?(en?'end':'尽头'):directionName[en?'en':'zh'][port]||'';
    if(edge.kind==='stairs')return en?[label,'stairs'].filter(Boolean).join(' '):label+'侧楼梯'.replace(/^侧/u,label?'侧':'');
    if(edge.kind==='passage')return en?[label,'passage'].filter(Boolean).join(' '):label+(label?'侧通道':'通道');
    if(en)return [label,feature,'door'].filter(Boolean).join(' ')+(part?' at the '+part:'');
    return (part||'')+(label?label+'侧':'')+feature+'门';
}
const endpoint=(edge,key)=>edge.from===key?edge.to:edge.from;
// An unqualified live position can be pinned to a bound authored place only
// when its literal name and all available qualifiers select one physical site.
export function mergeReferenceAnchors(graph,physical){
    const master=new Map(graph.nodes.map(n=>[n.key,n])),remap=new Map();
    for(const n of graph.nodes){
        if(n.scope || !n.people?.length)continue;
        const target=uniquePlace(physical.nodes,{place:n.name,building:n.building,level:n.floor});
        if(!target || n.key===target.key || !master.has(target.key))continue;
        const canonical=master.get(target.key);
        const objects=new Map((canonical.objects||[]).map(o=>[placeKey(o.name),o]));
        for(const o of n.objects||[])objects.set(placeKey(o.name),o);
        master.set(target.key,{...canonical,people:[...new Set([...canonical.people,...n.people])],objects:[...objects.values()],
            sources:[...(canonical.sources||[]),...(n.sources||[])]});
        master.delete(n.key);remap.set(n.key,target.key);
    }
    if(!remap.size)return graph;
    const resolve=k=>remap.get(k)||k,seen=new Set(),edges=[];
    for(const e of graph.edges){
        const from=resolve(e.from),to=resolve(e.to),id=JSON.stringify([from,to,e.via,e.kind,e.relation,e.fromSide,e.fromPort,e.toSide,e.toPort]);
        if(from===to||seen.has(id))continue;
        seen.add(id);edges.push({...e,from,to});
    }
    return {...graph,nodes:[...master.values()],edges,layers:graph.layers.map(l=>({...l,places:[...new Set(l.places.map(resolve))]}))};
}

function learnedEdge(known,here,far,side,port) {
    for(const edge of known.edges){
        if(edge.relation || edge.standing==='plan')continue;
        const ends=[['from','to'],['to','from']];
        for(const [origin,dest] of ends){
            const a=known.byKey.get(edge[origin]),b=known.byKey.get(edge[dest]);
            if(!a||!b||!matches(a,here.name)||!compatible(a,here)||!matches(b,far.name)||!compatible(b,far))continue;
            const knownSide=sideAt(edge,a.key),knownPort=inferredPort(edge,a.key);
            if((side&&knownSide&&side!==knownSide)||(port&&knownPort&&port!==knownPort))continue;
            return {edge,dest:b};
        }
    }
}
function perceiveActions(kind,access,reachable){
    const actions=['look'];
    if(reachable===false)return actions;
    actions.push('approach');
    if(kind==='door'){
        actions.push('knock');
        if(access!=='blocked')actions.push('tryOpen');
    }
    if(access==='open')actions.push('pass');
    return actions;
}
function receipt(here,label) {
    return {id:'perceived/'+hash(here.source+'/'+here.sourceRevision+'/'+label),source:here.source,sourceRevision:here.sourceRevision,
        kind:'地点',quote:label,value:label,sceneOnly:true,sensory:true,known:[here.subject]};
}
function actorFixtures(known,viewer) {
    const places=known.nodes.filter(n=>n.knowledge==='familiar').map(n=>n.name);
    const routes=known.edges.filter(e=>e.standing==='familiar'&&(!e.relation||e.relation==='itinerary')).map(e=>({
        from:known.byKey.get(e.from)?.name,to:known.byKey.get(e.to)?.name,...(e.via?{via:e.via}:{}),
        ...(e.returnOptions?.length?{returnOptions:e.returnOptions}:{})})).filter(r=>r.from&&r.to);
    const households=[];
    for(const n of known.nodes)for(const note of n.sources||[]){
        if(note.mapFamiliarity!=='residence' || !note.known?.includes(viewer) || note.spatial.type!=='place')continue;
        const q=note.quote||'',english=/\blives? (?:in|at) .+? with (?:my|his|her|their) (?:own )?parents\b|\blives? with (?:my|his|her|their) (?:own )?parents (?:in|at)\b/iu;
        if(!/(?:与|和)(?:自己(?:的)?)?父母(?:同住在|同住于|住在|同住)/u.test(q) && !english.test(q))continue;
        const home=note.spatial.building || note.spatial.place;
        if(q.includes(home) && !households.some(h=>equal(h.home,home)))households.push({resident:viewer,home,relations:['parents']});
    }
    return {places:[...new Set(places)],routes,households};
}
function currentAccess(edge,here,scene,side,port,similar){
    // The chat can supersede the installed layout. A status must describe
    // the same room/side. A second door on that side requires a port.
    const updates=(scene.exitStates||[]).filter(n=>matches(here,n.from||'') &&
        (!n.building||!here.building||equal(n.building,here.building)) && n.fromSide===side &&
        (n.fromPort?port===n.fromPort:similar===1));
    const recent=updates.at(-1);
    return recent?.access||edge.access||'unknown';
}
export function perspectiveAt(knownAtlas,reference,scene,viewer){
    const known={...knownAtlas,byKey:new Map(knownAtlas.nodes.map(n=>[n.key,n]))};
    const familiar=actorFixtures(known,viewer),here=scene?.here;
    const surroundings={place:here?.place||'',exits:[],objects:[]};
    const hearsay=[...(knownAtlas.hearsay||[]),...(scene?.doorReports||[]).map(r=>({name:r.destination,knowledge:'heard',evidence:r}))];
    if(!here)return {atlas:{...knownAtlas,hearsay},surroundings,familiar};
    const anchor=uniquePlace(reference?.nodes||[],here);
    const home=knownAtlas.nodes.find(n=>n.people?.includes(viewer)&&matches(n,here.place)&&compatible(n,here)) ||
        uniquePlace(knownAtlas.nodes,here);
    if(!home)return {atlas:knownAtlas,surroundings,familiar};
    const nodes=knownAtlas.nodes.map(n=>n.key===home.key?{...n,objects:[...(n.objects||[])]}:n),byKey=new Map(nodes.map(n=>[n.key,n]));
    const current=byKey.get(home.key),edges=[...knownAtlas.edges];
    const layouts=new Map((reference?.nodes||[]).map(n=>[n.key,n]));
    const en=!/\p{Script=Han}/u.test(here.place);
    if(anchor){
        current.physicalAnchor=hash(anchor.key);
        if(anchor.axis)current.axis=anchor.axis;
        for(const e of reference.edges){
            if(e.relation || e.hidden || !geometric.has(e.kind) || ['plan','report'].includes(e.standing) || (e.from!==anchor.key&&e.to!==anchor.key))continue;
            const far=layouts.get(endpoint(e,anchor.key));
            if(!far||far.hidden)continue;
            const side=sideAt(e,anchor.key),port=inferredPort(e,anchor.key);
            // A generic area connection does not establish that its endpoint
            // is visible from this room.
            if(!side && !port && e.kind==='passage' && !['corridor','junction','stairs'].includes(far.kind))continue;
            const learn=learnedEdge(known,anchor,far,side,port);
            const competing=reference.edges.filter(x=>!x.relation && !x.hidden && (x.from===anchor.key||x.to===anchor.key) &&
                sideAt(x,anchor.key)===side);
            const report=competing.length===1?(scene.doorReports||[]).filter(v=>matches(anchor,v.from) && compatible(anchor,v) && v.side===side).at(-1):null;
            const label=doorLabel(e,side,port,en);
            const access=currentAccess(e,anchor,scene,side,port,competing.length);
            const actions=perceiveActions(e.kind,access,e.reachable);
            const basis=learn?(learn.edge.standing==='familiar'?'familiar':'seen'):report?'reported':'seen';
            const destination=learn?.dest.name||report?.destination;
            const family=learn && destination && /父母(?:的)?(?:房间|卧室|房)|\bparents?['’]?s? (?:room|bedroom)\b/iu.test(destination) &&
                familiar.households.find(h=>equal(h.home,anchor.building));
            const sensed={label,kind:e.kind,...(side?{side}:{}),...(port?{port}:{}),access,actions,basis,
                ...(destination?{destination}:{}),
                ...(report && equal(report.destination,destination)?{report:{speaker:report.sender,listener:report.listener}}:{}),
                ...(family?{owner:{relation:'parents',of:viewer}}:{})};
            surroundings.exits.push(sensed);
            const proof=receipt(here,label);
            const old=learn?.dest||knownAtlas.nodes.find(n=>n.anonymous && n.physicalAnchor===hash(far.key));
            const k=old?.key||'visible/'+hash([viewer,anchor.key,far.key,side,port,e.evidence?.id].join('|'));
            if(!byKey.has(k)){
                const n={key:k,name:destination||label,scope:current.scope,kind:e.kind==='stairs'?'stairs':'door',anonymous:!destination,physicalAnchor:hash(far.key),
                    aliases:[],people:[],groups:[...(current.groups||[])],sources:[proof],evidence:proof,objects:[],knowledge:report?'heard':'seen',visibility:'current',
                    ...(current.floor?{floor:current.floor}:{}),...(current.building?{building:current.building}:{})};
                nodes.push(n);byKey.set(k,n);
            }
            const ordinary=learn?.edge;
            const index=ordinary?edges.indexOf(ordinary):-1;
            const outgoing=ordinary?.from===current.key;
            const eye={from:current.key,to:k,fromSide:side,fromPort:port,toSide:opposite[side],way:e.way==='both'?'both':'forward',
                kind:e.kind,access,visibility:'current',sensoryOrigin:basis,actions,destinationKnown:!!destination,anonymous:!destination,standing:learn?.edge.standing||'observed',evidence:proof};
            // Preserve the exact declared side/port of an already learned
            // door; the presentation receives no master source or hidden label.
            if(index>=0 && (outgoing||ordinary.to===current.key))edges[index]={...ordinary,access,visibility:'current',actions,destinationKnown:true,sensoryOrigin:basis};
            else if(!edges.some(x=>x.from===eye.from && x.to===eye.to && x.fromSide===eye.fromSide && x.fromPort===eye.fromPort))edges.push(eye);
        }
    }
    const supplied=new Map();
    for(const obj of anchor?.objects||[]){
        const concealed=obj.hidden||obj.sight==='hidden'||objectVisibility(obj.quote||'',obj.position)==='hidden';
        if(concealed && obj.container && !/藏在|暗格|夹层|秘密|secret|concealed compartment|false bottom/iu.test(obj.container)){
            const name=obj.container.replace(/^(?:闭合的|关着的|关上的|锁着的|上锁的|密封的|不透明的|带盖的|the |an? |closed |locked |opaque |sealed )/iu,'').trim();
            if(name && !supplied.has(placeKey(name)))supplied.set(placeKey(name),{name,position:'',sight:'visible'});
        }
        supplied.set(placeKey(obj.name),obj);
    }
    for(const item of scene.worldObjects||[]){
        if(!item.object || !item.position || !equal(item.place,here.place) || (here.building && item.building && !equal(here.building,item.building)) ||
            (here.level && item.floor && !equal(here.level,item.floor)))continue;
        supplied.set(placeKey(item.object),{name:item.object,position:item.position,container:item.container||'',movable:item.movable,
            sight:item.visibility||objectVisibility('',item.position),hidden:!!item.hidden});
    }
    for(const obj of current.objects||[])supplied.set(placeKey(obj.name),obj);
    for(const obj of supplied.values()){
        const moved=(scene.worldObjects||[]).filter(o=>equal(o.object,obj.name)&&o.relocated &&
            (!anchor?.building||!o.building||equal(anchor.building,o.building))).at(-1);
        if(moved && !equal(moved.place,here.place) && (reference?.nodes||[]).filter(n=>n.objects?.some(it=>equal(it.name,obj.name))).length<=1)continue;
        let sight=obj.hidden?'hidden':obj.sight||objectVisibility(obj.quote||'',obj.position);
        const containerName=(obj.container||'').replace(/^(?:闭合的|关着的|关上的|锁着的|上锁的|密封的|不透明的|带盖的|the |an? |closed |locked |opaque |sealed )/iu,'').trim();
        if(containerName && !obj.hidden && !/夹层|暗格|盒中盒|false bottom|hidden compartment/iu.test(obj.quote||'')){
            const lid=(scene.worldObjects||[]).filter(o=>o.containerState && equal(o.object,containerName) && equal(o.place,here.place) &&
                (!o.building || !here.building || equal(o.building,here.building))).at(-1);
            if(lid)sight=lid.containerState==='open'?'visible':'hidden';
        }
        if(sight==='hidden')continue;
        const actions=['look'];
        if(sight!=='lookOnly'){actions.push('touch');if(obj.movable===true)actions.push('move');}
        const item={name:obj.name,position:obj.position||'',...(obj.container?{container:obj.container}:{}),actions};
        surroundings.objects.push(item);
        const visible={...item,visibility:'current',origin:'seen',evidence:receipt(here,[obj.name,obj.position].filter(Boolean).join(' · '))};
        const index=current.objects.findIndex(n=>equal(n.name,obj.name));
        if(index>=0)current.objects[index]=visible;else current.objects.push(visible);
    }
    return {atlas:{...knownAtlas,nodes,edges,hearsay},surroundings,familiar};
}
