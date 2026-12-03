import {hash} from './state.js';

const prefix='storyleaf.pending-memory.v1/';
const maxAge=7*86400000, maxEntry=96*1024, maxTotal=900*1024, maxEntries=40;
export const memoryTaskQuery=sources=>sources.slice(-3).map(r=>r.text.slice(-500)).join(' ');
const resultKey=r=>hash(JSON.stringify([r.status,r.notes,r.rejected||0]));
const part=s=>encodeURIComponent(s);
const keyFor=(user,chat,session)=>prefix+[user,chat,session].map(part).join('/')+'/';

// Only already-validated output is kept. A dependency's source revision alone
// does not detect an author withdrawing a claim or a changed audience.
export function memoryProof(token,snap) {
    const read=token.read.map(id=>{
        const entry=snap.entry(id);
        return entry?[id,entry.owner,entry.note.sourceRevision,hash(JSON.stringify(entry.note))]:null;
    });
    if(read.includes(null)) return null;
    return {session:token.session,id:token.id,rev:token.rev,exchange:token.exchange,read};
}

export function memoryCheckpoints(store,identity,storage=()=>globalThis.localStorage,now=Date.now) {
    function scope() {
        const {user,chat}=identity()||{};
        const session=store.current()?.id;
        if(!user || !chat || !session || !store.active()) return;
        return {user,chat,session,prefix:keyFor(user,chat,session)};
    }
    function entries(db,where) {
        const keys=[];
        for(let i=0;i<db.length;i++) {
            const key=db.key(i);
            if(key?.startsWith(where)) keys.push(key);
        }
        return keys;
    }
    function read(db,key) {
        const text=db.getItem(key);
        if(!text || text.length>maxEntry) return null;
        try {
            const e=JSON.parse(text);
            if(e.version!==1 || !Number.isFinite(e.time) || now()-e.time>maxAge ||
                !e.proof || !Array.isArray(e.proof.read) || e.result?.status!=='done' || !Array.isArray(e.result.notes) ||
                e.stamp!==resultKey(e.result)) return null;
            return e;
        } catch {return null;}
    }
    function pendingProofs() {
        try {
            const s=scope(),db=storage();
            if(!s || !db) return [];
            return entries(db,s.prefix).flatMap(key=>{
                const p=read(db,key);
                if(!p || p.proof.session!==s.session) {db.removeItem(key);return [];}
                return [{key,...p}];
            });
        } catch {return [];}
    }
    function forget(key) {try{storage()?.removeItem(key);}catch{/* WebView storage is optional. */}}
    function write(proof,result) {
        if(!proof || result?.status!=='done') return;
        try {
            const s=scope(),db=storage();
            if(!s || !db || s.session!==proof.session) return;
            // Explicit fields exclude connection settings, requests and raw responses.
            const output={status:'done',notes:result.notes,rejected:result.rejected||0};
            const stamp=resultKey(output),time=now();
            const text=JSON.stringify({version:1,time,proof,result:output,stamp});
            if(text.length>maxEntry) return;
            const key=s.prefix+part(proof.id)+'/'+time.toString(36)+'-'+text.length.toString(36)+'-'+hash(JSON.stringify([proof,stamp]));
            const keys=entries(db,prefix+part(s.user)+'/');
            let bytes=0,count=0;
            for(const k of keys) {
                // Age and size live in the key; no other chat's note text is read.
                const [created,size]=k.slice(k.lastIndexOf('/')+1).split('-');
                if(time-parseInt(created,36)>maxAge) {db.removeItem(k);continue;}
                if(k!==key) {bytes+=parseInt(size,36)||0;count++;}
            }
            if(bytes+text.length<=maxTotal && count<maxEntries) {db.setItem(key,text);return key;}
        } catch {/* Keep the normal in-memory save and retry when local storage is unavailable. */}
    }
    // Never treat a second CHAT_CHANGED notification, or a cloned in-memory
    // chat object, as proof that the host wrote the record to its own storage.
    function restore() {
        if(!store.active()) return false;
        const snap=store.snapshot();
        const pending=pendingProofs().sort((a,b)=>(snap.lookup(a.proof.id)?.index??Infinity)-(snap.lookup(b.proof.id)?.index??Infinity));
        let restored=false;
        for(const item of pending) {
            const {key,proof,result,stamp}=item;
            const existing=store.current().records[proof.id],row=snap.lookup(proof.id);
            if(!row || row.rev!==proof.rev) {forget(key);continue;}
            if(existing) {
                if(existing.rev!==proof.rev || existing.exchange!==proof.exchange || resultKey(existing)!==stamp) forget(key);
                continue; // The current record wins, including author changes or a failed recheck.
            }
            const token=store.token(row,memoryTaskQuery(store.sources(row)));
            if(JSON.stringify(memoryProof(token,store.snapshot()))!==JSON.stringify(proof)) {forget(key);continue;}
            const exchange=new Set(store.sources(row).map(r=>r.id));
            if(!result.notes.every(n=>{
                if(!n || typeof n.id!=='string' || typeof n.kind!=='string' || typeof n.subject!=='string' ||
                    !Array.isArray(n.known) || !Array.isArray(n.dependsOn) || !exchange.has(n.source)) return false;
                const source=snap.lookup(n.source);
                return source && source.rev===n.sourceRevision && Number.isInteger(n.quoteStart) &&
                    n.quoteStart>=0 && typeof n.quote==='string' && n.quote && source.text.startsWith(n.quote,n.quoteStart);
            })) {forget(key);continue;}
            if(store.commit(token,result)) restored=true;
        }
        return restored;
    }
    // A positive saved-header check clears only the immutable receipt actually
    // included in that write. A concurrent later job has its own key.
    function acknowledge(pending,metadata) {
        const s=scope();
        if(!s || metadata?.id!==s.session || !metadata.records) return 0;
        let count=0;
        for(const {key,proof,stamp} of pending) {
            if(!key.startsWith(s.prefix)) continue;
            const record=metadata.records[proof.id];
            if(record?.rev===proof.rev && record.exchange===proof.exchange && resultKey(record)===stamp) {
                forget(key);count++;
            }
        }
        return count;
    }
    function included() {
        return pendingProofs().filter(({proof,stamp})=>{
            const record=store.current()?.records?.[proof.id];
            return record?.rev===proof.rev && record.exchange===proof.exchange && resultKey(record)===stamp;
        });
    }
    return {write,restore,pending:pendingProofs,included,acknowledge};
}

// Both supported hosts expose the saved single-chat transcript as a JSON
// array. Only its first element contains metadata. Stop reading at that header,
// independently of the number of messages that follow it.
export async function savedMemoryHeader(response) {
    if(!response?.ok || !response.body?.getReader) return null;
    const reader=response.body.getReader(),decoder=new TextDecoder(),chunks=[];
    let inside=false,quoted=false,escaped=false,depth=0,size=0;
    try {
        while(true) {
            const {done,value}=await reader.read();
            if(done) return null;
            const text=decoder.decode(value,{stream:true});let start=0;
            for(let i=0;i<text.length;i++) {
                const ch=text[i];
                if(!inside) {
                    if(ch!=='{') {if(ch!=='[' && !/\s/u.test(ch)) return null;continue;}
                    start=i;inside=true;
                }
                if(quoted) {
                    if(escaped) escaped=false;else if(ch==='\\') escaped=true;else if(ch==='"') quoted=false;
                } else if(ch==='"') quoted=true;
                else if(ch==='{' || ch==='[') depth++;
                else if(ch==='}' || ch===']') {
                    if(--depth===0) {
                        chunks.push(text.slice(start,i+1));
                        if(size+i+1-start>12*1024*1024) return null;
                        return JSON.parse(chunks.join(''))?.chat_metadata?.storyleaf||null;
                    }
                }
            }
            if(inside) {const segment=text.slice(start);chunks.push(segment);size+=segment.length;}
            if(size>12*1024*1024) return null;
        }
    } finally {void reader.cancel().catch(()=>{});reader.releaseLock();}
}
