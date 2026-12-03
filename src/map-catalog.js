import {hash} from './state.js';

// Read only native bindings. Host activation events may already have removed
// data that a role cannot use for writing; they are independent of this read.
export function selectedGlobalBooks(context,selection){
    const selected=selection??context?.worldInfo?.globalSelect??context?.world_info_settings?.world_info?.globalSelect??[];
    return Array.isArray(selected)?[...new Set(selected.filter(s=>typeof s==='string'&&s.trim()))]:[];
}
export async function boundCatalogEntries(context,extraBooks,readBook,globalBooks) {
    if(typeof readBook!=='function' || !context || context.groupId)return [];
    const card=context.characters?.[context.characterId],main=(card?.data||card)?.extensions?.world;
    const names=[...new Set([main,...(extraBooks||[]),...selectedGlobalBooks(context,globalBooks),context.chatMetadata?.world_info,context.powerUserSettings?.persona_description_lorebook].filter(v=>typeof v==='string'&&v))];
    const rows=await Promise.all(names.map(async world=>{
        try{
            const book=await readBook(world);
            const entries=Object.values(book?.entries||{}).filter(e=>e && e.uid!=null).map(e=>({...e,world}));
            const meta=book?.extensions?.storyleafAtlas;
            if(meta && (meta.images || meta.image || meta.backgroundImage))entries.push({uid:'@catalog',world,comment:world,content:book.description||'',extensions:{storyleafAtlas:meta}});
            return entries;
        }catch{return [];}
    }));
    return rows.flat();
}

const alternate=/备选(?:开局|场景|布局|设定|平面图|版本|方案|地图)?|备用(?:开场|布局|版本|剧情|方案)|未采用|未启用|试案|废案|平行设定|\b(?:alternate|alternative|unused|discarded|hypothetical|what[- ]if) (?:opening|layout|plan|version|scene|timeline|map|design)\b/iu;

const imageKeys=new Map();
let nextImage=0;
export function referenceImages(meta){
    if(!meta || typeof meta!=='object')return [];
    const candidates=[...(Array.isArray(meta.images)?meta.images:[]),meta.backgroundImage,meta.image].filter(Boolean);
    const images=[];
    for(const candidate of candidates.slice(0,32)){
        const obj=typeof candidate==='string'?{src:candidate}:candidate;
        const src=obj.src||obj.url;
        if(typeof src!=='string')continue;
        const local=/^\/user\/images\/[^?#\\]*\.(?:png|jpe?g|webp)$/iu.test(src) && !src.includes('..') && !/%(?:2f|5c|25|00)/iu.test(src);
        const bitmap=src.length<=12*1024*1024 && /^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/]+={0,2}$/iu.test(src);
        if(!local&&!bitmap)continue;
        let key=imageKeys.get(src);
        if(!key){
            key=String(++nextImage);if(imageKeys.size>=48)imageKeys.delete(imageKeys.keys().next().value);
            imageKeys.set(src,key);
        }
        const entry={key,src,title:typeof obj.title==='string'?obj.title.slice(0,140):''};
        for(const field of ['layerId','building','floor','source'])if(typeof obj[field]==='string')entry[field]=obj[field].slice(0,180);
        images.push(entry);
    }
    return images;
}

function stateOf(entry,title,avatar,tags) {
    if(entry?.disable || entry?.disabled || entry?.enabled===false)return 'disabled';
    if(entry?.extensions?.storyleafAtlas?.alternative || alternate.test(title))return 'alternative';
    const f=entry?.characterFilter;
    if(f?.names?.length && (f.names.includes(avatar)===!!f.isExclude))return 'inapplicable';
    if(f?.tags?.length && (!Array.isArray(tags) || f.tags.some(t=>tags.includes(t))===!!f.isExclude))return 'inapplicable';
    return 'current';
}
const keepOffsets=s=>s.replace(/[^\r\n]/gu,' ');
function catalogText(raw){
    // Omit executable expressions; map reading never runs card macros. Labels
    // around an author-owned layout are not part of the location name.
    return raw.replace(/\[(?:\/?(?:叙笺作者私密|叙笺参考地图|Storyleaf reference map))\]/giu,keepOffsets)
        .replace(/[^\r\n]*(?:\{\{(?!\s*(?:user|char)\s*\}\})|<%|\$\{)[^\r\n]*/gu,keepOffsets);
}
function privateSpans(text){
    const spans=[];let start=0,depth=0;
    for(const m of text.matchAll(/\[(\/?)叙笺作者私密\]/gu)){
        if(!m[1]){if(depth++===0)start=m.index;}
        else if(depth && --depth===0)spans.push([start,m.index+m[0].length]);
    }
    if(depth)spans.push([start,text.length]);
    return spans;
}
export function collectReferenceCatalog(c,entries,extraBooks,legacy=[],globalBooks) {
    const card=c.characters?.[c.characterId],data=card?.data||card||{},player=c.name1;
    if(!player||c.groupId)return [];
    const avatar=card?.avatar||'',stem=avatar.replace(/\.[^.]+$/u,''),main=data.extensions?.world;
    const books=new Set([main,...(extraBooks||[]),...selectedGlobalBooks(c,globalBooks),c.chatMetadata?.world_info,c.powerUserSettings?.persona_description_lorebook].filter(Boolean));
    const out=[],seen=new Set();
    function add(type,id,title,raw,scope,state='current',meta,privateEntry=false) {
        if(typeof raw!=='string'||raw.length>1_000_000||seen.has(id))return;
        const images=referenceImages(meta);
        if(!raw.trim()&&!images.length)return;
        const expanded=raw.replaceAll('{{char}}',c.name2||'').replaceAll('{{user}}',player);
        const text=catalogText(expanded),authorPrivate=privateEntry?[[0,expanded.length]]:privateSpans(expanded);
        if(!text.trim()&&!images.length)return;
        seen.add(id);
        const structure=meta && [1,2,3].includes(meta.schema)?{atlasStructure:true,schema:meta.schema,
            points:meta.points||[],routes:meta.routes||[],objects:meta.objects||[],layoutLinks:meta.layoutLinks||[]}:null;
        const source={type,id:'reference/'+id,mapScope:meta?.sameMapScope||scope,title,known:[],browse:[player],referenceOnly:true,
            disposition:state,sourceEntry:id,text,images,authorPrivate,atlasOnly:!!meta?.reference || /\[(?:叙笺参考地图|Storyleaf reference map)\]/iu.test(title),
            rev:hash(JSON.stringify([text,title,state,structure,scope,authorPrivate,images.map(({src,...small})=>small)])),...structure};
        out.push(source);
    }
    const fields=c.getCharacterCardFields?.()||{};
    const scope=data.extensions?.storyleafAtlas?.sameMapScope||(main?'world:'+main:'card:'+avatar);
    for(const field of ['description','scenario','personality','creator_notes','system_prompt','post_history_instructions'])
        add('character','card:'+avatar+':'+field,(c.name2||'')+' · '+field,fields[field]??data[field],scope);
    const opening=c.chat?.[0]?.mes;
    const openings=[data.first_mes,...(Array.isArray(data.alternate_greetings)?data.alternate_greetings:[])];
    openings.forEach((text,i)=>add('character','card:'+avatar+':opening:'+i,(c.name2||'')+' · '+(i?'备选开场 '+i:'开场'),
        text,scope,text?.trim()&&opening?.trim()===text.trim()?'current':'alternative'));
    add('character','card:'+avatar+':mes_example',(c.name2||'')+' · 对话示例',data.mes_example,scope,'alternative');
    add('persona','persona:'+player,player+' · persona',fields.persona??c.powerUserSettings?.persona_description,scope);
    if(data.character_book?.extensions?.storyleafAtlas)
        add('world','embedded:'+avatar+':cover',data.character_book.name||'Character book',data.character_book.description||'',scope,'current',data.character_book.extensions.storyleafAtlas);
    const native=entries.filter(e=>e&&books.has(e.world));
    for(const e of distinctEmbedded(data,native,main)){
            const name=e.comment||e.name||'角色内嵌地理';
            add('world','embedded:'+avatar+':'+(e.uid??e.id??out.length),name,e.content,main?'embedded:'+avatar+':'+(data.character_book?.name||'local'):scope,
                stateOf(e,name,stem,c.tagMap?.[avatar]),e.extensions?.storyleafAtlas,e.private===true);
    }
    for(const e of native) {
        if(e.uid==null)continue;
        const title=String(e.comment||e.name||e.world),meta=e.extensions?.storyleafAtlas;
        const bookScope=data.extensions?.storyleafAtlas?.sameMapWorld===e.world && main===e.world?scope:'world:'+e.world;
        add('world','world:'+e.world+':'+e.uid,e.world+' · '+title,e.content,bookScope,stateOf(e,title,stem,c.tagMap?.[avatar]),meta,e.private===true);
    }
    for(const source of legacy)if(source.type==='atlas')out.push({...source,disposition:'current'});
    return out;
}
export function distinctEmbedded(data,native,main) {
    const book=data.character_book,local=Object.values(book?.entries||{}),primary=native.filter(e=>e?.world===main);
    if(!local.length || !native.length)return local;
    if(primary.length && book.name && book.name===main)return [];
    // An identical embedded item can mirror an independently attached
    // native book. Unrelated embedded geography retains its own identity.
    return local.filter(e=>!native.some(n=>n.content?.trim()===e.content?.trim() && (!e.comment || !n.comment || e.comment===n.comment)));
}
