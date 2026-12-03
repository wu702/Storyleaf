import {placeKey,locationScope} from './place-names.js';

// A school affiliation can explain knowing its public gate. It cannot
// identify the pupil's classroom, a private room or today's entry conditions.
const restricted=/私宅|私室|住家|私人|卧室|教室|办公室|后台|后场|员工专用|教职工|机房|控制室|库房|禁区|\b(?:private|restricted|staff[- ]only|backstage|bedroom|classroom|office|control room|storeroom)\b/iu;
const school=/校门|校区正门|校园正门|主入口|公共入口|学校大门|\b(?:school gate|campus gate|main gate|public entrance|main entrance)\b/iu;
const work=/正门|公共入口|主入口|接待处|访客大厅|\b(?:main gate|public entrance|main entrance|reception|visitor lobby)\b/iu;
const local=/公交站|车站|站前广场|公共广场|镇广场|村口|社区正门|小区正门|\b(?:bus stop|train station|town square|village square|public square|main gate)\b/iu;
const relationPlaces={school,student:school,work,residence:local,resident:local,regular:local};
const house=/家$|住宅|家宅|宅邸|公寓|宅$|\b(?:home|house|manor|apartment|family residence)\b/iu;
const sharedRoom=/玄关|门厅|走廊|过道|楼梯|岔口|客厅|厨房|餐厅|卫生间|\b(?:foyer|vestibule|corridor|hallway|landing|junction|stairs|living room|lounge|kitchen|dining room|bathroom)\b/iu;
const parentsRoom=/父母(?:的)?(?:房间|房|卧室)|双亲(?:的)?房|\bparents?['’]?s? (?:bedroom|room)\b/iu;
const household=/父母|双亲|家人|\b(?:parents|family)\b/iu;
const schoolDaily=/校门|门厅|走廊|过道|楼梯|岔口|操场|食堂|图书馆|教学楼|自行车棚|礼堂|\b(?:school gate|campus gate|main gate|foyer|hallways?|corridor|stairs|junction|cafeteria|library|playing field|bike shed|assembly hall)\b/iu;
const lodging=/短租|租客|寄宿|房客|访客|\b(?:temporary tenant|lodger|guest)\b/iu;
const circulation=new Set(['corridor','stairs','junction','floor']);
const guestOrSecret=/客房|客人卧室|密室|暗室|隐藏|私人禁区|未开放|\b(?:guest (?:bed)?room|hidden|secret|off limits|concealed)\b/iu;
function siteMembership(legend,zones){
    const byScope=new Map();
    for(const n of legend){
        const s=n.spatial;if(s?.type!=='place'||s.hidden)continue;
        const scope=locationScope(n);
        if(!byScope.has(scope))byScope.set(scope,[]);
        byScope.get(scope).push(s);
    }
    const sites=new Map();
    for(const [scope,points] of byScope){
        const buildings=new Set(zones);
        // Walk below the named school/dwelling through building/wing nodes.
        // A common floor name must never connect two different buildings.
        for(let pass=0;pass<points.length;pass++){
            let grew=false;
            for(const p of points){
                if(!['building','district','campus','wing','site'].includes(p.kind)||buildings.has(placeKey(p.place)))continue;
                if([p.building,p.parent,p.area].some(v=>buildings.has(placeKey(v)))){buildings.add(placeKey(p.place));grew=true;}
            }
            if(!grew)break;
        }
        sites.set(scope,buildings);
    }
    return (s,scope)=>{
        const roots=sites.get(scope)||new Set(zones);
        if(s.building)return roots.has(placeKey(s.building))?zones[0]:'';
        return [s.place,s.area,s.parent].some(v=>roots.has(placeKey(v)))?zones[0]:'';
    };
}

export function publicPlaceNotes(legend,rules,viewer,sourceById) {
    const result=[],seen=new Set();
    for (const rule of rules) {
        const category=relationPlaces[rule.relation];
        if (rule.person!==viewer || !category || !rule.publicAreas?.length || !rule.quote) continue;
        const source=sourceById(rule.source),start=source?.text.indexOf(rule.quote)??-1;
        if (start<0 || (rule.sourceRevision && rule.sourceRevision!==source.rev)) continue;
        const zones=rule.publicAreas.map(placeKey).filter(Boolean);
        const scope=locationScope(rule) || locationScope({...source,sourceType:source.type,source:source.id});
        const resident=rule.relation==='residence' && (rule.places.some(n=>house.test(n)) ||
            legend.some(n=>n.spatial?.kind==='building' && zones.includes(placeKey(n.spatial.place))));
        const pupil=rule.relation==='school',familiar=new Set();
        const matchesZone=siteMembership(legend,zones);
        const associated=new Set(legend.filter(n=>n.spatial?.type==='place' && matchesZone(n.spatial,locationScope(n))).map(locationScope));
        const sameArea=n=>locationScope(n)===scope || (n.source?.startsWith('reference/') && associated.size===1 && associated.has(locationScope(n)) && !!matchesZone(n.spatial,locationScope(n)));
        for (const record of legend) {
            const s=record.spatial,name=s?.place;
            if (s?.type!=='place' || !name || record.mapLayout || ['plan','report'].includes(record.mapStanding)) continue;
            if (!sameArea(record) || s.hidden) continue;
            const zone=matchesZone(s,locationScope(record)) || zones.find(z=>placeKey(name).startsWith(z) && placeKey(name)!==z);
            const boundary=resident && zone && s.kind==='room' && !guestOrSecret.test(name) && !lodging.test(rule.quote);
            const daily=zone && ((resident && (circulation.has(s.kind)||boundary||sharedRoom.test(name) || (parentsRoom.test(name) && (!lodging.test(rule.quote)||household.test(rule.quote))))) ||
                (pupil && (circulation.has(s.kind)||s.kind==='building'||schoolDaily.test(name)) && !restricted.test(name)));
            if (!zone || (!daily && (restricted.test(name) || !(s.public===true || category.test(name)))))continue;
            familiar.add(placeKey(name));
            const key=JSON.stringify([viewer,rule.source,zone,placeKey(s.floor),placeKey(name)]);
            if (seen.has(key)) continue;
            seen.add(key);
            result.push({id:'background-place:'+key,kind:'地点',mode:'event',subject:viewer,known:[viewer],
                source:source.id,sourceRevision:source.rev,sourceType:source.type,title:source.title,
                quote:rule.quote,quoteStart:start,value:name,knowledge:'世界事实',dependsOn:[],mapLegend:true,mapStanding:'map',
                mapFamiliar:true,mapFamiliarity:rule.relation,...(scope?{mapScope:scope}:{}),spatial:{type:'place',place:name,area:s.area || rule.publicAreas.find(a=>placeKey(a)===zone),
                    ...(s.kind?{kind:s.kind}:{}),...(s.axis?{axis:s.axis}:{}),...(s.building?{building:s.building}:{}),
                    ...(s.floor?{floor:s.floor}:{}),...(s.parent?{parent:s.parent}:{}),
                    ...(s.physicalId?{physicalId:s.physicalId}:{}),...(boundary?{boundaryKnowledge:true}:{})},
                landmarkSource:{source:record.source,sourceRevision:record.sourceRevision,quote:name,sourceType:record.sourceType,title:record.title}});
        }
        if((!resident && !pupil) || !familiar.size)continue;
        for(const record of legend){
            const s=record.spatial;
            if(s?.type!=='route' || !s.from || !s.to || !matchesZone(s,locationScope(record)) || !sameArea(record) ||
                record.mapLayout || ['plan','report'].includes(record.mapStanding) || s.relation || s.hidden ||
                !familiar.has(placeKey(s.from)) || !familiar.has(placeKey(s.to)))continue;
            const key=JSON.stringify([viewer,rule.source,record.id]);
            if(seen.has(key))continue;seen.add(key);
            result.push({id:'home-route:'+key,kind:'地点',mode:'event',subject:viewer,known:[viewer],source:source.id,
                sourceRevision:source.rev,sourceType:source.type,title:source.title,quote:rule.quote,quoteStart:start,
                value:s.from+' → '+s.to,knowledge:'世界事实',dependsOn:[],mapLegend:true,mapStanding:'map',
                mapFamiliar:true,mapFamiliarity:'commute',...(scope?{mapScope:scope}:{}),spatial:{type:'route',from:s.from,to:s.to,
                    ...Object.fromEntries(['way','kind','fromId','toId','fromSide','toSide','fromPort','toPort','building','floor','area','fromFloor','toFloor','axis','via'].filter(k=>s[k]!=null).map(k=>[k,s[k]])),access:'unknown'},
                landmarkSource:{source:record.source,sourceRevision:record.sourceRevision,quote:s.from+' → '+s.to,
                    sourceType:record.sourceType,title:record.title}});
        }
    }
    return result;
}
