import {sourceAllows} from './attribution.js';
import {referenceMapSections} from './author.js';
import {spatialFact} from './geography.js';
import {placeKey} from './place-names.js';
import {intendedJourneys,nonCurrentMotion,observedPlaces,roomLandmark} from './spatial-observations.js';
import {interiorFacts} from './physical-atlas.js';

const key=placeKey;
const indoor=/(?:房间|卧室|书房|厨房|客厅|玄关|前厅|门厅|房|走廊|长廊|楼梯|楼层|一楼|二楼|三楼|室|校门|入口|门口|办公室|过道|平台|门厅|楼上|楼下|[一二三四五六七八九十\d]+楼)$|\b(?:room|study|kitchen|landing|corridor|hall(?:way)?|stairs?|floor|office|bedroom|lobby|foyer|entrance|upstairs|downstairs)$/iu;
const building=/(?:家|住宅|公寓|学校|中学|小学|大学|教学楼|行政楼|档案楼|图书馆|大厦|别墅|校区|楼房|宅|宅邸|庄园|旅馆|会馆)$|\b(?:house|home|apartment|academy|school|building|hotel|library|residence|manor|villa|lodge|inn|museum)$/iu;
const floorLabel=/^(?:第?[负一二三四五六七八九十\d]+[楼层]|楼上|楼下|upstairs|downstairs|(?:first|second|third|fourth|ground|top|basement|\d+(?:st|nd|rd|th)) floor)$/iu;
const broad=name=>building.test(name)||floorLabel.test(name)||/(?:镇|市|城区|村)$|\b(?:town|city|village)$/iu.test(name);
const quiet=/偷偷|悄悄溜|无人看见|没被.{0,8}看见|without (?:being seen|anyone noticing)|unnoticed/iu;
const elapsed=/(?:^|[。\n.!?])\s*(?:翌日|次日|几天后|多年后|数日后|多年以后|the (?:next|following) (?:morning|day)|(?:several|three|many) (?:days|years) later)/iu;
const joint=/一起|一同|结伴|同在|同处|并肩|和.{1,20}(?:站在|坐在|在)|\b(?:together|side by side|both)\b/iu;
function possessiveRoom(place,actor,row,note,people,building,level,hasOwnedRoom) {
    const cn=/^(我自己|他自己|她自己|你自己|自己|本人|我|他|她|你|您)(?:的)?(房间|卧室|卧房|寝室|书房)$/u.exec(place);
    const en=/^(my|his|her|their|your)( own)? (room|bedroom|study|bedchamber)$/iu.exec(place);
    if (!cn&&!en) return;
    const noun=(cn?cn[2]:en[3]).toLowerCase(),ref=(cn?cn[1]:en[1]).toLowerCase();
    const type=/书房|study/u.test(noun)?'study':'room';
    const literal=String(note.quote||'').trim(),named=actor && literal.startsWith(actor);
    const other=people.some(w=>w!==actor && w && literal.includes(w));
    const actorUsesFirst=/^(?:我|I\b)/u.test(literal);
    let owner;
    if (/^(?:我|我自己|my)$/u.test(ref)) owner=row.name;
    else if (/^(?:自己|本人)$/u.test(ref)) owner=actor;
    else if (/^(?:他自己|她自己)$/u.test(ref) || en?.[2] && /^(?:his|her|their)$/u.test(ref)) {
        if (named && !other && !actorUsesFirst) owner=actor;
    } else if (/^(?:你自己|your|你|您)$/u.test(ref)) {
        // “You are in your room” grounds the addressee through the same
        // grammatical subject that grounded the action. A name in a two-role
        // host alone cannot identify an unaddressed third person's bedroom.
        if (/^(?:你|您|you\b)/iu.test(literal) && actor!==row.name) owner=actor;
    } else if (named && !other && !actorUsesFirst && hasOwnedRoom?.(actor,type,building,level)) {
        owner=actor;
    }
    if (!owner) return {place:noun,roomType:type,unresolvedOwner:true};
    return {place:cn?owner+'的'+noun:owner+"'s "+noun,roomOwner:owner,roomType:type};
}
function locatePlace(raw,actor,row,previous,note,people,hasOwnedRoom) {
    const landmark=roomLandmark(raw.place)||{};
    let place=landmark.place||(landmark.relativePosition||raw.type==='landmark'?previous?.place:raw.place),house=raw.building,level=raw.floor;
    if (!place) return;
    const zh=/^(.{1,30}?(?:家|学校|中学|公寓|住宅|行政楼|教学楼|别墅|宅邸|宅|庄园|旅馆|会馆))的?(.{1,24})$/u.exec(place);
    const en=/^(.{1,42}?) (?:in|of|at) (?:the )?(.{1,36}?(?:House|Home|Academy|School|Building|Apartment|Manor|Residence|Villa|Lodge|Inn|Museum))$/iu.exec(place);
    if (zh) {house=zh[1];place=zh[2];}
    if (en) {house=en[2];place=en[1];}
    const layered=/^(?:第)?([一二三四五六七八九十\d]+[层楼])的?(.+)$/u.exec(place);
    if (layered) {level=layered[1];place=layered[2];}
    const personal=possessiveRoom(place,actor,row,note,people,house||previous?.building,level||previous?.level,hasOwnedRoom);
    if (personal) place=personal.place;
    if (building.test(place)) house=place;
    if (floorLabel.test(place)) level=place;
    if (raw.movement==='stairs' && /^(?:上(?:了)?楼|下(?:了)?楼|up (?:the )?stairs|down (?:the )?stairs)$/iu.test(place)) {
        place=/上/u.test(place)?'楼上':/下/u.test(place)?'楼下':/^up/iu.test(place)?'upstairs':'downstairs';level=place;
    }
    if (!house && (indoor.test(place)||floorLabel.test(place))) house=previous?.building;
    if (house && key(house)===key(previous?.building) && !level && !building.test(place)) level=previous?.level;
    const relativePosition=raw.relativePosition||landmark.relativePosition;
    return {place,...personal,...(house?{building:house}:{}),...(level?{level}:{}),...(relativePosition?{relativePosition}:{})};
}
function samePlace(a,b) {
    return !!(a && b && !a.unresolvedOwner && !b.unresolvedOwner && key(a.place)===key(b.place) &&
        (!a.building||!b.building||key(a.building)===key(b.building)) &&
        (!a.level||!b.level||key(a.level)===key(b.level)));
}
const overlaps=(a,b)=>a.quoteStart<b.quoteStart+b.quote.length && b.quoteStart<a.quoteStart+a.quote.length;
const sourceKey=(note)=>[note.source,note.quoteStart,note.subject,note.spatial.type,note.spatial.place,note.spatial.from,note.spatial.to,note.spatial.object].join('\u001f');
const hiddenNote=n=>!!(n.withdrawn||n.held||n.audienceStatus==='未明');
const actions={
    look:['看','look'],approach:['走近','approach'],knock:['敲门','knock'],tryOpen:['试开','try opening'],pass:['通过','pass'],
    touch:['触碰','touch'],move:['移动','move'],
};
const sides={n:['北','north'],e:['东','east'],s:['南','south'],w:['西','west'],
    middle:['中段','middle'],end:['尽头','end']};
const statuses={open:['已通行','open'],blocked:['受阻','blocked'],conditional:['有通行条件','conditional'],unknown:['能否通行待确认','access unconfirmed']};

// Publish only the observer's projected surface. Physical keys, source text
// and the full reference atlas never accompany door or object descriptions.
function nearbyForWriting(scene) {
    const area=scene.surroundings;
    if (!scene.here || !area || !samePlace({place:area.place},scene.here)) return;
    const afforded=items=>(Array.isArray(items)?items:[]).filter(a=>Object.hasOwn(actions,a));
    const exits=(area.exits||[]).filter(e=>e.label).map(e=>({label:e.label,identity:e.destination?'known':'unknown',...(e.kind?{kind:e.kind}:{}),
        ...(e.side?{side:e.side}:{}),...(e.port?{port:e.port}:{}),...(e.destination?{destination:e.destination}:{}),
        ...(e.destination && e.report?.speaker && e.report?.listener?{report:{speaker:e.report.speaker,listener:e.report.listener}}:{}),
        ...(e.destination && e.owner?.of && e.owner.relation==='parents'?{owner:{relation:'parents',of:e.owner.of}}:{}),
        access:Object.hasOwn(statuses,e.access)?e.access:'unknown',actions:afforded(e.actions),...(e.basis?{basis:e.basis}:{})}));
    const objects=(area.objects||[]).filter(o=>o.name).map(o=>({name:o.name,...(o.position?{position:o.position}:{}),
        ...(o.container?{container:o.container}:{}),actions:afforded(o.actions)}));
    if (exits.length||objects.length) return {place:scene.here.place,exits,objects};
}
function familiarForWriting(scene) {
    if (!scene.here || !scene.familiar) return;
    const places=(scene.familiar.places||[]).filter(p=>typeof p==='string' && p!==scene.here.place);
    const routes=(scene.familiar.routes||[]).filter(r=>r.from && r.to).map(r=>({from:r.from,to:r.to,...(r.via?{via:r.via}:{}),
        ...(r.returnOptions?.length?{returnOptions:r.returnOptions.filter(o=>o==='walk'||o==='bus')}:{} )}));
    const households=(scene.familiar.households||[]).filter(h=>h.resident && h.home && h.relations?.includes('parents'))
        .map(h=>({resident:h.resident,home:h.home,relations:['parents']}));
    // The room-facing exits already name their known destinations. For a
    // writing turn, start the short reminder of habitual routes near the actor.
    routes.sort((a,b)=>Number([b.from,b.to].includes(scene.here.place))-Number([a.from,a.to].includes(scene.here.place)));
    if (places.length||routes.length||households.length) return {places:places.slice(0,8),routes:routes.slice(0,6),...(households.length?{households}:{})};
}
function surroundingsText(area,viewer,english) {
    if (!area) return '';
    const i=english?1:0,localActions=row=>row.actions.map(a=>actions[a][i]).join(english?', ':'、');
    const exits=area.exits.map(e=>[e.label,e.side && sides[e.side]?.[i],e.port && sides[e.port]?.[i],
        e.destination?((e.basis==='reported'?(english?'reported destination ':'听人说通往'):(english?'known destination ':'认得门后是'))+e.destination):
            (english?'destination, owner and purpose unknown':'门后名称、屋主与用途未获知'),
        e.report && (english?'reported by '+e.report.speaker+' to '+e.report.listener:e.report.speaker+'告知'+e.report.listener),
        e.owner?.relation==='parents' && (english?(e.owner.of===viewer?'the speaker’s own parents ('+viewer+'’s parents)':e.owner.of+'’s parents'):
            (e.owner.of===viewer?'执笔者'+viewer+'自己的父母':e.owner.of+'的父母')),
        statuses[e.access][i],localActions(e)].filter(Boolean).join(' · '));
    const objects=area.objects.map(o=>[o.name,o.position,o.container,localActions(o)].filter(Boolean).join(' · '));
    return [exits.length && (english?'Exits visible from here: ':'此处能看见的出口：')+exits.join(' / '),
        objects.length && (english?'Objects visible here: ':'此处能看见的物品：')+objects.join(' / '),
        objects.length && (english?'Touch allows physical contact or testing. Describe an object as relocated only when move is established.':'触碰包括按压、试稳；写成已改变物品摆放位置时，需要相应的可移动依据。'),
        english?'Use the listed actions from this side. Unknown identity leaves ownership, purpose and prior explanations unknown; the visible door alone says nothing about a nameplate or its absence. Unknown state leaves the leaf, lock, access and occupancy unconfirmed. A passage direction supplies no additional exit. The actor can knock, look, try or ask.':
            '按所在侧可见外观和已列动作写。门后身份未知时，屋主、用途、谁曾介绍过以及有无名牌均无定论。状态待确认时，门扇开闭、锁况、通行和内侧有无人物均留白。通道延伸方向本身不证明还有别的出口。可走近、轻敲、试探或询问。'].filter(Boolean).join('\n');
}
// This vocabulary is assembled from the same visible objects used in the
// prompt. A door's anonymous face does not establish its ownership or room.
export function nearbyTerms(scene) {
    const area=scene?.surroundings;
    if (!area) return [];
    const terms=new Set();
    for (const e of area.exits) {
        const dir=sides[e.side];
        for (const name of [e.label,e.destination]) if (name) terms.add(name);
        if (e.kind!=='door') continue;
        for (const term of ['门','房门','门口','door','doorway']) terms.add(term);
        if (dir) for (const term of [dir[0]+'门',dir[0]+'侧的门',dir[0]+'边的门',dir[1]+' door',dir[1]+'ern door','door on the '+dir[1]+' side']) terms.add(term);
    }
    for (const o of area.objects) for (const name of [o.name,o.position,o.container]) if(name)terms.add(name);
    return [...terms];
}
export function writingLocation(scene) {
    if (!scene || !scene.positions.length) return;
    const location=p=>({person:p.subject,place:p.place,...(p.relativePosition?{relativeTo:p.relativePosition}:{}),...(p.building && p.building!==p.place?{building:p.building}:{}),
        ...(p.level && p.level!==p.place?{level:p.level}:{}),sourceFloor:p.floor});
    const facts={here:scene.here?location(scene.here):null,present:scene.present};
    if (scene.recentJourney) facts.completedJourney=scene.recentJourney;
    if (scene.plannedJourney) facts.plannedOnly=scene.plannedJourney;
    if (scene.lastSeen.length) facts.lastConfirmed=scene.lastSeen.slice(-8).map(location);
    const elsewhere=scene.positions.filter(p=>p.status==='current' && p.subject!==scene.viewer && !scene.present.includes(p.subject));
    if (elsewhere.length) facts.seenElsewhere=elsewhere.slice(-6).map(location);
    const surface=scene.surroundings;
    const objects=scene.here?scene.objects.filter(o=>samePlace(scene.here,{place:o.room,building:o.building,level:o.level}) &&
        (!surface || surface.objects?.some(item=>key(item.name)===key(o.name)))):[];
    if (objects.length) facts.roomObjects=objects.slice(-6).map(o=>({name:o.name,at:o.placement,...(o.container?{container:o.container}:{}),sourceFloor:o.floor}));
    const nearby=nearbyForWriting(scene),familiar=familiarForWriting(scene);
    if (nearby) facts.surroundings=nearby;
    if (scene.here && !nearby && !objects.length) facts.layoutEvidence='positionOnly';
    if (familiar) facts.familiar=familiar;
    return facts;
}
export function locationTerms(scene,english=false) {
    const facts=writingLocation(scene);
    if (!facts) return '';
    const label=p=>[p.building,p.level,p.place].filter(Boolean).join(' / ');
    const here=facts.here?(english?'Confirmed position of ':'已确认位置 · ')+facts.here.person+' — '+label(facts.here)+' (#'+facts.here.sourceFloor+')':
        (english?'Current position unconfirmed.':'当前位置待确认。');
    const present=facts.here?(english?'Physically present here: ':'此处已确认在场：')+facts.present.join('、'):'';
    const last=facts.lastConfirmed?.map(p=>p.person+' — '+label(p)+' (#'+p.sourceFloor+')').join(' / ');
    const elsewhere=facts.seenElsewhere?.map(p=>p.person+' — '+label(p)+' (#'+p.sourceFloor+')').join(' / ');
    const objects=facts.roomObjects?.map(o=>o.name+' — '+o.at+(o.container?' ('+o.container+')':'')).join(' / ');
    const trip=facts.completedJourney,plan=facts.plannedOnly,familiar=facts.familiar;
    const everyday=familiar && [...familiar.places,...familiar.routes.map(r=>[r.from,r.via,r.to].filter(Boolean).join(' → ')+
        (r.returnOptions?.length?' ('+(english?'usual return options: ':'平常返程可选：')+r.returnOptions.map(o=>english?o:o==='bus'?'乘公交':'步行').join(' / ')+')':''))].join(' / ');
    return [here,present,facts.layoutEvidence==='positionOnly' && (english?
        'Only the named position is confirmed. The room or floor has no established local layout. Continue with the person’s own action, speech, or an already evidenced item. A more precise spot, fixtures, relative directions, visibility and connecting passages require independent local evidence. An open question may start here. An earlier intention or offer attributed to the listener needs their actual words.':
        '此刻只确认了地点名，屋内或本层的具体布局未核实。接续人物自己的动作、说话或原文已有的手中物品。更细的落脚处、固定设施、视线和相对方位均需独立现场依据。可以开放地发问；追问对方先前的意向或提议，需要对方说过的原话。'),
        elsewhere && ((english?'Observed separately: ':'另处亲见：')+elsewhere),last && ((english?'Last confirmed only; current presence is unknown: ':'上次确认，当下位置未核实：')+last),
        trip && (english?'Completed journey, ending at the confirmed position: ':'已经走完的行程，末端是现址：')+[trip.from,...trip.through,trip.arrived].filter(Boolean).join(' → '),
        plan && (english?'Intention only, no movement confirmed: ':'尚未发生的行走打算：')+plan.text,
        objects && (english?'Observed room contents: ':'本房间已见物品：')+objects,surroundingsText(facts.surroundings,scene.viewer,english),
        ...(familiar?.households||[]).map(h=>english?h.resident+' lives in '+h.home+' with their own parents.':h.resident+'在'+h.home+'和自己的父母一起生活。'),
        everyday && (english?'Personally familiar places and routes (current access separate): ':'本人平常认识的地点与走法，通行状态另据现场：')+everyday].filter(Boolean).join('\n');
}

const normalizeSpot=value=>key(value).replace(/^(?:the |a |an |这间|那间)/u,'').replace(/[’']/gu,"'");
// Numbered storeys are ordinal labels. "Ground floor" is deliberately left
// to the source's numbering convention, as is an unnamed “upstairs”.
const ordinals=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth','eleventh','twelfth','thirteenth','fourteenth','fifteenth','sixteenth','seventeenth','eighteenth','nineteenth','twentieth'];
function storey(value) {
    const text=normalizeSpot(value);
    let m=/^(?:(\d+)(?:st|nd|rd|th)? floor|floor\s*#?(\d+))$/u.exec(text);
    if (m) return Number(m[1]||m[2]);
    m=/^([a-z]+) floor$/u.exec(text);
    if (m && ordinals.includes(m[1])) return ordinals.indexOf(m[1])+1;
    m=/^第?([一二两三四五六七八九十\d]+)(?:楼|层)$/u.exec(text);
    if (!m) return;
    if (/^\d+$/u.test(m[1])) return Number(m[1]);
    const digits='零一二三四五六七八九',n=m[1].replace(/两/gu,'二');
    if (n.length===1 && n!=='十') return digits.indexOf(n);
    const ten=/^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/u.exec(n);
    if (ten) return (ten[1]?digits.indexOf(ten[1]):1)*10+(ten[2]?digits.indexOf(ten[2]):0);
}
const restAt=/(?:\b(?:stop(?:s|ped)?|pause[sd]?|wait(?:s|ed)?|stand(?:s)?|stood|sit(?:s)?|sat|remain(?:s|ed)?|stay(?:s|ed)?|kneel(?:s|ed)?|am|are|is standing|lean(?:s|ed)?)\s+(?:(?:still|quietly|briefly|alone|right|down)\s+){0,2}(?:in|on|at|inside|by|beside|against)\s+(?:the\s+)?([^,;.?!]{1,75}?)\s*(?=\b(?:and|while|as|before|after|to (?:look|ask|listen|check))\b|[,;.?!]|$))|(?:在|守在|留在|站在|停在|坐在)([^，。！？；：\n]{1,30}?)(?:停下|停住|停了下来|停步|站定|站住|站着|站稳|坐下|坐着|驻足|守候|候着|等候|等着|静候|侧身|侧过身|转身|回头|抬头|环顾|听着|看着)|(?:站在|留在|坐在|停在|守在|身处)([^，。！？；：\n]{1,28}?)(?=[，。！？；：]|$)/giu;
const motionBefore=/(?:走(?:回|到|进|出|上|下|过)|来到|回到|返回|退回|折返|进入|穿过|跨(?:进|过)|绕(?:过|回)|抵达|到达|迈(?:进|出|过)|下了楼|上了楼|\b(?:walk|head|go|went|return|retrace|enter|cross|step|approach|move|reach|climb|come|came|descend|ascend)(?:s|d|ed)?\b)/iu;
const merely=/打算|想要|计划|希望|如果|等到|曾经|回忆|想象|要是|\b(?:plan(?:s|ned)? to|intend(?:s|ed)? to|hope to|want to|remember|if|before (?:entering|going)|imagine)\b/iu;
const site=/[门廊室厅房楼梯桥巷屋院镇街站馆堂舱]|入口|出口|岔口|庭园|花园|中段|尽头|\b(?:hall(?:way)?|room|office|study|kitchen|bedroom|foyer|stairs?|stair(?:case|well)|floor|landing|corridor|passage|door(?:way)?|entrance|exit|threshold|gate|yard|garden|street|alley|house|dock|bridge|station|lobby|balcony|intersection|platform|workshop|counter)\b/iu;
function allowedStart(target,scene) {
    const here=normalizeSpot(scene.here.place),spot=normalizeSpot(target);
    const originLevel=storey(scene.here.place),targetLevel=storey(target);
    if (originLevel!==undefined && originLevel===targetLevel) return true;
    if (spot===here || /^(?:原地|这里|这儿|当地|身边|脚下|目前的位置|place|the same spot|my spot|this spot|silence|thought)$/iu.test(spot)) return true;
    if (key(scene.here.building)===spot || key(scene.here.level)===spot) return true;
    if (!broad(here) && (spot.startsWith(here+'的') || spot.startsWith(here+'里') || spot.endsWith(' of '+here) || spot.endsWith(' in '+here))) return true;
    const local=[...(scene.surroundings?.exits||[]).map(e=>e.label),...(scene.surroundings?.objects||[]).map(o=>o.name)];
    // An observed door's visible side can be approached. Its named
    // destination is a different physical spot and is not a starting stance.
    const at=name=>{const label=key(name);return spot===label||spot===label+'前'||spot===label+'旁'||spot===label+'边'||spot===label+'面前'||spot===label+'旁边';};
    return local.some(at) || !!scene.roomObjects?.some(o=>spot.includes(key(o.name)) || spot===key(o.at));
}
export function positionConflict(body,scene,player) {
    if (!scene?.here?.place) return '';
    const prose=body.replace(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu,' ');
    const otherPlaces=[scene.completedJourney?.from,...(scene.completedJourney?.through||[]),...(scene.plannedOnly?.places||[]),
        ...(scene.lastConfirmed||[]).map(r=>r.place)].filter(p=>p && key(p)!==key(scene.here.place));
    const english=!/[\p{Script=Han}]/u.test(prose);
    for (const m of prose.matchAll(restAt)) {
        const target=(m[1]||m[2]||m[3]).trim();
        if (allowedStart(target,scene)) continue;
        if (!site.test(target) && !otherPlaces.some(p=>key(target).includes(key(p)))) continue;
        const lead=prose.slice(0,m.index);
        const clause=lead.split(/[。；;.!?，,]/u).at(-1);
        if (merely.test(clause) || /(?:[若想]|若是|如果|回想起|想象着|记得)|\b(?:perhaps|maybe|imagin\w*|wish\w*)\b/iu.test(clause)) continue;
        if ((scene.lastConfirmed||[]).some(r=>r.person!==player && clause.trimEnd().endsWith(r.person))) continue;
        // A new walk described before the stance may legitimately move the
        // player. A physical stance preceding that walk needs a current site.
        const base=normalizeSpot(target).replace(/(?:的)?(?:中段|中部|尽头|入口|门口|旁边)$/u,'')
            .replace(/(?:'s\s+|\s+)(?:threshold|entrance|midpoint|middle|end)$/iu,'').trim();
        const latestMove=lead.split(/[。;；.!?]/u).filter(Boolean).at(-1)||'';
        if (motionBefore.test(latestMove) && !merely.test(latestMove) && base && key(latestMove).includes(base)) continue;
        const numbered=target.match(/第?[一二两三四五六七八九十\d]+[楼层]|(?:[a-z]+|\d+(?:st|nd|rd|th)?) floor|floor \d+/iu)?.[0];
        if (numbered && storey(numbered)!==undefined && storey(numbered)===storey(scene.here.place))
            return english?'The floor ordinal matches '+scene.here.place+', but the precise feature '+target+' is unconfirmed. Continue at the known location or seek the feature.':
                '楼序「'+numbered+'」与「'+scene.here.place+'」一致；新加的具体落脚处「'+target+'」没有依据。可直接从已知楼层回应，或先去寻找这一处。';
        return english?'The player is at '+scene.here.place+'. The draft starts at '+target+' without first moving there. Begin from the confirmed site or show the intervening movement.':
            '玩家现址为「'+scene.here.place+'」，草稿开头已身处「'+target+'」，中间未写实际移动。请从现址行动，或先写出连续的移动。';
    }
    return '';
}
// Replaying the source in order is also the migration for pre-v1.4 chats.
// Indexed notes still provide supported readings outside the local grammar.
// Never persist a replay result or a character's browsing state to chat text.
export function replayLocations(rows,people,committedAt,allowed,hasOwnedRoom) {
    const live=new Map(),views=new Map(),paths=new Map(),journeys=new Map(),plans=new Map(),modalSpans=new Map(),rowFacts=new Map(),restrictions=new Map(),all=[];
    function view(who) {
        if (!views.has(who)) views.set(who,{positions:new Map(),objects:new Map()});
        return views.get(who);
    }
    function remember(who,rec) {
        const records=view(who).positions;
        records.set(rec.subject,{...rec,status:'current'});
    }
    function markLast(who,subject) {
        const records=view(who).positions,old=records.get(subject);
        if (old?.status==='current') records.set(subject,{...old,status:'lastSeen'});
    }
    function release(who,destination) {
        const old=live.get(who);
        if (!old || samePlace(old,destination)) return;
        for (const [viewer,v] of views) {
            if (viewer===who) {
                for (const [subject,r] of v.positions) if (subject!==who && samePlace(old,r)) markLast(who,subject);
            } else if (samePlace(old,live.get(viewer)) && samePlace(old,v.positions.get(who))) markLast(viewer,who);
        }
        live.delete(who);markLast(who,who);
    }
    const occupants=where=>[...live].filter(([,pos])=>samePlace(pos,where) && !broad(where.place)).map(([who])=>who);
    function commitFact(row,raw,spatial,known,extra={}) {
        const note={...raw,...extra,spatial,known:[...new Set(known)].filter(w=>w && sourceAllows(row,w,raw.quoteStart,raw.quote.length)),
            source:row.id,sourceRevision:row.rev,sceneGrounded:true};
        if (!note.known.length) return;
        note.id??='location/'+sourceKey(note);
        if (!rowFacts.has(row.id)) rowFacts.set(row.id,[]);
        rowFacts.get(row.id).push(note);
        all.push({note,floor:row.index,current:true});
        return note;
    }
    function restrict(row,raw,known) {
        if (!restrictions.has(row.id)) restrictions.set(row.id,[]);
        const denied=people.filter(w=>!known.includes(w) && (live.has(w) || /独自|单独|\balone\b/iu.test(raw.quote)));
        if (denied.length) restrictions.get(row.id).push({start:raw.quoteStart,end:raw.quoteStart+raw.quote.length,denied});
    }
    function travelStep(row,raw,to,via) {
        const who=raw.subject,trail=paths.get(who);
        if (!trail && !via) return;
        const prev=trail?.at||live.get(who);
        if (prev && !samePlace(prev,to)) {
            const spatial={type:'route',from:prev.place,to:to.place,access:'unknown',way:'forward',...(prev.building&&key(prev.building)===key(to.building)?{building:prev.building}:{}),
                ...(prev.level?{fromFloor:prev.level}:{}),...(to.level?{toFloor:to.level}:{}),...(raw.spatial.movement==='stairs'?{kind:'stairs'}:{})};
            commitFact(row,{...raw,kind:'地点',mode:'event',subject:who,slot:'',id:undefined},spatial,raw.known);
        }
        if (via) paths.set(who,{at:to,from:trail?.from||prev?.place,through:[...(trail?.through||[]),to.place]});
        else {
            if (trail) journeys.set(who,{from:trail.from,through:trail.through,arrived:to.place,sourceFloor:row.index});
            paths.delete(who);
        }
    }
    function position(row,raw) {
        const who=raw.subject,f=raw.spatial;
        const target=locatePlace(f,who,row,live.get(who)||paths.get(who)?.at,raw,people,hasOwnedRoom);
        if (!target) return;
        const atTarget=quiet.test(raw.quote)||broad(target.place)?[]:occupants(target);
        const unfinished=f.type==='visit';
        // An arrival observer at the destination cannot see a journey that
        // began elsewhere. A traveller can still know the whole itinerary.
        const describesJourney=/穿过|经过|沿着|\b(?:through|along|via)\b/iu.test(raw.quote);
        const known=[...new Set([...raw.known,...(!unfinished && !describesJourney?atTarget:[])])];
        const spatial={...f,type:f.type==='landmark'?'position':f.type,place:target.place,...(target.roomOwner?{roomOwner:target.roomOwner}:{}),
            ...(target.roomType?{roomType:target.roomType}:{}),...(target.unresolvedOwner?{unresolvedOwner:true}:{}),...(target.building?{building:target.building}:{}),
            ...(target.level?{floor:target.level}:{}),...(target.relativePosition?{relativePosition:target.relativePosition}:{})};
        const note=commitFact(row,raw,spatial,known);
        if (!note) return;
        restrict(row,raw,note.known);
        const rec={...target,subject:who,floor:row.index,start:raw.quoteStart,quote:raw.quote,
            source:row.id,sourceRevision:row.rev,note};
        if (f.movement==='depart') {release(who,null);paths.delete(who);plans.delete(who);journeys.delete(who);return;}
        if (f.movement==='pass') {travelStep(row,raw,rec,true);release(who,null);return;}
        if (unfinished) return;
        if (plans.get(who)?.floor<=row.index) plans.delete(who);
        if (journeys.get(who)?.arrived!==rec.place) journeys.delete(who);
        travelStep(row,raw,rec,false);release(who,rec);live.set(who,rec);
        for (const [w,v] of views) if (v.positions.has(who) && !note.known.includes(w)) markLast(w,who);
        for (const w of note.known) remember(w,rec);
        // On arrival, a person can now locate people already visible in this
        // room. Use only the evidence previously shared with this viewer.
        for (const other of atTarget) {
            const seen=view(who).positions.get(other);
            if (seen && samePlace(seen,rec)) remember(who,seen);
        }
    }
    function interior(row,raw) {
        const f=raw.spatial,who=raw.subject;
        if (f.type!=='object') {commitFact(row,raw,f,raw.known);return;}
        const note=commitFact(row,raw,f,raw.known);
        if (!note) return;
        restrict(row,raw,note.known);
        for (const w of note.known) {
            const object={name:f.object,room:f.place,placement:f.position,container:f.container,building:f.building,level:f.floor,
                subject:who,floor:row.index,start:raw.quoteStart,quote:raw.quote,source:row.id,sourceRevision:row.rev,note};
            const objects=view(w).objects;
            const identifier=JSON.stringify([key(f.building),key(f.floor),key(f.place),key(f.object)]);
            if (/(?:把|将).{1,28}(?:放回|放在|摆回|搁回|放到|移到|放进|收进)|\b(?:put(?:s)?|return(?:ed|s)?|move(?:d|s)?|place(?:d|s)?|tuck(?:ed|s)?)\b/iu.test(raw.quote)) {
                const prior=[...objects].filter(([k,o])=>k!==identifier && key(o.name)===key(f.object) && key(o.building)===key(f.building));
                if (prior.length===1) objects.delete(prior[0][0]);
            }
            objects.set(identifier,object);
        }
    }
    for (const [i,row] of rows.entries()) {
        const stored=committedAt(row).filter(n=>n.sourceRevision===row.rev);
        const reference=referenceMapSections(row.text);
        // A time skip breaks a sighting even when no new destination is stated.
        if (elapsed.test(row.text)) {
            for (const [viewer,v] of views) for (const who of v.positions.keys()) markLast(viewer,who);
            live.clear();paths.clear();plans.clear();journeys.clear();
        }
        const local=observedPlaces(row,people,rows[i-1]).filter(n=>!stored.some(s=>
            s.subject===n.subject && overlaps(s,n) && (hiddenNote(s)||!allowed(s))));
        const events=[];
        for (const n of local) {
            const indexed=stored.find(s=>!hiddenNote(s) && s.subject===n.subject && spatialFact(s)?.type===n.spatial.type &&
                !s.speaker && ['直接见闻','世界事实'].includes(s.knowledge) && overlaps(s,n) && allowed(s));
            if (!indexed) {events.push(n);continue;}
            const witnesses=indexed.known.filter(w=>!live.get(w)||n.known.includes(w)||samePlace(live.get(w),{place:n.spatial.place}));
            events.push({...n,id:indexed.id,known:[...new Set([...n.known,...witnesses])]});
        }
        for (const n of stored) {
            if (hiddenNote(n)||!allowed(n) || reference.some(s=>n.quoteStart<s.end && s.start<n.quoteStart+n.quote.length)) continue;
            const f=spatialFact(n);
            if (!f || !['position','visit','route','object'].includes(f.type) || f.standing!=='observed' ||
                !f.place && f.type!=='route' || events.some(e=>e.subject===n.subject && e.spatial.type===f.type && overlaps(e,n))) continue;
            // A quoted statement, future intention, remembered trip or distant
            // call can establish knowledge without confirming physical arrival.
            const sentence=row.text.slice(0,n.quoteStart).split(/[。！？.!?\n]/u).at(-1)+n.quote;
            const said=row.text.slice(0,n.quoteStart).split(/[。！？.!?\n]/u).at(-1);
            if ((f.type==='position'||f.type==='visit') && (nonCurrentMotion.test(sentence)||/[“「『"][^”」』"]*$/u.test(said))) continue;
            events.push({...n,spatial:f});
        }
        const fragments=[...row.text.matchAll(/[^。！？.!?，,；;\n]+/gu)];
        const intentions=intendedJourneys(row,people,rows[i-1]);
        if (intentions.length) modalSpans.set(row.id,intentions);
        const queue=[...events.map(n=>({end:n.quoteStart+n.quote.replace(/[。！？.!?]$/u,'').length,n})),
            ...intentions.map(plan=>({end:plan.start+plan.quote.length,plan})),
            ...fragments.map(m=>({end:m.index+m[0].length,m}))].sort((a,b)=>a.end-b.end||Number(!!a.m)-Number(!!b.m));
        let lastActor=row.name;
        for (const {n,m,plan} of queue) {
            if (plan) {plans.set(plan.actor,plan);continue;}
            if (n) {
                if (['position','visit','landmark'].includes(n.spatial.type)) {position(row,n);lastActor=n.subject;}
                else if (n.spatial.type==='route') {commitFact(row,n,n.spatial,n.known);restrict(row,n,n.known);}
                else interior(row,n);
                continue;
            }
            const before=row.text.slice(0,m.index).split(/[。！？.!?\n]/u).at(-1);
            const part=m[0].trim(),start=m.index+m[0].indexOf(part);
            if (nonCurrentMotion.test(before+part) || /[“「『"]/.test(before+part) || !sourceAllows(row,row.name,start,part.length) ||
                reference.some(s=>start<s.end && s.start<start+part.length)) continue;
            const explicit=people.find(p=>part.startsWith(p) && /^(?:把|将|把| put| placed| returned)/iu.test(part.slice(p.length)));
            const observer=explicit||(/^(?:我|I\b)/u.test(part)?row.name:lastActor);
            const at=live.get(observer);
            if (!at) continue;
            const facts=interiorFacts(part,{place:at.place,actor:observer,building:at.building,floor:at.level})||[];
            for (const fact of facts) {
                const f=fact.spatial;
                if (!f || !['object','route','place'].includes(f.type)) continue;
                if (f.type==='object' && f.object.split(/和|与|、|\s+and\s+/iu).every(w=>people.some(name=>key(name)===key(w))||live.has(w))) continue;
                const raw={subject:f.object||f.place||f.via||observer,known:[observer,...occupants(at)],kind:f.type==='object'?'物品':'地点',mode:'state',
                    quote:fact.quote,quoteStart:start+fact.start,value:fact.quote,knowledge:'直接见闻',slot:f.type==='object'?'物品位置':''};
                if (!row.text.startsWith(raw.quote,raw.quoteStart) || stored.some(s=>hiddenNote(s)&&overlaps(s,raw))) continue;
                interior(row,{...raw,spatial:f});
            }
        }
    }
    function sceneAt(who) {
        const v=view(who),positions=[...v.positions.values()],self=v.positions.get(who);
        const here=self?.status==='current'?self:null;
        const present=here?positions.filter(r=>r.status==='current' && (r.subject===who || samePlace(r,here) &&
            (!broad(here.place)||r.source===here.source && joint.test(here.quote)))).map(r=>r.subject):[];
        const recentJourney=journeys.get(who),p=plans.get(who);
        return {viewer:who,here,present,positions,lastSeen:positions.filter(r=>r.status==='lastSeen'),objects:[...v.objects.values()],
            ...(recentJourney?{recentJourney}:{}),...(p?{plannedJourney:{text:p.quote,places:p.places,sourceFloor:p.floor}}:{})};
    }
    function maySee(row,who,start,length) {
        const spans=restrictions.get(row.id)||[];
        if ((modalSpans.get(row.id)||[]).some(p=>p.actor!==who && start<p.start+p.quote.length && p.start<start+length)) return false;
        return !spans.some(s=>start<s.end && s.start<start+length && s.denied.includes(who));
    }
    function movementSpan(row,who,start,length) {
        if (!Number.isInteger(start)||!length) return false;
        const end=start+length;
        if ((modalSpans.get(row.id)||[]).some(p=>start>=p.start && end<=p.start+p.quote.length)) return true;
        return (rowFacts.get(row.id)||[]).some(n=>n.subject===who && ['position','visit','route'].includes(n.spatial.type) &&
            start>=n.quoteStart && end<=n.quoteStart+n.quote.length+1);
    }
    return {all,rowFacts,sceneAt,maySee,movementSpan};
}
