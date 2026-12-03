import assert from 'node:assert/strict';
import test from 'node:test';
import {story,raw} from './fixture.mjs';
import {validateNotes} from '../src/memory.js';
import {storyStore} from '../src/store.js';
import {memoryCheckpoints,memoryProof,memoryTaskQuery,savedMemoryHeader} from '../src/memory-checkpoint.js';
import {connect} from '../src/controller.js';

function storage() {
    const values=new Map();
    return {get length(){return values.size;},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,
        setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
}
const who=(user='fiction',chat='handoff')=>()=>({user,chat});
function saveOne(store,checkpoint) {
    const row=store.next(),sources=store.sources(row);
    const token=store.token(row,memoryTaskQuery(sources)),proof=memoryProof(token,store.snapshot());
    const result={status:'done',rejected:0,notes:validateNotes({notes:[raw(row,{slot:'钥匙/保管',knowledge:'直接见闻'})]},sources)};
    assert.equal(result.notes.length,1);
    assert.ok(store.commit(token,result));checkpoint.write(proof,result);
    return {row,proof,result};
}
const persisted=ctx=>structuredClone({chat:ctx.chat,chatMetadata:ctx.chatMetadata,name1:ctx.name1,name2:ctx.name2});
function open(snapshot,db,identity=who()) {
    const c={...structuredClone(snapshot),getCurrentChatId:()=>'handoff'}, store=storyStore(()=>c);
    store.reset();return {c,store,checkpoint:memoryCheckpoints(store,identity,()=>db)};
}

test('an unconfirmed completed floor reopens without model calls and is acknowledged only by matching saved metadata',()=>{
    const {ctx,store}=story(3), before=persisted(ctx), db=storage(), cp=memoryCheckpoints(store,who(),()=>db);
    const {row}=saveOne(store,cp);assert.equal(db.length,1);
    assert.equal(cp.restore(),false);assert.equal(db.length,1,'an in-memory record is not a saved receipt');
    const first=open(before,db);
    assert.equal(first.checkpoint.restore(),true);
    assert.equal(first.store.current().records[row.id].notes.length,1);assert.equal(first.store.next(),undefined);
    assert.equal(first.checkpoint.restore(),false);assert.equal(db.length,1);
    const receipts=first.checkpoint.pending();
    assert.equal(first.checkpoint.acknowledge(receipts,before.chatMetadata.storyleaf),0);assert.equal(db.length,1);
    assert.equal(first.checkpoint.acknowledge(receipts,{...first.store.current(),id:'another-session'}),0);
    const saved=persisted(first.c);
    assert.equal(first.checkpoint.acknowledge(receipts,saved.chatMetadata.storyleaf),1);assert.equal(db.length,0);
    assert.equal(open(saved,db).checkpoint.restore(),false);
});

test('separate account/chat/session cannot replay; edited source, revised dependencies and newer records win',()=>{
    const {ctx,store}=story(5),db=storage(),cp=memoryCheckpoints(store,who(),()=>db);
    const first=saveOne(store,cp);cp.acknowledge(cp.pending(),persisted(ctx).chatMetadata.storyleaf);
    const before=persisted(ctx), second=saveOne(store,cp);assert.ok(second.proof.read.some(x=>x[0]===first.result.notes[0].id));
    const key=db.key(0),value=db.getItem(key);assert.ok(key.includes('fiction/handoff/'));
    for(const identity of [who('another','handoff'),who('fiction','elsewhere')]) {
        const other=open(before,db,identity);assert.equal(other.checkpoint.restore(),false);assert.equal(db.getItem(key),value);
    }
    const switched=structuredClone(before);switched.chatMetadata.storyleaf.id='another-session';
    assert.equal(open(switched,db).checkpoint.restore(),false);assert.equal(db.getItem(key),value);
    const edited=structuredClone(before);edited.chat[3].mes='这个问题已被改掉。';
    assert.equal(open(edited,db).checkpoint.restore(),false);assert.equal(db.length,0);
    db.setItem(key,value);const changed=structuredClone(before);
    changed.chatMetadata.storyleaf.records[first.row.id].notes[0].known=['另一位'];
    const changedStore=open(changed,db);assert.equal(changedStore.checkpoint.restore(),false);
    assert.equal(changedStore.store.current().records[second.row.id],undefined);
    db.setItem(key,value);const newer=persisted(ctx);
    newer.chatMetadata.storyleaf.records[second.row.id].notes=[];
    const winner=open(newer,db);assert.equal(winner.checkpoint.restore(),false);
    assert.deepEqual(winner.store.current().records[second.row.id].notes,[]);
});

test('a fresh identical record needs its saved header to clear; quota denial cannot jeopardize the ordinary save',()=>{
    const {ctx,store}=story(3),db=storage(),cp=memoryCheckpoints(store,who(),()=>db);
    saveOne(store,cp);
    const saved=persisted(ctx),fresh=open(saved,db).checkpoint;assert.equal(fresh.restore(),false);assert.equal(db.length,1);
    assert.equal(fresh.acknowledge(fresh.included(),saved.chatMetadata.storyleaf),1);assert.equal(db.length,0);
    const blocked=memoryCheckpoints(store,who(),()=>{throw Error('Storage disabled');});
    assert.deepEqual(blocked.pending(),[]);assert.equal(blocked.restore(),false);
    assert.doesNotThrow(()=>blocked.write({session:store.current().id},{status:'done',notes:[]}));
});

test('readback stops at the first stored header even across UTF-8 and string escape boundaries',async()=>{
    const metadata={id:'fiction',records:{a:{quote:'she said "a } ] {", 中文'}}};
    const header=JSON.stringify({chat_metadata:{storyleaf:metadata}});
    const bytes=new TextEncoder().encode('[ '+header+',');
    let offset=0,stopped=false;
    const body=new ReadableStream({pull(c){ if(offset<bytes.length) {c.enqueue(bytes.slice(offset,offset+3));offset+=3;} },
        cancel(){stopped=true;}},{highWaterMark:0});
    assert.deepEqual(await savedMemoryHeader(new Response(body)),metadata);assert.ok(stopped);
    assert.equal(await savedMemoryHeader(new Response('[]')),null);
});

test('controller recovers a completed background job after a failed save using zero further model calls',{timeout:6000},async()=>{
    const db=storage(), priorDoc=globalThis.document, priorDb=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
    globalThis.document=new EventTarget();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:db});
    const seed=story(3),disk=persisted(seed.ctx);
    let stopped, writes=0,calls=0,confirmed=false;
    const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    async function until(pred) {for(let n=0;n<180 && !pred();n++)await pause(15);assert.ok(pred());}
    function mount() {
        let state={...structuredClone(disk),getCurrentChatId:()=>'handoff',extensionSettings:{}};
        const nodes=new Map();
        const el=name=>{if(!nodes.has(name)) nodes.set(name,{open:false,value:'',hidden:false});return nodes.get(name);};
        return connect({context:()=>state,on(){},inject(){},dispose(){},checkpointUser:()=>'fiction',
            async save(){writes++;if(writes===1)throw Error('simulated unavailable storage');
                Object.assign(disk,persisted(state));},
            async savedMemory(){confirmed=true;return structuredClone(disk.chatMetadata.storyleaf);},
            async ask(_prompt,data){calls++;return data.notes?{keep:[]}:{notes:[]};}},
        {root:{remove(){}},el,cards(){}},Object.assign(new EventTarget(),{value:'',focus(){}}));
    }
    try {
        stopped=mount();await until(()=>writes===1 && db.length===1);stopped();
        const before=calls;assert.ok(before>0);
        stopped=mount();await until(()=>confirmed && writes===2 && db.length===0);
        await pause(750);assert.equal(calls,before);
        assert.equal(Object.keys(disk.chatMetadata.storyleaf.records).length,1);
    } finally {
        stopped?.();globalThis.document=priorDoc;
        if(priorDb) Object.defineProperty(globalThis,'localStorage',priorDb);else delete globalThis.localStorage;
    }
});
