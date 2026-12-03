import {castIndex} from './cast.js';
import {sceneReader} from './scene-reader.js';
import {writingPreferences} from './preferences.js';
import {NS,frames,hash,newSession,storyText} from './state.js';
import {panels} from './scene.js';
import {exchangeSources} from './memory.js';
import {groundDelegatedAudience,sourceAllows} from './attribution.js';
import {evidenceIndex} from './ledger.js';
import {belongsToProfile,relationshipKinds,journalGroups,judgmentSlot,personalJudgment} from './journal.js';
import {mapGroups,spatialFact,travelMaterial,travelSelection} from './geography.js';
import {textAtlasNotes,authoredAtlasNotes,catalogAtlasNotes} from './text-atlas.js';
import {familiarityRules,extractFamiliarity,sharedSchoolReturn} from './map-familiarity.js';
import {publicPlaceNotes} from './common-places.js';
import {allowedLore} from './lore.js';
import {replayLocations} from './scene-locations.js';
import {alignPerspective} from './map-projection.js';
import {perspectiveAt,doorReports,mergeReferenceAnchors,namedRoomMatch} from './map-senses.js';

function localRow(message,index) {
    const text=storyText(message);
    if (!text) return null;
    message.extra??={};
    const meta=message.extra[NS]??={};
    meta.id ||= crypto.randomUUID();
    const narration=meta.narration||'follow', name=message.name||'', user=!!message.is_user;
    // A later edit changes what happened on this floor without proving which
    // words were originally written by the player. Preserve that distinction.
    const generated=user && Object.hasOwn(meta,'narration');
    return {id:meta.id,index,name,user,text,narration,generated,rev:hash(JSON.stringify([meta.id,user,name,narration,text]))};
}

export function storyStore(context) {
    const current=()=>context().chatMetadata?.[NS];
    const active=()=>[2,3].includes(current()?.version) && !context().groupId;
    let session, history=[], byId=new Map(), positions=new Map(), pending=new Set(), index;
    let reader=sceneReader(),voiceRevision=0,wireFence=0;
    let cast, castCache=new Map(), castGeneration=-1;
    const textMaps=new Map(),authoredMaps=new Map(),authoredViews=new Map();
    const catalog=new Map();
    let catalogEnabled=false,catalogRows=[],catalogPublic=[],catalogBackground=[],catalogTravel=[],catalogVariants=[],catalogImages=[];
    let authoredSession;
    let lastLength=0, generation=0, evidenceEpoch=0, storyEpoch=0, replyCount=0, journalCache;
    const row=id=>byId.get(id);
    function sources(owner) {return exchangeSources(history,positions.get(owner.id));}
    const signature=owner=>hash(JSON.stringify(sources(owner).map(r=>[r.id,r.rev])));
    const claimKey=n=>JSON.stringify([n.source,n.kind,n.mode,judgmentSlot(n)||n.slot||[n.subject,n.target||''],
        ...(n.kind==='事项'?[n.sourceRevision,n.quoteStart,n.phase]:[])]);
    function writeWithdrawnSpan(meta,n) {
        if ((!personalJudgment(n) && !['事项','抉择','情绪','心事','判断','经历'].includes(n.kind)) || !Number.isInteger(n.quoteStart) || !n.quote) return;
        const spans=meta.withdrawnSpans[n.source]??={};
        if (n.withdrawn) {
            spans[n.id]={claim:claimKey(n),revision:n.sourceRevision,start:n.quoteStart,end:n.quoteStart+n.quote.length};
        } else {
            for (const [id,span] of Object.entries(spans)) {
                if (span.claim!==claimKey(n)) continue;
                delete spans[id];delete meta.withdrawals[id];
            }
            if (!Object.keys(spans).length) delete meta.withdrawnSpans[n.source];
        }
    }
    function clearRecord(id) {
        const affected=new Set([id]);
        for (const owner of affected) {
            const record=current().records[owner];
            if (!record) continue;
            for (const n of record.notes || []) {
                for (const child of index.dependentOwners(n.id)) affected.add(child);
                cast.remove(n);index.remove(n);
            }
            delete current().records[owner];
        }
        for (const child of [...affected].filter(child=>child!==id && row(child)).sort((a,b)=>row(a).index-row(b).index)) {
            pending.add(child);
        }
    }
    function check(owner) {
        if (!owner || owner.user || positions.get(owner.id)===0) return;
        const rec=current().records[owner.id];
        if (rec?.exchange===signature(owner)) {pending.delete(owner.id);return;}
        pending.add(owner.id);
        clearRecord(owner.id);
    }
    function rememberTextMap(r) {
        if (!r.user || r.generated) {textMaps.delete(r.id);return;}
        const notes=textAtlasNotes(r,context().name1);
        if (notes.length) textMaps.set(r.id,notes);
        else textMaps.delete(r.id);
    }
    function setAuthoredMap(sources,expectedSession) {
        if (!active()) return false;
        sync();
        if (expectedSession && session.id!==expectedSession) return false;
        const next=new Map();
        const all=sources?.referenceCatalog;
        const sameCatalog=(!!all===catalogEnabled) && (!all || (all.length===catalog.size && all.every(s=>catalog.get(s.id)?.rev===s.rev)));
        for (const source of sources||[]) {
            if (!source?.id || typeof source.text!=='string' || (!source.known?.length && !source.browse?.length && !source.familiarity?.length && !source.sightings?.length)) continue;
            const shape=source.points || source.layoutLinks || source.familiarity || source.sightings?JSON.stringify([source.points || [],source.layoutLinks || [],source.familiarity || [],source.sightings || []]):'';
            next.set(source.id,{...source,rev:source.rev||hash(source.text),title:source.title||source.id,shape,
                known:[...new Set(source.known||[])].sort(),browse:[...new Set(source.browse||[])].sort()});
        }
        if (sameCatalog && authoredMaps.size===next.size && [...next].every(([id,v])=>{
            const old=authoredMaps.get(id);
            return old && v.rev===old.rev && v.shape===old.shape && v.title===old.title && v.type===old.type && v.text===old.text &&
                v.referenceOnly===old.referenceOnly && v.mapScope===old.mapScope && v.sameMapScope===old.sameMapScope &&
                JSON.stringify(v.known)===JSON.stringify(old.known) && JSON.stringify(v.browse)===JSON.stringify(old.browse);
        })) return false;
        authoredMaps.clear();for (const [id,source] of next) authoredMaps.set(id,source);
        catalog.clear();catalogEnabled=!!all;catalogRows=[];catalogPublic=[];catalogBackground=[];catalogTravel=[];catalogVariants=[];catalogImages=[];
        for(const s of all||[]){
            catalog.set(s.id,s);
            for(const img of s.images||[])if(!catalogImages.some(o=>o.key===img.key && o.title===img.title))catalogImages.push({...img,state:s.disposition,scope:s.mapScope});
            const notes=catalogAtlasNotes([s],context().name1);
            if(s.disposition==='current'){
                catalogRows.push(...notes);
                let safeText=s.text;
                if(s.authorPrivate?.length){
                    // Reparse through the public field boundary. An indoor
                    // heading inside a private block cannot supply an implicit
                    // room to an ordinary sentence that follows that block.
                    const chars=s.text.split('');
                    for(const [lo,hi] of s.authorPrivate)for(let i=lo;i<hi;i++)if(!/[\r\n]/u.test(chars[i]))chars[i]=' ';
                    safeText=chars.join('');
                    catalogPublic.push(...catalogAtlasNotes([{...s,text:safeText,authorPrivate:[]}],context().name1));
                }else catalogPublic.push(...notes);
                const known=next.get(s.sourceEntry);
                const returnOptions=sharedSchoolReturn(safeText);
                if(returnOptions.length)catalogTravel.push({scope:s.mapScope,title:s.title,returnOptions});
                if(s.type==='world'&&!s.atlasOnly && !known?.familiarity?.length && !known?.sightings?.length){
                    const parsed=extractFamiliarity(safeText,[context().name1,context().name2]);
                    if(parsed.records.length||parsed.observations.length)catalogBackground.push({...s,text:safeText,browse:[],
                        familiarity:parsed.records,sightings:parsed.observations});
                }
            }
            else if(notes.length)catalogVariants.push({state:s.disposition,title:s.title,
                places:[...new Set(notes.map(n=>n.spatial.place).filter(Boolean))],
                routes:notes.filter(n=>n.spatial.type==='route').map(n=>({from:n.spatial.from,to:n.spatial.to,via:n.spatial.via})),
                objects:notes.filter(n=>n.spatial.type==='object').map(n=>({name:n.spatial.object,room:n.spatial.place,position:n.spatial.position,container:n.spatial.container}))});
        }
        authoredViews.clear();generation++;storyEpoch++;return true;
    }
    function mapSource(id) {
        const s=authoredMaps.get(id)||catalog.get(id);
        if (s) return {id:s.id,rev:s.rev,name:s.title,text:s.text,sourceType:s.type,index:null};
    }
    function legendRows(viewer,before=Infinity,purpose='writing') {
        const key=JSON.stringify([viewer,purpose]);
        if (!authoredViews.has(key)) {
            if (authoredViews.size>=8) authoredViews.delete(authoredViews.keys().next().value);
            const player=context().name1;
            const sources=[...authoredMaps.values(),...catalogBackground.filter(s=>allowedLore({comment:s.title},viewer,[player,context().name2]))];
            const notes=authoredAtlasNotes(sources,viewer,player,{purpose}).filter(n=>purpose==='view' || !n.referenceOnly && n.known?.includes(viewer));
            for(const n of notes)if(n.spatial?.kind==='itinerary' && /上学|通学|学校|高中|中学|\b(?:school|academy|campus)\b/iu.test(n.spatial.to+' '+n.quote)){
                const same=catalogTravel.find(r=>r.scope===(n.sameMapScope||n.mapScope) && allowedLore({comment:r.title},viewer,[player,context().name2]));
                if(same)n.spatial={...n.spatial,returnOptions:same.returnOptions};
            }
            const rules=familiarityRules(sources,viewer,player);
            if (rules.some(r=>r.publicAreas?.length)) {
                const reference=catalogEnabled?catalogPublic.filter(n=>allowedLore({comment:n.title},viewer,[context().name1,context().name2])):authoredAtlasNotes(sources,player,player,{purpose:'view'});
                for (const known of publicPlaceNotes(reference,rules,viewer,id=>authoredMaps.get(id)||catalog.get(id))) {
                    if (!notes.some(n=>n.id===known.id)) notes.push(known);
                }
            }
            authoredViews.set(key,notes.map(n=>({current:true,note:{...n,sceneOnly:true}})));
        }
        const found=[...authoredViews.get(key)];
        for (const [id,notes] of textMaps) {
            const src=row(id);
            if (!src || src.index>=before) continue;
            for (const n of notes) {
                if (!n.known.includes(viewer) && !n.known.includes('*')) continue;
                found.push({floor:src.index,current:true,note:{...n,sceneOnly:true}});
            }
        }
        return found;
    }
    function rebuild() {
        wireFence++;
        const meta=current(), chat=context().chat;
        reader=sceneReader();
        if (!active()) return;
        textMaps.clear();
        if (authoredSession!==meta.id) {authoredMaps.clear();authoredViews.clear();catalog.clear();catalogRows=[];catalogPublic=[];catalogBackground=[];catalogTravel=[];catalogVariants=[];catalogImages=[];catalogEnabled=false;authoredSession=meta.id;}
        const legacy=meta.version===2 ? frames(chat,true) : null;
        meta.withdrawnSpans??={};
        history=[];byId=new Map();positions=new Map();pending=new Set();index=evidenceIndex(row,meta.withdrawnSpans);
        cast=castIndex(row,index);castCache.clear();
        replyCount=0;
        for (let i=0;i<chat.length;i++) {
            const r=localRow(chat[i],i);if (!r) continue;
            if (byId.has(r.id)) {chat[i].extra[NS].id=crypto.randomUUID();Object.assign(r,localRow(chat[i],i));}
            r.replies=replyCount+=Number(!r.user);
            positions.set(r.id,history.length);byId.set(r.id,r);history.push(r);rememberTextMap(r);
        }
        meta.withdrawals??={};meta.withdrawnClaims??={};if (legacy) meta.hasLegacy=true;
        const eligible=new Set(history.slice(1).filter(r=>!r.user).map(r=>r.id));
        // Migrate only records whose entire legacy prefix still agrees. Unknown
        // dependency information is quarantined on later edits, never mass-requeued.
        let legacyEdit=Infinity;
        for (const [id,rec] of Object.entries(meta.records)) {
            const r=row(id);
            if (!eligible.has(id)) {legacyEdit=0;delete meta.records[id];continue;}
            if (legacy) {
                const old=legacy[positions.get(id)];
                const trusted=old?.id===id && old.rev===rec.rev;
                rec.legacy=true;rec.exchange=signature(r);rec.rev=r.rev;
                for (const n of rec.notes||[]) {
                    const source=row(n.source), oldSource=source && legacy[positions.get(source.id)];
                    if (!trusted || oldSource?.rev!==n.sourceRevision || n.known.includes('*')) n.held=true;
                    if (source) n.sourceRevision=source.rev;
                    if (n.withdrawn) {meta.withdrawals[n.id]=true;meta.withdrawnClaims[claimKey(n)]=true;}
                }
            }
            if (rec.exchange!==signature(r)) {legacyEdit=Math.min(legacyEdit,sources(r)[0].index);delete meta.records[id];continue;}
            const exchange=sources(r);
            for (const n of rec.notes||[]) {
                const source=row(n.source);
                const offset=n.quoteStart??source?.text.indexOf(n.quote);
                if (source && n.quote && !n.audienceStatus && Number.isInteger(offset) && offset>=0 &&
                    source.text.startsWith(n.quote,offset) && (n.quoteStart!==undefined || !source.text.includes(n.quote,offset+1))) {
                    n.quoteStart=offset;
                    const grounded=groundDelegatedAudience(n,source,exchange);
                    if (grounded!==n) {
                        Object.assign(n,grounded);
                        if (n.withdrawn) meta.withdrawnClaims[claimKey(n)]=true;
                    }
                }
                if (n.withdrawn) writeWithdrawnSpan(meta,n);
                index.add(n,id);cast.add(n);
            }
        }
        if (legacy && meta.foreshadow) {
            const anchor=row(meta.foreshadow.anchor);
            if (anchor && legacy[positions.get(anchor.id)]?.rev===meta.foreshadow.revision)
                meta.foreshadow.revision=anchor.rev;
        }
        if (legacyEdit!==Infinity) holdLegacy(legacyEdit);
        // The host may have edited an old exchange while the extension was
        // closed. Re-read only continuations that lost their specific premise.
        for (const [owner,record] of Object.entries(meta.records)) {
            if (record.notes?.some(n=>n.inheritsIssue && index.entry(n.linkedTo)?.note.sourceRevision!==n.issueRevision)) clearRecord(owner);
        }
        pending.clear();
        meta.version=3;session=meta;lastLength=chat.length;generation++;storyEpoch++;
        for (const r of history) if (eligible.has(r.id) && !meta.records[r.id]) pending.add(r.id);
    }
    function ensure() {if (active() && (session!==current() || !index)) rebuild();}
    function affectedFrom(pos) {
        if (pos===0 && history[0] && !history[0].user) pos=1;
        while (pos<history.length && history[pos].user) pos++;
        return history[pos];
    }
    function holdLegacy(from) {
        if (!current().hasLegacy) return;
        index.invalidateIssues();
        for (const [id,rec] of Object.entries(current().records))
            if (rec.legacy && row(id)?.index>=from) for (const n of rec.notes) n.held=true;
    }
    function reconcile(rawIndex,structural=false) {
        if (!active()) return;
        if (current().version===2) current().hasLegacy=true;
        ensure();
        const chat=context().chat;
        if (Number.isInteger(rawIndex) && rawIndex===lastLength && chat.length===lastLength+1 && !structural) {
            const r=localRow(chat[rawIndex],rawIndex);
            if (r && byId.has(r.id)) {rebuild();return;}
            lastLength++;
            if (r) {
                r.replies=replyCount+=Number(!r.user);
                positions.set(r.id,history.length);history.push(r);byId.set(r.id,r);rememberTextMap(r);check(r);generation++;storyEpoch++;
            }
            return;
        }
        if (!structural && chat.length===lastLength && Number.isInteger(rawIndex)) {
            const msg=chat[rawIndex], old=row(msg?.extra?.[NS]?.id);
            const fresh=msg && localRow(msg,rawIndex);
            // A streamed placeholder can already occupy the final host position.
            // Accepting its first real text or hiding a stopped reply is a tail delta.
            if (rawIndex===lastLength-1 && !old && fresh && (history.at(-1)?.index??-1)<rawIndex) {
                fresh.replies=replyCount+=Number(!fresh.user);
                positions.set(fresh.id,history.length);byId.set(fresh.id,fresh);history.push(fresh);
                rememberTextMap(fresh);check(fresh);generation++;storyEpoch++;return;
            }
            if (rawIndex===lastLength-1 && old && !fresh && history.at(-1)===old) {
                clearRecord(old.id);pending.delete(old.id);textMaps.delete(old.id);history.pop();voiceRevision++;wireFence++;byId.delete(old.id);positions.delete(old.id);
                replyCount-=Number(!old.user);generation++;storyEpoch++;return;
            }
            if (old && fresh && old.index===rawIndex && old.user===fresh.user) {
                if (old.rev===fresh.rev && old.generated===fresh.generated) return;
                const pos=positions.get(old.id);
                fresh.replies=old.replies;history[pos]=fresh;voiceRevision++;wireFence++;byId.set(fresh.id,fresh);
                rememberTextMap(fresh);
                holdLegacy(rawIndex);check(affectedFrom(pos));generation++;storyEpoch++;
                return;
            }
            if (!old && !fresh) return;
        }
        holdLegacy(structural || !Number.isInteger(rawIndex)?0:rawIndex);
        rebuild();
    }
    const sync=()=>{ensure();if (lastLength!==context().chat.length) reconcile();};
    function begin() {
        const c=context();
        if (!c.getCurrentChatId() || c.groupId || current()) return false;
        c.chatMetadata[NS]={...newSession(),version:3};rebuild();return true;
    }
    // Repeated draws and host assembly often request exactly the same projection.
    // The revision also changes on extraction, withdrawal, edits and deletion.
    let cachedIndex,cachedRevision=-1,selectForSnapshot;
    function memoizedSelect() {
        if (cachedIndex===index && cachedRevision===generation) return selectForSnapshot;
        const ledger=index,revision=generation,entries=new Map();
        cachedIndex=ledger;cachedRevision=revision;
        selectForSnapshot=(viewer,query,before=Infinity,limit=12)=>{
            if (revision!==generation || ledger!==index || query.length>2400) return ledger.select(viewer,query,before,limit);
            const key=JSON.stringify([viewer,query,Number.isFinite(before)?before:null,limit]);
            let result=entries.get(key);
            if (!result) {
                result=ledger.select(viewer,query,before,limit);
                if (entries.size>=24) entries.delete(entries.keys().next().value);
                entries.set(key,result);
            }
            return Object.assign(result.slice(),{partial:result.partial});
        };
        return selectForSnapshot;
    }
    function visibleCast(viewer,before=Infinity) {
        if(castGeneration!==generation) {castCache.clear();castGeneration=generation;}
        const key=JSON.stringify([viewer,Number.isFinite(before)?before:null]);
        if(castCache.has(key)) return castCache.get(key);
        let end=before===Infinity?history.length:history.findLastIndex(r=>r.index<before)+1;
        // An unresponded player floor still refers to the last complete scene.
        if(end>1 && history[end-1].user) end--;
        const boundary=exchangeSources(history,end-1)[0]?.index??Infinity;
        const scene=sceneAt(viewer,before);
        const result=cast.details(viewer,before,boundary).map(p=>{
            const observed=scene.positions.find(r=>r.subject===p.name);
            if (!observed||!scene.here) return p;
            return {...p,status:scene.present.includes(p.name)?'在场':p.status==='在场'?'上次确认':p.status};
        });
        if(castCache.size>=12) castCache.delete(castCache.keys().next().value);
        castCache.set(key,result);
        return result;
    }
    function person(viewer,name,before=Infinity) {
        return visibleCast(viewer,before).find(card=>card.name===name || card.aliases.includes(name));
    }
    function castEvidence(viewer,query='',before=Infinity,limit=4) {
        const main=context(), roles=new Set([main.name1,main.name2]);
        const rows=visibleCast(viewer,before).filter(p=>!roles.has(p.name) && p.name!==viewer);
        const addressed=rows.filter(p=>[p.name,...p.aliases].some(n=>query.includes(n)));
        const relevant=[...new Set([...addressed,...rows.filter(p=>p.status==='在场')])];
        return relevant.slice(0,limit).map(p=>{
            const n=p.source,r=row(n.source);
            return {name:p.name,status:p.status,...(p.aliases.length?{aliases:p.aliases}:{}),floor:r.index,author:r.name,
                ...(n.speaker?{speaker:n.speaker}:{}),knowledge:n.knowledge,quote:n.quote,source:n.source,id:n.id};
        });
    }
    function notesAt(r) {
        const pos=positions.get(r.id);
        const owner=history[pos+(!r.user && pos>0?0:1)];
        const holder=owner?.user?affectedFrom(positions.get(owner.id)):owner;
        return (session.records[holder?.id]?.notes||[]).filter(n=>n.source===r.id);
    }
    let physicalRevision=-1;
    const timelines=new Map();
    function physical(before=Infinity) {
        if (physicalRevision!==generation) {timelines.clear();physicalRevision=generation;}
        if (!timelines.has(before)) {
            if (timelines.size>=6) timelines.delete(timelines.keys().next().value);
            const rows=before===Infinity?history:history.filter(r=>r.index<before);
            const c=context(),people=[...new Set([c.name1,c.name2,...cast.names().slice(0,32)])].filter(Boolean);
            const perSource=new Map();
            for (const record of Object.values(session.records)) for (const note of record.notes||[]) {
                if (!perSource.has(note.source)) perSource.set(note.source,[]);
                perSource.get(note.source).push(note);
            }
            const roomsByOwner=new Map();
            const hasOwnedRoom=(owner,roomType,building,level)=>{
                const who=catalogEnabled?'*':owner;
                if (!roomsByOwner.has(who)) {
                    const visible=catalogEnabled?catalogRows.map(note=>({current:true,note})):legendRows(owner,before,'writing');
                    roomsByOwner.set(who,mapGroups(visible).atlas.nodes);
                }
                return !!namedRoomMatch(roomsByOwner.get(who),{roomOwner:owner,roomType,building,level});
            };
            timelines.set(before,replayLocations(rows,people,r=>perSource.get(r.id)||[],n=>index.supported(n.id,before) && index.promptAllows(n.id),hasOwnedRoom));
        }
        return timelines.get(before);
    }
    function sceneAt(viewer,before=Infinity){
        const scene=physical(before).sceneAt(viewer),view=personMap(viewer,before);
        return {...scene,surroundings:view.surroundings,familiar:view.familiar};
    }
    function snapshot(replacingLast=false) {
        sync();return {session:session.id,rows:history,records:session.records,wireFence,voiceRevision,revision:generation,writing:writingPreferences(context().extensionSettings?.[NS]),
            notesAt,sceneAt,locationSurroundings:(viewer,before)=>personMap(viewer,before).surroundings,sceneAllows:(r,v,start,length,before)=>physical(before).maySee(r,v,start,length),
            movementSpan:(r,v,start,length,before)=>physical(before).movementSpan(r,v,start,length),
            spatialAt:(r,v,before)=>physical(before).rowFacts.get(r.id)?.filter(n=>n.known.includes(v))||[],
            rowAt:i=>row(context().chat[i]?.extra?.[NS]?.id),
            submittedTo:r=>{
                const m=context().chat[r.index]?.extra?.[NS]?.submitted;
                return m?.session===session.id && m.revision===r.rev && m.actor===context().name2?m.viewer:null;
            },timeline:storyEpoch,previousRow:r=>history[positions.get(r.id)-1],sceneNotes:(r,v,before=Infinity)=>reader.read(r,history[positions.get(r.id)-1],v,context().name1,context().name2,row,before,wireFence),
            travelFor,mapSource,
            spatialEvidence:(viewer,query,before=Infinity)=>travelFor(viewer,query,before).items,
            select:memoizedSelect(),currentAt:index.currentAt,interior:index.interior,decisions:index.decisions,sharedIssues:index.sharedIssues,lookup:row,entry:index.entry,supported:index.supported,knows:index.knows,visible:index.visible,people:()=>[...new Set([...index.people(),...cast.names()])],
            cast:visibleCast,person,castEvidence,
            mayUseOwnLine:source=>!Object.values(session.withdrawnSpans[source]||{}).some(span=>span.revision===row(source)?.rev) &&
                !Object.keys(session.withdrawnClaims).some(key=>{
                    if (!key.startsWith('['+JSON.stringify(source)+',')) return false;
                    const [,kind,,,rev]=JSON.parse(key);
                    return kind!=='事项' || !rev || rev===row(source)?.rev;
                }),
            promptAllows:index.promptAllows,cue:cue(replacingLast)};
    }
    function token(owner,priorQuery) {
        const t={session:session.id,id:owner.id,rev:owner.rev,exchange:signature(owner)};
        if (priorQuery!==undefined) {
            t.query=priorQuery;t.read=index.select(null,priorQuery,sources(owner)[0].index,24).map(x=>x.note.id);
            t.epoch=storyEpoch;t.evidence=evidenceEpoch;
        }
        return t;
    }
    function matches(t,tail=false) {
        if (!active() || current().id!==t.session) return false;
        sync();
        if (tail) return t.timeline===undefined?generation===t.revision:storyEpoch===t.timeline;
        const r=row(t.id);
        if (!r || r.rev!==t.rev || signature(r)!==t.exchange) return false;
        if (t.read && (t.epoch!==storyEpoch || t.evidence!==evidenceEpoch)) {
            const live=index.select(null,t.query,sources(r)[0].index,24).map(x=>x.note.id);
            if (live.length!==t.read.length || live.some((id,i)=>id!==t.read[i])) return false;
        }
        return true;
    }
    function commit(t,result) {
        if (!matches(t) || !pending.has(t.id)) return false;
        const r=row(t.id);
        const rec={...result,rev:r.rev,exchange:signature(r)};
        for (const n of rec.notes) {
            if (session.withdrawals[n.id] || session.withdrawnClaims[claimKey(n)]) {n.withdrawn=true;writeWithdrawnSpan(session,n);}
            index.add(n,r.id);cast.add(n);
        }
        session.records[r.id]=rec;pending.delete(r.id);generation++;evidenceEpoch++;return true;
    }
    function recheck(ownerId) {
        sync();const r=row(ownerId);
        if (!r || r.user || !session.records[ownerId]) return false;
        pending.add(ownerId);clearRecord(ownerId);storyEpoch++;generation++;evidenceEpoch++;wireFence++;return true;
    }
    function retry(id) {
        sync();
        return session.records[id]?.status==='failed' && recheck(id);
    }
    function partial(m,keep=false) {
        if (!active() || !m || m.is_user || m.is_system) return false;
        if (keep) {if (!m.extra?.[NS]?.partial) return false;delete m.extra[NS].partial;}
        else {if (!storyText(m)) return false;m.extra??={};m.extra[NS]??={id:crypto.randomUUID()};m.extra[NS].partial=true;}
        return true;
    }
    function noteDraft(m,draft) {
        if (m?.is_user && draft?.session===current()?.id && draft.text===m.mes) {
            m.extra??={};m.extra[NS]??={};m.extra[NS].narration=draft.pov;
        }
    }
    function arm(text,after) {
        sync();const r=history.at(-1);if (!r) return false;
        session.foreshadow=text?{text,after,anchor:r.id,revision:r.rev}:null;return true;
    }
    function cue(replacingLast) {
        const c=session.foreshadow;if (!c) return 'empty';
        const anchor=row(c.anchor);if (!anchor || anchor.rev!==c.revision) return 'stale';
        const tail=history.at(-1);
        const replacingReply=replacingLast && !tail?.user && tail?.index===context().chat.length-1;
        if (replacingReply && anchor===tail) return 'stale';
        const diff=replyCount-anchor.replies-Number(replacingReply);
        return diff>=c.after?'done':diff+1===c.after?'due':'waiting';
    }
    function toggleNote(r,id) {
        sync();const e=index.entry(id);
        if (!e || e.owner!==r.id || row(r.id)?.rev!==r.rev) return false;
        e.note.withdrawn=!e.note.withdrawn;wireFence++;
        index.invalidateIssues();
        if (e.note.withdrawn) {session.withdrawals[id]=true;session.withdrawnClaims[claimKey(e.note)]=true;}
        else {delete session.withdrawals[id];delete session.withdrawnClaims[claimKey(e.note)];}
        writeWithdrawnSpan(session,e.note);
        storyEpoch++;generation++;evidenceEpoch++;return true;
    }
    let mapRevision=-1;
    const mapCache=new Map();
    function locationRows(viewer,before=Infinity) {
        if (mapRevision!==generation) {mapCache.clear();mapRevision=generation;}
        const cacheKey=JSON.stringify([viewer,Number.isFinite(before)?before:null]);
        if (!mapCache.has(cacheKey)) {
            if (mapCache.size>=8) mapCache.delete(mapCache.keys().next().value);
            const timeline=physical(before),view=timeline.sceneAt(viewer),fresh=legendRows(viewer,before);
            const placed=new Map(view.positions.map(p=>[p.note.id,p.status]));
            const objects=new Set(view.objects.map(o=>o.note.id));
            for (const r of timeline.all) {
                const n=r.note,f=n.spatial;
                if (!n.known.includes(viewer) && !n.known.includes('*')) continue;
                const status=placed.get(n.id);
                const current=f.type==='position'?status==='current':f.type==='object'?objects.has(n.id):true;
                fresh.push({...r,current,note:{...n,sceneOnly:!index.entry(n.id),...(status==='lastSeen'?{lastSeen:true}:{})}});
            }
            const stored=index.geography(viewer,before).filter(({note})=>{
                const f=spatialFact(note);
                return !(f?.standing==='observed' && ['position','visit','route','object'].includes(f.type));
            });
            const merged=[...stored,...fresh].sort((a,b)=>(b.floor??-1)-(a.floor??-1) || (b.note.quoteStart??0)-(a.note.quoteStart??0));
            mapCache.set(cacheKey,merged);
        }
        return mapCache.get(cacheKey);
    }
    function locations(viewer,number=0) {
        sync();const own=mapGroups(locationRows(viewer),number);
        return {...own,atlas:personMap(viewer).atlas};
    }
    const projected=new Map(),referenceMaps=new Map();
    let projectionRevision=-1;
    function ensureProjection() {
        if(projectionRevision!==generation){projected.clear();referenceMaps.clear();projectionRevision=generation;}
    }
    function referenceAt(before=Infinity){
        ensureProjection();
        if(referenceMaps.has(before))return referenceMaps.get(before);
        const player=context().name1,combined=new Map(locationRows(player,before).map(r=>[r.note.id,r]));
        const official=catalogEnabled?catalogRows.map(note=>({current:true,note})):legendRows(player,before,'view');
        for(const r of official)if(!combined.has(r.note.id))combined.set(r.note.id,r);
        const rows=[...combined.values()],group=mapGroups(rows);
        const fullLayout=catalogEnabled?mapGroups(official).atlas:group.atlas;
        const publicEntries=catalogPublic.map(note=>({current:true,note}));
        const layout=catalogEnabled?mapGroups(publicEntries).atlas:fullLayout;
        const graph=catalogEnabled?mergeReferenceAnchors(group.atlas,fullLayout):group.atlas;
        const result={rows,atlas:{...graph,variants:catalogVariants,images:catalogImages},physical:layout,publicEntries};
        if(referenceMaps.size>=8)referenceMaps.delete(referenceMaps.keys().next().value);
        referenceMaps.set(before,result);return result;
    }
    function personMap(viewer,before=Infinity){
        ensureProjection();
        const key=JSON.stringify([viewer,Number.isFinite(before)?before:null]);
        if(!projected.has(key)){
            const known=mapGroups(locationRows(viewer,before)).atlas,reference=referenceAt(before),timeline=physical(before),scene=timeline.sceneAt(viewer);
            const atlas=alignPerspective(known,reference.atlas);
            const knownReports=doorReports(history.filter(r=>r.index<before),viewer,(floor,person)=>{
                const at=physical(floor).sceneAt(person);
                return at.here?{...at.here,present:at.present}:null;
            },sourceAllows);
            const world=timeline.all.filter(r=>r.note.spatial && !r.note.withdrawn && !r.note.held && spatialFact(r.note)?.standing==='observed').map(r=>r.note.spatial);
            const visible=reference.publicEntries.filter(r=>allowedLore({comment:r.note.title},viewer,[context().name1,context().name2]));
            const layout=visible.length===reference.publicEntries.length?reference.physical:mapGroups(visible).atlas;
            const view=perspectiveAt(atlas,layout,{...scene,doorReports:knownReports,
                exitStates:world.filter(f=>f.type==='route' && f.statusOnly),worldObjects:world.filter(f=>f.type==='object')},viewer);
            if(projected.size>=12)projected.delete(projected.keys().next().value);
            projected.set(key,view);
        }
        return projected.get(key);
    }
    function referenceLocations(number=0) {
        sync();
        const reference=referenceAt();return {...mapGroups(reference.rows,number),atlas:reference.atlas};
    }
    const travelCache=new WeakMap();
    function travelFor(viewer,query,before=Infinity,immediate=[]) {
        // A regeneration may exclude the tail. Its graph must be assembled
        // at that exact cutoff instead of reusing a later character position.
        const entries=locationRows(viewer,before);
        let cached=travelCache.get(entries);
        if (!cached) {
            cached={material:travelMaterial(entries.filter(({note,current})=>note.mode!=='state' || current || spatialFact(note)?.type==='position')),queries:new Map()};
            travelCache.set(entries,cached);
        }
        const ask=JSON.stringify([viewer,query,immediate.filter(n=>n.spatial).map(n=>[n.floor,n.start,n.subject,n.quote,n.spatial])]);
        if (!cached.queries.has(ask)) {
            if (cached.queries.size>=8) cached.queries.delete(cached.queries.keys().next().value);
            cached.queries.set(ask,travelSelection(cached.material,immediate,viewer,query));
        }
        return cached.queries.get(ask);
    }
    function page(view,cursor=null,viewer=null) {
        sync();const notes=[];
        let pos=cursor?.pos??history.length-1, offset=cursor?.offset??0, walked=0;
        const who=viewer||session.focus?.trim()||context().name2;
        const audit=view==='维护' || (view==='逐楼' && !viewer);
        const kinds={现场:['在场','地点','时间','姿态','衣着','物品','行动','约定','事项','职责'],地图:['地点'],日历:['时间','约定'],健康:['健康']};
        while (pos>=0 && walked++<256 && notes.length<40) {
            const owner=history[pos], rec=session.records[owner.id];
            const list=rec?.status==='failed' && audit ? [{id:owner.id,failed:rec.error||'请求未完成'}] : (rec?.notes||[]);
            while (offset<list.length && notes.length<40) {
                const n=list[list.length-1-offset++];
                if (n.failed) {if (audit) notes.push(n);continue;}
                const seen=note=>index.visible(note.id,who);
                if (audit) {if(viewer && (!index.knows(n.id,viewer) || n.audienceStatus==='未明')) continue;notes.push(index.supported(n.id)?n:{...n,display:n.withdrawn?'人工撤回':'待核依据'});continue;}
                if (!index.visible(n.id,who) || (view==='健康' && n.subject!==who) || (kinds[view] && !kinds[view].includes(n.kind))) continue;
                const recentEvent=view==='现场' && n.mode==='event' && owner.index>=history.at(-1).index-3 &&
                    ['行动','物品','地点','时间','在场','职责','约定'].includes(n.kind);
                if (!recentEvent && view!=='逐楼' && view!=='人物知情' && !index.currentAt(n.id,viewer||session.focus?.trim()||context().name2,Infinity)) continue;
                if (view==='日历') {
                    const src=row(n.source);
                    const derived=panels({current:[n],timeline:list.filter(v=>seen(v)&&index.supported(v.id)),sources:new Map([[src.id,src]])});
                    notes.push(derived.日历[0]||n);
                } else notes.push(n.mode==='state'?{...n,current:index.currentAt(n.id,who,Infinity)}:n);
            }
            if (offset>=list.length) {pos--;offset=0;}
        }
        return {notes,next:pos>=0?{pos,offset}:null};
    }
    let pagesEpoch=-1;
    const journalPages=new Map();
    function journal(view,viewer,subject,target,number=0) {
        sync();
        const c=context();
        if (pagesEpoch!==generation) {journalPages.clear();pagesEpoch=generation;}
        let fields;
        if (view==='人物档案' && viewer===subject) {
            const card=c.getCharacterCardFields?.()||{};
            if (subject===c.name1) fields={persona:card.persona};
            else if (subject===c.name2) fields={description:card.description,personality:card.personality};
        }
        const castCard=view==='人物档案' && ![c.name1,c.name2].includes(subject)?person(viewer,subject):undefined;
        const names=castCard?[castCard.name,...castCard.aliases]:[subject];
        const key=JSON.stringify([generation,view,viewer,subject,target,c.name1,c.name2,fields]);
        const pageKey=JSON.stringify([key,number]);
        if (journalPages.has(pageKey)) return journalPages.get(pageKey);
        if (journalCache?.key!==key) {
            const notes=[];
            for (const owner of history) {
                for (const n of session.records[owner.id]?.notes||[]) {
                    if (view==='日历' && !['时间','约定','事项','抉择'].includes(n.kind)) continue;
                    if (view==='人物关系' && (!relationshipKinds.has(n.kind) || n.subject!==subject || n.target!==target)) continue;
                    if (view==='人物档案' && !names.some(name=>belongsToProfile(n,name))) continue;
                    if (!index.visible(n.id,viewer)) continue;
                    const isCurrent=index.currentAt(n.id,viewer,Infinity);
                    if (view==='人物档案' && ((n.kind==='物品' && !isCurrent) ||
                        (n.kind==='行动' && owner.index<history.at(-1).index-24))) continue;
                    let record=n;
                    if (view==='日历' && isCurrent && ['时间','约定'].includes(n.kind)) {
                        const timeline=session.records[owner.id].notes.filter(t=>t.kind==='时间' && index.visible(t.id,viewer));
                        record=panels({current:[n],timeline,sources:new Map([[n.source,row(n.source)]])}).日历[0]||n;
                    }
                    notes.push({...record,current:isCurrent,sourceFloor:row(n.source)?.index});
                }
            }
            const args={subject,target,viewer,player:c.name1,cardOwner:c.name2,fields,
                castCard};
            const exchangeIds=new Set(exchangeSources(history,history.length-1).map(r=>r.id));
            const groups=journalGroups(view,notes.reverse(),{...args,exchangeIds});
            journalCache={key,groups};
        }
        const groups=journalCache.groups.flatMap(({title,items})=>{
            const page=items.slice(number*12,(number+1)*12);
            return page.length?[{title,items:page}]:[];
        });
        const result={groups,more:journalCache.groups.some(group=>group.items.length>(number+1)*12)};
        if (journalPages.size>=6) journalPages.delete(journalPages.keys().next().value);
        journalPages.set(pageKey,result);
        return result;
    }
    return {page,journal,locations,referenceLocations,sceneAt,locationSurroundings:(viewer,before)=>personMap(viewer,before).surroundings,
        current,active,begin,reconcile,snapshot,matches,commit,token,sources,arm,partial,noteDraft,setAuthoredMap,
        prepareScene:(viewer,before,submitted,ask,guard,question)=>reader.prepare(snapshot(),viewer,context().name1,context().name2,before,submitted,ask,guard,question),
        recheck,retry,toggleNote,rows:()=>active()?snapshot().rows:[],next:()=>row(pending.values().next().value),
        reset:()=>{session=null;if (active()) {if(current().version===2)current().hasLegacy=true;rebuild();}}};
}
