import {hash} from './state.js';
import {atlasSourceText,referenceMapSections} from './author.js';
import {allowedLore,candidateBookEntries} from './lore.js';
import {authoredAtlasNotes,withoutMapLayout} from './text-atlas.js';
import {extractFamiliarity} from './map-familiarity.js';
import {collectReferenceCatalog,distinctEmbedded,selectedGlobalBooks} from './map-catalog.js';
export {familiarityRules} from './map-familiarity.js';

// Read the optional legacy atlas as literal data only. Calls, property reads,
// computed keys, templates and spreads are outside this grammar.
function literalReader(text,start=0) {
    let pos=start;
    const objects=new WeakMap(),refs=new Map();
    function skip() {
        const pattern=/(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/uy;
        pattern.lastIndex=pos;pos+=pattern.exec(text)[0].length;
    }
    function take(rx) {skip();rx.lastIndex=pos;const match=rx.exec(text);if(match) pos=rx.lastIndex;return match?.[0];}
    function expect(rx) {const value=take(rx);if(!value) throw Error('Unsupported atlas literal');return value;}
    function string() {
        skip();const quote=text[pos];
        if(quote!=="'" && quote!=='"') return;
        let value='';pos++;
        while(pos<text.length) {
            let c=text[pos++];
            if(c===quote) return value;
            if(c==='\n' || c==='\r') break;
            if(c==='\\') {
                c=text[pos++];
                if(c==='u') {const hex=expect(/[a-fA-F0-9]{4}/uy);value+=String.fromCharCode(parseInt(hex,16));continue;}
                if(!['"',"'","\\","/","n","r","t"].includes(c)) throw Error('Unsupported atlas escape');
                value+=({n:'\n',r:'\r',t:'\t'})[c]??c;
            } else value+=c;
        }
        throw Error('Unterminated atlas string');
    }
    function value(depth=0) {
        skip();if(depth>12) throw Error('Atlas nesting too deep');
        const start=pos,c=text[pos];
        if(c==="'" || c==='"') return string();
        if(c==='{' || c==='[') {
            pos++;const object=c==='{',end=object?'}':']',result=object?Object.create(null):[];
            skip();
            while(pos<text.length && text[pos]!==end) {
                if(object) {
                    const key=string()??expect(/[A-Za-z_$][\w$]*/uy);expect(/:/uy);
                    if(Object.hasOwn(result,key)) throw Error('Duplicate atlas field');
                    result[key]=value(depth+1);
                } else result.push(value(depth+1));
                if(!take(/,/uy)) break;
                skip();
            }
            skip();if(text[pos++]!==end) throw Error('Unsupported atlas expression');
            objects.set(result,{start,end:pos});return result;
        }
        const number=take(/-?\d+(?:\.\d+)?/uy);
        if(number!==undefined) return Number(number);
        const id=expect(/[A-Za-z_$][\w$]*/uy);
        if(!refs.has(id)) throw Error('Unknown atlas data reference');
        return refs.get(id);
    }
    return {string,take,expect,value,objects,refs,get offset(){return pos;}};
}

function boundWorld(script) {
    if(typeof script!=='string' || script.length>256000) return '';
    const tokens=/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\x60(?:\\.|[^\x60\\])*\x60/gu;
    const code=script.replace(tokens,m=>m.replace(/[^\r\n]/gu,' '));
    const bindings=[...code.matchAll(/(?:^|\n)[ \t]*const\s+world\s*=/gu)];
    if(bindings.length!==1 || !/(?:^|\n)[ \t]*const\s+enabled\s*=\s*\(\s*\)\s*=>\s*currentCard\s*\(\s*\)\s*\?\.\s*data\s*\?\.\s*extensions\s*\?\.\s*world\s*===\s*world\s*;/u.test(code)) return '';
    const binding=bindings[0],reader=literalReader(script,binding.index+binding[0].length);
    const world=reader.string();
    return world && reader.take(/;/uy)?world:'';
}

function legacyAtlas(text,world,browse) {
    if(typeof text!=='string' || text.length>512000) return;
    const reader=literalReader(text);
    let layers;
    for(let i=0;i<32;i++) {
        const exported=reader.take(/export\b/uy);
        reader.expect(/const\b/uy);const variable=reader.expect(/[A-Za-z_$][\w$]*/uy);
        reader.expect(/=/uy);const declaration=reader.value();reader.expect(/;/uy);
        if(reader.refs.has(variable)) return;
        reader.refs.set(variable,declaration);
        if(exported && variable==='layers') {layers=declaration;break;}
    }
    if(!layers || typeof layers!=='object' || Array.isArray(layers)) return;
    const points=[],groups=[],raw=text.slice(0,reader.offset);
    for(const [layerId,layer] of Object.entries(layers)) {
        if(typeof layer?.name!=='string' || !Array.isArray(layer.points)) continue;
        groups.push({id:layerId,name:layer.name,...(typeof layer.linkLabel==='string'?{linkLabel:layer.linkLabel}:{}),
            ...(Number.isSafeInteger(layer.linkedCount)?{linkedCount:layer.linkedCount}:{})});
        for(const point of layer.points) {
            const span=point && reader.objects.get(point);
            if(!span || typeof point.name!=='string' || !Array.isArray(point.aliases)) continue;
            points.push({name:point.name,aliases:point.aliases.filter(a=>typeof a==='string'),group:layer.name,layerId,
                pointId:point.id,quote:raw.slice(span.start,span.end),quoteStart:span.start});
        }
    }
    if(!points.length) return;
    // linkedCount and linkLabel describe the original layout. They do not
    // identify two named endpoints and therefore cannot generate an edge.
    const id='atlas:Horae-Scene-Map:'+world;
    return {id,mapScope:id,rev:hash(raw),title:'Horae-Scene-Map · '+world,type:'atlas',
        known:[],browse,referenceOnly:true,text:raw,points,groups,layoutLinks:[]};
}

const rxEscape=text=>text.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
function explicitlyRead(text,reader) {
    const person=rxEscape(reader);
    const whole=new RegExp('^\\s*'+person+'(?:已(?:经)?|曾经|曾|亲自|完整)?(?:读过|看过|审阅过|研究过|绘制了)(?:这(?:张|份)|该)(?:完整的?)?地图(?:[。.!！]|$)|^\\s*'+person+' (?:has |personally )?(?:read|studied|examined|drew|drawn) (?:this|the supplied|the attached) (?:entire |whole )?map[.!]?\\s*$','iu');
    const quotations=[...text.matchAll(/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/gu)];
    for(const m of text.matchAll(/[^。.!！?？;\n]+[。.!！?？]?/gu)) {
        const quote=m[0].trim(),at=m.index+m[0].indexOf(quote);
        if(quotations.some(q=>at<q.index+q[0].length && q.index<at+quote.length)) continue;
        if(whole.test(quote)) return true;
    }
    return false;
}

function explicitActive(entries,key) {
    return entries instanceof Set?entries.has(key):Array.isArray(entries) && entries.includes(key);
}

export async function collectMapSources(c,entries,readers,{readLocalFile,renderEntry,extraBooks,activeEntries,catalogEntries,globalBooks}={}) {
    if(!c || c.groupId) return [];
    const player=c.name1,actor=c.name2,card=c.characters?.[c.characterId],data=card?.data||card||{};
    const views=(Array.isArray(readers)?readers:[]).map(v=>typeof v==='string'?{viewer:v,query:''}:v)
        .filter(v=>typeof v?.viewer==='string' && v.viewer.trim());
    const requested=[...new Set(views.map(v=>v.viewer))];
    if(!requested.length) return [];
    const mainWorld=data.extensions?.world,avatar=card?.avatar||'',characterFile=avatar.replace(/\.[^.]+$/u,'');
    const extras=extraBooks??c.worldInfo?.charLore?.find(v=>v.name===characterFile)?.extraBooks??[];
    const personaWorld=c.powerUserSettings?.persona_description_lorebook;
    const sharedBooks=new Set([mainWorld,c.chatMetadata?.world_info,...(Array.isArray(extras)?extras:[]),...selectedGlobalBooks(c,globalBooks)].filter(v=>typeof v==='string'&&v));
    const fields=c.getCharacterCardFields?.()||{},out=[];
    function add(type,id,title,value,readable,tagged=false,referenceMap=false,atlasStructure,book='',mapBrowsers=[]) {
        if((!readable.length && type!=='character') || typeof value!=='string' || !value.trim() || value.length>1_000_000) return;
        // Keep unrelated templated paragraphs out of the atlas without losing
        // an independent author-declared line later in the same card field.
        const geoscope=typeof atlasStructure?.sameMapScope==='string' && /^[^\u0000-\u001f]{1,180}$/u.test(atlasStructure.sameMapScope)?atlasStructure.sameMapScope.trim():'';
        const mapScope=geoscope || (type==='world' && book?'world:'+book:type==='character' && mainWorld?'world:'+mainWorld:'');
        const sourceScope={...(mapScope?{mapScope}:{}),...(geoscope?{sameMapScope:geoscope}:{})};
        const sourceText=atlasSourceText(value),blocks=referenceMapSections(sourceText);
        let safe='',last=0;
        const blank=t=>t.replace(/[^\r\n]/g,' ');
        for(const block of blocks) {
            const body=sourceText.slice(block.body,block.endBody);
            const browse=type==='world' && tagged?readable:[...new Set([...readable,...requested.filter(who=>who===player)])];
            if(body.trim() && !/\{\{|\}\}|<%|\$\{/u.test(body) && browse.length) {
                const text=blank(sourceText.slice(0,block.body))+body;
                out.push({type,id:id+'#map@'+block.start,title:title+' · Reference map',known:[],browse,
                    referenceOnly:true,text,rev:hash(text),...sourceScope});
            }
            safe+=sourceText.slice(last,block.start)+blank(sourceText.slice(block.start,block.end));last=block.end;
        }
        safe+=sourceText.slice(last);
        const text=type==='character' || type==='persona'?safe.replace(/[^\r\n]+/gu,part=>
            /\{\{|\}\}|<%|\$\{/u.test(part)?' '.repeat(part.length):part):safe;
        if(!text || /\{\{|\}\}|<%|\$\{/u.test(text)) return;
        const readersOfMap=referenceMap?[]:readable.filter(who=>tagged || explicitlyRead(text,who));
        const marked=/\[(?:叙笺熟悉范围|Storyleaf familiarity)\]/iu.test(title);
        const parsed=referenceMap?{records:[],observations:[]}:extractFamiliarity(text,requested,marked,type==='persona'?player:type==='character'?actor:'');
        const eligible=r=>tagged || type==='persona'?readable.includes(r.person):true;
        const familiarity=parsed.records.filter(eligible),sightings=parsed.observations.filter(eligible);
        const browse=type==='world'?[...new Set([...mapBrowsers,...readable.filter(who=>who===player || readersOfMap.includes(who))])]:
            type==='character'?[...new Set([...readable,...requested.filter(who=>who===player)])]:readable;
        const structure=referenceMap && [1,2].includes(atlasStructure?.schema)?{atlasStructure:true,
            points:Array.isArray(atlasStructure.points)?atlasStructure.points:[],routes:Array.isArray(atlasStructure.routes)?atlasStructure.routes:[],
            layoutLinks:Array.isArray(atlasStructure.layoutLinks)?atlasStructure.layoutLinks:[],
            objects:Array.isArray(atlasStructure.objects)?atlasStructure.objects:[],schema:atlasStructure.schema}:null;
        const source={type,id,title,...sourceScope,known:readersOfMap,browse,referenceOnly:!readersOfMap.length,familiarity,sightings,text,
            rev:hash(title+'\n'+text+(structure?JSON.stringify(structure):'')),...structure};
        if(referenceMap || familiarity.length || sightings.length || browse.some(who=>authoredAtlasNotes([source],who,player).length)) out.push(source);
    }
    for(const [key,label] of [['description','description'],['scenario','scenario'],['personality','personality']]) {
        add('character','card:'+avatar+':'+key,(actor||'')+' · '+label,fields[key]??data[key],requested.includes(actor)?[actor]:[],false,false,data.extensions?.storyleafAtlas);
    }
    add('persona','persona:'+player,(player||'')+' · persona',fields.persona??c.powerUserSettings?.persona_description,requested.includes(player)?[player]:[]);
    const embeddedScope=mainWorld?'embedded:'+avatar+':'+(data.character_book?.name||'local'):'card:'+avatar;
    for(const entry of distinctEmbedded(data,(catalogEntries??entries??[]).filter(e=>sharedBooks.has(e?.world)),mainWorld)){
        if(entry.enabled===false || entry.disabled || entry.disable || !entry.content)continue;
        const title=entry.comment||entry.name||'Character book';
        if(/备选|废案|alternate layout|unused layout/iu.test(title))continue;
        const readable=requested.filter(who=>allowedLore(entry,who,[player,actor]));
        add('character','embedded:'+avatar+':'+(entry.uid??entry.id??out.length),title,entry.content,readable,false,false,
            {sameMapScope:embeddedScope,...entry.extensions?.storyleafAtlas});
    }
    for(const entry of Array.isArray(entries)?entries:[]) {
        if(!entry || typeof entry.world!=='string' || !entry.world || entry.uid==null ||
            (!sharedBooks.has(entry.world) && entry.world!==personaWorld)) continue;
        if(entry.private || entry.disabled || entry.disable || typeof entry.content!=='string') continue;
        const original=atlasSourceText(entry.content);
        if(!original || /\{\{|\}\}|<%|\$\{/u.test(original)) continue;
        const title=String(entry.comment||entry.title||entry.world);
        const referenceMap=/\[(?:叙笺参考地图|Storyleaf reference map)\]/iu.test(title) || entry.extensions?.storyleafAtlas?.reference===true;
        const key=entry.world+':'+entry.uid,known=[],mapBrowsers=[];
        let text;
        for(const view of views) {
            if(known.includes(view.viewer) || (!sharedBooks.has(entry.world) && view.viewer!==player) ||
                !allowedLore(entry,view.viewer,[player,actor])) continue;
            const active=explicitActive(activeEntries,key) || explicitActive(view.activeEntries,key) || entry.activated===true;
            // Use the existing WI filters for odds, cooldown, recursion, group,
            // tags, secondary keys and allowed positions. A confirmed host
            // activation only substitutes for keyword matching.
            const candidate=active || referenceMap?{...entry,constant:true}:entry;
            const reading={viewer:view.viewer,player,character:actor,query:String(view.query||'')};
            const filters={characterFile,tags:c.tagMap?.[avatar],render:renderEntry,readText:atlasSourceText};
            const accepted=candidateBookEntries([candidate],reading,filters);
            if(accepted.length) {known.push(view.viewer);text=accepted[0].text;}
            else if(view.viewer===player && !candidate.constant){
                // An untriggered geographical entry can be opened in the
                // player's atlas. Host conditions are still checked and this
                // read grants no familiarity, activation or prose material.
                const browse=candidateBookEntries([{...entry,constant:true}],reading,filters)[0];
                if(browse && (withoutMapLayout(browse.text,title)!==browse.text || referenceMapSections(browse.text).length)){
                    mapBrowsers.push(player);text??=browse.text;
                }
            }
        }
        if(known.length || mapBrowsers.length) {
            const cardScope=data.extensions?.storyleafAtlas;
            const ownBook=cardScope?.sameMapWorld===entry.world && entry.world===mainWorld;
            const structure={...(ownBook?{sameMapScope:cardScope.sameMapScope}:{}),...entry.extensions?.storyleafAtlas};
            add('world','world:'+key,entry.world+' · '+title,text,known.length?known:mapBrowsers,/\[叙笺(?:知情|仅组内)[:：]/u.test(title),
                referenceMap||!known.length,structure,entry.world,mapBrowsers);
        }
    }
    if(mainWorld && requested.includes(player) && typeof readLocalFile==='function') {
        try {
            const script=await readLocalFile('index.js');
            if(boundWorld(script)===mainWorld) {
                const atlas=legacyAtlas(await readLocalFile('locations.mjs'),mainWorld,requested.includes(player)?[player]:[]);
                if(atlas) out.push(atlas);
            }
        } catch { /* A missing optional map or unsupported data declaration leaves other sources usable. */ }
    }
    // Preserve the iterable list of per-person writing sources for existing
    // callers. The separate catalog is used only for the reference atlas and
    // for local physical constraints when deriving what can be perceived.
    Object.defineProperty(out,'referenceCatalog',{value:collectReferenceCatalog(c,catalogEntries??entries??[],extras,out,globalBooks)});
    return out;
}
