import {writingPreferences} from './preferences.js';
import {NS,frames,hash,newSession,storyText} from './state.js';
import {panels} from './scene.js';
import {exchangeSources} from './memory.js';
import {groundDelegatedAudience} from './attribution.js';
import {evidenceIndex} from './ledger.js';
import {belongsToProfile,relationshipKinds,journalGroups,judgmentSlot,personalJudgment} from './journal.js';

function localRow(message,index) {
    const text=storyText(message);
    if (!text) return null;
    message.extra??={};
    const meta=message.extra[NS]??={};
    meta.id ||= crypto.randomUUID();
    const narration=meta.narration||'follow', name=message.name||'', user=!!message.is_user;
    return {id:meta.id,index,name,user,text,narration,rev:hash(JSON.stringify([meta.id,user,name,narration,text]))};
}

export function storyStore(context) {
    const current=()=>context().chatMetadata?.[NS];
    const active=()=>[2,3].includes(current()?.version) && !context().groupId;
    let session, history=[], byId=new Map(), positions=new Map(), pending=new Set(), index;
    let lastLength=0, generation=0, evidenceEpoch=0, storyEpoch=0, replyCount=0, journalCache;
    const row=id=>byId.get(id);
    function sources(owner) {return exchangeSources(history,positions.get(owner.id));}
    const signature=owner=>hash(JSON.stringify(sources(owner).map(r=>[r.id,r.rev])));
    const claimKey=n=>JSON.stringify([n.source,n.kind,n.mode,judgmentSlot(n)||n.slot||[n.subject,n.target||'']]);
    function writeWithdrawnSpan(meta,n) {
        if ((!personalJudgment(n) && !['抉择','情绪','心事','判断','经历'].includes(n.kind)) || !Number.isInteger(n.quoteStart) || !n.quote) return;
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
        const record=current().records[id];
        if (!record) return;
        for (const n of record.notes || []) index.remove(n);
        delete current().records[id];
    }
    function check(owner) {
        if (!owner || owner.user || positions.get(owner.id)===0) return;
        const rec=current().records[owner.id];
        if (rec?.exchange===signature(owner)) {pending.delete(owner.id);return;}
        clearRecord(owner.id);
        pending.add(owner.id);
    }
    function rebuild() {
        const meta=current(), chat=context().chat;
        if (!active()) return;
        const legacy=meta.version===2 ? frames(chat,true) : null;
        meta.withdrawnSpans??={};
        history=[];byId=new Map();positions=new Map();pending=new Set();index=evidenceIndex(row,meta.withdrawnSpans);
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
                index.add(n,id);
            }
        }
        if (legacy && meta.foreshadow) {
            const anchor=row(meta.foreshadow.anchor);
            if (anchor && legacy[positions.get(anchor.id)]?.rev===meta.foreshadow.revision)
                meta.foreshadow.revision=anchor.rev;
        }
        if (legacyEdit!==Infinity) holdLegacy(legacyEdit);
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
                clearRecord(old.id);pending.delete(old.id);history.pop();byId.delete(old.id);positions.delete(old.id);
                replyCount-=Number(!old.user);generation++;storyEpoch++;return;
            }
            if (old && fresh && old.index===rawIndex && old.user===fresh.user) {
                if (old.rev===fresh.rev) return;
                const pos=positions.get(old.id);
                fresh.replies=old.replies;history[pos]=fresh;byId.set(fresh.id,fresh);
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
    function snapshot(replacingLast=false) {
        sync();return {session:session.id,rows:history,records:session.records,revision:generation,writing:writingPreferences(context().extensionSettings?.[NS]),
            select:memoizedSelect(),interior:index.interior,decisions:index.decisions,lookup:row,entry:index.entry,supported:index.supported,knows:index.knows,visible:index.visible,people:index.people,
            mayUseOwnLine:source=>!Object.keys(session.withdrawnSpans[source]||{}).length &&
                !Object.keys(session.withdrawnClaims).some(key=>key.startsWith('['+JSON.stringify(source)+',')),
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
        if (tail) return generation===t.revision;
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
            index.add(n,r.id);
        }
        session.records[r.id]=rec;pending.delete(r.id);generation++;evidenceEpoch++;return true;
    }
    function recheck(ownerId) {
        sync();const r=row(ownerId);
        if (!r || r.user || !session.records[ownerId]) return false;
        clearRecord(ownerId);pending.add(ownerId);generation++;evidenceEpoch++;return true;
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
        e.note.withdrawn=!e.note.withdrawn;
        if (e.note.withdrawn) {session.withdrawals[id]=true;session.withdrawnClaims[claimKey(e.note)]=true;}
        else {delete session.withdrawals[id];delete session.withdrawnClaims[claimKey(e.note)];}
        writeWithdrawnSpan(session,e.note);
        generation++;evidenceEpoch++;return true;
    }
    function page(view,cursor=null,viewer=null) {
        sync();const notes=[];
        let pos=cursor?.pos??history.length-1, offset=cursor?.offset??0, walked=0;
        const who=viewer||session.focus?.trim()||context().name2;
        const audit=view==='逐楼' && !viewer;
        const kinds={现场:['在场','地点','时间','姿态','衣着','物品','行动','约定','职责'],地图:['地点'],日历:['时间','约定'],健康:['健康']};
        while (pos>=0 && walked++<256 && notes.length<40) {
            const owner=history[pos], rec=session.records[owner.id];
            const list=rec?.status==='failed' && view==='逐楼' ? [{id:owner.id,failed:rec.error||'请求未完成'}] : (rec?.notes||[]);
            while (offset<list.length && notes.length<40) {
                const n=list[list.length-1-offset++];
                if (n.failed) {if (audit) notes.push(n);continue;}
                const seen=note=>index.visible(note.id,who);
                if (audit) {notes.push(index.supported(n.id)?n:{...n,display:n.withdrawn?'人工撤回':'待核依据'});continue;}
                if (!index.visible(n.id,who) || (view==='健康' && n.subject!==who) || (kinds[view] && !kinds[view].includes(n.kind))) continue;
                const recentEvent=view==='现场' && n.mode==='event' && owner.index>=history.at(-1).index-3 &&
                    ['行动','物品','地点','时间','在场','职责','约定'].includes(n.kind);
                if (!recentEvent && view!=='逐楼' && view!=='人物知情' && !index.currentAt(n.id,viewer||session.focus?.trim()||context().name2,Infinity)) continue;
                if (view==='日历') {
                    const src=row(n.source);
                    const derived=panels({current:[n],timeline:list.filter(v=>seen(v)&&index.supported(v.id)),sources:new Map([[src.id,src]])});
                    notes.push(derived.日历[0]||n);
                } else notes.push(n);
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
        const fields=view==='人物档案' && subject===c.name2 && viewer===subject?c.getCharacterCardFields?.():undefined;
        const key=JSON.stringify([generation,view,viewer,subject,target,c.name1,c.name2,fields?.description,fields?.personality]);
        const pageKey=JSON.stringify([key,number]);
        if (journalPages.has(pageKey)) return journalPages.get(pageKey);
        if (journalCache?.key!==key) {
            const notes=[];
            for (const owner of history) {
                for (const n of session.records[owner.id]?.notes||[]) {
                    if (view==='人物关系' && (!relationshipKinds.has(n.kind) || n.subject!==subject || n.target!==target)) continue;
                    if (view==='人物档案' && !belongsToProfile(n,subject)) continue;
                    if (!index.visible(n.id,viewer)) continue;
                    const isCurrent=index.currentAt(n.id,viewer,Infinity);
                    if (view==='人物档案' && ((n.kind==='物品' && !isCurrent) ||
                        (n.kind==='行动' && owner.index<history.at(-1).index-24))) continue;
                    notes.push({...n,current:isCurrent});
                }
            }
            const args={subject,target,viewer,player:c.name1,cardOwner:c.name2,fields};
            const groups=journalGroups(view,notes.reverse(),args);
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
    return {page,journal,current,active,begin,reconcile,snapshot,matches,commit,token,sources,arm,partial,noteDraft,
        recheck,retry,toggleNote,rows:()=>active()?snapshot().rows:[],next:()=>row(pending.values().next().value),
        reset:()=>{session=null;if (active()) {if(current().version===2)current().hasLegacy=true;rebuild();}}};
}
