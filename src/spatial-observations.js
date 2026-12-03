import {delegatedSpeaker,sourceAllows} from './attribution.js';
import {spatialMetadata} from './geography.js';
import {referenceMapSections} from './author.js';

const cache=new WeakMap();
export const nonCurrentMotion=/假如|如果|要是|据说|听说|听人说|告诉.{0,12}说|转述|回忆|记得|以前|曾经|昨天|上次|梦见|梦里|希望|打算|计划|准备|想(?:要|去|走|回|上|下)|想象|想起|没有|没能|未能|并未|还没|没去|没走|仿佛|好像|也许|或许|将要|即将|等会|明天|电话(?:里|中|那头)|通话中|发消息|短信里|视频里|[？?]|\b(?:if|might|may|could|would|will|tomorrow|yesterday|earlier|once|last (?:time|night|week)|plan(?:s|ned|ning)?|hope[sd]?|intends?|intended|want(?:s|ed)?|about to|going to|never|did not|didn't|was told|heard that|remember(?:s|ed)?|recall(?:s|ed)?|imagin(?:e|es|ed)|dream(?:t|ed)?|on the phone|over the radio|text(?:s|ed)? that|said that)\b/iu;
const notActual=nonCurrentMotion;
const quoted=/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu;
const moveCN=/^(.{1,30}?)从([^，,]{1,30}?)(?:穿过|沿着|沿|经由|经过)([^，,]{1,30}?)[，,]?(?:一路)?(?:到达|抵达|来到|走到|回到)([^，,]{1,30})$/u;
const moveEN=/^(.{1,50}?)\s+(?:walk(?:ed|s)?|went|go|goes|travel(?:led|ed|s)?|return(?:ed|s)?)\s+from\s+(?:the\s+)?(.{1,42}?)\s+(?:through|via|along)\s+(?:the\s+)?(.{1,42}?)\s+to\s+(?:the\s+)?(.{1,42})$/iu;
const directCN=/^(.{1,30}?)(?:独自(?:一人)?|单独|一起|一同)?从([^，,]{1,30}?)(?:一路)?(?:走到了?|来到了?|回到了?|到达了?|抵达了?|走进了?|到了)([^，,]{1,32})$/u;
const directEN=/^(.{1,45}?)\s+(?:(?:alone|together)\s+)?(?:walk(?:s|ed)?|go(?:es)?|went|travel(?:s|led|ed)?|move(?:s|d)?)\s+from\s+(?:the\s+)?(.{1,42}?)\s+(?:straight\s+)?(?:to|into)\s+(?:the\s+)?(.{1,42})$/iu;
const status=/封(?:住|死|闭)|堵住|无法通行|坍塌|已解封|重新开放|恢复通行|\b(?:blocked|closed|bolted|locked|reopened|collapsed|passable)\b/iu;
const identify=(word,row,known)=>{
    if (word==='我' || word==='I') return row.name;
    return known.find(name=>name.toLowerCase()===word.toLowerCase())||'';
};
const transit=/^(?:穿过|经过|路过|走过|沿着?|通过|cross|pass|went through|go through|goes through|walk(?:s|ed)? (?:through|along)|walk(?:s|ed)? past|passed by|via)/iu;
const exit=/^(?:离开|离去|走出|离开了|left|leave|leaves|depart|walk(?:ed|s)? out of)/iu;
const stairs=/^(?:上(?:了)?楼|下(?:了)?楼|(?:走|上|下|爬|登)(?:上|下)?(?:了)?(?:第?[一二三四五六七八九十\d]+楼)|(?:walk(?:ed|s)?|went|go(?:es)?|head(?:ed|s)?|climb(?:ed|s)?)\s+(?:upstairs|downstairs|up (?:the )?stairs|down (?:the )?stairs))/iu;
const cnVerb=/^(?:到达|抵达|来到|走到|回到|走进|进入|进了|到了?|站到了|站在|坐在|位于|停在|留在|待在|还在|仍在|守在|在|离开了?|走出|离去|穿过了?|经过了?|路过了?|走过了?|沿着?|通过了?)/u;
const enVerb=/^(?:(?:arriv(?:e|es|ed)|remain(?:s|ed)?|stay(?:s|ed)?|stand(?:s)?|stood|sit(?:s)?|sat|wait(?:s|ed)?|(?:is|am|are|was|were)(?: (?:both|now|still))?(?: standing| sitting| waiting)?)\s+(?:(?:together|alone|side by side|both|quietly|still|behind)\s+)?(?:in front of|next to|inside|beside|against|near|by|in|at|on)|reach(?:es|ed)?|enter(?:s|ed)?|return(?:s|ed)? to|walk(?:s|ed)? (?:out of|through|along|past|into|to)|(?:went|go(?:es)?|move(?:s|d)?|head(?:s|ed)?) (?:through|into|to)|pass(?:es|ed)?(?: (?:through|by))?|cross(?:es|ed)?|leave(?:s)?|left|depart(?:s|ed)? from)\b/iu;
const atLocation=/^(?:在|站在|坐在|位于|留在|守在|待在|停在|还在|仍在)$/u;
const furnitureEnd=/(?:桌边|桌旁|桌面|桌上|桌下|床边|床旁|沙发(?:上|边|旁)?|窗边|椅子上)$|^(?:the (?:table|sofa|couch)|(?:the )?(?:edge|side) of the (?:table|sofa))$/iu;
const furnishing=/柜|沙发|床|桌|架|椅|窗|镜|屏风|灶台|壁炉|钢琴|电视|灯台|鞋架|书橱|冰箱|洗手池|\b(?:cabinet|cupboard|dresser|wardrobe|shelf|bookcase|sofa|couch|bed|table|desk|chair|window|mirror|piano|stove|counter|sink|lamp|fireplace|fridge)\b/iu;
const roomNoun=/(?:房间|房|室|厅|馆|廊|玄关|厨房|前台|站台|平台|家|楼|院|店|厨房|旅舍|阳台|仓库|教室)$|\b(?:room|hall|corridor|hallway|study|bedroom|kitchen|pantry|office|lounge|foyer|house|floor|library|store|station|lobby|garden|yard|balcony|workshop)$/iu;
// A person's stance relative to furniture is finer than their map position.
// Preserve the actual relational wording, resolving a room only if named.
export function roomLandmark(value,verb='') {
    const text=String(value||'').trim().replace(/[。.!！]+$/u,'');
    if (!furnishing.test(text)) return;
    const cn=/^(.{1,40}?)(?:里|内|一侧)?的(.+?(?:跟前|旁边|边上|面前|前面|旁|边|前|后|上|下))$/u.exec(text);
    if (cn && roomNoun.test(cn[1]) && furnishing.test(cn[2])) return {place:cn[1],relativePosition:cn[2]};
    const eng=/^(.+?)\s+(?:in|inside)\s+(?:the\s+)?(.+)$/iu.exec(text);
    const prep=verb.match(/\b(in front of|next to|beside|against|at|near|by|on)\s*$/iu)?.[0]||'';
    if (eng && furnishing.test(eng[1]) && roomNoun.test(eng[2]))
        return {place:eng[2],relativePosition:[prep,eng[1]].filter(Boolean).join(' ')};
    const trailing=/^(?:the )?(.+?)\s+((?:by|beside|against|at|near|next to|in front of)\s+(?:the\s+)?(.+))$/iu.exec(text);
    if (trailing && roomNoun.test(trailing[1]) && furnishing.test(trailing[3])) return {place:trailing[1],relativePosition:trailing[2]};
    if (/(?:跟前|旁边|边上|面前|前面|旁|边|前|后|上|下)$/u.test(text) || prep && /^[\p{Script=Latin}\s’'-]+$/u.test(text))
        return {relativePosition:[prep,text].filter(Boolean).join(' ')};
}
const planned=/打算|准备|计划|想要|想(?=去|回|上楼|下楼)|将要|即将|\b(?:plan(?:s|ned)? to|intend(?:s|ed)? to|want(?:s|ed)? to|am going to|is going to|will)\b/iu;
const motion=/来到|到达|抵达|进入|走进|走到|回到|离开|穿过|经过|去|上楼|下楼|\b(?:go|walk|return|enter|reach|arrive|leave|cross|pass|head|climb|move)\b/iu;
// A movement intention and all continuations that depend on its modal verb
// form one piece of evidence. A reader's shorter excerpt can lose that verb.
export function intendedJourneys(row,people,previous) {
    if (!planned.test(row.text)||(!row.user && previous && delegatedSpeaker([previous,row],row))) return [];
    const found=[],quotes=[...row.text.matchAll(quoted)],reference=referenceMapSections(row.text);
    for (const m of row.text.matchAll(/[^。！？.!?；;\n]+[。！？.!?]?/gu)) {
        const quote=m[0].trim(),start=m.index+m[0].indexOf(quote),cue=planned.exec(quote);
        if (!cue || !motion.test(quote.slice(cue.index+cue[0].length)) ||
            quotes.some(q=>start<q.index+q[0].length && q.index<start+quote.length)||
            reference.some(s=>start<s.end && s.start<start+quote.length)) continue;
        const lead=quote.slice(0,cue.index).trim().split(/[，,]/u).at(-1).trim();
        const actor=identify(lead,row,people);
        if (!actor || !sourceAllows(row,actor,start,quote.length)) continue;
        const possible=observedPlaces({...row,text:quote.slice(0,cue.index)+quote.slice(cue.index+cue[0].length).trimStart()},people,previous);
        found.push({actor,quote,start,floor:row.index,source:row.id,places:[...new Set(possible.flatMap(n=>[n.spatial.from,n.spatial.via,n.spatial.to,n.spatial.place]).filter(Boolean))]});
    }
    return found;
}
const noSubject=/^(?:门|沙发|桌子|桌面|椅子|伞|雨伞|钥匙|遥控器|走廊|楼梯|路线|地图|房间|客厅|书房|窗户|the|there|it|he|she|they|him|her)$/iu;
const modifiers=/^(?:(?:先是|这时|然后|接着|随后|后来|最后|独自一人|独自地|独自|单独|自己|一个人|两个人|两人|一起|同时|一同|同|一块|仍然|仍|都|正|继续|还|又|也|已经|已|终于|目前|现在|先|便|再)\s*|(?:both|together|alone|now|then|finally|still|already|also|remains? behind and)\s+)*/iu;
const personName='[\\p{L}][\\p{L}·’\\x27-]{0,19}';
const englishName=/^[A-Z][\p{L}'’-]*(?: [A-Z][\p{L}'’-]*)?$/u;
function actorsAt(text,row,people) {
    const peopleAt=(name)=>{
        if (/^(?:我|I)$/iu.test(name)) return row.name;
        if (/^(?:你|you)$/iu.test(name)) return people.find(w=>w!==row.name);
        const existing=identify(name,row,people);
        if (existing) return existing;
        if (noSubject.test(name) || /^(?:他|她|它|我们|他们|两人|二人|一人|另一人|居民|行人|随后|独自|转身|站在|这时|屋外|门外|桌上|墙上|上层|位于|如果|听说|看到|经过|穿过|走向|走到)/u.test(name)) return;
        if (englishName.test(name) && !/^(?:The|A|An|My|Our|This|That|Your)\b/u.test(name)) return name;
        if (/^[\p{Script=Han}]{2,4}$/u.test(name) && !/[房厅廊门层楼城屋镇巷校院桌墙梯柜子灯床盆边内外上下旁前后里中处在]$/u.test(name)) return name;
    };
    const ordered=[...new Set([...people,'我','你','I','you'])].sort((a,b)=>b.length-a.length);
    const named=ordered.map(w=>w.replace(/[.*+?^\${}()|[\]\\]/gu,'\\$&')).join('|');
    const start=new RegExp('^('+named+'|'+personName+')(?:\\s*(?:和|与|、|\\band\\b)\\s*('+named+'|'+personName+'))?','iu');
    const m=start.exec(text);
    if (m) {
        const tail=text.slice(m[0].length).trimStart().replace(modifiers,'');
        if (cnVerb.test(tail)||enVerb.test(tail)||stairs.test(tail)) {
            const actors=m.slice(1).filter(Boolean).map(peopleAt);
            if (actors.every(Boolean)) return {actors,tail};
        }
    }
    // New supporting characters need an affirmative physical verb and a name.
    // Prefer known names above, since Chinese prose has no whitespace boundary.
    const personal=/^([\p{Script=Han}]{2,4}?)(?:现在|目前|正)?(在(?:自己|本人|他自己|她自己|他|她)的(?:房间|卧室|卧房|书房|寝室)(?:里|内)?)$/u.exec(text);
    if (personal && peopleAt(personal[1])) return {actors:[personal[1]],tail:personal[2]};
    const unknown=/^([\p{Script=Han}]{2,4}?|[A-Z][a-z’'-]+)(?:和|与|\s+and\s+)?\s*((?:独自|单独|随后|一起|已经|现在|一同|仍然|又|先)?(?:抵达|到达|来到|走到|走进|回到|站在|留在|离开|穿过|上楼|下楼|enters?\b|entered\b|arrives?\b|arrived\b|walks?\b|walked\b|stands?\b|stood\b|remains?\b|stays?\b|went\b).*)$/u.exec(text);
    const who=unknown && peopleAt(unknown[1]);
    if (who) return {actors:[who],tail:unknown[2].replace(modifiers,'')};
}
export function placePhrase(text) {
    let place=text.trim().replace(/^(?:了|这间|那间)\s*|^(?:the|a|an)\s+/iu,'')
        .split(/\s+\b(?:alone|together|and then|and (?:sat|sit|stood|stand|put|set|left|walk|went|wait|took|pick|look)|before|while|where|holding|carrying|to sit|with (?:my|her|his|a|the))\b|(?:坐下来?|坐好|坐着|坐下|站起(?:来)?|停下来?|停下|等候|等着|站定|坐定|歇脚|休息|喝茶|看书|拿起|放下|抬手|转身|顺手|把|将|并(?:且)?(?:把|上|下|走|转)|然后|接着|之后|那里等|门口等着)/iu)[0].trim()
        .replace(/(?:之中|里面|里头)$/u,'').trim();
    if (/^[\p{Script=Han}]+里$/u.test(place) && /(?:房|室|厅|间|屋|廊|院|校|馆|店|家)里$/u.test(place)) place=place.slice(0,-1);
    if (!place || place.length>48 || /^(?:前|后|之前|之后|时|以后|那里|这里|身边|那里时|这里时|那儿|这儿|他|她|它|one|there|here|him|it|her)$/iu.test(place) || /[。！？!?“”「」『』"，,;；：:\n]/u.test(place) ||
        /想起|心想|考虑|说话|看见|好像|打算|拿着|手里|手机|想着|准备|笑着|忽然|仍然|打量|\b(?:phone|thinking|considering|saying|whether|because)\b/iu.test(place) || furnitureEnd.test(place)) return '';
    return place;
}
function simpleMotions(line,row,people,quotes,sentenceStart,add) {
    let actors=[],previousPart,passive=false,framed=false;
    // An omitted subject may continue its own sentence after punctuation. Each
    // segment retains original UTF-16 offsets for edit, privacy and withdrawal.
    const pieces=line.matchAll(/[^，,；;]+?(?=(?:[，,；;]|(?:并(?:且)?|然后|随后|接着)(?=(?:独自)?(?:穿过|经过|走到|走进|上楼|下楼|回到))|(?<=[廊厅房道梯门院桥室])(?=(?:上(?:了)?楼|下(?:了)?楼|走[上下](?:了)?[一二三四\d]+楼|来到|抵达|到达|回到|走进))|\s+and\s+(?:then\s+)?(?=(?:went|go(?:es)?|walk(?:ed|s)?|climb(?:ed|s)?|entered|returned)\b)|$))/giu);
    for (const m of pieces) {
        let raw=m[0].trim();
        const start=sentenceStart+m.index+m[0].indexOf(raw);
        if (!raw || quotes.some(q=>start<q.index+q[0].length && q.index<start+raw.length)) {actors=[];continue;}
        if (/^(?:但(?:是)?|不过|实际上|眼下|而现在|but\b|in fact\b|meanwhile\b)/iu.test(raw)) framed=false;
        if (/^(?:(?:我|他|她|[\p{L}]{1,12})?(?:听说|得知|记得|回忆起|回想起|转述)|电话(?:里|中|那头)|通话中|视频(?:里|中|那头)|据说|昨(?:天|夜)|上次|曾经|如果|假如|要是|(?:yesterday|last night|on the phone|over the radio|in a memory|if)\b|(?:I|we|[\p{L}]+)\s+(?:remember(?:ed)?|heard|recalled)\b)/iu.test(raw)) framed=true;
        if (framed) continue;
        raw=raw.replace(/^(?:(?:而|但(?:是)?|不过|实际上|只有|随后|接着|然后|并且|并)|(?:while|whereas|but|and(?: then)?|then|in fact)\s+)/iu,'').trimStart();
        const sight=/^(.{1,22}?)(?:(?:从[^，,]{1,16})?(?:亲眼)?(?:看见|看着|目送|目睹)|\s+(?:saw|sees|watched|watches)\s+)(.+)$/iu.exec(raw);
        const witness=sight && identify(sight[1].trim(),row,people);
        if (witness) raw=sight[2].trim();
        const picked=actorsAt(raw,row,people);
        if (picked) {actors=picked.actors;passive=false;}
        if (nonCurrentMotion.test(raw) || /^(?:如果|假如|要是|\bif\b)/iu.test(line) || /(?:说|回忆道|想道)[：:]|\b(?:said|told|read)\b[^,.，]*[,:]/iu.test(raw)) {passive=true;continue;}
        if (passive || !actors.length) continue;
        const tail=picked?.tail||raw.replace(modifiers,'');
        const climbed=stairs.exec(tail);
        const verb=climbed||cnVerb.exec(tail)||enVerb.exec(tail);
        if (!verb) continue;
        const relation=!climbed && roomLandmark(tail.slice(verb[0].length).trim(),verb[0]);
        let place;
        if (climbed) {
            const numbered=/(?:上到|下到|到了?|至|to (?:the )?)?\s*(第?[一二三四五六七八九十\d]+楼|(?:the )?(?:first|second|third|fourth|\d+(?:st|nd|rd|th)) floor)/iu.exec(tail);
            place=numbered?.[1]||climbed[0].match(/upstairs|downstairs|up (?:the )?stairs|down (?:the )?stairs|上(?:了)?楼|下(?:了)?楼/iu)?.[0];
        } else place=relation?relation.place:placePhrase(tail.slice(verb[0].length));
        if ((!place && !relation) || place && atLocation.test(verb[0]) && (!/[\p{Script=Latin}]/u.test(place) && /(?:等|看|笑|聊|写|想|说|着|似的|似乎|刚才|了$)/u.test(place))) continue;
        const type=!place && relation?'landmark':exit.test(verb[0])||transit.test(verb[0])?'visit':'position';
        const movement=climbed?'stairs':exit.test(verb[0])?'depart':transit.test(verb[0])?'pass':undefined;
        const quote=line.slice(m.index,m.index+m[0].length).trim();
        const proof=previousPart && !picked?line.slice(previousPart.start-sentenceStart,start+quote.length-sentenceStart):quote;
        const pos=previousPart && !picked?previousPart.start:start;
        for (const actor of actors) add(pos,proof,actor,witness?[...new Set([...actors,witness])]:actors,{type,place,...(relation?{relativePosition:relation.relativePosition}:{}),...(movement?{movement}:{})});
        if (picked) previousPart={start};
    }
}
// Local evidence is limited to explicit actors, literal endpoints and the
// named participants who were physically there. Prose outside this narrow
// grammar is left to the normal extraction and independent review.
export function observedPlaces(row,people,previous) {
    if (!row || (!row.user && previous && delegatedSpeaker([previous,row],row))) return [];
    const key=JSON.stringify([people,previous?.rev,row.text]);
    const hit=cache.get(row);
    if (hit?.key===key) return hit.notes;
    const notes=[],quotes=[...row.text.matchAll(quoted)],sections=referenceMapSections(row.text);
    const sentences=[...row.text.matchAll(/[^。！？.!?\n]+[。！？.!?]?/gu)];
    function add(start,quote,who,known,spatial) {
        if (!who || !known.length || !quote || quote.length>300 || !row.text.startsWith(quote,start)) return;
        if (notActual.test(quote) || quotes.some(m=>start<m.index+m[0].length && m.index<start+quote.length) ||
            sections.some(s=>start<s.end && s.start<start+quote.length)) return;
        known=known.filter(w=>sourceAllows(row,w,start,quote.length));
        if (!known.length) return;
        const raw={source:row.id,subject:who,kind:'地点',mode:spatial.type==='visit'?'event':'state',known,quote,quoteStart:start,
            knowledge:'直接见闻',value:quote,impact:'进度',dependsOn:[],slot:spatial.type==='position'?'所在':''};
        const fields=spatialMetadata(spatial,raw);
        if (!fields) return;
        notes.push({...raw,spatial:fields});
    }
    for (const [i,m] of sentences.entries()) {
        const quote=m[0].trim(),line=quote.replace(/[。！？.!?]$/u,''),start=m.index+m[0].indexOf(quote);
        if (!line || quotes.some(q=>q.index<=start && start<q.index+q[0].length)) continue;
        const moved=moveCN.exec(line)||moveEN.exec(line);
        const direct=!moved && (directCN.exec(line)||directEN.exec(line));
        if (moved) {
            const actors=moved[1].split(/和|与|、|\s+and\s+/iu).map(w=>identify(w.trim(),row,people));
            if (actors.length>3 || actors.some(w=>!w)) continue;
            const [from,via,to]=moved.slice(2,5).map(w=>w.trim());
            add(start,quote,via,actors,{type:'route',from,to,via,through:true,way:'forward',access:'unknown'});
            for (const actor of actors) add(start,quote,actor,actors,{type:'position',place:to});
        }
        if (direct && !notActual.test(line)) {
            const actors=direct[1].split(/和|与|、|\s+and\s+/iu).map(w=>identify(w.trim(),row,people));
            const from=placePhrase(direct[2]),to=placePhrase(direct[3]);
            if (actors.length<=3 && actors.every(Boolean) && from && to) {
                add(start,quote,actors[0],actors,{type:'route',from,to,way:'forward',access:'unknown'});
                for (const actor of actors) add(start,quote,actor,actors,{type:'position',place:to});
            }
        }
        if (!moved && !direct) {
            simpleMotions(line,row,people,quotes,start,(pos,proof,actor,known,fields)=>{
                const complete=pos===start && proof===line?quote:proof;
                add(pos,complete,actor,known,fields);
            });
            const arrival=notes.findLast(n=>n.quoteStart===start && n.spatial.type==='position');
            const who=arrival?.subject,gate=/^(?:gate|door|entrance) (?:of|to) (?:the )?(.+)/iu.exec(arrival?.spatial.place||'');
            const next=sentences[i+1];
            if (who && gate && next && /^(?:It|The (?:gate|door|entrance)) (?:is|was|remains?) /iu.test(next[0].trim()) && status.test(next[0])) {
                add(start,row.text.slice(start,next.index+next[0].length).trimEnd(),gate[1],[who],{type:'route',via:gate[1]});
            }
        }
        const gateCN=/^([\p{Script=Han}]{1,8}?)(?:沿[^，,]{1,18}?)?(?:走到|来到|抵达)([^，,]{1,28}?(?:门|入口|通道|桥|楼梯))[，,](?:亲眼)?(?:看见|看到|发现)(.{1,45})$/u.exec(line);
        if (gateCN && status.test(gateCN[3])) {
            const who=identify(gateCN[1],row,people);
            if (who) add(start,quote,gateCN[2],[who],{type:'route',via:gateCN[2]});
        }
    }
    cache.set(row,{key,notes});return notes;
}
