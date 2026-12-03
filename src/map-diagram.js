import {edgeHeading,hasEstablishedLayout,northMapLayout} from './north-map.js';

export function diagramLayout(nodes,edges,focus,limit=10,includeDisconnected=false) {
    const included=nodes.slice(0,limit);
    if(!included.some(n=>n.key===focus)) {
        const current=nodes.find(n=>n.key===focus);
        if(current) included.splice(Math.max(0,limit-1),1,current);
    }
    const layout=northMapLayout(included,edges,focus);
    // Existing callers also use this list to index places without coordinates.
    return {...layout,points:[...layout.points,...layout.unplaced.map(node=>({node,x:null,y:null}))]};
}

const svgNS='http://www.w3.org/2000/svg';
function svgNode(tag,attrs={},text) {
    const node=document.createElementNS(svgNS,tag);
    for(const [key,value] of Object.entries(attrs)) node.setAttribute(key,String(value));
    if(text!=null) node.textContent=text;
    return node;
}
function element(tag,cls,text) {
    const n=document.createElement(tag);
    if(cls) n.className=cls;
    if(text!=null) n.textContent=text;
    return n;
}
function shortLines(name) {
    const chars=Array.from(name),limit=/\p{Script=Han}/u.test(name)?6:11;
    if(chars.length<=limit) return [name];
    if(/\s/.test(name)) {
        const words=name.trim().split(/\s+/),first=[];
        while(words.length>1 && [...first,words[0]].join(' ').length<=limit)first.push(words.shift());
        if(first.length) {
            const last=Array.from(words.join(' '));
            return [first.join(' '),last.length<=limit?last.join(''):last.slice(0,limit-1).join('')+'…'];
        }
    }
    const last=chars.length>2*limit?chars.slice(limit,2*limit-1).join('')+'…':chars.slice(limit).join('');
    return [chars.slice(0,limit).join(''),last];
}
function paintPoint(p,focus,here,choose,t) {
    const {node,rx,ry,axis}=p;
    const accessible=[node.name,...(node.people||[])].join(' · ');
    const group=svgNode('g',{role:'button',tabindex:0,'aria-label':accessible,'aria-pressed':node.key===focus,
        'data-here':here===node.key,'data-kind':node.kind||'place','data-anonymous':!!node.anonymous,'data-axis':axis||'',class:'tw-diagram-place',
        transform:'translate('+p.x+' '+p.y+')'});
    group.append(svgNode('title',{},accessible));
    const label=svgNode('text',{'text-anchor':'middle'});
    if(axis) {
        group.append(svgNode('rect',{class:'tw-hall-touch',x:-Math.max(17,rx),y:-Math.max(17,ry),width:2*Math.max(17,rx),height:2*Math.max(17,ry),rx:4}));
        group.append(svgNode('rect',{class:'tw-hall-shape',x:-rx,y:-ry,width:2*rx,height:2*ry,rx:3}));
        const lines=shortLines(node.name);
        if(axis==='ew') {
            lines.forEach((s,i)=>label.append(svgNode('tspan',{x:-rx*.52,y:19+i*12},s)));
        } else {
            lines.forEach((s,i)=>label.append(svgNode('tspan',{x:12,y:4+i*12,'text-anchor':'start'},s)));
        }
    } else if(node.kind==='junction') {
        group.append(svgNode('circle',{r:7,class:'tw-map-junction'}),svgNode('circle',{r:16,fill:'transparent'}));
        label.append(svgNode('tspan',{x:10,y:22,'text-anchor':'start'},shortLines(node.name)[0]));
    } else {
        group.append(svgNode('rect',{x:-rx,y:-ry,width:2*rx,height:2*ry,rx:6}));
        const lines=shortLines(node.name);
        lines.forEach((s,i)=>label.append(svgNode('tspan',{x:0,y:lines.length===1?4:i===0?-2:10},s)));
    }
    group.append(label);
    if(here===node.key) {
        const marker=svgNode('circle',{class:'tw-map-here-dot',cx:axis?0:rx-3,cy:axis?0:-ry+3,r:4});
        marker.append(svgNode('title',{},t('剧情位置')));group.append(marker);
    }
    group.onclick=()=>choose(node.key);
    group.onkeydown=event=>{if(event.key==='Enter' || event.key===' ') {event.preventDefault();choose(node.key);}};
    return group;
}
function paintPassage({edge,from,to,start,end,joint},t) {
    const title=[from.node.name,edge.way==='both'?'↔':'→',to.node.name,edge.via,edge.direction].filter(Boolean).join(' ');
    const g=svgNode('g',{'data-route':edge.id||'',role:'img','aria-label':title});
    if(joint) {g.append(svgNode('title',{},title));return g;}
    const line=svgNode('path',{d:'M '+start.x+' '+start.y+' L '+end.x+' '+end.y,class:'tw-diagram-edge',
        'data-status':edge.access==='blocked'?'blocked':edge.access||'unknown'});
    line.append(svgNode('title',{},title));g.append(line);
    for(const [side,pt] of [[edge.fromSide,start],[edge.toSide,end]]) {
        if(!side || !['n','e','s','w'].includes(side)) continue;
        const across=side==='n' || side==='s'?[4,0]:[0,4];
        const bar=svgNode('path',{d:'M '+(pt.x-across[0])+' '+(pt.y-across[1])+' l '+(2*across[0])+' '+(2*across[1]),
            class:'tw-map-door','data-side':side});
        bar.append(svgNode('title',{},t('门的位置')));g.append(bar);
    }
    return g;
}

export function mapDiagram(nodes,edges,focus,choose,t,options={}) {
    const {whole=false,here='',orientation=true,floor=''}=typeof options==='object'?options:{whole:!!options};
    let graph=northMapLayout(nodes,edges,focus);
    const fragment=document.createDocumentFragment();
    if(!graph.points.length) return fragment;
    if(whole && graph.points.length===1 && graph.unplaced.length) {
        // An unmapped room may belong to a floor with an independently placed
        // corridor network. Display that network while indexing the room separately.
        const present=new Set(nodes.map(n=>n.key));
        const relevant=edges.filter(e=>present.has(e.from) && present.has(e.to) && hasEstablishedLayout(e) &&
            (edgeHeading(e) || e.fromPort || e.toPort));
        const counts=new Map();
        for(const e of relevant) for(const id of [e.from,e.to])counts.set(id,(counts.get(id)||0)+1);
        const candidates=graph.unplaced.filter(n=>counts.has(n.key)).sort((a,b)=>counts.get(b.key)-counts.get(a.key));
        for(const seed of candidates) {
            const part=northMapLayout(nodes,relevant,seed.key);
            if(part.points.length>1) {graph=part;break;}
        }
    }
    const holder=element('div','tw-north-map');
    const frame=element('div','tw-topology');
    frame.tabIndex=0;
    frame.setAttribute('aria-label',t(whole?'浏览地图':'查看地点'));
    let left=-74,right=74,top=-48,bottom=48;
    for(const p of graph.points) {
        left=Math.min(left,p.x-p.rx-16);
        right=Math.max(right,p.x+p.rx+(p.axis==='ns'?74:16));
        top=Math.min(top,p.y-p.ry-21);
        bottom=Math.max(bottom,p.y+p.ry+(p.axis?39:21));
    }
    // Nearby mode shows the doorway and visible stretch of a long corridor
    // at a readable scale. The complete extent is available on the floor plan.
    const halfX=Math.min(216,Math.max(-left,right)),halfY=Math.min(123,Math.max(-top,bottom));
    const width=whole?right-left:2*halfX,height=whole?bottom-top:2*halfY;
    const sv=svgNode('svg',{viewBox:[whole?left:-halfX,whole?top:-halfY,width,height].join(' '),
        role:'group','aria-label':t('地点连线图'),class:'tw-floor-plan'});
    sv.append(svgNode('title',{},t('连线表示已知路线，未记载的方位留空。')));
    for(const link of graph.links) sv.append(paintPassage(link,t));
    // Junctions are physically on the corridor. Keep their marker above the
    // corridor body so its hit target cannot cover the junction.
    for(const p of [...graph.points].sort((a,b)=>(a.node.kind==='junction')-(b.node.kind==='junction'))) sv.append(paintPoint(p,focus,here,choose,t));
    sv.style.width='100%';
    sv.style.height='clamp(112px, '+Math.round(height)+'px, '+(whole?'min(31vh, 330px)':'230px')+')';
    frame.append(sv);holder.append(frame);
    if(orientation) {
        const compass=element('span','tw-north-arrow','↑ '+t('北')+' · '+t('东')+' →');
        compass.title=t('上北下南，左西右东');compass.setAttribute('aria-label',compass.title);
        holder.append(compass);
    }
    if(floor)holder.append(element('span','tw-map-level-hint',floor));
    fragment.append(holder);
    if(whole && graph.points.length>1) {
        const zoom=element('div','tw-map-zoom');
        let scale=1;
        holder.dataset.zoom='1';
        const buttons=[['−','缩小地图',-1],['+','放大地图',1]].map(([symbol,label,delta])=>{
            const b=element('button','',symbol);b.type='button';b.title=t(label);b.setAttribute('aria-label',b.title);
            b.onclick=()=>{
                const oldW=sv.clientWidth,oldH=sv.clientHeight;
                const cx=(frame.scrollLeft+frame.clientWidth/2)/oldW,cy=(frame.scrollTop+frame.clientHeight/2)/oldH;
                scale=Math.min(4,Math.max(1,scale+delta));
                holder.dataset.zoom=String(scale);
                sv.style.width=scale*100+'%';
                sv.style.height='calc(clamp(112px, '+Math.round(height)+'px, min(31vh, 330px)) * '+scale+')';
                frame.scrollLeft=cx*sv.clientWidth-frame.clientWidth/2;frame.scrollTop=cy*sv.clientHeight-frame.clientHeight/2;
                buttons[0].disabled=scale===1;buttons[1].disabled=scale===4;
            };
            return b;
        });
        buttons[0].disabled=true;zoom.append(...buttons);holder.append(zoom);
    }
    if(graph.unplaced.length) {
        const list=element('details','tw-map-index');
        list.open=!graph.links.length && graph.unplaced.length<12;
        const head=element('summary','',t('未定位在本图的地点（{n}）',{n:graph.unplaced.length}));
        const entries=element('div','tw-map-place-index');
        for(const n of graph.unplaced) {
            const b=element('button','tw-diagram-place',n.name);b.type='button';
            b.onclick=()=>choose(n.key);
            entries.append(b);
        }
        list.append(head,entries);fragment.append(list);
    }
    return fragment;
}
