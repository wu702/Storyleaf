import {witnessedTransfers} from './transfer.js';
import {literalSpeech,ownTurnUtterance,playerDeclaration,delegatedSpeaker,sourceAllows,spokenInput,remoteSpeech} from './attribution.js';
import {readerText} from './author.js';
import {observedPlaces} from './spatial-observations.js';
import {evidenceRelation} from './evidence-query.js';

// Keep the answered pair when the player has already sent the next question.
export function exchangeRows(rows,before=Infinity) {
    const end=before===Infinity?rows.length:rows.findLastIndex(r=>r.index<before)+1;
    const tail=rows.slice(Math.max(0,end-2),end);
    if (tail.length===2 && !tail[0].user && tail[1].user && end>=3 && rows[end-3].user) tail.unshift(rows[end-3]);
    if (end<=4 && rows[0] && !rows[0].user && !tail.includes(rows[0])) tail.unshift(rows[0]);
    // Keep the preceding completed exchange while another question is pending.
    const from=Math.max(0,end-4);
    for (const row of rows.slice(from,end)) if (!tail.includes(row)) tail.push(row);
    return tail.sort((a,b)=>a.index-b.index);
}

const aside=/（(?:心声|内心|心理活动|心想|暗想)[：:][^（）]*）/gu;
export const stage=/^(?:[\p{Script=Han}]{0,8}(?:站|室|厅|馆|店|门|窗|廊|院|台|房)(?:的(?:大门|门|窗))?)(?:开门|敞开|开着|敞着|亮着灯|关着|静悄悄)(?:了)?[。！.]?$/u;
export const firstMeeting=text=>/开场|最初|起初|一开始|初见|初次见面|刚(?:刚)?见面|刚到|第一次(?:见面|见到|见)|最早|when (?:we|they|you and I) first met|at (?:our|their) first meeting|at the (?:very )?beginning/iu.test(text||'');
// Only a literal, present opening description can be isolated without a
// reader. Do not apply the stage shortcut to a remembered/hypothetical room.
const openingFeature=/^(?:(?:候车室|渡口|码头|大厅|院子|车站|石廊|庭院|走廊|车厢|门厅|客厅|屋子|房间|城堡|旅馆|教室|厨房|客栈)的)?(?:木|铁|石|铜|玻璃|侧|正|大|后|前)?(?:门|窗)(?:敞开着|敞开|开着|敞着|关着|紧闭着|紧闭)[。.!！]$/u;
const englishOpening=/^(?:The|A|An) (?:[\p{L}’'-]+ ){0,4}(?:door|gate|window) (?:was|is|stood|stands|remained|remains) (?:wide |firmly |tightly )?(?:open|shut|closed|locked|unlocked)[.!]$/iu;
const shortQuestion=/^[^“”「」『』"'<>【】\[\]（）()。；：:\n？！?!]{1,50}[？?]$/u;
const thirdParty=/心里|心想|默念|暗想|未说|心底|独自|悄悄|私下|转述|听说|据说|耳语|写道|告诉|(?:他|她|他们|她们|有人|别人|[\p{Script=Han}]{1,8}(?:对|向)[\p{Script=Han}]{1,8})(?:说|问|想|答)/u;
const quotedLine=/^(?:“([^“”]+)”|「([^「」]+)」|"([^"]+)")$/u;
export function localScene(rows,row,viewer,player,character,submittedTo) {
    const other=row.user?character:player;
    if (!viewer || !other || ![player,character].includes(viewer) || row.name!==(row.user?player:character) ||
        delegatedSpeaker(rows,row) || readerText(row.text)!==row.text) return [];
    const text=row.text.replace(aside,'').trim();
    if (!text) return [];
    const head={floor:row.index,author:row.name,mode:'event',knowledge:'直接见闻'};
    const radio=remoteSpeech(row).filter(n=>[n.speaker,n.target].includes(viewer) && sourceAllows(row,viewer,n.start,n.quote.length));
    if (radio.length) return radio.map(n=>({...head,...n,kind:'发言',subject:n.speaker,whole:true,knowledge:'说者声称'}));
    const physical=[];
    if (!row.user && row.index===0) {
        const first=/^[^。.!！?？\n]+[。.!！]/u.exec(row.text)?.[0];
        if (first && (openingFeature.test(first)||englishOpening.test(first)) && sourceAllows(row,viewer,0,first.length)) {
            physical.push({...head,kind:'地点',subject:'开场',statement:first,quote:first,start:0});
        }
    }
    const transfers=witnessedTransfers([row],[],[player,character]).filter(n=>n.known.includes(viewer) &&
        sourceAllows(row,viewer,n.quoteStart,n.quote.length));
    // Preserve each witnessed handoff for historical questions. Only the last
    // one for an item represents its current holder on this floor.
    const lastByItem=new Map(transfers.map(n=>[n.subject,n]));
    const acts=transfers.map(n=>({...head,...n,start:n.quoteStart,item:n.subject,
        ...(lastByItem.get(n.subject)===n?{}:{kind:'行动',mode:'event',previousTransfer:true}),
        statement:n.subject+'现由'+n.holder+'持有。本楼'+n.giver+'已交到'+n.holder+'手里。'}));
    if (row.user) {
        const declared=playerDeclaration(row,submittedTo);
        const expressed=declared?.known.includes(viewer)?[{...head,kind:'发言',subject:row.name,speaker:row.name,
            target:declared.target,start:declared.quoteStart,quote:declared.quote,whole:true,impact:declared.impact,knowledge:declared.knowledge}]:[];
        if (acts.length || expressed.length) return [...expressed,...acts.filter(n=>!n.previousTransfer)];
    }
    if(acts.length || physical.length) return [...physical,...acts.filter(n=>!n.previousTransfer)];
    if (!row.user && row.index===0 && stage.test(text)) {
        return [{...head,kind:'地点',subject:'开场',statement:text,quote:text,start:row.text.indexOf(text)}];
    }
    // Exact names and audience are checked against this actual row, including
    // its surroundings. A remembered or hypothetical conversation is not live.
    const named=literalSpeech([rows[rows.indexOf(row)-1],row].filter(Boolean)).filter(n=>n.source===row.id && n.known.includes(viewer) &&
        text===n.speaker+'对'+n.target+'说：“'+n.quote+'”');
    const facts=named.map(n=>({...head,kind:'发言',speaker:n.speaker,target:n.target,subject:n.speaker,
        quote:n.quote,start:n.quoteStart,whole:true,knowledge:'当面转告'}));
    if (facts.length) return facts;
    // A standalone quotation supplies its writer's words. A different
    // listener needs a directed exchange or an explicitly submitted user turn.
    if(viewer!==row.name && !(row.user && submittedTo===viewer)) return [];
    const match=quotedLine.exec(text);
    let line=match?.slice(1).find(Boolean);
    if (!line && !thirdParty.test(text) && row.user) {
        if(shortQuestion.test(text)) line=text;
        else if(viewer===player) line=ownTurnUtterance(row);
    }
    if (!line || line.length>280 || !row.text.includes(line)) return [];
    return [{...head,kind:'发言',subject:row.name,speaker:row.name,target:other,quote:line,start:row.text.indexOf(line),
        whole:true,knowledge:'说者声称'}];
}

export function recallRows(rows,before,question='',viewer) {
    const last=rows.findLast(r=>r.index<before && r.user);
    const input=last && (viewer?spokenInput(last.text,last.name,viewer):last.text);
    const query=[question,input].filter(Boolean).join(' ');
    const floors=new Set([...query.matchAll(/第\s*(\d{1,7})\s*楼|\b(?:floor|message|turn)\s*#?(\d{1,7})\b/giu)].map(m=>Number(m[1]||m[2])));
    if (firstMeeting(query)) {
        floors.add(0);
        if (evidenceRelation(query)==='recipient') for(const row of rows.slice(0,3)) floors.add(row.index);
    }
    return floors.size?rows.filter(r=>r.index<before && floors.has(r.index)).slice(0,4):[];
}
export function materialRows(rows,before,question,viewer) {
    return [...new Set([...exchangeRows(rows,before),...recallRows(rows,before,question,viewer)])];
}
export function immediateScene(s,viewer,player,character,before=Infinity,question) {
    const rows=materialRows(s.rows,before,question,viewer), items=[];
    const latest=s.rows.findLast(r=>r.index<before)?.index;
    for(const row of rows) {
        if (!s.mayUseOwnLine?.(row.id)) continue;
        const notes=s.notesAt?.(row)??rows.flatMap(owner=>s.records[owner.id]?.notes||[]).filter(n=>n.source===row.id);
        const local=localScene([s.previousRow?.(row),row].filter(Boolean),row,viewer,player,character,s.submittedTo?.(row));
        const extra=s.sceneNotes?.(row,viewer,before)||[];
        const spatial=s.spatialAt?.(row,viewer,before)??observedPlaces(row,[player,character],s.previousRow?.(row)).filter(n=>n.known.includes(viewer));
        const moved=spatial.map(({id,...n})=>({
            floor:row.index,author:row.name,...n,start:n.quoteStart,statement:n.value}));
        for(const item of [...moved,...local,...extra]) {
            const overlaps=notes.filter(n=>!Number.isInteger(n.quoteStart) ||
                (item.start<n.quoteStart+n.quote.length && n.quoteStart<item.start+item.quote.length));
            if (overlaps.some(n=>!s.visible(n.id,viewer,before))) continue;
            if (!sourceAllows(row,viewer,item.start,item.quote.length) || s.sceneAllows?.(row,viewer,item.start,item.quote.length,before)===false) continue;
            if (!items.some(r=>r.floor===item.floor && r.start===item.start && r.quote===item.quote &&
                (!item.spatial || (r.subject===item.subject && r.spatial?.type===item.spatial.type)))) {
                items.push(item.holder && item.floor!==latest?{...item,kind:'行动',mode:'event',
                    statement:'第'+item.floor+'楼当时的交接：'+item.quote}:item);
            }
        }
    }
    return items;
}
