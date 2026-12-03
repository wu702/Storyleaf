// Entries are read from the books attached to this chat at candidate time.
// A draft never advances native book cooldowns, recursion, or probability.
import {readerText} from './author.js';

export function referenceMapEntry(entry) {
    return entry?.extensions?.storyleafAtlas?.reference===true || /\[(?:叙笺参考地图|Storyleaf reference map)\]/iu.test(entry?.comment || entry?.name || '');
}

export function allowedLore(entry,viewer,participants=[]) {
    const comment=String(entry.comment||'');
    for (const [tag,group] of [['叙笺仅组内',true],['叙笺知情',false]]) {
        const mark='['+tag;
        if (!comment.includes(mark)) continue;
        const pattern=new RegExp('\\['+tag+'[:：]([^\\[\\]]+)\\]','gu');
        const matches=[...comment.matchAll(pattern)];
        if (matches.length!==1 || comment.split(mark).length!==2) return false;
        const members=matches[0][1].split('|').map(s=>s.trim());
        if (members.some(s=>!s || s==='*') || !members.includes(viewer)) return false;
        if (group && (!participants.length || !participants.every(name=>members.includes(name)))) return false;
    }
    return true;
}
function terms(value) {
    const words=new Set();
    for (const token of value.toLowerCase().match(/[\p{Script=Han}]+|[\p{L}\p{N}]+/gu)||[]) {
        if (/^\p{Script=Han}/u.test(token)) {
            for(let i=1;i<token.length;i++) words.add(token.slice(i-1,i+1));
        } else if (token.length>2) words.add(token);
    }
    return words;
}
export function rankCandidateLore(entries=[],query='') {
    const wanted=terms(query),seen=new Set(),ranked=[];
    for (const entry of entries) {
        const text=readerText(entry.text)?.trim();
        if (!text || seen.has(text)) continue;
        const hits=[...terms(text)].filter(term=>wanted.has(term)).length;
        const score=(entry.keyHits||0)*4+hits;
        if (!score && !entry.constant) continue;
        seen.add(text);ranked.push({score,entry:{position:entry.position,role:entry.role,depth:entry.depth,order:entry.order,text}});
    }
    return ranked.sort((a,b)=>b.score-a.score).slice(0,12).map(r=>r.entry);
}
export function candidateBookEntries(entries,{viewer,player,character,query},settings={}) {
    const result=[];
    const readText=settings.readText||readerText;
    for (const e of entries) {
        // These host conditions require a live activation scan. Defer them
        // instead of borrowing another actor's activation or mutating timers.
        if (e.disable || e.delayUntilRecursion || e.vectorized || e.cooldown || e.delay || e.sticky ||
            e.group || (e.useProbability && e.probability<100) || e.decorators?.includes('@@dont_activate') ||
            (e.triggers?.length && !e.triggers.includes('normal')) || !allowedLore(e,viewer,[player,character])) continue;
        if (![0,1,4,undefined].includes(e.position)) continue;
        const filter=e.characterFilter;
        if (filter?.names?.length && (filter.names.includes(settings.characterFile)===!!filter.isExclude)) continue;
        if (filter?.tags?.length) {
            if (!Array.isArray(settings.tags)) continue;
            if (filter.tags.some(tag=>settings.tags.includes(tag))===!!filter.isExclude) continue;
        }
        const expand=s=>String(s||'').replaceAll('{{user}}',player).replaceAll('{{char}}',character);
        const source=expand(readText(e.content));
        if (!source.trim() || /\{\{|\}\}/u.test(source)) continue;
        const text=readText(settings.render?.(e,source)??source);
        if (!text.trim() || /\{\{|\}\}/u.test(text)) continue;
        const sensitive=e.caseSensitive??settings.caseSensitive;
        const normalize=s=>sensitive?s:s.toLowerCase();
        const keywords=Array.isArray(e.key)?e.key:[];
        const secondary=Array.isArray(e.keysecondary)?e.keysecondary:[];
        const search=normalize(query);
        const matches=key=>{
            const word=normalize(expand(key).trim());
            if (!word || word.startsWith('/') || word.includes('{{')) return false;
            if ((e.matchWholeWords??settings.wholeWords) && /^[\w -]+$/u.test(word)) {
                return search.split(/[^\w-]+/u).includes(word) || (' '+search.replace(/[^\w -]+/gu,' ')+' ').includes(' '+word+' ');
            }
            return search.includes(word);
        };
        const hits=keywords.filter(matches).length;
        if (!e.constant && !hits) continue;
        if (!e.constant && e.selective && secondary.length) {
            const count=secondary.filter(matches).length;
            if (![count>0,count<secondary.length,count===0,count===secondary.length][Number(e.selectiveLogic||0)]) continue;
        }
        result.push({text,position:e.position,role:e.role,depth:e.depth,order:e.order,keyHits:hits,constant:!!e.constant});
    }
    return result;
}
