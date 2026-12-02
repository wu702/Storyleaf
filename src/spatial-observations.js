import {delegatedSpeaker,sourceAllows} from './attribution.js';
import {spatialMetadata} from './geography.js';

const cache=new WeakMap();
const notActual=/假如|如果|据说|听说|曾经|回忆|希望|打算|计划|想象|没有|没能|未能|没有真的|仿佛|\b(?:if|might|would|planned|hoped|never|did not|was told|heard that|remembered)\b/iu;
const quoted=/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu;
const moveCN=/^(.{1,30}?)从([^，,]{1,30}?)(?:穿过|沿着|沿|经由|经过)([^，,]{1,30}?)[，,]?(?:一路)?(?:到达|抵达|来到|走到|回到)([^，,]{1,30})$/u;
const moveEN=/^(.{1,50}?)\s+(?:walk(?:ed|s)?|went|go|goes|travel(?:led|ed|s)?|return(?:ed|s)?)\s+from\s+(?:the\s+)?(.{1,42}?)\s+(?:through|via|along)\s+(?:the\s+)?(.{1,42}?)\s+to\s+(?:the\s+)?(.{1,42})$/iu;
const arrivalCN=/^([\p{Script=Han}]{1,12}?)(?:先|随后|后来|终于|目前|现在)?(?:抵达|到达|走到|回到|来到|位于|站到了)([^，,]{1,28})$/u;
const arrivalEN=/^([\p{L}'’ -]{1,36}?)\s+(?:arriv(?:es|ed|e) at|reach(?:es|ed)?|return(?:s|ed)? to|is now at)\s+(?:the\s+)?(.{1,44})$/iu;
const departCN=/^([\p{Script=Han}]{1,12}?)(?:已经|随后|后来)?(?:离开了?|离开|离去)([^，,]{1,28})$/u;
const departEN=/^([\p{L}'’ -]{1,36}?)\s+(?:leaves?|left|departs? from)\s+(?:the\s+)?(.{1,44})$/iu;
const status=/封(?:住|死|闭)|堵住|无法通行|坍塌|已解封|重新开放|恢复通行|\b(?:blocked|closed|bolted|locked|reopened|collapsed|passable)\b/iu;
const identify=(word,row,known)=>{
    if (word==='我' || word==='I') return row.name;
    return known.includes(word)?word:'';
};
// Local evidence is limited to explicit actors, literal endpoints and the
// named participants who were physically there. Prose outside this narrow
// grammar is left to the normal extraction and independent review.
export function observedPlaces(row,people,previous) {
    if (!row || (!row.user && previous && delegatedSpeaker([previous,row],row))) return [];
    const key=JSON.stringify([people,previous?.rev,row.text]);
    const hit=cache.get(row);
    if (hit?.key===key) return hit.notes;
    const notes=[],quotes=[...row.text.matchAll(quoted)];
    const sentences=[...row.text.matchAll(/[^。！？.!?\n]+[。！？.!?]?/gu)];
    function add(start,quote,who,known,spatial) {
        if (!who || !known.length || !quote || quote.length>300 || !row.text.startsWith(quote,start)) return;
        if (notActual.test(quote) || quotes.some(m=>start<m.index+m[0].length && m.index<start+quote.length)) return;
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
        if (!line || notActual.test(line) || quotes.some(q=>q.index<=start && start<q.index+q[0].length)) continue;
        const moved=moveCN.exec(line)||moveEN.exec(line);
        if (moved) {
            const actors=moved[1].split(/和|与|、|\s+and\s+/iu).map(w=>identify(w.trim(),row,people));
            if (actors.length>3 || actors.some(w=>!w)) continue;
            const [from,via,to]=moved.slice(2,5).map(w=>w.trim());
            add(start,quote,via,actors,{type:'route',from,to,via,way:'forward',access:'unknown'});
            for (const actor of actors) add(start,quote,actor,actors,{type:'position',place:to});
        }
        const arrived=arrivalCN.exec(line)||arrivalEN.exec(line);
        const departed=departCN.exec(line)||departEN.exec(line);
        const loc=arrived||departed;
        if (loc) {
            const who=identify(loc[1],row,people),place=loc[2].trim();
            if (who) add(start,quote,who,[who],{type:arrived?'position':'visit',place,...(departed?{movement:'depart'}:{})});
            const gate=/^(?:gate|door|entrance) (?:of|to) (?:the )?(.+)/iu.exec(place);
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
