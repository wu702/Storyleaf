import {roomFeatures,featureTraits} from './space-features.js';
// Indoor evidence keeps the room, the side of its exit and the axis of
// the passage separate. A doorway has one endpoint in each adjoining space.
const sideNames={东:'e',西:'w',南:'s',北:'n',east:'e',west:'w',north:'n',south:'s'};
const opposite={e:'w',w:'e',n:'s',s:'n'};
const direction=s=>sideNames[String(s||'').toLowerCase()]||'';
const plain=s=>String(s||'').trim().replace(/^(?:the |an? )/iu,'').replace(/[。.!！]$/u,'').trim();
const axisOf=s=>/东西|east[–— -]west|west[–— -]east/iu.test(s)?'ew':/南北|north[–— -]south|south[–— -]north/iu.test(s)?'ns':'';
export function placeKind(value) {
    const s=String(value||'');
    if(/楼梯|阶梯|stair(?:case|way|well|s)?\b/iu.test(s))return 'stairs';
    if(/走廊|长廊|过道|廊道|\b(?:corridor|hallway|passageway)\b/iu.test(s))return 'corridor';
    if(/岔口|交叉口|分岔口|\b(?:junction|crossroads|intersection)\b/iu.test(s))return 'junction';
    if(/^(?:地下|地上)?[零〇一二三四五六七八九十百\d]+[层楼]$|\b(?:first|ground|second|third|\d+(?:st|nd|rd|th)) floor$|^floor\s+\d+$/iu.test(s))return 'floor';
    if(/(?:室|房|房间|厅|玄关|厨房|库房|盥洗间|门廊|餐区)$|\b(?:foyer|lounge|hall|bedroom|study|room|workroom|workshop|kitchen|office|bathroom|vestibule)$/iu.test(s))return 'room';
    if(/(?:镇|市|乡|村)$|\b(?:town|city|village)$/iu.test(s))return 'town';
    if(/(?:楼|家|宅|院|大厦|酒店|车站|客运站)$|\b(?:house|home|building|manor|academy|school|station)$/iu.test(s))return 'building';
    if(/门$|\b(?:door|gate|doorway)$/iu.test(s))return 'door';
    return 'place';
}
function cleanObject(value) {
    return plain(value).replace(/^(?:那|这|一)(?:把|个|只|本|块|件|张|枚|支|台|串|架|部|盏|条|些)/u,'').trim();
}
function holder(position) {
    const en=/(?:shelf|drawer|compartment) (?:of|in) (?:the )?(.+)$|(?:on|in|inside) (?:the |an? )?(.+?)(?:['’]s (?:top|lower|bottom|upper) (?:shelf|drawer))?$/iu.exec(position);
    if(en)return plain(plain(en[1]||en[2]).replace(/^(?:bottom|lower|upper|top) (?:shelf|drawer) of /iu,'')).replace(/^(?:the |an? )/iu,'');
    const cn=/^(?:在)?(.+?)(?:的)?(?:下层|上层|中层|底层|最上层|最下层|抽屉(?:里|中|内)?|上面|里面|内部|上|里|内|中)$/u.exec(position);
    return cn?cn[1]:'';
}
function objectIn(line,place) {
    if(!place)return;
    let item='',position='';
    const put=/(?:把|将)([^，,。；;]{1,26}?)(?:轻轻|重新|又)?(?:搁回|放回|收回|摆回|移回|收进|放进|放到|摆到|移到|搁到|搁在|放在|摆在|移到|塞在|夹在|塞进|倚在|靠在|挪到|放入)(?:到|在)?([^，,。；;]{1,35})$/u.exec(line);
    const en=/\b(?:put(?:s)?|place[ds]?|set[s]?|return(?:ed|s)?|move[ds]?|tuck(?:ed|s)?|left|leave[s]?)\s+(?:the |my |her |his |an? )?(.+?)\s+(?:back\s+)?((?:onto|on|in|inside|under|beside|next to|against|by)\s+(?:the |a |an )?.+)$/iu.exec(line);
    const rests=/^(?:the |a |an )?(.+?) (?:is|are|lies?|rests?|sits?|stands?|hangs?) ((?:along|against|on|under|inside|in|beside|by|next to) .+)$/iu.exec(line);
    const absolute=/^((?:沿着?|靠着?|贴着?)?[东西南北]墙(?:边|旁)?)(?:的|边放着|摆着|放着|靠着|有)(.{1,17})$/u.exec(line);
    const beside=/^(.{1,20}?)(?:摆在|放在|挂在|搁在|位于|贴着|靠着|沿着|倚在|在)(.{1,30}(?:墙|墙边|墙旁|下层|上层|底层|中层|旁边|下面|上面|抽屉里|桌边|桌上|架上|柜里|盒里))$/u.exec(line);
    const contains=/^(.{1,24}?(?:下层|上层|底层|中层|墙边|抽屉里|盒里|桌上|窗边))(?:的|放着|摆着|搁着|有)(.{1,17})$/u.exec(line);
    if(put)[,item,position]=put;
    else if(en)[,item,position]=en;
    else if(absolute||contains)[,position,item]=absolute||contains;
    else if(beside)[,item,position]=beside;
    else if(rests)[,item,position]=rests;else return;
    item=cleanObject(item);position=plain(position);
    if(!item || item.length>48 || !position || position.length>70 || /^(?:I|we|you|she|he|they|我|我们|他们|她|他)$/iu.test(item) ||
        /(?:看见|看到|站在|走到|穿过|there is|there are)/iu.test(item))return;
    const container=holder(position);
    return {type:'object',place,object:item,position,...(container?{container}:{}),...((put||en)?{relocated:true}:{})};
}
// In omitted-subject clauses place is supplied by the caller's live scene.
// A relative direction is kept as phrased until a compass reference exists.
export function interiorFacts(text,options={}) {
    if(typeof text!=='string' || text.length>1_000_000)return [];
    const facts=[],room=options.place||'',floor=options.floor||'',building=options.building||'';
    const quoted=[...text.matchAll(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|"[^"]*(?:"|$)/gu)];
    for(const sentence of text.matchAll(/[^。！？.!?\r\n；;]+[。！？.!?；;]?/gu)) {
        const quote=sentence[0].trim(),start=sentence.index+sentence[0].indexOf(quote);
        if(!quote || quote.length>340 || /[?？]|打算|打听|听说|据说|想象|假设|假如|计划|如果|回忆|尚未|并无|并非|没有|\b(?:plans? to|intend(?:s|ed)? to|heard that|imagine[sd]?|perhaps|rumou?r|if|would|didn't|did not|doesn't|does not|no longer)\b/iu.test(quote) ||
            quoted.some(q=>start<q.index+q[0].length&&q.index<start+quote.length))continue;
        const line=quote.replace(/[。！？.!?；;]$/u,'').trim();
        const emit=spatial=>facts.push({spatial:{...spatial,...featureTraits(quote,spatial),...(building?{building}:{}),...(floor?{floor}:{})},quote,start});
        const declare=(place,kind,more={})=>emit({type:'place',place,kind,...more});
        const passage=(from,to,more={})=>{if(from&&to&&from!==to)emit({type:'route',from,to,way:'both',access:'unknown',kind:'passage',...more});};
        let matched=false,m;
        if(room){
            // A physical obstruction updates the specific exit only when
            // the passage itself is explicitly described as blocked or clear.
            const obstruction=/^(?:一(?:个|只|张)|那(?:个|只|张))?([^，,]{1,18}?)(?:挡住|堵住|封住)(?:了)?([东西南北])(?:侧|边|面)?(?:的)?(?:房门|大门|门口|门|出口)$/u.exec(line);
            const obstructionEn=/^(?:the |an? )?(.{1,35}?) (?:blocks?|blocked|is blocking|obstructs?|obstructed) (?:the )?(north|west|south|east)(?:ern)? (door|exit|doorway)$/iu.exec(line);
            const reopened=/(?:^|[,，])(?:现在|如今)?([东西南北])(?:侧|边|面)?(?:的)?(?:房门|门口|门|出口)(?:现在|已|又)?(?:能通过|可以通行|恢复通行|畅通|能通行|重新开放)(?:了)?$/u.exec(line);
            const reopenedEn=/(?:^|[,，] )?(?:the )?(north|west|east|south)(?:ern)? (?:door|exit|doorway) (?:is|was) (?:now |again |once again )?(?:unblocked|clear|passable|open again)$/iu.exec(line);
            const block=obstruction||obstructionEn,open=reopened||reopenedEn;
            if(block||open){
                const side=direction(block?block[2]:open[1]),label=block?(obstruction?line.slice(line.lastIndexOf(block[2])):block[2]+' '+block[3]):(reopened?open[1]+'门':open[1]+' door');
                if(block)emit({type:'object',object:cleanObject(block[1]),place:room,position:label});
                emit({type:'route',from:room,via:label,fromSide:side,kind:'door',access:block?'blocked':'open',statusOnly:true});
                continue;
            }
        }
        const features=roomFeatures(line,room);
        if(features.length){for(const f of features)emit(f);continue;}
        const floors='((?:地下)?[〇零一二三四五六七八九十百\\d]+(?:楼|层))',ladder='(楼梯间|楼梯平台|楼梯口|楼梯|平台)';
        const stairs=new RegExp('^'+floors+'(?:的)?'+ladder+'(?:直接)?(?:连接|接|通向|通往)'+floors+'(?:的)?'+ladder+'$','u').exec(line);
        const stairRange=new RegExp('^(楼梯|楼梯间)(?:由|从)'+floors+'(?:直达|通向|通往|上到|下到|连接到|到)'+floors+'$','u').exec(line);
        const stairsEn=/^(?:the )?(stairs|staircase|stairwell|landing) on (?:the )?(.+? floor) (?:connects? to|leads? to|continues? to) (?:the )?(stairs|staircase|stairwell|landing) on (?:the )?(.+? floor)$/iu.exec(line);
        const rangeEn=/^(?:the )?(stairs|staircase|stairwell) (?:connects?|leads? from|runs? from) (?:the )?(.+? floor) (?:and |to )(?:the )?(.+? floor)$/iu.exec(line);
        if(stairs||stairRange||stairsEn||rangeEn){
            const [from,fromFloor,to,toFloor]=stairs?[stairs[2],stairs[1],stairs[4],stairs[3]]:stairsEn?
                [stairsEn[1],stairsEn[2],stairsEn[3],stairsEn[4]]:[(stairRange||rangeEn)[1],(stairRange||rangeEn)[2],(stairRange||rangeEn)[1],(stairRange||rangeEn)[3]];
            if(fromFloor!==toFloor){
                const b=building?{building}:{};
                for(const [place,f] of [[from,fromFloor],[to,toFloor]])
                    facts.push({spatial:{type:'place',place,kind:'stairs',parent:f,floor:f,...b},quote,start});
                facts.push({spatial:{type:'route',from,to,fromFloor,toFloor,kind:'stairs',way:'both',access:'unknown',...b},quote,start});
                continue;
            }
        }
        // The room side and the corridor axis are independent statements.
        m=/^(?:(?:在)?(.{1,30}?)(?:的|内的|里的))?([东西南北])(?:侧|边|面)?(?:的)?(?:房门|门口|门)(?:外|外面)?(?:接着|连接|连着|接|通往|通向|是|为)(?:一条|一段)?(.{0,20}(?:走廊|长廊|过道|廊道))$/u.exec(line);
        const doorEn=/^(?:(.+?)['’]s |(?:the )?)?(north|south|east|west)(?:ern)? (?:door|doorway|exit)(?: of (?:the )?(.+?))? (?:opens (?:onto|into)|leads to|connects to|joins) (?:the |an? )?(.+?(?:corridor|hallway|passageway))$/iu.exec(line);
        if(m||doorEn) {
            const from=plain(m?m[1]||room:doorEn[3]||doorEn[1]||room),to=plain(m?m[3]:doorEn[4]),side=direction(m?m[2]:doorEn[2]);
            if(from && to){declare(to,'corridor',axisOf(to)?{axis:axisOf(to)}:{});passage(from,to,{kind:'door',fromSide:side,toSide:opposite[side]});matched=true;}
        }
        // Exits along a hallway retain the port along the long axis plus the
        // side of the door itself. Several distinct exits can share one side.
        m=/^(.+?(?:走廊|长廊|过道))?(?:的)?(东端|西端|南端|北端|尽头|中段|中部|中央)?(?:的)?([东西南北])(?:侧|边|面)?(?:的|有)?(?:一扇|扇)?(?:房门|门)?(?:通往|通向|开向|连着|连接|是)(.{1,30})$/u.exec(line);
        const slotEn=/^(?:at (?:the )?(middle|center|end|north end|south end|east end|west end) of (?:the )?)?(.+?(?:corridor|hallway))(?:['’]s)?(?: (?:at|in) (?:the )?(middle|center|end|north end|south end|east end|west end))?[, ]+(?:the |a )?(north|south|east|west)(?:ern)? (?:door|doorway|exit) (?:opens (?:onto|into)|leads to|connects to) (?:the )?(.+)$/iu.exec(line);
        if(!matched && (m||slotEn)) {
            const hallway=plain(m?m[1]||room:slotEn[2]),dest=plain(m?m[4]:slotEn[5]),slot=m?m[2]:slotEn[1]||slotEn[3],side=direction(m?m[3]:slotEn[4]);
            if(placeKind(hallway)==='corridor' && dest){
                const port=/中|middle|center/iu.test(slot)?'middle':/尽头|^end$/iu.test(slot)?'end':direction(slot?.split(' ')[0])||direction(slot?.[0]);
                declare(hallway,'corridor',axisOf(hallway)?{axis:axisOf(hallway)}:{});
                passage(hallway,dest,{kind:'door',fromSide:side,toSide:opposite[side],...(port?{fromPort:port}:{})});matched=true;
            }
        }
        m=/^(.+?(?:廊|廊道|过道))(?:的)?(中段|中部|中央|尽头|[东西南北]端)(?:有|设有|是|接)(?:一道|一个|处)?(.{0,10}(?:岔口|交叉口|分岔口))$/u.exec(line);
        const jEn=/^(?:the |a )?(.+?(?:corridor|hallway)) has (?:a |the )?(junction|intersection) (?:at|in) (?:its |the )?(middle|center|end|north end|south end|east end|west end)$/iu.exec(line);
        if(!matched && (m||jEn)) {
            const corridor=plain(m?m[1]:jEn[1]),dest=plain(m?m[3]:jEn[2]),port=m?m[2]:jEn[3];
            declare(corridor,'corridor',axisOf(corridor)?{axis:axisOf(corridor)}:{});declare(dest,'junction');
            passage(corridor,dest,{fromPort:/中|middle|center/iu.test(port)?'middle':/尽头|^end$/iu.test(port)?'end':direction(port.split(' ')[0])||direction(port[0])});matched=true;
        }
        m=/^(?:从)?(.{1,24}?)(?:处)?(?:向|往|朝)([东西南北])(?:走)?(?:穿过|经由|经过|沿着|经|沿)(.{1,24}?(?:廊|廊道|过道))(?:可(?:以)?)?(?:通往|通向|抵达|到达|到)(.{1,30})$/u.exec(line);
        const legEn=/^(?:from (?:the )?)?(.+?)[, ]+(?:go |head |turn |walk )?(north|south|east|west) (?:through|along|via) (?:the |an? )?(.+?(?:corridor|hallway)) to (?:the )?(.+)$/iu.exec(line);
        if(!matched && (m||legEn)) {
            const [,a,sideName,b,c]=m||legEn,side=direction(sideName),via=plain(b);
            const axis=axisOf(via);declare(via,'corridor',axis?{axis}:{});
            passage(plain(a),via,{fromSide:side,toPort:opposite[side]});passage(via,plain(c),{fromPort:side,fromSide:side,toSide:opposite[side]});matched=true;
        }
        m=/^(?:在|站在)?(.{0,22}?)(?:里|内|中|里头)?(?:可以|能|只)?(?:看见|看到)(?:了)?([东西南北])(?:边|侧|面)(?:的|有)?(?:一扇|有一扇)?门$/u.exec(line);
        const seeEn=/^(?:.*?\b(?:sees?|saw|can see|notice[ds]?)|there (?:is|was)) (?:an? |the )?(?:(north|south|east|west)(?:ern)? (?:doorway|door)|(?:doorway|door) (?:on|in|to) (?:the )?(north|south|east|west)(?: side| wall)?)$/iu.exec(line);
        if(!matched && room && (m||seeEn)){
            const token=m?m[2]:seeEn[1]||seeEn[2],side=direction(token);
            const dest=m?token+'侧的门':token.toLowerCase()+' door';
            declare(dest,'door',{anonymous:true});passage(room,dest,{kind:'door',fromSide:side,toSide:opposite[side],anonymous:true});matched=true;
        }
        m=/^(?:进门|入门)(?:后)?(?:的)?(左手|右手|左边|右边)(?:边)?(?:是|为|有)(.{1,24})$/u.exec(line);
        const relEn=/^(?:on (?:your|the) (left|right) (?:when|as) (?:you )?enter(?:ing)?(?: is)?|(?:as|when) you enter[, ]+(?:on )?(?:your|the) (left|right) is) (?:the |a )?(.+)$/iu.exec(line);
        if(!matched && room && (m||relEn)){declare(plain(m?m[2]:relEn[3]),'place',{relativeTo:room,relativePosition:m?'进门'+m[1]:'on the '+(relEn[1]||relEn[2])+' when entering'});matched=true;}
        if(matched)continue;
        const phrases=line.split(/[,，]/u).map(s=>s.trim());
        for(const phrase of phrases){
            const object=objectIn(phrase,room);
            if(object)emit(object);
        }
    }
    return facts;
}

const floorCN='(?:地上|地下)?[〇零一二三四五六七八九十百\\d]+(?:层|楼)';
const homeCN='[^：:，。！？;；\\n]{1,26}?(?:住宅|家宅|公寓|大厦|大楼|宅邸|宅院|校区|校园|中学|高中|行政楼|教学楼|旅馆|大院|楼|家|宅|馆|院|苑)';
const floorEN='(?:ground|first|second|third|fourth|fifth|basement|\\d+(?:st|nd|rd|th)?)\\s+floor|floor\\s+\\d+';
const homeEN="(?:[\\p{L}\\d’'-]+\\s+){0,5}(?:House|Home|Manor|Building|Block|School|Academy|Hall|Inn|Lodge|Apartment)";
const trimName=s=>plain(s).replace(/^(?:在|位于|从|的|一条|一间|一处)/u,'');
const indoorName=value=>{const s=trimName(value);return s&&s.length<=48&&!/[，,;；:：?!]|可以|不能|不得|应该|可能|也许|设置|位于|\b(?:can|might|should|must|located|is|are|would)\b/iu.test(s)?s:'';};
const alpha=s=>s.replace(/^(?:the|an?)\s+/iu,'');
const buildingLabel=s=>trimName(s).replace(/^楼层图[：: ]*|^平面图[：: ]*|^Floor plan(?: of)? /iu,'').trim();
export function authoredInterior(text) {
    if(typeof text!=='string'||text.length>1_000_000)return [];
    let building='',floor='',room='';
    const facts=[];
    for(const row of text.matchAll(/[^\n\r。！？.!?；;]+[。！？.!?；;]?/gu)){
        const quote=row[0].trim(),line=quote.replace(/[。！？.!?；;]$/u,'').trim(),start=row.index+row[0].indexOf(quote);
        if(!quote||quote.length>340||/[?？]|据说|听说|打算|计划|没有|不通|并无|并非|不会|假如|如果|\b(?:if|not|never|might|would|planned|rumou?red)\b|n['’]t\b/iu.test(quote))continue;
        const emit=s=>facts.push({spatial:s,quote,start});
        function scope(b,f){
            building=buildingLabel(b);floor=trimName(f);room='';
            if(building)emit({type:'place',place:building,kind:placeKind(building)==='town'?'town':'building'});
            if(floor)emit({type:'place',place:floor,kind:'floor',building,parent:building,floor});
        }
        function member(n,p=floor||building,kind){
            const place=indoorName(n);
            if(place)emit({type:'place',place,kind:kind||placeKind(place),...(building?{building}:{}),...(floor?{floor}:{}),...(p?{parent:p}:{})});
            return place;
        }
        const alias=/^(.+?)(?:又名|又称|亦称|也叫|又叫|别称(?:为|是)?)[“「]?(.+?)[”」]?$|^(?:the )?(.+?) (?:is also (?:known as|called)|is nicknamed|is otherwise called|aka) (?:the )?(.+)$/iu.exec(line);
        if(alias){
            const place=indoorName(alias[1]||alias[3]),aka=indoorName(alias[2]||alias[4]);
            if(place && aka && place!==aka && (placeKind(place)!=='place'||placeKind(aka)!=='place'||/路|街|塔|门|巷|码头|车站|\b(?:pier|lane|road|street|tower|square)\b/iu.test(place))){
                emit({type:'place',place,kind:placeKind(place),aliases:[aka],...(building?{building}:{}),...(floor?{floor,parent:floor}:{})});continue;
            }
        }
        const townLine=new RegExp('^(.{1,22}?(?:镇|市|村))(?:内|中|里)?(?:有|包括)('+homeCN+')$','u').exec(line)
            || new RegExp('^('+homeEN+') (?:is|stands|lies) in (.+? (?:Town|City|Village))$','iu').exec(line);
        if(townLine){const zh=/[镇市村](?:内|中|里)?(?:有|包括)/u.test(line),town=trimName(zh?townLine[1]:townLine[2]),b=trimName(zh?townLine[2]:townLine[1]);
            emit({type:'place',place:town,kind:'town'});emit({type:'place',place:b,kind:'building',town,parent:town});continue;}
        let m=new RegExp('^('+homeCN+')\\s*(?:[/／·：:—-]\\s*)?('+floorCN+')\\s*(?:[:：]\\s*|(?:内|中|里)?(?:包括|设有|有)\\s*|$)(.*)$','u').exec(line);
        if(m && /位于|坐落在|设在|在|坐落于|置于/u.test(m[1]))m=null;
        const secEN=new RegExp('^(?:Floor plan(?: of)?[ :]+)?('+homeEN+')\\s*[/·:,—-]\\s*(?:the )?('+floorEN+')\\s*[:：]?\\s*(.*)$','iu').exec(line);
        const onEN=new RegExp('^On the ('+floorEN+') of (?:the )?('+homeEN+')[, ]+(?:there (?:is|are) |(?:you['+'’'+']ll find )?)(.*)$','iu').exec(line);
        if(m||secEN||onEN){
            const [,b,f,tail]=m||secEN||(onEN&&[onEN[0],onEN[2],onEN[1],onEN[3]]);
            scope(b,f);
            if(tail&&!/通往|通向|位于|在.{1,6}侧|connects?|leads? to|doors? (?:open|lead)|通行|相连/iu.test(tail)){
                for(const n of tail.split(/\s*(?:[、，,]|和|以及|与|\band\b)\s*/iu))if(n)member(alpha(n));
            }
            continue;
        }
        m=new RegExp('^(.{1,30}?)(?:位于|坐落在|设在|在)('+homeCN+')(?:的)?('+floorCN+')(?:背阴处|内|里|上)?$','u').exec(line);
        const locatedEN=new RegExp('^(?:the )?(.{1,40}?) (?:is(?: located)?|lies|sits) on (?:the )?('+floorEN+') (?:of|in) (?:the )?('+homeEN+')$','iu').exec(line);
        const prefixCN=new RegExp('^('+homeCN+')('+floorCN+')的(.{1,25}?(?:室|厅|廊|房间|房|门))$','u').exec(line);
        if(m||locatedEN||prefixCN){
            const place=trimName(m?m[1]:locatedEN?locatedEN[1]:prefixCN[3]);
            scope(m?m[2]:locatedEN?locatedEN[3]:prefixCN[1],m?m[3]:locatedEN?locatedEN[2]:prefixCN[2]);room=member(place);continue;
        }
        m=/^(?:房间|房内|室内|Room|Interior)\s*[:：]\s*([^、,，:：]{1,35})$/iu.exec(line);
        if(m && indoorName(m[1])){room=member(m[1]);continue;}
        m=/^([^：:]{1,45})[：:]\s*(.+)$/u.exec(line);
        if(m&&['room','corridor','junction'].includes(placeKind(m[1]))){
            room=member(m[1]);
            const tail=m[2],items=interiorFacts(tail,{place:room,building,floor});
            for(const fact of items)emit(fact.spatial);continue;
        }
        for(const fact of interiorFacts(quote,{place:room,building,floor}))emit(fact.spatial);
    }
    return facts;
}
