import {axisOf,directionAt,differentFloors,floorToken,walkableEdge} from './north-map.js';

const status={open:'已通行',blocked:'已封闭',conditional:'有条件通行',unknown:'通行待确认'};
const provenance={map:'图示路线',familiar:'平常走法',plan:'规划路线',report:'转述路线',reported:'转述路线',observed:'亲历走法'};
const placeKnowledge={heard:'只闻其名',report:'听人提及',reported:'听人提及',seen:'亲眼所见',observed:'亲眼所见',visited:'曾经到访',familiar:'日常熟悉',regular:'日常熟悉',map:'图上所见'};
const bearings={n:'北',ne:'东北',e:'东',se:'东南',s:'南',sw:'西南',w:'西',nw:'西北'};
function el(tag,cls,text) {
    const n=document.createElement(tag);
    if(cls) n.className=cls;
    if(text!=null) n.textContent=text;
    return n;
}
function action(label,fn) {
    const b=el('button','tw-map-destination',label);
    b.type='button';b.onclick=fn;return b;
}
function portName(value,t) {
    const labels={e:'东端',w:'西端',n:'北端',s:'南端',middle:'中段',mid:'中段',center:'中段',start:'起点',end:'尽头'};
    return value?t(labels[value]||value):'';
}
function sideName(value,t) {
    return value && bearings[value]?t('{side}侧',{side:t(bearings[value])}):'';
}
function knownAs(node) {
    return placeKnowledge[node.knowledge] || placeKnowledge[node.evidence?.spatial?.standing] || '';
}
function facts(line,sourceLink,record) {
    const proof=sourceLink(record?.evidence||record);
    if(proof) line.append(proof);
}
const actionNames={look:'观察',approach:'靠近',knock:'敲门',tryOpen:'试着开门',pass:'通过',touch:'触碰'};
function actionText(actions,t) {
    return [...new Set(actions||[])].map(v=>actionNames[v] && t(actionNames[v])).filter(Boolean).join(' · ');
}
export function routeInspector(current,nodes,edges,choose,t,sourceLink,{nearHere=false,reference=false}={}) {
    const destinations=new Map(nodes.map(n=>[n.key,n]));
    const related=edges.filter(e=>(e.from===current.key || e.to===current.key) && destinations.has(e.from) && destinations.has(e.to));
    const surfaceEdges=current.anonymous && !reference?related.filter(e=>e.anonymous || e.destinationKnown===false):[];
    const routes=related.filter(e=>walkableEdge(e) && !surfaceEdges.includes(e)).sort((a,b)=>(b.visibility==='current')-(a.visibility==='current'));
    const visibleCount=nearHere?routes.filter(e=>e.visibility==='current').length:0;
    const section=el('section','tw-map-exits');
    section.id='tw-map-exits';
    if(current.anonymous && !reference) {
        const doorway=el('div','tw-map-door-detail');doorway.id='tw-map-door-detail';
        doorway.append(el('strong','',t('门后去向待确认')));
        const actions=actionText(related.find(e=>e.actions?.length)?.actions||current.actions,t);
        if(actions)doorway.append(el('span','',actions));
        for(const e of surfaceEdges) {
            const from=destinations.get(e.from===current.key?e.to:e.from);
            if(!from)continue;
            const side=el('div','tw-door-side');side.append(el('span','',t('从此处可见')),action(from.name,()=>choose(from.key)));doorway.append(side);
        }
        section.append(doorway);
    }
    if(routes.length) {
        section.append(el('h4','',t(visibleCount?'周围的出口':reference?'设定通路':'已知通路')+' · '+(visibleCount||routes.length)));
        const list=el('ul','tw-exit-list'),remembered=el('ul','tw-exit-list');
        for(const edge of routes) {
            const forward=edge.from===current.key,other=destinations.get(forward?edge.to:edge.from);
            const side=forward?edge.fromSide:edge.toSide,port=forward?edge.fromPort:edge.toPort;
            const unnamed=!reference && (other.anonymous || edge.destinationKnown===false);
            const farSide=unnamed?'':forward?edge.toSide:edge.fromSide,farPort=unnamed?'':forward?edge.toPort:edge.fromPort;
            const h=directionAt(edge,current.key);
            const cross=differentFloors(current,other);
            const bearing=h?t(bearings[h]):'';
            const turn=edge.relativePosition || edge.relative || edge.relativeDirection || (!h && edge.direction) || '';
            const from=[sideName(side,t),portName(port,t)].filter(Boolean).join(' · ');
            const heading=cross && edge.kind==='stairs'?t('楼梯'):(from || bearing || turn || t('方位未明'));
            const row=el('li','tw-map-exit');
            row.dataset.visibility=edge.visibility||'';row.dataset.access=edge.access||'unknown';
            const diagram=el('div','tw-exit-line');
            const leg=el('span','tw-exit-bearing',heading);
            const link=el('span',h?'tw-exit-rule':'tw-exit-rule tw-diagram-edge');
            link.dataset.access=edge.access||'unknown';
            link.setAttribute('aria-hidden','true');
            const destination=action(other.name,()=>choose(other.key));
            if(other.anonymous && !reference) destination.dataset.anonymous='true';
            diagram.append(leg,link,destination);
            if(edge.visibility==='current' && nearHere)diagram.append(el('small','tw-exit-visibility',t('看得见')));
            if(reference && (edge.hidden || other.hidden))diagram.append(el('small','tw-exit-visibility',t('隐蔽')));
            const farShape=!unnamed && axisOf(other),far=[sideName(farSide,t),portName(farPort,t)].filter(Boolean).join(' · ');
            const sideOnHall=(node,side,slot)=>!slot && (axisOf(node)==='ew'?['n','s'].includes(side):
                axisOf(node)==='ns' && ['e','w'].includes(side));
            const details=[
                edge.via && ![current.name,other.name].includes(edge.via)?edge.via:'',
                farShape?t(farShape==='ew'?'东西延伸':'南北延伸'):'',
                far?t('接在{part}',{part:far}):'',
                sideOnHall(current,side,port) || sideOnHall(other,farSide,farPort)?t('走廊接点未注明'):'',
                turn && turn!==heading?turn:'',
                cross && floorToken(other)?floorToken(other):'',
                !cross && edge.way==='forward'?t(forward?'单向通路':'仅从对端到达'):'',
                edge.visibility==='current' && edge.standing==='observed'?'':provenance[edge.standing]?t(provenance[edge.standing]):'',
                t(status[edge.access]||status.unknown),
                edge.entryCondition || edge.condition || edge.evidence?.condition || ''
            ].filter(Boolean);
            row.append(diagram,el('small','tw-exit-status',details.join(' · ')));
            const options=actionText(edge.actions,t);
            if(options && (nearHere || current.anonymous))row.append(el('small','tw-map-actions-at-door',options));
            if(edge.origin || edge.evidence || edge.statusEvidence) {
                const proof=el('details','tw-exit-proof');
                proof.append(el('summary','',t('路线依据')));
                facts(proof,sourceLink,edge.evidence);
                if(edge.origin && edge.origin.source!==edge.evidence?.source) facts(proof,sourceLink,edge.origin);
                if(edge.statusEvidence && edge.statusEvidence!==edge.evidence) facts(proof,sourceLink,edge.statusEvidence);
                if(proof.children.length>1) row.append(proof);
            }
            (visibleCount && edge.visibility!=='current'?remembered:list).append(row);
        }
        section.append(list);
        if(remembered.childElementCount) {
            const stored=el('details','tw-map-relation-list');stored.append(el('summary','',t('其他已知通路')+' · '+remembered.childElementCount),remembered);section.append(stored);
        }
    } else if(!current.anonymous && (current.knowledge==='heard' || ['room','door','building','stairs'].includes(current.kind))) {
        const state=[t('走法待确认')];
        if(!current.entryCondition && ['room','door','building'].includes(current.kind))state.push(t('准入待确认'));
        section.append(el('p','tw-map-note',state.join(' · ')));
    }
    const transit=related.filter(e=>e.kind==='transit' && !e.relation && e.standing!=='plan');
    if(transit.length) {
        const services=el('details','tw-map-relation-list');
        services.append(el('summary','',t('乘车路线')+' · '+transit.length));
        for(const e of transit) {
            const to=destinations.get(e.from===current.key?e.to:e.from),row=el('p','');
            row.append(action(to.name,()=>choose(to.key)),el('small','',[e.via,t(status[e.access]||status.unknown)].filter(Boolean).join(' · ')));
            facts(row,sourceLink,e.evidence);services.append(row);
        }
        section.append(services);
    }
    const other=related.filter(e=>!walkableEdge(e) && !transit.includes(e));
    if(other.length) {
        const info=el('details','tw-map-relation-list');
        info.append(el('summary','',t('地理关系与规划')+' · '+other.length));
        for(const edge of other) {
            const forward=edge.from===current.key,n=destinations.get(forward?edge.to:edge.from);
            const text={area:'区域归属',bearing:'相对方位',layout:'原图连线',adjacent:'相邻'}[edge.relation] || '规划路线';
            const row=el('p',''),bearing=directionAt(edge,current.key);
            row.append(action(n.name,()=>choose(n.key)),el('small','',[t(text),bearing?t(bearings[bearing]):edge.direction].filter(Boolean).join(' · ')));
            facts(row,sourceLink,edge.evidence);info.append(row);
        }
        section.append(info);
    }
    return section;
}

export function objectRecords(node,atlas,nodes) {
    const matchesName=room=>nodes.filter(n=>n.name===room || n.aliases?.includes(room));
    const results=new Map();
    for(const item of node.objects||[]) if(item?.name) results.set(item.name,item);
    // The scene reducer provides the latest position per object in this
    // viewer's evidence. Equal room names require a unique scoped match.
    for(const item of atlas.objects||[]) {
        if(!item.name) continue;
        let applies=item.roomKey===node.key;
        if(!item.roomKey && item.room) {
            const matches=matchesName(item.room).filter(n=>(!item.building || n.building===item.building) &&
                (!item.mapScope || n.scope===item.mapScope) && (!item.level || floorToken(n)===item.level));
            applies=matches.length===1 && matches[0].key===node.key;
        }
        if(applies) results.set(item.name,item);
    }
    return [...results.values()];
}
export function placeDetails(node,atlas,t,sourceLink) {
    const fragment=document.createDocumentFragment();
    const hierarchy=[node.town,node.building,floorToken(node)].filter((s,i,arr)=>s && s!==node.name && arr.indexOf(s)===i);
    const knowledge=knownAs(node);
    const row=el('div','tw-map-selected');
    if(hierarchy.length) row.append(el('span','tw-map-path',hierarchy.join(' › ')));
    if(knowledge) row.append(el('span','tw-map-knowledge',t(knowledge)));
    for(const value of [...new Set([node.positionDescription,node.relativePosition,node.entryCondition].filter(Boolean))]) row.append(el('span','tw-map-path',value));
    if(node.people?.length) row.append(el('span','tw-map-people',node.people.join(' · ')));
    if(node.lastSeen?.length) {
        const names=[...new Set(node.lastSeen.map(e=>e.subject).filter(Boolean))];
        if(names.length)row.append(el('span','tw-map-path',t('上次确认')+' · '+names.join(' · ')));
    }
    for(const source of node.sources||[node.evidence]) facts(row,sourceLink,source);
    if(row.childNodes.length) fragment.append(row);
    return fragment;
}

export function roomContents(node,atlas,t,sourceLink,{nearHere=false,surroundings=null,reference=false}={}) {
    const fragment=document.createDocumentFragment(),known=new Map();
    for(const o of objectRecords(node,atlas,atlas.nodes||[])) known.set(o.name,o);
    for(const o of surroundings?.objects || []) if(o.name) known.set(o.name,{...known.get(o.name),...o,visibility:'current'});
    const objects=[...known.values()].filter(o=>reference || !o.hidden || o.visibility==='current' || o.revealed);
    if(objects.length) {
        const panel=el('details','tw-map-objects');panel.id='tw-map-objects';
        const summary=el('summary','');summary.id='tw-map-objects-toggle';
        const visible=nearHere?objects.filter(o=>o.visibility==='current'):[];
        const preview=visible.length?visible:objects;
        const title=visible.length?'眼前物品':nearHere?'已知物品':'房内物品';
        summary.append(el('span','tw-object-label',t(title)),el('strong','tw-object-preview',
            preview.slice(0,3).map(o=>o.name).join(' · ')+(preview.length>3?' …':'')));
        panel.append(summary);
        const list=el('dl','tw-room-inventory');
        list.id='tw-map-object-list';
        for(const o of objects) {
            const details=el('dd',''),placement=o.position||o.placement||o.relative||o.absolute||'';
            const where=[placement,o.absolute,o.relative].filter((s,i,arr)=>s && arr.indexOf(s)===i);
            if(o.container && !where.some(s=>s.includes(o.container))) where.push(t('收在{container}',{container:o.container}));
            details.append(el('span','',where.join(' · ') || (reference?o.quote:o.safeQuote) || t('位置待确认')));
            const reachable=actionText(o.actions,t);
            if(reachable && o.visibility==='current' && nearHere)details.append(el('small','tw-object-actions',reachable));
            facts(details,sourceLink,o.evidence||o);
            list.append(el('dt','',o.name),details);
        }
        panel.append(list);fragment.append(panel);
    }
    return fragment;
}

export function referenceVariants(variants,t) {
    const section=el('details','tw-map-variants');section.id='tw-map-variants';
    const summary=el('summary','',t('其他设定状态')+' · '+variants.length);summary.id='tw-map-variants-toggle';section.append(summary);
    const label=el('label','',t('搜索其他状态')),input=el('input','');input.type='search';input.id='tw-map-variant-search';
    label.append(input);section.append(label);
    const list=el('div','tw-variant-list');section.append(list);
    const states={disabled:'已停用',alternative:'备选状态',inapplicable:'当前不适用'};
    function fill(){
        list.replaceChildren();const query=input.value.trim().toLowerCase();
        for(const variant of variants) {
            const placeName=p=>typeof p==='string'?p:p?.name||p?.place||'';
            const places=(variant.places||[]).map(placeName).filter(Boolean);
            const routes=(variant.routes||[]).map(r=>[r.from,r.to].filter(Boolean).join(' → '));
            const objects=(variant.objects||[]).map(o=>[o.name,o.room].filter(Boolean).join(' · '));
            const sets=[['地点',places],['路线',routes],['物品',objects]];
            const header=[variant.title,t(states[variant.state]||'备选状态')].filter(Boolean).join(' · ');
            if(query && ![header,...places,...routes,...objects].some(s=>s.toLowerCase().includes(query)))continue;
            const one=el('details','');one.open=!!query;one.append(el('summary','',header));
            for(const [name,values] of sets) if(values.length)one.append(el('p','',t(name)+' · '+values.join(' / ')));
            list.append(one);
        }
        if(!list.children.length)list.append(el('p','tw-map-note',t('没有匹配的设定。')));
    }
    input.oninput=fill;fill();return section;
}

function safeOriginal(src) {
    if(typeof src!=='string')return false;
    if(/^data:image\/(?:png|jpeg|webp);base64,/i.test(src))return /^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/]+=*$/i.test(src);
    if(!/^\/user\/images\/.+\.(?:png|jpe?g|webp)$/iu.test(src) || /[\\?#\u0000-\u001f]|%(?:2f|5c|25|00)/iu.test(src))return false;
    try {
        const parts=decodeURIComponent(src).split('/').slice(3);
        return parts.every(p=>p && p!=='.' && p!=='..' && !/[\\?#\u0000-\u001f]/u.test(p));
    } catch {return false;}
}

export function originalAlbum(images,t) {
    const pages=images.filter(i=>i && safeOriginal(i.src));
    if(!pages.length)return;
    const panel=el('details','tw-map-originals');panel.id='tw-map-originals';
    const summary=el('summary','',t('设定原图')+' · '+pages.length);summary.id='tw-map-originals-toggle';panel.append(summary);
    let initialized=false;
    panel.addEventListener('toggle',()=>{
        if(!panel.open || initialized)return;
        initialized=true;
        const controls=el('div','tw-original-picker'),select=el('select','');
        select.id='tw-map-original-select';select.setAttribute('aria-label',t('选择设定原图'));
        const title=i=>pages[i].title||t('原图 {n}',{n:i+1});
        const floorName=p=>[p.building,p.floor].filter(Boolean).join(' · ');
        const floors=[...new Set(pages.map(floorName).filter(Boolean))];
        let subset=pages.map((_,i)=>i);
        function pageOptions(){
            select.replaceChildren(...subset.map(i=>new Option(title(i),String(i))));
        }
        pageOptions();
        function control(id,label,fn,symbol) {
            const b=el('button','',symbol||t(label));b.type='button';b.id='tw-map-original-'+id;
            b.setAttribute('aria-label',t(label));b.title=t(label);b.onclick=fn;return b;
        }
        const prev=control('prev','上一张原图',()=>show(subset[subset.indexOf(index)-1]),'‹'),next=control('next','下一张原图',()=>show(subset[subset.indexOf(index)+1]),'›');
        controls.append(prev,select,next);
        if(floors.length>1) {
            const field=el('label','tw-original-floor',t('原图范围')),floor=el('select','');floor.id='tw-map-original-floor';
            floor.add(new Option(t('全部原图'),''));
            for(const name of floors) floor.add(new Option(name,name));
            floor.onchange=()=>{subset=pages.map((p,i)=>!floor.value || floorName(p)===floor.value?i:-1).filter(i=>i>=0);pageOptions();show(subset.includes(index)?index:subset[0]);};
            field.append(floor);panel.append(field);
        }
        const viewport=el('div','tw-original-viewport');
        viewport.id='tw-map-original-viewport';viewport.tabIndex=0;viewport.setAttribute('aria-label',t('平移查看原图'));
        const img=el('img','tw-original-image');img.id='tw-map-original-image';img.draggable=false;img.decoding='async';
        viewport.append(img);
        const tools=el('div','tw-original-zoom'),readout=el('output','tw-original-scale');
        readout.setAttribute('aria-live','polite');readout.id='tw-map-original-scale';
        let index=0,scale=null;
        const minus=control('zoom-out','缩小原图',()=>resize(actualScale()/1.6),'−'),plus=control('zoom-in','放大原图',()=>resize(actualScale()*1.6),'+');
        const fit=control('fit','适合宽度',()=>resize(null)),native=control('native','原始尺寸',()=>resize(1));
        tools.append(minus,readout,plus,fit,native);
        const message=el('p','tw-map-note');message.setAttribute('role','status');message.hidden=true;
        const state=el('small','tw-original-state');state.id='tw-map-original-status';state.hidden=true;
        panel.append(controls,state,tools,viewport,message);
        const actualScale=()=>img.naturalWidth?img.getBoundingClientRect().width/img.naturalWidth:1;
        function buttons() {
            const ready=img.complete && img.naturalWidth>0,ratio=ready?actualScale():0;
            minus.disabled=!ready || ratio<=Math.min(1,viewport.clientWidth/(img.naturalWidth||1))+.001;
            plus.disabled=!ready || ratio>=2.99;native.disabled=!ready || Math.abs(ratio-1)<.001;fit.disabled=!ready||scale===null;
            readout.value=ready?Math.round(ratio*100)+'%':'';
        }
        function resize(value) {
            if(!img.naturalWidth)return;
            const oldW=img.clientWidth,oldH=img.clientHeight;
            const cx=oldW?(viewport.scrollLeft+viewport.clientWidth/2)/oldW:0,cy=oldH?(viewport.scrollTop+viewport.clientHeight/2)/oldH:0;
            const min=Math.min(1,viewport.clientWidth/img.naturalWidth);
            scale=value===null?null:Math.max(min,Math.min(value,3));
            img.style.width=scale===null?'min(100%, '+img.naturalWidth+'px)':Math.round(img.naturalWidth*scale)+'px';
            viewport.scrollLeft=scale===null?0:cx*img.clientWidth-viewport.clientWidth/2;
            viewport.scrollTop=scale===null?0:cy*img.clientHeight-viewport.clientHeight/2;buttons();
        }
        function show(i) {
            index=Math.max(0,Math.min(pages.length-1,i));select.value=String(index);
            prev.disabled=index===subset[0];next.disabled=index===subset.at(-1);message.hidden=true;img.hidden=false;scale=null;
            const status={disabled:'已停用',alternative:'备选状态',inapplicable:'当前不适用'}[pages[index].state];
            state.hidden=!status;state.textContent=status?t(status):'';
            img.style.width='100%';img.alt=title(index);img.src=pages[index].src;
            viewport.scrollTop=0;viewport.scrollLeft=0;buttons();
        }
        img.onload=()=>{if(img.naturalWidth)resize(null);};
        img.onerror=()=>{img.hidden=true;message.hidden=false;message.textContent=t('这张设定原图未能载入。');buttons();};
        select.onchange=()=>show(Number(select.value));show(0);
    });
    return panel;
}
