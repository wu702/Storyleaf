import {castIndex} from './cast.js';
import {sceneReader} from './scene-reader.js';
import {writingPreferences} from './preferences.js';
import {NS,frames,hash,newSession,storyText} from './state.js';
import {panels} from './scene.js';
import {exchangeSources} from './memory.js';
import {groundDelegatedAudience} from './attribution.js';
import {evidenceIndex} from './ledger.js';
import {belongsToProfile,relationshipKinds,journalGroups,judgmentSlot,personalJudgment} from './journal.js';
import {mapGroups,spatialFact,travelMaterial,knownRoutes} from './geography.js';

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
    function rebuild() {
        wireFence++;
        const meta=current(), chat=context().chat;
        reader=sceneReader();
        if (!active()) return;
        const legacy=meta.version===2 ? frames(chat,true) : null;
        meta.withdrawnSpans??={};
        history=[];byId=new Map();positions=new Map();pending=new Set();index=evidenceIndex(row,meta.withdrawnSpans);
        cast=castIndex(row,index);castCache.clear();
        replyCount=0;
        for (let i=0;i<chat.length;i++) {
            const r=localRow(chat[i],i);if (!r) continue;
            if (byId.has(r.id)) {chat[i].extra[NS].id=crypto.randomUUID();Object.assign(r,localRow(chat[i],i));}
            r.replies=replyCount+=Number(!r.user);
            positions.set(r.id,history.length);byId.set(r.id,r);history.push(r);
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
                positions.set(r.id,history.length);history.push(r);byId.set(r.id,r);check(r);generation++;storyEpoch++;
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
                check(fresh);generation++;storyEpoch++;return;
            }
            if (rawIndex===lastLength-1 && old && !fresh && history.at(-1)===old) {
                clearRecord(old.id);pending.delete(old.id);history.pop();voiceRevision++;wireFence++;byId.delete(old.id);positions.delete(old.id);
                replyCount-=Number(!old.user);generation++;storyEpoch++;return;
            }
            if (old && fresh && old.index===rawIndex && old.user===fresh.user) {
                if (old.rev===fresh.rev && old.generated===fresh.generated) return;
                const pos=positions.get(old.id);
                fresh.replies=old.replies;history[pos]=fresh;voiceRevision++;wireFence++;byId.set(fresh.id,fresh);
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
        const result=cast.details(viewer,before,boundary);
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
    function snapshot(replacingLast=false) {
        sync();return {session:session.id,rows:history,records:session.records,wireFence,voiceRevision,revision:generation,writing:writingPreferences(context().extensionSettings?.[NS]),
            notesAt:r=>{const owner=history[positions.get(r.id)+(!r.user && positions.get(r.id)>0?0:1)];
                const holder=owner?.user?affectedFrom(positions.get(owner.id)):owner;
                return (session.records[holder?.id]?.notes||[]).filter(n=>n.source===r.id);},
            rowAt:i=>row(context().chat[i]?.extra?.[NS]?.id),
            submittedTo:r=>{
                const m=context().chat[r.index]?.extra?.[NS]?.submitted;
                return m?.session===session.id && m.revision===r.rev && m.actor===context().name2?m.viewer:null;
            },timeline:storyEpoch,previousRow:r=>history[positions.get(r.id)-1],sceneNotes:(r,v,before=Infinity)=>reader.read(r,history[positions.get(r.id)-1],v,context().name1,context().name2,row,before,wireFence),
            spatialEvidence:(viewer,query,before=Infinity)=>spatialEvidence(viewer,query,before),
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
    function locationRows(viewer) {
        if (mapRevision!==generation) {mapCache.clear();mapRevision=generation;}
        if (!mapCache.has(viewer)) {
            if (mapCache.size>=8) mapCache.delete(mapCache.keys().next().value);
            mapCache.set(viewer,index.geography(viewer));
        }
        return mapCache.get(viewer);
    }
    function locations(viewer,number=0) {
        sync();return mapGroups(locationRows(viewer),number);
    }
    function spatialEvidence(viewer,query,before) {
        const recent=index.geography(viewer,before,24),topical=memoizedSelect()(viewer,query,before,18);
        const selected=new Map();
        function add(n,current) {
            const space=spatialFact(n);
            if (!space || selected.has(n.id) || (n.mode==='state' && !current && space.type!=='position')) return;
            selected.set(n.id,{note:n,current,floor:row(n.source).index});
        }
        for (const {note,score} of topical) if (score>0) add(note,index.currentAt(note.id,viewer,before));
        const position=index.geography(viewer,before,4,['actor/'+viewer.toLowerCase()]).find(r=>r.current);
        if (position) add(position.note,true);
        const at=position && spatialFact(position.note).place;
        const endpoints=new Set(at?['place/'+at.toLowerCase()]:[]);
        for (const {note} of selected.values()) {
            const f=spatialFact(note);
            for (const place of [f.place,f.from,f.to].filter(Boolean)) {
                if (endpoints.size<6) endpoints.add('place/'+place.toLowerCase());
            }
        }
        for (const r of index.geography(viewer,before,5,[...endpoints])) add(r.note,r.current);
        for (const r of recent) if (r.current && (r.note.subject===viewer || spatialFact(r.note).type==='route')) add(r.note,r.current);
        for (const r of recent) add(r.note,r.current);
        const roads=new Set([...selected.values()].map(r=>spatialFact(r.note).via).filter(Boolean).slice(0,12).map(k=>'via/'+k.toLowerCase()));
        for (const r of index.geography(viewer,before,8,[...roads])) add(r.note,r.current);
        const evidence=travelMaterial([...selected.values()],viewer),routes=knownRoutes(evidence);
        return [...routes.filter(r=>r.access==='blocked'),...evidence.filter(r=>r.type==='position' && r.status==='当前所在'),
            ...routes.filter(r=>r.access!=='blocked'),...evidence.filter(r=>r.type!=='route' && r.status!=='当前所在'),
            ...evidence.filter(r=>r.type==='route' && r.standing!=='observed')].slice(0,12);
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
                    notes.push({...record,current:isCurrent});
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
    return {page,journal,locations,current,active,begin,reconcile,snapshot,matches,commit,token,sources,arm,partial,noteDraft,
        prepareScene:(viewer,before,submitted,ask,guard,question)=>reader.prepare(snapshot(),viewer,context().name1,context().name2,before,submitted,ask,guard,question),
        recheck,retry,toggleNote,rows:()=>active()?snapshot().rows:[],next:()=>row(pending.values().next().value),
        reset:()=>{session=null;if (active()) {if(current().version===2)current().hasLegacy=true;rebuild();}}};
}
