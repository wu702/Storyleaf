import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,story,raw,cast,msg} from './fixture.mjs';
import {validateNotes} from '../src/memory.js';

test('an inferred fact cannot spread a private premise to another person',()=>{
    const s=story(17),rs=s.store.rows();
    const a=validateNotes({notes:[raw(rs[2],{known:[cast.lead]})]},[rs[2]])[0];
    s.store.commit(s.store.token(rs[2]),{status:'done',notes:[a]});
    const b=validateNotes({notes:[raw(rs[4],{known:[cast.player,cast.lead],dependsOn:[a.id]})]},[rs[4]],[a])[0];
    s.store.commit(s.store.token(rs[4]),{status:'done',notes:[b]});
    assert.ok(!s.store.snapshot().select(cast.player,'铜钥匙').some(hit=>hit.note.id===b.id));
    assert.ok(s.store.snapshot().select(cast.lead,'铜钥匙').some(hit=>hit.note.id===b.id));
});
test('reading old facts while an unrelated append occurs preserves in-flight work',()=>{
    const {ctx,store}=story(13);
    const owner=store.next(), t=store.token(owner,'铜钥匙');
    ctx.chat.push(msg('小禾','广播改道。',true));store.reconcile(13);
    assert.ok(store.matches(t));
    ctx.chat[1].mes+='问清楚';store.reconcile(1);assert.ok(!store.matches(t));
});
test('intervening independent transfer invalidates an inherited state, survives earlier edits and retracts cleanly',()=>{
    const {ctx,store}=story(13),r=store.rows();
    const add=(i,n,prior=[])=>{
        const note=validateNotes({notes:[raw(r[i],n)]},[r[i]],prior)[0];
        assert.ok(store.commit(store.token(r[i]),{status:'done',notes:[note]}));return note;
    };
    const first=add(2,{slot:'铜钥匙/持有人',value:'归甲'});
    const later=add(6,{value:'由甲代收',dependsOn:[first.id]},[first]);
    assert.ok(store.snapshot().supported(later.id));
    const middle=add(4,{slot:'铜钥匙/持有人',value:'归乙'});
    assert.ok(!store.snapshot().supported(later.id));assert.ok(store.snapshot().supported(middle.id));
    assert.ok(store.toggleNote(r[4],middle.id));assert.ok(store.snapshot().supported(later.id));
    ctx.chat[2].mes='没给甲。';store.reconcile(2);assert.ok(!store.snapshot().supported(later.id));
});
test('rare item reaches a witness with hundreds of audience group memberships',()=>{
    const {store}=story(501),r=store.rows();
    for(const row of r.filter(x=>!x.user&&x.index)){
        const k=row.index===2?'碧玺':'红章';
        const n=validateNotes({notes:[raw(row,{subject:k,value:k,slot:k+'/持有人',known:['值班长','见证人'+row.index]})]},[row])[0];
        store.commit(store.token(row),{status:'done',notes:[n]});
    }
    assert.ok(store.snapshot().select('值班长','碧玺保管人').some(x=>x.note.value==='碧玺'));
});
test('an edit to the opening punctuation keeps 249 of 250 completed exchanges',()=>{
    const {ctx,store}=story();const ids=seed(store);
    ctx.chat[0].mes+='！';store.reconcile(0);
    assert.equal(Object.keys(store.current().records).length,249);
    assert.equal(store.next().index,2);
    assert.ok(store.snapshot().supported(ids[6].id));
});
test('qualified names do not share a private witness bucket',()=>{
    const {store}=story(7);
    for(const [i,who] of [[2,'林师傅'],[4,'林师傅〔站台〕'],[6,'林师傅〔票房〕']]){
        const r=store.rows()[i],n=validateNotes({notes:[raw(r,{known:[who]})]},[r])[0];
        store.commit(store.token(r),{status:'done',notes:[n]});
    }
    const s=store.snapshot();assert.equal(s.select('林师傅','钥匙').length,0);
    assert.deepEqual(s.select('林师傅〔票房〕','钥匙').map(x=>x.note.source),[s.rows[6].id]);
});
test('stream placeholder becomes a real tail without rebuilding unrelated rows; manual review schedules one owner',()=>{
    const {ctx,store}=story(13),ids=seed(store),head=store.rows()[0];
    ctx.chat.push(msg('芦青','...'));store.reconcile(13);
    ctx.chat[13].mes='巡查员到站。';store.reconcile(13);assert.equal(store.next().index,13);assert.equal(store.rows()[0],head);
    store.commit(store.token(store.next()),{status:'done',notes:[]});
    ctx.chat[2].mes='铜钥匙并未交出。';store.reconcile(2);
    store.commit(store.token(store.next()),{status:'done',notes:[]});
    assert.ok(!store.snapshot().supported(ids[4].id));
    assert.ok(store.recheck(store.rows()[4].id));assert.equal(store.next().index,4);
    store.commit(store.token(store.next()),{status:'done',notes:[]});assert.equal(store.next(),undefined);
});

test('a repeated verbatim phrase needs a unique span or an explicit matching offset',()=>{
    const r={id:'one',index:0,rev:'1',name:'叙述者',text:'甲说好。乙说好。'};
    const n=raw(r,{quote:'好。',known:['乙']});
    assert.throws(()=>validateNotes({notes:[n]},[r]));
    const [verified]=validateNotes({notes:[{...n,quoteStart:r.text.lastIndexOf('好。')}]},[r]);
    assert.equal(verified.quoteStart,6);
    assert.throws(()=>validateNotes({notes:[{...n,quoteStart:1}]},[r]));
});
