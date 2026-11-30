import test from 'node:test';
import assert from 'node:assert/strict';
import {cast,msg,story,raw,seed} from './fixture.mjs';
import {extract,validateNotes} from '../src/memory.js';
import {candidateContext,storyPrompt} from '../src/context.js';
import {storyStore} from '../src/store.js';
import {frames} from '../src/state.js';

test('501 floors: re-extract only the changed exchange; unrelated and independent evidence survives',async()=>{
    const {ctx,store}=story(), ids=seed(store);
    const records=store.current().records, preserved=records[store.rows()[6].id];
    assert.equal(Object.keys(records).length,250);
    const change=(i,text)=>{ctx.chat[i].mes=text;store.reconcile(i);};
    change(1,'铜钥匙交给谁了？！');
    assert.equal(Object.keys(records).length,249);assert.equal(store.next().index,2);
    assert.equal(store.snapshot().supported(ids[4].id),false);
    let calls=0;
    const remember=async()=>{
        const r=store.next(),t=store.token(r);
        const result=await extract(async(_,data)=>{
            calls++;
            if (data.notes) return {keep:['N1']};
            return {notes:[raw(r,{slot:'铜钥匙/持有人',value:r.text.includes('阿苇')?'阿苇接过铜钥匙':'芦青接过铜钥匙'})]};
        },[],store.sources(r),[],()=>assert.ok(store.matches(t)));
        assert.ok(store.commit(t,{status:'done',...result}));assert.equal(store.next(),undefined);
    };
    await remember();assert.equal(store.snapshot().supported(ids[4].id),true);
    const old=store.token(store.rows()[2]);
    change(2,'小禾看见阿苇接过铜钥匙。');
    assert.ok(!store.matches(old));await remember();assert.equal(calls,4);
    assert.ok(!store.snapshot().supported(ids[4].id));
    assert.equal(records[store.rows()[6].id],preserved);assert.ok(store.snapshot().supported(ids[12].id));
    const reloaded=storyStore(()=>ctx);reloaded.reset();
    assert.ok(!reloaded.snapshot().supported(ids[4].id));assert.equal(reloaded.next(),undefined);
    const p=storyPrompt(reloaded.snapshot(),{focus:cast.player},cast.lead);
    assert.match(p,/第3楼.*原文「小禾看见阿苇接过铜钥匙。/);
    assert.doesNotMatch(p,/左袋|蓝蜡/);
});

test('PT, narrator and late audience: no raw private aside, attributed rumor, withdraw and restore',async()=>{
    const {ctx,store}=story(13),ids=seed(store),s=store.snapshot();
    const player=await candidateContext(ctx,s,false,'暗格口令和银钥匙');
    assert.doesNotMatch(JSON.stringify(player),/蓝蜡|阿苇持有银钥匙/);
    assert.match(storyPrompt(s,{focus:cast.lead},'叙述者'),/蓝蜡/);
    assert.doesNotMatch(storyPrompt(s,{focus:cast.guard},'叙述者'),/蓝蜡/);
    assert.match(storyPrompt(s,{focus:cast.guard},'叙述者'),/听见有人猜测/);
    assert.equal(s.select('晚到者','铜钥匙').length,0);
    const owner=s.rows[8];assert.ok(store.toggleNote(owner,ids[8].id));
    assert.doesNotMatch(storyPrompt(store.snapshot(),{},cast.lead),/蓝蜡/);
    ctx.chat[7].mes+='。';store.reconcile(7);
    store.commit(store.token(owner),{status:'done',notes:validateNotes({notes:[raw(owner,{kind:'发言',mode:'event',
        subject:'暗格',speaker:cast.other,known:[cast.other,cast.lead]})]},[owner])});
    assert.ok(!store.snapshot().supported(ids[8].id));assert.ok(store.toggleNote(owner,ids[8].id));
    assert.match(storyPrompt(store.snapshot(),{},cast.lead),/蓝蜡/);
});

test('private flood and more than 65 changes of holder cannot hide visible evidence or revive a previous holder',()=>{
    const {store}=story(501);const rows=store.rows();const witnesses=Array.from({length:1000},(_,i)=>'站员'+i);
    for(const r of rows){
        if(r.user||r.index===0)continue;
        const seen=r.index===2?witnesses:['密室员'];
        const n=validateNotes({notes:[raw(r,{slot:'铜钥匙/持有人',value:'保管者'+r.index,known:seen})]},[r])[0];
        store.commit(store.token(r),{status:'done',notes:[n]});
    }
    const s=store.snapshot();
    for(const who of witnesses)assert.equal(s.select(who,'铜钥匙')[0].note.value,'保管者2');
    assert.deepEqual(s.select('密室员','铜钥匙').map(x=>x.note.value),['保管者500']);
    assert.equal(s.select('密室员','铜钥匙',201)[0]?.note.value,'保管者200');
});

test('delete, split an exchange, repeated edit, session guard and old v2 migration',()=>{
    const {ctx,store}=story(13);seed(store);
    const other=store.current().records[store.rows()[12].id];
    ctx.chat.splice(4,1);store.reconcile(undefined,true);
    assert.equal(store.next().index,5);assert.equal(store.current().records[store.rows().at(-1).id],other);
    const token=store.token(store.next());ctx.chat[3].mes='新问。';store.reconcile(3);assert.ok(!store.matches(token));
    const v=story(7);const legacy=frames(v.ctx.chat,true), owner=legacy[2];
    v.ctx.chatMetadata.storyleaf={id:'legacy',version:2,records:{[owner.id]:{status:'done',rev:owner.rev,
        notes:[{...raw(owner,{id:'old',value:'旧记事',known:['芦青'],withdrawn:true}),sourceRevision:owner.rev}]}},foreshadow:null};
    const fresh=storyStore(()=>v.ctx);fresh.reset();assert.equal(fresh.current().version,3);
    assert.equal(fresh.current().records[owner.id].notes[0].withdrawn,true);
    assert.ok(!fresh.snapshot().supported('old'));
});
