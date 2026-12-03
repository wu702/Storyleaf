import {readerMessages,readerText,writingCardFields as publicFields} from './author.js';
import {withoutMapLayout} from './text-atlas.js';
import {extractFamiliarity} from './map-familiarity.js';

const spatialFields=['description','personality','scenario','persona'];
function forViewer(text,title,viewer) {
    let clean=withoutMapLayout(text,title);
    if (!viewer || !clean) return clean;
    const {records,observations}=extractFamiliarity(clean,[viewer],true);
    for (const rule of [...records,...observations]) {
        if(rule.person===viewer || !['heard','visited','commute','regular'].includes(rule.relation))continue;
        const at=rule.quoteStart;
        clean=clean.slice(0,at)+rule.quote.replace(/[^\r\n]/g,' ')+clean.slice(at+rule.quote.length);
    }
    return clean;
}
export function writingCardFields(fields,viewer) {
    const visible=publicFields(fields);
    for (const name of spatialFields) {
        if (typeof visible[name]==='string') visible[name]=forViewer(visible[name],'',viewer).trim();
    }
    return visible;
}

// Remove recognized layout inside the exact original card field, before the host
// reorders its preset. Chat messages with independent firsthand evidence survive.
export function writingCardMessages(messages,fields,viewer) {
    const original=publicFields(fields),visible=writingCardFields(fields,viewer);
    const cuts=spatialFields.filter(name=>original[name] && original[name]!==visible[name])
        .map(name=>[original[name],visible[name]]).sort((a,b)=>b[0].length-a[0].length);
    const clean=readerMessages(messages,fields);
    if(!cuts.length)return clean;
    const replace=text=>cuts.reduce((out,[raw,allowed])=>out.replaceAll(raw,()=>allowed),text);
    return clean.map(message=>{
        if(typeof message.content==='string') return {...message,content:replace(message.content)};
        if(!Array.isArray(message.content)) return message;
        return {...message,content:message.content.map(part=>typeof part?.text==='string'?{...part,text:replace(part.text)}:part)};
    });
}

export function writingBookEntry(entry,viewer) {
    if(typeof entry?.content!=='string') return entry;
    const filtered=forViewer(readerText(entry.content),String(entry.comment||entry.name||''),viewer);
    return filtered===entry.content ? entry : {...entry,content:filtered.trim()};
}
