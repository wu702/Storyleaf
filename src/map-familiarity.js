import {sourceAllows} from './attribution.js';

const aliases=new Map(Object.entries({居住:'residence',居民:'residence',当地人:'residence',resident:'residence',residence:'residence',
    就读:'school',学生:'school',student:'school',school:'school',工作:'work',任职:'work',work:'work',worker:'work',
    日常熟悉:'regular',熟悉:'regular',常去:'regular',familiar:'regular',regular:'regular',
    常走:'commute',通勤:'commute',commute:'commute',commutes:'commute',到访:'visited',去过:'visited',visited:'visited',听说:'heard',heard:'heard'}));
const geographic=/城|区|乡|村|学校|中学|大学|校园|校门|巷|路|街|港|码头|坊|院|桥|馆|井|站|楼|庭|广场|市场|集市|镇|店|公园|园|房|宅|家|馆|厅|岸|塔|森林|平原|山|湖|基地|玄关|走廊|楼梯|\b(?:room|bedroom|foyer|lounge|corridor|hallway|stairs|house|manor|ward|district|city|village|town|school|academy|college|university|campus|gate|library|hall|pier|port|lane|road|street|square|garden|station|home|tower|park|workshop|valley|market|quarter|district|court|factory|clinic|hospital|office|inn|lodge|bridge|dock)\b/iu;
const negative=/不曾|从没|并未|尚未|没有|不熟悉|没去过|并不|不在|也许|可能|假如|如果|希望|想象|计划|即将|打算|据说|据称|传言|听说|\b(?:not|never|might|maybe|perhaps|if|would|could|plans? to|hopes? to|supposedly|rumou?red|heard that)\b|n['’]t\b/iu;
const strip=value=>String(value||'').trim().replace(/^["“「]|["”」.。!?！？;；]+$/gu,'').trim();
const plausible=(place,text)=>!!place && place.length<=65 && !/[?<>{}《》]/u.test(place) &&
    (geographic.test(place) || /室$|\b(?:workroom|workshop)$/iu.test(place) || text.indexOf(place)!==text.lastIndexOf(place));
const namedPerson=p=>!!p && p.length<=60 && !/^(?:I|You|She|He|We|They|The|A|An|Some|People|我|你|我们|他们|她|他|学生|当地人|游客|某人|有人|通勤者)$/iu.test(p);
const mark=/^\s*(?:\[|【)(?:叙笺熟悉范围|Storyleaf familiarity)(?:\]|】)\s*[:：]?\s*/iu;
const natural=[
    ['residence',/^(.{1,35}?)(?:自幼|从小)?(?:与|和)(?:父母|家人)(?:同住在|同住于|住在)(.+)$/u],
    ['residence',/^(.{1,45}?) lives? (?:in|at) (.+?) with (?:my|her|his|their) (?:own )?(?:parents|family)$/iu],
    ['residence',/^(.{1,45}?) lives? with (?:my|her|his|their) (?:own )?(?:parents|family) (?:in|at) (.+)$/iu],
    ['residence',/^(.{1,45}?)(?:长期|一直|从小|常年)?(?:居住于|居住在|定居于|定居在|住在|家住)(.+)$/u],
    ['residence',/^(.{1,32}?)是(.+?)(?:的)?(?:本地人|当地居民|常住居民)$/u],
    ['school',/^(.{1,45}?)(?:长期|目前|一直)?(?:就读于|就读|在读于|在)(.+?)(?:读书|上学|念书|就读)$/u],
    ['school',/^(.{1,45}?)(?:目前|一直)?(?:就读于|就读|毕业于)(.+)$/u],
    ['school',/^(.{1,32}?)是(.+?)(?:的)?学生$/u],
    ['work',/^(.{1,45}?)(?:长期|目前|一直)?(?:任职于|工作于|受雇于)(.+)$/u],
    ['work',/^(.{1,40}?)(?:长期|每天|一直)?在(.+?)(?:上班|工作|任教|执勤)$/u],
    ['regular',/^(.{1,45}?)(?:一向|非常|十分|很)?(?:熟悉|认得)(.+)$/u],
    ['regular',/^(.{1,45}?) (?:recognizes?|recognises?|knows (?:the way to|how to find)) (.+)$/iu],
    ['residence',/^(.{1,45}?) (?:has (?:long )?lived in|lives (?:in|at)|resides (?:in|at)|grew up in|is (?:a resident|a local) (?:of|in)) (.+)$/iu],
    ['residence',/^(I) (?:live|reside) (?:in|at) (.+)$/iu],
    ['school',/^(I) (?:study at|attend|go to school at) (.+)$/iu],
    ['school',/^(.{1,45}?) (?:studies at|attends|is (?:a |an )?student at|goes to school at) (.+)$/iu],
    ['work',/^(.{1,45}?) (?:works at|works in|is employed at|teaches at) (.+)$/iu],
    ['regular',/^(.{1,45}?) (?:is (?:very )?familiar with|regularly visits) (.+)$/iu],
    ['regular',/^(.{1,45}?) knows (.+?) (?:very )?well$/iu],
];
function regularRoute(value) {
    const parts=value.split(/\s*(?:→|->|⟶|↔|<->|⇄)\s*/u);
    if(parts.length!==2 || !parts.every(p=>p && p.length<=65)) return;
    const via=/^(.+?)\s+(?:via|through)\s+(.+)$|^(.+?)[（(](?:经由|经|via\s+)(.+?)[）)]$/iu.exec(parts[1]);
    return {from:strip(parts[0]),to:strip(via?(via[1]||via[3]):parts[1]),...(via?{via:strip(via[2]||via[4])}:{}),
        way:/↔|<->|⇄/u.test(value)?'both':'forward'};
}
export function extractFamiliarity(text,names=[],markedSource=false,owner='') {
    const records=[],observations=[];
    const quoted=[...text.matchAll(/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/gu)];
    for(const match of text.matchAll(/[^\r\n。.!！?？;；]+[。.!！?？]?/gu)) {
        const quote=match[0].trim(),at=match.index+match[0].indexOf(quote);
        if(!quote || /[?？]$/u.test(quote) || quoted.some(q=>q.index<at+quote.length && at<q.index+q[0].length)) continue;
        const raw=strip(quote),tag=mark.exec(raw);
        let person,relation,places=[],publicAreas=[],routes=[];
        if(tag || (markedSource && raw.includes('|')) || (markedSource && raw.includes('｜'))) {
            const [who,where,kind,scope]=raw.slice(tag?.[0].length||0).split(/\s*[|｜]\s*/u).map(strip);
            person=who;relation=aliases.get(String(kind||'').toLowerCase());if(!relation || !where) continue;
            if(relation==='commute') {const route=regularRoute(where);if(!route) continue;routes=[route];places=[route.from,route.to];}
            else places=[where];
            if(scope) {
                const area=/^(?:公共区域|公共范围|public areas?)\s*[=：:]\s*(.+)$/iu.exec(scope);
                if(area) publicAreas=area[1].split(/\s*[、,，]\s*/u).filter(Boolean);
            }
        } else {
            if(negative.test(raw)) continue;
            const through=/^(.{1,32}?)(?:每天|通常|经常|平日|上下学时)(?:会)?从(.{1,42}?)(?:穿过|经过|经由|经|沿)(.{1,42}?)(?:走到|到达|去往|前往|到)(.{1,42})$|^(.{1,45}?) (?:usually |regularly |often |always |daily )?(?:walks?|commutes?|travels?) (?:daily |each morning |every day )?from (.+?) (?:through|via|along) (.+?) to (.+?)(?: (?:daily|every (?:day|morning)|each morning))?$/iu.exec(raw);
            const commute=/^(.{1,40}?)(?:每天|通常|经常|常年|平日)(?:会)?(?:从|由)(.+?)(?:通勤到|走到|前往|去往|走去|到|去)(.+?)(?:通勤|上班|上学)?$|^(.{1,45}?) (?:usually |regularly |normally |often )?(?:commutes?|walks daily|rides daily) from (.+?) to (.+)$/iu.exec(raw);
            if(through && (/每天|通常|经常|平日|上下学|usually|regularly|often|always|daily|every|each|commutes?/iu.test(raw))){
                const from=strip(through[2]||through[6]),via=strip(through[3]||through[7]),to=strip(through[4]||through[8]);
                person=through[1]||through[5];relation='commute';places=[from,via,to];
                routes=[{from,to:via,way:'forward'},{from:via,to,way:'forward'}];
            }else if(commute) {
                person=commute[1]||commute[4];relation='commute';
                const from=strip(commute[2]||commute[5]),to=strip(commute[3]||commute[6]);
                const route=regularRoute(from+' → '+to);
                if(!route) continue;routes=[route];places=[route.from,route.to];
            } else {
                for(const [kind,pattern] of natural) {
                    const detected=pattern.exec(raw);
                    if(!detected) continue;
                    person=detected[1];relation=kind;
                    let place=detected[2].trim().replace(/^the\s+/iu,'');
                    const publicOnly=/^(.+?)(?:的公共区域|的公共场所|的公共区域布局)$|^(?:the )?public (?:areas|spaces) (?:of|at|in) (.+)$/iu.exec(place);
                    if(publicOnly) {place=strip(publicOnly[1]||publicOnly[2]);publicAreas=[place];}
                    const list=kind==='regular'?place.split(/\s*(?:、|，|和|与|\band\b)\s*/iu).map(s=>s.replace(/^the\s+/iu,'')):[place];
                    if(!list.length || !list.every(p=>plausible(p,text)))break;
                    places=list;break;
                }
            }
            if(!places.length) continue;
        }
        person=strip(person);
        if(owner && /^(?:I|我)$/iu.test(person))person=owner;
        if(!namedPerson(person) || (!names.includes(person) && !/^(?:[\p{Script=Han}·]{2,12}|[\p{Lu}][\p{L}’'-]*(?: [\p{Lu}][\p{L}’'-]*){0,3})$/u.test(person)) ||
            !places.every(p=>p && p.length<=65 && quote.includes(p))) continue;
        // A resident or student has a named geographical scope. Only another
        // source explicitly identifying a place as public within that exact
        // scope can supply a public landmark. An unknown/private room cannot.
        if(!publicAreas.length && ['school','residence'].includes(relation)) publicAreas=[...places];
        const item={person,relation,quote,quoteStart:at,places,publicAreas:publicAreas.filter(p=>quote.includes(p)),routes};
        if(['heard','visited'].includes(relation)) observations.push(item);else records.push(item);
    }
    return {records,observations};
}

export function familiarityRules(sources,viewer,player) {
    if(!viewer || !Array.isArray(sources)) return [];
    const out=[];
    for(const source of sources) for(const rule of source?.familiarity||[]) {
        if(rule.person!==viewer || !['residence','school','work','regular','commute'].includes(rule.relation) ||
            typeof rule.quote!=='string' || !rule.quote || !Array.isArray(rule.places) || !rule.places.every(p=>rule.quote.includes(p))) continue;
        const at=rule.quoteStart??source.text.indexOf(rule.quote);
        if(at<0 || !source.text.startsWith(rule.quote,at) || !sourceAllows({...source,name:viewer},viewer,at,rule.quote.length)) continue;
        out.push({...rule,quoteStart:at,publicAreas:(rule.publicAreas||[]).filter(p=>rule.quote.includes(p)),
            routes:(rule.routes||[]).filter(r=>r.from && r.to && rule.quote.includes(r.from) && rule.quote.includes(r.to) && (!r.via || rule.quote.includes(r.via))),
            source:source.id,sourceRevision:source.rev,title:source.title,sourceType:source.type,
            ...(source.mapScope?{mapScope:source.mapScope}:{}),...(source.sameMapScope?{sameMapScope:source.sameMapScope}:{})});
    }
    return out;
}

export function sharedSchoolReturn(text) {
    for(const m of String(text||'').matchAll(/[^。！？.!?\n]+/gu)){
        const q=m[0].trim();
        if(!/^(?:放学(?:后)?(?:可|既可|可以|能|时)|after school[, ]+(?:students|pupils|you|one) (?:can|may))\b/iu.test(q) &&
            !/^放学(?:后)?(?:可|既可|可以|能|时)/u.test(q))continue;
        if(/不能|不再|无法|不可以|\bcannot\b|\bnever\b/iu.test(q))continue;
        if(/公交|公车|\bbus\b/iu.test(q) && /步行|走路|\bwalk(?:ing)?\b/iu.test(q) && /也可|或者|或|either|\bor\b/iu.test(q))return ['walk','bus'];
    }
    return [];
}
