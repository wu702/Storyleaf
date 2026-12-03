import {routeBearing} from './map-projection.js';
import {hash} from './state.js';

const directions={n:[0,-1],ne:[1,-1],e:[1,0],se:[1,1],s:[0,1],sw:[-1,1],w:[-1,0],nw:[-1,-1]};
const opposite={n:'s',ne:'sw',e:'w',se:'nw',s:'n',sw:'ne',w:'e',nw:'se'};
const at=(x,y)=>({x,y});

export function walkableEdge(edge) {
    return !edge.relation && edge.kind!=='transit' && edge.from!==edge.to && edge.standing!=='plan';
}
export function floorToken(node) {
    return node?.floor || (node?.kind==='floor'?node.name:'') || '';
}
export function differentFloors(a,b) {
    return !!(floorToken(a) && floorToken(b) && floorToken(a)!==floorToken(b)) ||
        !!(a?.building && b?.building && a.building!==b.building);
}
export function axisOf(node) {
    return ({ew:'ew','e-w':'ew','east-west':'ew','东西':'ew',ns:'ns','n-s':'ns','north-south':'ns','南北':'ns'})[node.axis] || '';
}
export function edgeHeading(edge) {
    const a=routeBearing(edge.fromSide),b=routeBearing(edge.toSide,true),d=routeBearing(edge.direction);
    // Door sides describe the two ends of a route; unlike facing directions,
    // they can agree only after reversing the far end. Turns with unspecified
    // geometry stay in the exit list with both pieces of evidence intact.
    const headings=[a,b,d].filter(Boolean);
    return new Set(headings).size===1?headings[0]:'';
}
export function directionAt(edge,key) {
    const h=edgeHeading(edge);
    return key===edge.from?h:opposite[h] || '';
}
export function hasEstablishedLayout(edge) {
    const direct=!edge.via || edge.evidence?.spatial?.through || ['door','passage','stairs'].includes(edge.kind);
    if(edge.standing==='plan' || (edge.standing==='report' && edge.physical!==true)) return false;
    return edge.relation==='bearing' || (walkableEdge(edge) && direct);
}
const norm=v=>String(v||'').trim().normalize('NFKC').toLowerCase();
const placeMatches=(node,place)=>[node.name,...(node.aliases||[])].some(s=>norm(s)===norm(place));
export function hierarchicalPlaces(nodes) {
    const keys=new Map(nodes.map(n=>[n.key,n])),buildings=new Map();
    const address=(n,name)=>JSON.stringify([n.scope||'',norm(name)]);
    for(const n of nodes) if(n.kind==='building') {
        const key=address(n,n.name);
        buildings.set(key,buildings.has(key)?null:n);
    }
    return nodes.map(n=>{
        let town=n.town,building=n.building,floor=n.floor,owner=keys.get(n.parentKey);
        const seen=new Set([n.key]);
        while(owner && !seen.has(owner.key)) {
            seen.add(owner.key);
            town ||= owner.town || (owner.kind==='town'?owner.name:'');
            building ||= owner.building || (owner.kind==='building'?owner.name:'');
            floor ||= floorToken(owner);
            owner=keys.get(owner.parentKey);
        }
        if(!town && building) {
            const home=buildings.get(address(n,building)),parent=keys.get(home?.parentKey);
            town=home?.town || (parent?.kind==='town'?parent.name:'');
        }
        if(town===n.town && building===n.building && floor===n.floor)return n;
        return {...n,town:town||'',building:building||'',floor:floor||''};
    });
}
export function scenePlace(nodes,viewer,here,sceneKnown=false) {
    const inhabited=nodes.filter(n=>n.people?.includes(viewer));
    if (!here) return sceneKnown?undefined:(inhabited.length===1?inhabited[0]:undefined);
    const place=here.place || here.spatial?.place;
    const key=here.placeKey || here.nodeKey;
    if (key) {
        const n=nodes.find(n=>n.key===key);
        if (n) return n;
    }
    if(here.physicalAnchor) {
        const linked=nodes.filter(n=>(n.physicalAnchor || hash(n.key))===here.physicalAnchor);
        if(linked.length===1) return linked[0];
    }
    const exact=inhabited.filter(n=>placeMatches(n,place));
    if (exact.length===1) return exact[0];
    const best=nodes.filter(n=>placeMatches(n,place) && (!here.building || !n.building || here.building===n.building) &&
        (!here.mapScope || !n.scope || here.mapScope===n.scope) &&
        (!here.level || !floorToken(n) || here.level===floorToken(n)));
    return best.length===1?best[0]:undefined;
}
export function mapArea(nodes,current,scope,edges) {
    if (!current || scope==='all') return nodes;
    let matches;
    if (scope==='near') {
        const included=new Set([current.key]);
        for (const e of edges) {
            if (!walkableEdge(e) && e.relation!=='bearing') continue;
            if (e.from===current.key) included.add(e.to);
            if (e.to===current.key) included.add(e.from);
        }
        matches=nodes.filter(n=>included.has(n.key));
    } else if (scope==='floor') {
        matches=nodes.filter(n=>floorToken(n)===floorToken(current) && n.building===current.building && n.scope===current.scope);
    } else if (scope==='building') {
        const building=current.building || (current.kind==='building'?current.name:'');
        matches=nodes.filter(n=>building && (n.building===building || n.name===building) && n.scope===current.scope);
    } else if (scope==='town') {
        const town=current.town || (current.kind==='town'?current.name:'');
        matches=nodes.filter(n=>town && (n.town===town || n.name===town) && n.scope===current.scope);
    }
    return matches?.length?matches:[current];
}
function shape(node) {
    const axis=axisOf(node);
    if (axis==='ew') return {rx:81,ry:6,axis};
    if (axis==='ns') return {rx:6,ry:61,axis};
    if (node.kind==='junction') return {rx:7,ry:7};
    return {rx:39,ry:17};
}
function portAt(node,side,position) {
    const {rx,ry,axis}=shape(node),[dx,dy]=directions[side] || [0,0];
    const port=routeBearing(position);
    const middle=['middle','mid','center'].includes(position),end=['end','start'].includes(position);
    if(axis==='ew') {
        if(end && !dx) return;
        return at(middle?0:port==='w'?-rx:port==='e'?rx:dx*rx,dy*ry);
    }
    if(axis==='ns') {
        if(end && !dy) return;
        return at(dx*rx,middle?0:port==='n'?-ry:port==='s'?ry:dy*ry);
    }
    return at(dx*rx,dy*ry);
}
function constraint(edge,a,b) {
    const h=edgeHeading(edge);
    if (differentFloors(a,b) || !hasEstablishedLayout(edge)) return;
    if(!h) {
        const corridor=axisOf(a) && b.kind==='junction'?a:axisOf(b) && a.kind==='junction'?b:null;
        if(!corridor)return;
        const slot=corridor===a?edge.fromPort:edge.toPort;
        const along=axisOf(corridor)==='ew'?['w','e']:['n','s'];
        if(!['middle','mid','center',...along].includes(slot))return;
        const joint=portAt(corridor,'',slot);
        const p=corridor===a?joint:at(0,0),q=corridor===a?at(0,0):joint;
        return {p,q,joint:true,dx:p.x-q.x,dy:p.y-q.y};
    }
    const p=portAt(a,h,edge.fromPort),q=portAt(b,opposite[h],edge.toPort);
    if(!p || !q)return;
    const [dx,dy]=directions[h];
    const gap=edge.relation==='bearing'?49:(axisOf(a) && axisOf(b)) || a.kind==='junction' || b.kind==='junction'?13:25;
    const sa=shape(a),sb=shape(b);
    const offsetX=p.x+dx*gap-q.x,offsetY=p.y+dy*gap-q.y;
    // A west-facing door can begin in the middle of a long corridor. Keep its
    // documented contact there and leave enough room for the destination label.
    return {p,q,h,dx:dx?dx*Math.max(dx*offsetX,sa.rx+sb.rx+gap):offsetX,
        dy:dy?dy*Math.max(dy*offsetY,sa.ry+sb.ry+gap):offsetY};
}
function unsited(node,side,port,counts) {
    if(port || !(counts.get(node.key)>1))return false;
    return axisOf(node)==='ew'?['n','s'].includes(side):axisOf(node)==='ns' && ['e','w'].includes(side);
}
const overlaps=(a,b)=>Math.abs(a.x-b.x)<a.rx+b.rx+3 && Math.abs(a.y-b.y)<a.ry+b.ry+3;

/** Cardinal positions are reconstructed only inside a constrained component.
 * A separate unplaced collection preserves places and doors whose position in
 * this slice cannot be inferred. Sizes are schematic, without a distance scale. */
export function northMapLayout(nodes,edges,focus) {
    const byKey=new Map(nodes.map(n=>[n.key,n]));
    if(!byKey.has(focus)) return {points:[],links:[],unplaced:nodes};
    const neighbours=new Map(nodes.map(n=>[n.key,[]]));
    const constraints=[],joints=new Map(),attachmentCounts=new Map();
    for(const e of edges) {
        if(!walkableEdge(e) || !byKey.has(e.from) || !byKey.has(e.to))continue;
        for(const key of [e.from,e.to]) if(axisOf(byKey.get(key))) attachmentCounts.set(key,(attachmentCounts.get(key)||0)+1);
    }
    for(const edge of edges) {
        const a=byKey.get(edge.from),b=byKey.get(edge.to);
        if(!a || !b || a.key===b.key) continue;
        // A single local door can frame the visible stretch of corridor.
        // On a longer plan, do not align an unlocated side door with the
        // middle junction or another door whose slot was recorded.
        const heading=edgeHeading(edge);
        if(unsited(a,edge.fromSide||heading,edge.fromPort,attachmentCounts) ||
            unsited(b,edge.toSide||opposite[heading],edge.toPort,attachmentCounts)) continue;
        const c=constraint(edge,a,b);
        if(!c) continue;
        if(c.joint) {
            const junction=a.kind==='junction'?a:b,corridor=a===junction?b:a;
            if(!joints.has(junction.key)) joints.set(junction.key,new Set());
            joints.get(junction.key).add(corridor.key);
        }
        neighbours.get(a.key).push({next:b,dx:c.dx,dy:c.dy});
        neighbours.get(b.key).push({next:a,dx:-c.dx,dy:-c.dy});
        constraints.push({edge,c});
    }
    // A stable traversal gives a component the same layout when the reader
    // follows a doorway or when story movement moves the camera to another node.
    const component=new Set([focus]);
    for(const key of component) for(const {next} of neighbours.get(key)) component.add(next.key);
    const anchor=key=>byKey.get(key).physicalAnchor || hash(key);
    const compare=(a,b)=>anchor(a)<anchor(b)?-1:anchor(a)>anchor(b)?1:0;
    const root=[...component].sort(compare)[0],positions=new Map([[root,at(0,0)]]);
    for(const [key,p] of positions) {
        for(const v of neighbours.get(key).sort((a,b)=>compare(a.next.key,b.next.key))) {
            if(!positions.has(v.next.key)) positions.set(v.next.key,at(p.x+v.dx,p.y+v.dy));
        }
    }
    const origin=positions.get(focus),points=[];
    const order=[focus,...[...positions.keys()].filter(k=>k!==focus).sort(compare)];
    for(const key of order) {
        const node=byKey.get(key),p=positions.get(key);
        const point={node,x:p.x-origin.x,y:p.y-origin.y,...shape(node)};
        if(!points.some(other=>overlaps(other,point) && !joints.get(key)?.has(other.node.key) && !joints.get(other.node.key)?.has(key))) points.push(point);
    }
    const plotted=new Map(points.map(p=>[p.node.key,p]));
    const links=[];
    for(const {edge,c} of constraints) {
        if (!walkableEdge(edge)) continue;
        const a=plotted.get(edge.from),b=plotted.get(edge.to);
        if(!a || !b) continue;
        // In a cycle, another constraint can reach the same destination at a
        // different distance. Draw only a link that leaves both documented sides.
        const start=at(a.x+c.p.x,a.y+c.p.y),end=at(b.x+c.q.x,b.y+c.q.y);
        if(c.joint) {
            if(start.x===end.x && start.y===end.y) links.push({edge,from:a,to:b,start,end,joint:true});
            continue;
        }
        const [dx,dy]=directions[c.h],vx=end.x-start.x,vy=end.y-start.y;
        if ((dx===0?vx!==0:Math.sign(vx)!==dx) || (dy===0?vy!==0:Math.sign(vy)!==dy)) continue;
        links.push({edge,from:a,to:b,start,end});
    }
    return {points,links,unplaced:nodes.filter(n=>!plotted.has(n.key))};
}
