// Derived, per-story indexes. Postings are kept separately for each witness.
import {journalRelevance,judgmentSlot,sceneQuery} from './journal.js';
import {decisionFacet,decisionFacets} from './decision.js';


function terms(value) {
    const parts = String(value).toLowerCase().match(/[\p{Script=Han}]+|[\p{L}\p{N}_]+/gu) || [];
    const result = new Set();
    for (const part of parts) {
        if (!/\p{Script=Han}/u.test(part) || part.length === 1) result.add(part);
        else for (let i=1;i<part.length;i++) result.add(part.slice(i-1,i+1));
    }
    return [...result];
}

function posting(map,key) {
    if (!map.has(key)) map.set(key,new RecentPosting());
    return map.get(key);
}

const continuingKinds=new Set(['时间','物品','地点','在场','职责','能力','约定','关系','态度']);
const persistent=note=>note.mode==='state' && continuingKinds.has(note.kind);
function slotKey(note) {
    const judgment=judgmentSlot(note);
    if (judgment) return judgment;
    if (['关系','态度'].includes(note.kind)) return JSON.stringify([note.kind,note.subject,note.target,note.condition,note.slot]);
    if (['在场','地点','健康','姿态','衣着','意图','心事','判断'].includes(note.kind)) return JSON.stringify([note.kind,note.subject,note.slot]);
    if (note.kind==='物品' && /持有|持有人|保管人|归属/u.test(note.slot)) return JSON.stringify(['物品持有人',note.subject]);
    return note.slot;
}

export function evidenceIndex(rowById,withdrawnSpans={}) {
    const notes=new Map(), byViewer=new Map(), successors=new Map(), slots=new Map();
    const audiences=new Map(), actorGroups=new Map(), membersByGroup=new Map();
    const termScopes=new Map(), slotScopes=new Map();
    let groupSequence=0;
    const qualified=new Map();
    const byDecision=new Map();
    const literalBySource=new Map(), privateByOwner=new Map(), privateBySource=new Map();
    function speechBounds(n) {
        if (!Number.isInteger(n.quoteStart) || !n.quote) return null;
        return [n.quoteStart,n.quoteStart+n.quote.length];
    }
    // An item described by a sentence of reported speech and a recollection
    // of that same sentence share one source. A second label for that span
    // cannot create an independent witness or survive its withdrawal.
    function speechAllows(n,viewer) {
        const span=speechBounds(n);
        if (viewer!==null && span) for (const entry of privateBySource.get(n.source)||[]) {
            if (entry.subject===viewer || entry.sourceRevision!==n.sourceRevision) continue;
            if (span[0]<entry.quoteStart+entry.quote.length && entry.quoteStart<span[1]) return false;
        }
        const siblings=literalBySource.get(n.source);
        if (!siblings) return true;
        const range=speechBounds(n);
        if (!range) return true;
        for (const speech of siblings) {
            if (speech.id===n.id || speech.sourceRevision!==n.sourceRevision) continue;
            const start=speech.quoteStart, end=start+speech.quote.length;
            if (range[0]>=end || range[1]<=start) continue;
            if (speech.withdrawn || speech.held) return false;
            if (viewer!==null && !speech.known.includes(viewer) && !speech.known.includes('*')) return false;
        }
        return true;
    }
    function promptAllows(id) {
        const n=notes.get(id)?.note;
        if (!n) return false;
        const span=speechBounds(n);
        for (const {revision,start,end} of Object.values(withdrawnSpans[n.source]||{})) {
            if (span && revision===n.sourceRevision && span[0]<end && start<span[1]) return false;
        }
        return true;
    }
    function trackNames(members,delta) {
        for (const name of members) {
            const base=/^(.+?)〔[^〔〕]+〕$/u.exec(name)?.[1];
            if (!base) continue;
            const count=(qualified.get(base)||0)+delta;
            if (count) qualified.set(base,count);else qualified.delete(base);
        }
    }
    function audience(note) {
        const quote=note.quote||'';
        const row=rowById(note.source);
        const interior=/(?:心想|暗想|心里(?:默念|想着|暗道)|在心底(?:默念|想)|没说出口的念头)/u;
        const privately=note.kind!=='发言' && interior.test(quote) &&
            (quote.includes(note.subject+'心想') || quote.includes(note.subject+'暗想') ||
             (note.subject===row?.name && /我(?:在)?(?:心里|心底|心想|暗想)/u.test(quote)));
        const members=privately?note.known.filter(name=>name===note.subject):[...new Set(note.known)].sort();
        const key=JSON.stringify(members);
        return {key,members};
    }
    function termsFor(note) {
        return ['', ...(persistent(note)?['@continuity']:[]), ...terms([note.subject,note.target,note.value,note.quote,note.speaker,note.condition,note.matter,note.dimension,note.permission].join(' '))];
    }
    function scopeKey(scope,key) {return JSON.stringify([scope,key]);}
    function register(directory,key,scope) {
        if (!directory.has(key)) directory.set(key,new Set());
        directory.get(key).add(scope);
    }
    const orderOf=id=>rowById(notes.get(id).owner).index;
    function versionBucket(item,scope) {return JSON.stringify([item,scope]);}
    function addSorted(map,key,id,order) {
        if (!map.has(key)) map.set(key,new OrderedPosting(orderOf));
        map.get(key).add(id,order);
    }
    function add(note,owner) {
        const {key,members}=audience(note);
        let group=audiences.get(key);
        if (!group) {
            group={id:++groupSequence,count:0};audiences.set(key,group);membersByGroup.set(group.id,new Set(members));trackNames(members,1);
            for (const member of members) posting(actorGroups,member).add(group.id);
        }
        group.count++;
        notes.set(note.id,{note,owner,group:group.id});

        const facet=decisionFacet(note);
        if (facet) addSorted(byDecision,JSON.stringify([note.subject,facet]),note.id,rowById(owner).index);
        if (note.kind==='情绪' || note.kind==='心事' || note.kind==='判断') {
            addSorted(privateByOwner,JSON.stringify([note.subject,note.kind]),note.id,rowById(owner).index);
            if (!privateBySource.has(note.source)) privateBySource.set(note.source,new Set());
            privateBySource.get(note.source).add(note);
        }
        if (note.kind==='发言' && speechBounds(note)) {
            const text=rowById(note.source)?.text, start=note.quoteStart;
            const endQuote={'“':'”','「':'」','『':'』','"':'"'}[text?.[start-1]];
            if (endQuote && text.startsWith(note.quote+endQuote,start) && !note.quote.includes(endQuote)) {
                if (!literalBySource.has(note.source)) literalBySource.set(note.source,new Set());
                literalBySource.get(note.source).add(note);
            }
        }
        const order=rowById(owner).index;
        for (const word of termsFor(note)) for (const scope of [group.id,null]) {
            const bucket=scopeKey(scope,word);
            if (!byViewer.has(bucket)) {
                if(scope!==null) register(termScopes,word,scope);
            }
            addSorted(byViewer,bucket,note.id,order);
        }
        if (note.slot || note.matter) {
            const key=slotKey(note);
            register(slotScopes,key,group.id);
            for (const scope of [group.id,null]) addSorted(slots,versionBucket(key,scope),note.id,order);
        }
        if (note.revises) posting(successors,note.revises).add(note.id);
    }
    function drop(map,key,id) {
        const set=map.get(key);
        if (set?.delete(id) && !set.size) map.delete(key);
    }
    function remove(note) {
        const {key,members}=audience(note);
        const group=audiences.get(key);
        if (--group.count===0) {audiences.delete(key);membersByGroup.delete(group.id);trackNames(members,-1);for (const member of members) drop(actorGroups,member,group.id);}
        for (const word of termsFor(note)) for (const scope of [group.id,null]) {
            const bucket=scopeKey(scope,word);
            drop(byViewer,bucket,note.id);
            if (scope!==null && !byViewer.has(bucket)) drop(termScopes,word,scope);
        }
        if (note.slot || note.matter) for (const scope of [group.id,null]) {
            const key=slotKey(note), k=versionBucket(key,scope);drop(slots,k,note.id);
            if (!slots.has(k) && scope!==null) drop(slotScopes,key,scope);
        }
        const facet=decisionFacet(note);
        if (facet) drop(byDecision,JSON.stringify([note.subject,facet]),note.id);
        drop(literalBySource,note.source,note);
        drop(privateByOwner,JSON.stringify([note.subject,note.kind]),note.id);drop(privateBySource,note.source,note);

        notes.delete(note.id);
        if (note.revises) drop(successors,note.revises,note.id);
    }
    function supported(id,before=Infinity,path=new Set(),budget={left:64}) {
        if (--budget.left<0 || path.size>=12 || path.has(id)) return false;
        const entry=notes.get(id);
        if (!entry || entry.note.withdrawn || entry.note.held) return false;
        const n=entry.note, row=rowById(n.source), owner=rowById(entry.owner);
        if (!row || row.rev!==n.sourceRevision || !owner || owner.index>=before || !speechAllows(n,null)) return false;
        path.add(id);
        const ok=(n.dependsOn||[]).every(parent=>{
            if (!supported(parent,owner.index,path,budget)) return false;
            return notes.get(parent).note.mode!=='state' || currentAt(parent,null,owner.index,path,budget);
        });
        path.delete(id);
        return ok;
    }
    function visible(id,viewer,before=Infinity) {
        const note=notes.get(id)?.note;
        return !!viewer && !!note && note.audienceStatus!=='未明' &&
            supported(id,before) && knows(id,viewer) && promptAllows(id);
    }
    function knows(id,viewer,budget={left:64}) {
        if (--budget.left<0) return false;
        const entry=notes.get(id), n=entry?.note, audience=membersByGroup.get(entry?.group);
        if (!n || !speechAllows(n,viewer) || (!audience.has('*') && (qualified.has(viewer) || !audience.has(viewer)))) return false;
        // A derived inference cannot silently make a private premise public.
        // A later firsthand observation or witnessed disclosure has its own evidence.
        return (n.dependsOn||[]).every(parent=>knows(parent,viewer,budget));
    }
    function currentAt(id,viewer,before,path=new Set(),budget={left:64}) {
        const entry=notes.get(id);
        if (!entry || entry.note.mode!=='state') return false;
        const {note,owner}=entry;
        const after=rowById(owner).index;
        let checked=0;
        if (note.slot || note.matter) {
            const bounds={partial:false};
            const key=slotKey(note);
            const scopes=scopesFor(viewer,slotScopes.get(key),bounds);
            if(bounds.partial) return false;
            for (const scope of scopes) {
                const list=slots.get(versionBucket(key,scope));
                if (!list) continue;
                for (const other of list.latest(65,before)) {
                    if (orderOf(other)<after) break;
                    if (other===id) continue;
                    if (orderOf(other)===after && notes.get(other).note.value===note.value && notes.get(other).note.permission===note.permission) continue;
                    if (viewer!==null && !knows(other,viewer)) continue;
                    if (++checked>64 || supported(other,before,path,budget) || budget.left<=0) return false;
                }
            }
        }
        for (const newer of successors.get(id)||[]) {
            const next=notes.get(newer)?.note;
            if (['在场','地点','健康','姿态','衣着','意图','心事','判断'].includes(note.kind) &&
                (note.kind!==next?.kind || note.subject!==next.subject)) continue;
            if (++checked>96) return false;
            if ((viewer===null || knows(newer,viewer)) && (supported(newer,before,path,budget) || budget.left<=0)) return false;
        }
        return true;
    }
    // Insertion order may differ from story order after editing. Use bounded end
    // samples for common terms, and always probe the rarest matching term first.
    // Intersect on the smaller side: a rare item must still be searchable by
    // someone who has belonged to hundreds of distinct witness groups.
    function scopesFor(viewer,directory,bounds) {
        if (viewer===null) return [null];
        if (!directory) return [];
        const member=actorGroups.get(viewer), publicGroups=actorGroups.get('*');
        const count=(member?.size||0)+(publicGroups?.size||0);
        if (directory.size<count) {
            const out=[];let read=0;
            for (const scope of directory) {
                if (++read>96) {bounds.partial=true;break;}
                const members=membersByGroup.get(scope);
                if (members?.has(viewer)||members?.has('*')) out.push(scope);
            }
            return out;
        }
        if (count>96) bounds.partial=true;
        return [...new Set([...(member?.latest(96)||[]),...(publicGroups?.latest(96)||[])])].filter(id=>directory.has(id));
    }
    function select(viewer,query,before=Infinity,limit=12) {
        const scores=new Map(), words=terms(sceneQuery(query.slice(-1800)));
        const keys=words.length<=64?words:[...words.slice(0,32),...words.slice(-32)];
        // Seek to the requested story position before taking a bounded sample.
        const bounds={partial:words.length>64 || qualified.has(viewer)};
        const groups=key=>scopesFor(viewer,termScopes.get(key),bounds);
        const get=(who,key)=>byViewer.get(JSON.stringify([who,key]));
        const termGroups=keys.map(key=>groups(key).map(w=>get(w,key)).filter(Boolean))
            .filter(a=>a.length).sort((a,b)=>a.reduce((s,v)=>s+v.size,0)-b.reduce((s,v)=>s+v.size,0));
        const offer=(id,score)=>{
            if (scores.has(id) || scores.size<96) scores.set(id,(scores.get(id)||0)+score);
            else bounds.partial=true;
        };
        for (const group of termGroups.slice(0,12))
            for (const list of group) for (const id of list.latest(20,before)) offer(id,1+Math.log2(1+notes.size/list.size));
        for (const w of groups('@continuity')) for (const id of get(w,'@continuity')?.latest(16,before)||[]) offer(id,0);
        for (const w of groups('')) for (const id of get(w,'')?.latest(20,before)||[]) offer(id,0);
        const valid=[];
        for (const [id,score] of scores) {
            if (viewer===null ? !supported(id,before) || !promptAllows(id) : !visible(id,viewer,before)) continue;
            const {note,owner}=notes.get(id);
            const closed=note.mode==='end' || note.mode==='correction' || (note.mode==='state' && !currentAt(id,viewer,before));
            const relevant=viewer===null?null:journalRelevance(note,query);
            if (relevant===0) continue;
            if (!closed || (viewer!==null && ['end','correction'].includes(note.mode) && score>0)) {
                valid.push({note,score:relevant===null?score:score+Math.min(8,relevant)*2,
                    order:rowById(owner).index,priority:persistent(note)?3:0,dossier:relevant!==null});
            }
        }
        const ranked=valid.sort((a,b)=>(b.score+b.priority)-(a.score+a.priority) || b.order-a.order);
        const dossier=new Set(ranked.filter(x=>x.dossier).slice(0,4));
        const result=ranked.filter(x=>!x.dossier || dossier.has(x));
        // Always leave room for the immediate exchange and hold on to live duties
        // and promises when the current request uses different words.
        const reserved=result.filter(x=>x.priority && x.score===0).slice(0,Math.floor(limit/3));
        const selected=[...new Set([...result.slice(0,limit-reserved.length),...reserved,...result])].slice(0,limit);
        selected.partial=bounds.partial;return selected;
    }
    function interior(viewer,before=Infinity) {
        const result=[];
        for (const kind of ['情绪','心事']) {
            const list=privateByOwner.get(JSON.stringify([viewer,kind]));
            if (!list) continue;
            for (const id of list.latest(40,before)) {
                if (!visible(id,viewer,before)) continue;
                const n=notes.get(id).note;
                if (kind==='心事' && !currentAt(id,viewer,before)) continue;
                result.push(n);
            }
        }
        return result;
    }
    function decisions(actor,before=Infinity,topicalIds=[]) {
        const ids=new Set(topicalIds);
        for (const facet of decisionFacets) {
            const posting=byDecision.get(JSON.stringify([actor,facet]));
            if (posting) for (const id of posting.latest(8,before)) ids.add(id);
        }
        const result=[];
        for (const id of ids) {
            const note=notes.get(id)?.note;
            if (note?.subject!==actor || !decisionFacet(note) || !visible(id,actor,before)) continue;
            if (note.mode!=='state' || currentAt(id,actor,before)) result.push(note);
        }
        return result;
    }
    return {add,remove,select,interior,decisions,supported,knows,visible,currentAt,promptAllows,entry:id=>notes.get(id),people:()=>[...actorGroups.keys()].filter(name=>name!=='*')};
}

// Most words have a short posting. Only a long posting is split into small
// sorted leaves; an early edit moves at most one leaf of message references.
class OrderedPosting {
    blocks=[[]];
    size=0;
    constructor(orderOf) {this.orderOf=orderOf;}
    blockAt(order) {
        let lo=0,hi=this.blocks.length-1;
        while(lo<hi) {
            const mid=(lo+hi)>>>1;
            if(this.orderOf(this.blocks[mid].at(-1))<order) lo=mid+1;else hi=mid;
        }
        return lo;
    }
    lower(block,order) {
        let lo=0,hi=block.length;
        while(lo<hi) {
            const mid=(lo+hi)>>>1;
            if(this.orderOf(block[mid])<order) lo=mid+1;else hi=mid;
        }
        return lo;
    }
    add(id,order) {
        const last=this.blocks.at(-1);
        const i=!last.length || this.orderOf(last.at(-1))<=order?this.blocks.length-1:this.blockAt(order);
        const block=this.blocks[i];
        if(!block.length || this.orderOf(block.at(-1))<=order) block.push(id);
        else block.splice(this.lower(block,order),0,id);
        if(block.length>256) this.blocks.splice(i+1,0,block.splice(128));
        this.size++;
    }
    delete(id) {
        const order=this.orderOf(id);
        for(let i=this.blockAt(order);i<this.blocks.length;i++) {
            const block=this.blocks[i], start=this.lower(block,order);
            for(let j=start;j<block.length;j++) {
                if(this.orderOf(block[j])>order) return false;
                if(block[j]!==id) continue;
                block.splice(j,1);this.size--;
                if(!block.length && this.blocks.length>1) this.blocks.splice(i,1);
                return true;
            }
        }
        return false;
    }
    *latest(limit,before) {
        let i=before===Infinity?this.blocks.length-1:this.blockAt(before);
        let j=before===Infinity?this.blocks[i].length:this.lower(this.blocks[i],before);
        for(;i>=0 && limit>0;i--) {
            const block=this.blocks[i];
            while(j>0 && limit>0) {yield block[--j];limit--;}
            if(i>0) j=this.blocks[i-1].length;
        }
    }
}

class RecentPosting extends Set {
    links=new Map();
    head=null;
    add(id) {
        if (this.has(id)) return this;
        super.add(id);
        this.links.set(id,{prev:null,next:this.head});
        if (this.head!==null) this.links.get(this.head).prev=id;
        this.head=id;
        return this;
    }
    delete(id) {
        const link=this.links.get(id);
        if (!link) return false;
        if (link.prev===null) this.head=link.next; else this.links.get(link.prev).next=link.next;
        if (link.next!==null) this.links.get(link.next).prev=link.prev;
        this.links.delete(id);
        return super.delete(id);
    }
    *latest(max) {
        let id=this.head;
        for (let i=0;i<max && id!==null;i++) { yield id; id=this.links.get(id).next; }
    }
}

