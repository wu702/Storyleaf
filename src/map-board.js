import {mapDiagram} from './map-diagram.js';
import {scenePlace,mapArea,hierarchicalPlaces,floorToken,differentFloors,hasEstablishedLayout,edgeHeading,walkableEdge} from './north-map.js';
import {placeDetails,roomContents,routeInspector,referenceVariants,originalAlbum} from './map-inspector.js';
import {hash} from './state.js';
const normalized = value=>String(value || '').trim().normalize('NFKC').toLowerCase();
const coordinate = n=>Number.isFinite(n) && n>=0 && n<=100;
export function pinnedPlace(pin,nodes) {
    if (pin.nodeKey) {
        const exact=nodes.find(n=>n.key===pin.nodeKey);
        if (exact) return exact.key;
        if (pin.scope===undefined) return;
    }
    const key=normalized(pin.name);
    const options=nodes.filter(n=>(pin.scope===undefined || pin.scope===(n.scope||'')) &&
        [n.name,...(n.aliases || [])].some(label=>normalized(label)===key));
    return options.length===1?options[0].key:undefined;
}
const localMap = path=>typeof path==='string' && /^\/user\/images\/[^?#\\]+[.](?:png|jpe?g|webp)$/iu.test(path);
const raster = path=>typeof path==='string' && /^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/]+=*$/iu.test(path);
const element = (tag,text,cls)=>{
    const node=document.createElement(tag);
    if (text!=null) node.textContent=text;
    if (cls) node.className=cls;
    return node;
};

async function readMapImage(file,t) {
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>16*1024*1024)
        throw Error(t('请选择 16 MB 以内的 PNG、JPEG 或 WebP 图片。'));
    const temporary=URL.createObjectURL(file);
    try {
        const img=new Image();img.src=temporary;await img.decode();
        if (!img.naturalWidth || !img.naturalHeight) throw Error(t('无法读取这张底图。'));
        const scale=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight));
        const canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
        canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
        const data=canvas.toDataURL('image/webp',.84);
        if (!raster(data) || data.length>3*1024*1024) throw Error(t('底图过大，请缩小图片后再试。'));
        return data;
    } finally {URL.revokeObjectURL(temporary);}
}

export function createMapBoard(box,t) {
    let context, rows, locate, session='',viewer='',focus='',layer='',reading='known',armed='',message='',pending=false;
    let mapIdentity='', pictureFailed='', oldImage='', validImage=false, sequence=0, query='';
    let scope='near', tracking='',exploring=false;
    let albumCache=null;
    const previousPlaces=[];
    function button(label,click,cls) {
        const b=element('button',label,cls);b.type='button';b.onclick=click;return b;
    }
    function sourceLink(record) {
        const stamp=record && rows(record.source);
        if (!stamp || (record.sourceRevision && stamp.rev!==record.sourceRevision)) return;
        if (stamp.sourceType) {
            // A world-book paragraph can describe both sides of a visible
            // door. The character projection may quote only its own excerpt.
            if(reading==='known' && !record.safeQuote) {
                const type={world:'世界书',character:'角色卡',atlas:'地图资料',persona:'玩家设定'}[stamp.sourceType];
                return element('small',t(type||'设定依据'),'tw-map-source-kind');
            }
            const source=element('details',null,'tw-map-document');
            source.append(element('summary',reading==='known'?t('知情依据'):stamp.name||t('设定原文')),
                element('blockquote',reading==='known'?record.safeQuote:record.quote));
            return source;
        }
        return button(t('第 {n} 楼',{n:stamp.index}),()=>locate(stamp.index),'tw-map-source');
    }
    function viewKey() {return JSON.stringify([session,viewer,reading,focus,scope,layer,tracking]);}
    function detailKey(detail) {
        return [detail.className,detail.closest('.tw-map-exit')?.querySelector('.tw-map-destination')?.textContent,
            detail.querySelector(':scope>summary')?.textContent].join('|');
    }
    function update(next,lookup,jump) {
        const oldKey=viewKey(),details=new Map();
        let camera;
        if(!box.hidden) {
            for(const d of box.querySelectorAll('details')) details.set(detailKey(d),d.open);
            const chart=box.querySelector('.tw-north-map'),frame=chart?.querySelector('.tw-topology');
            if(frame)camera={zoom:Number(chart.dataset.zoom)||1,x:frame.scrollLeft,y:frame.scrollTop};
        }
        if (session!==next.sessionId || viewer!==next.viewer) {
            session=next.sessionId;viewer=next.viewer;focus='';layer='';reading='known';armed='';message='';pending=false;query='';scope='near';tracking='';sequence++;
            previousPlaces.length=0;exploring=false;albumCache=null;
        }
        const state=next.sceneAt || next.sceneFacts?.sceneAt;
        const here=scenePlace(next.atlas?.nodes||[],viewer,state?.here,!!state);
        const anchor=JSON.stringify([here?.key||state?.here?.place||'',state?.here?.status||'']);
        if(tracking && anchor!==tracking) {focus='';layer='';query='';scope='near';armed='';previousPlaces.length=0;exploring=false;}
        tracking=anchor;
        context=next;rows=lookup;locate=jump;draw();
        if(oldKey===viewKey()) {
            for(const d of box.querySelectorAll('details')) if(details.has(detailKey(d))) d.open=details.get(detailKey(d));
            const chart=box.querySelector('.tw-north-map'),frame=chart?.querySelector('.tw-topology');
            if(camera && frame) {
                const plus=chart.querySelector('.tw-map-zoom button:last-child');
                for(let i=1;plus && i<camera.zoom;i++) plus.click();
                frame.scrollLeft=camera.x;frame.scrollTop=camera.y;
            }
        }
    }
    function hide() {
        if (!box.hidden) {box.hidden=true;box.replaceChildren();sequence++;pending=false;armed='';message='';}
        focus='';layer='';query='';scope='near';reading='known';
        previousPlaces.length=0;exploring=false;albumCache=null;
        const dialog=box.closest?.('#tw-memory');if (dialog) delete dialog.dataset.mapReading;
    }
    function activeBoard() {
        const saved=context.map && typeof context.map==='object'?context.map:{};
        if (oldImage!==saved.image) {oldImage=saved.image;validImage=raster(oldImage);}
        const image=validImage?saved.image:localMap(context.sourceMap)?context.sourceMap:'';
        const key=image && (validImage?'manual/'+saved.imageId:'host/'+image);
        const pins=(Array.isArray(saved.placements)?saved.placements:[]).find(p=>p.key===key)?.pins;
        return {saved,image,key,pins:(Array.isArray(pins)?pins:[]).filter(p=>typeof p?.name==='string' && coordinate(p.x) && coordinate(p.y))};
    }
    async function save(next,identity) {
        if (identity!==sequence || !context?.saveMap) return;
        pending=true;message='';draw();
        try {
            await context.saveMap(next);
            if (identity===sequence) {context={...context,map:next};armed='';}
        } catch(e) {if (identity===sequence) message=e.message || t('底图保存失败。');}
        finally {if (identity===sequence) {pending=false;draw();}}
    }
    function setPin(name,x,y) {
        const {saved,key,pins}=activeBoard();
        if (!key || !coordinate(x) || !coordinate(y)) return;
        const others=(Array.isArray(saved.placements)?saved.placements:[]).filter(p=>p.key!==key);
        const nodes=allKnownNodes(),node=nodes.find(n=>n.key===focus);
        if (!node) return;
        const added={name,nodeKey:node.key,scope:node.scope||'',x:Math.round(x*100)/100,y:Math.round(y*100)/100};
        void save({...saved,placements:[...others,{key,pins:[...pins.filter(p=>pinnedPlace(p,nodes)!==node.key),added]}]},sequence);
    }
    function allKnownNodes() {
        const both=[...(context.referenceAtlas?.nodes||[]),...(context.atlas?.nodes||[])];
        return [...new Map(both.map(n=>[n.key,n])).values()];
    }
    function draw() {
        if (!context) return;
        const previousOriginal=box.querySelector('#tw-map-original-viewport');
        const originalScroll=previousOriginal && [previousOriginal.scrollLeft,previousOriginal.scrollTop];
        box.hidden=false;box.replaceChildren();box.dataset.reading=reading;
        const canReadBase=reading==='reference' || !context.mapPlayer || !context.referenceAtlas;
        const atlas=(reading==='reference'?context.referenceAtlas:context.atlas) || {},allNodes=hierarchicalPlaces(atlas.nodes||[]),layers=atlas.layers||[];
        const originals=reading==='reference' && Array.isArray(atlas.images)?atlas.images.filter(im=>im && typeof im.src==='string'):[];
        if(!originals.length)albumCache=null;
        else if(!albumCache || albumCache.locale!==t('设定原图') || albumCache.pages.length!==originals.length ||
            originals.some((p,i)=>p.src!==albumCache.pages[i].src || p.title!==albumCache.pages[i].title ||
                p.floor!==albumCache.pages[i].floor || p.building!==albumCache.pages[i].building || p.state!==albumCache.pages[i].state)) {
            albumCache={locale:t('设定原图'),pages:originals.map(p=>({src:p.src,title:p.title,floor:p.floor,building:p.building,state:p.state})),panel:originalAlbum(originals,t)};
        }
        const dialog=box.closest?.('#tw-memory');if (dialog) dialog.dataset.mapReading=reading;
        if (layer && !layers.some(l=>l.key===layer)) layer='';
        const nodes=layer?allNodes.filter(n=>n.groups?.includes(layer)):allNodes;
        const byKey=new Map(nodes.map(p=>[p.key,p]));
        const allEdges=atlas.edges||[],edges=allEdges.filter(e=>byKey.has(e.from) && byKey.has(e.to));
        const scene=context.sceneAt || context.sceneFacts?.sceneAt;
        const knownHere=scenePlace(context.atlas?.nodes||[],viewer,scene?.here,!!scene);
        const loc=knownHere?{...scene?.here,place:knownHere.name,nodeKey:knownHere.key,physicalAnchor:knownHere.physicalAnchor,mapScope:knownHere.scope}:scene?.here;
        const here=scenePlace(nodes,viewer,loc,!!scene);
        const lastOwn=!scene?.here && scene?.lastSeen?.find(r=>r.subject===viewer);
        const previous=lastOwn && scenePlace(nodes,viewer,lastOwn,true);
        if (!byKey.has(focus)) focus=here?.key || previous?.key || nodes[0]?.key || '';
        const current=byKey.get(focus);
        const board=activeBoard(),{key,pins,saved}=board,image=canReadBase?board.image:'';
        if (mapIdentity!==key) {mapIdentity=key;armed='';pictureFailed='';}
        const notes=[];
        function choose(id,remember=true) {
            const active=document.activeElement,restore=active && box.contains(active);
            if(remember && focus && id && id!==focus) {
                previousPlaces.push({focus,layer,scope});
                if(previousPlaces.length>25)previousPlaces.shift();
            }
            if(id && layer && !byKey.has(id)) layer=allNodes.find(n=>n.key===id)?.groups?.[0] || '';
            focus=id;armed='';message='';draw();
            if(restore) {
                const same=active.tagName==='SELECT' && [...box.querySelectorAll('select')].find(el=>el.getAttribute('aria-label')===active.getAttribute('aria-label'));
                (same || box.querySelector('.tw-floor-plan [aria-pressed="true"]') || box.querySelector('select'))?.focus({preventScroll:true});
            }
        }
        const actual=scene?.here?.place || scene?.here?.spatial?.place || knownHere?.name || lastOwn?.place;
        const header=element('header',null,'tw-map-location');
        const readout=element('div',null,'tw-map-location-text');
        const basis=element('small',t(lastOwn?'上次确认':'剧情位置')),value=element('strong',actual || t('位置待确认'));
        basis.id='tw-map-location-basis';value.id='tw-map-location-value';
        readout.append(basis,value);
        const relative=scene?.here?.relativePosition || lastOwn?.relativePosition;
        if(relative && relative!==actual) readout.append(element('small',relative,'tw-map-relative'));
        header.append(readout);
        const browsing=current && (focus!==(here?.key || previous?.key) || reading==='reference');
        if(browsing) {
            const inspection=element('div',null,'tw-map-browsing'), viewLabel=element('small',t('浏览位置')), viewName=element('strong',current.name);
            viewName.id='tw-map-browse-value';inspection.append(viewLabel,viewName);header.append(inspection);
        }
        const returnActions=element('div',null,'tw-map-return');
        if(previousPlaces.length) {
            const previousButton=button(t('上一处'),()=>{
                const old=previousPlaces.pop();layer=old.layer;scope=old.scope;choose(old.focus,false);
            });previousButton.id='tw-map-previous';returnActions.append(previousButton);
        }
        if(actual && (focus!==(here?.key || previous?.key) || layer || scope!=='near')) {
            const reset=button(t(lastOwn?'查看上次所在地':'回到剧情位置'),()=>{
                if(!here && reading==='reference') reading='known';
                layer='';scope='near';query='';previousPlaces.length=0;exploring=false;choose('',false);
            },'tw-map-recenter');reset.id='tw-map-recenter';returnActions.append(reset);
        }
        if(returnActions.childElementCount)header.append(returnActions);
        box.append(header);
        const toolbar=element('div',null,'tw-map-toolbar');
        if (context.mapPlayer && context.referenceAtlas) {
            const menu=element('div',null,'tw-map-reading');menu.setAttribute('role','group');menu.setAttribute('aria-label',t('地图视角'));
            for (const [mode,label] of [['known',t('{name}所知',{name:viewer})],['reference',t('玩家参考地图')]]) {
                const control=button(label,()=>{
                    if(reading===mode || pending)return;
                    const target=(mode==='known'?context.atlas:context.referenceAtlas)?.nodes || [];
                    const anchor=current && (current.physicalAnchor || hash(current.key));
                    const matching=current && target.find(n=>(n.physicalAnchor || hash(n.key))===anchor);
                    reading=mode;layer='';query='';scope='near';exploring=false;previousPlaces.length=0;
                    choose(matching?.key || '',false);
                });
                control.id='tw-map-mode-'+mode;
                control.setAttribute('aria-pressed',String(reading===mode));menu.append(control);
            }
            toolbar.append(menu);
        }
        const explore=element('details',null,'tw-map-explore'),toggle=element('summary',t('探索地图'));
        toggle.id='tw-map-explore-toggle';explore.id='tw-map-explore';explore.open=exploring;
        explore.ontoggle=()=>{if(explore.isConnected)exploring=explore.open;};
        const fields=element('div',null,'tw-map-explore-fields');explore.append(toggle,fields);
        if (layers.length) {
            const label=element('label',t('图层')),select=element('select');
            select.id='tw-map-layer';
            select.setAttribute('aria-label',t('图层'));
            select.add(new Option(t('全部地点'),''));const ownerCount=new Map(),titleCount=new Map();
            for(const l of layers) ownerCount.set(l.label,(ownerCount.get(l.label)||0)+1);
            for(const l of layers) {
                const title=JSON.stringify([l.label,l.source?.title]);
                titleCount.set(title,(titleCount.get(title)||0)+1);
            }
            for (const l of layers) {
                const duplicate=ownerCount.get(l.label)>1;
                const distinct=duplicate && titleCount.get(JSON.stringify([l.label,l.source?.title]))>1;
                const name=[duplicate && l.source?.title,distinct && (l.id || t('未注明子区')),l.label].filter(Boolean).join(' · ');
                select.add(new Option(name+' · '+l.places.length,l.key));
            }
            select.value=layer;select.onchange=()=>{layer=select.value;query='';scope=layer?'all':'near';exploring=true;choose('');};label.append(select);fields.append(label);
        }
        if (current) {
            const label=element('label',t('查看地点'));
            const select=element('select');
            select.id='tw-map-place';
            select.setAttribute('aria-label',t('查看地点'));
            const counts=new Map();
            for (const n of nodes) counts.set(normalized(n.name),(counts.get(normalized(n.name))||0)+1);
            const optionName=n=>counts.get(normalized(n.name))>1?[n.name,...new Set([n.town,n.building,floorToken(n),reading==='reference'&&n.evidence?.title].filter(Boolean))].join(' · '):n.name;
            function fillSelect() {
                select.replaceChildren(new Option(optionName(current),current.key));
                let added=0;
                for(const node of nodes) {
                    if(node.key===focus || (query && ![node.name,...(node.aliases||[])].some(n=>normalized(n).includes(normalized(query)))))continue;
                    select.add(new Option(optionName(node),node.key));if(++added===60)break;
                }
                select.value=focus;
            }
            if(nodes.length>15) {
                const finder=element('label',t('搜索已知地点')),input=element('input');
                input.id='tw-map-search';input.type='search';input.value=query;input.oninput=()=>{query=input.value;fillSelect();};finder.append(input);fields.append(finder);
            } else query='';
            fillSelect();select.onchange=()=>{exploring=true;choose(select.value);};label.append(select);fields.append(label);
        }
        if(fields.children.length)toolbar.append(explore);
        if(toolbar.children.length)box.append(toolbar);
        if(current) {
            const nav=element('div',null,'tw-map-navigation');
            const range=element('select');range.setAttribute('aria-label',t('浏览范围'));
            range.id='tw-map-range';
            const ranges=[['near','眼前出口']];
            if(floorToken(current)) ranges.push(['floor','整层']);
            if(current.building || current.kind==='building') ranges.push(['building','全屋']);
            if(current.town || current.kind==='town') ranges.push(['town','全镇']);
            ranges.push(['all','全部地点']);
            if(!ranges.some(([v])=>v===scope)) scope='near';
            for(const [v,title] of ranges) range.add(new Option(t(title),v));
            range.value=scope;range.onchange=()=>{
                scope=range.value;exploring=true;
                if(scope!=='all') layer='';
                draw();
            };
            const rangeLabel=element('label',t('浏览范围'));rangeLabel.append(range);nav.append(rangeLabel);
            const sameBuilding=allNodes.filter(n=>n.scope===current.scope &&
                (current.building?n.building===current.building:current.kind==='building'?n.building===current.name:!n.building));
            const floors=[...new Set(sameBuilding.map(floorToken).filter(Boolean))];
            if(floors.length && (current.building || current.kind==='building' || floorToken(current))) {
                const level=element('select');level.setAttribute('aria-label',t('查看楼层'));
                level.id='tw-map-floor';
                if(!floorToken(current)) level.add(new Option(t('选择楼层'),''));
                for(const floor of floors) level.add(new Option(floor,floor));
                level.value=floorToken(current);
                level.onchange=()=>{
                    if(!level.value)return;
                    const destination=sameBuilding.filter(n=>floorToken(n)===level.value);
                    const steps=allEdges.find(e=>e.kind==='stairs' && (e.from===focus || e.to===focus) &&
                        destination.some(n=>n.key===(e.from===focus?e.to:e.from)));
                    const arrival=steps?destination.find(n=>n.key===(steps.from===focus?steps.to:steps.from)):destination.find(n=>n.kind==='stairs') || destination.find(n=>n.kind==='floor') || destination[0];
                    if(arrival) {scope='floor';exploring=true;choose(arrival.key);}
                };
                const floorField=element('label',t('查看楼层'));floorField.append(level);nav.append(floorField);
            }
            fields.append(nav);
            const nearHere=reading==='known' && scene?.here && here?.key===current.key;
            const liveEdges=nearHere && scope==='near'?allEdges.filter(e=>e.visibility==='current' && (e.from===focus || e.to===focus)):[];
            const drawingEdges=liveEdges.length?liveEdges:allEdges;
            const display=mapArea(scope==='all'?nodes:allNodes,current,scope,drawingEdges);
            const diagram=mapDiagram(display,drawingEdges,focus,choose,t,{whole:scope!=='near',here:here?.key,floor:floorToken(current)});
            const index=scope==='near'?diagram.querySelector('.tw-map-index'):null;
            index?.remove();box.append(diagram);
            if(albumCache?.panel)box.append(albumCache.panel);
            box.append(roomContents(current,atlas,t,sourceLink,{nearHere,surroundings:nearHere?scene.surroundings:null,reference:reading==='reference'}));
            box.append(routeInspector(current,allNodes,allEdges,choose,t,sourceLink,{nearHere,reference:reading==='reference'}));
            box.append(placeDetails(current,atlas,t,sourceLink));
            if(index)box.append(index);
        }
        if(!current && albumCache?.panel)box.append(albumCache.panel);
        if(previousOriginal?.isConnected) {
            previousOriginal.scrollLeft=originalScroll[0];previousOriginal.scrollTop=originalScroll[1];
        }
        if(scene?.lastSeen?.length && reading==='known') {
            const detail=element('details',null,'tw-map-history');detail.append(element('summary',t('上次确认')));
            for(const entry of scene.lastSeen) {
                const line=element('p',[entry.subject,entry.place || entry.spatial?.place].filter(Boolean).join(' · '));
                const proof=sourceLink(entry);if(proof)line.append(proof);detail.append(line);
            }
            box.append(detail);
        }
        if(atlas.hearsay?.length) {
            const detail=element('details',null,'tw-map-history');
            detail.append(element('summary',t('只闻其名')+' · '+atlas.hearsay.length));
            detail.append(element('small',[t('走法待确认'),t('准入待确认')].join(' · ')));
            for(const entry of atlas.hearsay) {
                const row=element('p',entry.name),proof=sourceLink(entry.evidence);
                if(proof)row.append(proof);detail.append(row);
            }
            box.append(detail);
        }
        if(reading==='reference' && atlas.variants?.length)box.append(referenceVariants(atlas.variants,t));
        const universe=pins.length?allKnownNodes():[];
        const pickedPins=new Map(pins.map(p=>[pinnedPlace(p,universe),p]).filter(([key])=>byKey.has(key)));
        if (image && pictureFailed!==key) {
            const surface=element('div',null,'tw-map-picture');
            const img=element('img');img.alt=t('故事底图');img.src=image;
            img.onerror=()=>{if (mapIdentity===key && img.isConnected) {pictureFailed=key;draw();}};
            surface.append(img);box.append(surface);
            if (pickedPins.size) {
                const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
                svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');
                for (const edge of edges) {
                    if (!walkableEdge(edge) || !hasEstablishedLayout(edge) || !edgeHeading(edge) || differentFloors(byKey.get(edge.from),byKey.get(edge.to))) continue;
                    const a=pickedPins.get(edge.from),b=pickedPins.get(edge.to);
                    if (!a || !b) continue;
                    const line=document.createElementNS(svg.namespaceURI,'line');
                    for (const [attr,n] of Object.entries({x1:a.x,y1:a.y,x2:b.x,y2:b.y})) line.setAttribute(attr,String(n));
                    line.setAttribute('data-status',edge.standing && edge.standing!=='observed'?edge.standing:edge.access);
                    line.setAttribute('class',edge.access==='blocked'?'blocked':'');svg.append(line);
                }
                surface.append(svg);
            }
            for (const [id,p] of pickedPins) {
                const node=byKey.get(id);
                const pin=button('●',event=>{if(armed)return;event.stopPropagation();choose(id);},'tw-map-pin');
                pin.style.left=p.x+'%';pin.style.top=p.y+'%';pin.dataset.active=String(id===focus);
                pin.setAttribute('aria-label',[node.name,...node.people].join(' · '));pin.title=pin.getAttribute('aria-label');
                const caption=element('span',node.name,'tw-map-pin-name');caption.setAttribute('aria-hidden','true');
                pin.dataset.side=p.x>65?'left':p.x<35?'right':'center';pin.dataset.low=String(p.y<23);
                pin.append(caption);surface.append(pin);
            }
            if (current) {
                const arm=button(armed?t('取消标点'):t('在底图上标出 {name}',{name:current.name}),()=>{
                    armed=armed?'':current.name;message='';draw();
                });arm.disabled=pending;box.append(arm);
                if (armed) {
                    surface.classList.add('tw-map-placing');
                    surface.onclick=e=>{const r=surface.getBoundingClientRect();if(r.width && r.height)setPin(armed,(e.clientX-r.left)*100/r.width,(e.clientY-r.top)*100/r.height);};
                    const form=element('form',null,'tw-map-coordinates');
                    const values=['X (%)','Y (%)'].map((axis,i)=>{
                        const wrap=element('label',axis),input=element('input');input.type='number';input.min='0';input.max='100';input.step='.01';input.required=true;
                        input.value=String((i?pickedPins.get(focus)?.y:pickedPins.get(focus)?.x)??50);wrap.append(input);form.append(wrap);return input;
                    });
                    const apply=element('button',t('保存坐标'));apply.type='submit';form.append(apply);
                    form.onsubmit=e=>{e.preventDefault();setPin(armed,values[0].valueAsNumber,values[1].valueAsNumber);};box.append(form);
                    notes.push(t('点选底图中的位置，或填写百分比坐标。'));
                }
            }
            if (current && !pickedPins.has(focus) && !armed) notes.push(t('这个地点尚未标在底图上。'));
            if (current && nodes.some(n=>!pickedPins.has(n.key))) {
                const picker=element('details',null,'tw-map-picker');
                picker.append(element('summary',t('从地点连线图选择标点')),mapDiagram(nodes,edges,focus,id=>{
                    if (pending) return;
                    focus=id;armed=pickedPins.has(id)?'':byKey.get(id).name;draw();
                },t,!!layer));
                box.append(picker);
            }
        } else {
            if (pictureFailed===key && image) notes.push(t('无法读取这张底图。'));
        }
        if (!current) notes.push(t('当前视角尚无可定位的地点。'));
        for (const text of notes) box.append(element('p',text,'tw-map-note'));
        if (!canReadBase) return;
        const controls=element('details',null,'tw-map-tools');controls.append(element('summary',t('管理底图')));
        const field=element('label',t('选择自己的地图图片')),upload=element('input');upload.type='file';upload.accept='image/png,image/jpeg,image/webp';upload.disabled=pending;
        upload.onchange=async()=>{
            const file=upload.files?.[0];if (!file) return;
            const identity=sequence;pending=true;message='';draw();
            try {
                const content=await readMapImage(file,t);if (sequence!==identity)return;
                const before=activeBoard().saved;
                const placements=(Array.isArray(before.placements)?before.placements:[]).filter(p=>!p.key.startsWith('manual/'));
                await save({...before,image:content,imageId:globalThis.crypto?.randomUUID?.()||String(Date.now()),placements},identity);
            } catch(e) {if (identity===sequence){message=e.message || t('无法读取这张底图。');pending=false;draw();}}
        };field.append(upload);controls.append(field);
        if (validImage) controls.append(button(t('移除自选底图'),()=>{
            const next={...saved,placements:(saved.placements || []).filter(p=>!p.key.startsWith('manual/'))};delete next.image;delete next.imageId;
            void save(next,sequence);
        }));
        box.append(controls);
        if (message) {const feedback=element('p',message);feedback.setAttribute('role','alert');box.append(feedback);}
    }
    return {update,hide};
}
