import test from 'node:test';
import assert from 'node:assert/strict';
import {extract,validateNotes} from '../src/memory.js';
import {story,seed,raw} from './fixture.mjs';
import {perspective,allowedLore} from '../src/perspective.js';
import {candidateContext} from '../src/context.js';

function setup(viewer='小禾') {
    const {ctx,store}=story(15);seed(store);store.current().focus=viewer;
    const host={context:()=>ctx,inject:value=>{host.prompt=value;}};
    return {ctx,store,host,view:perspective(store,host)};
}
test('world annotations, empty turn, audience switch and stale transaction',()=>{
    const {ctx,store,view}=setup('芦青');
    const active=view.begin(), secret={comment:'[叙笺知情：芦青|阿苇]',position:1};
    assert.ok(active.accept(secret,'私钥'));assert.ok(active.accept({position:0},'站钟'));
    active.commit();assert.deepEqual(view.lore().map(x=>x.text),['站钟']);
    view.begin(true).commit();assert.equal(view.lore().length,1);
    view.updated(ctx.chat.length);assert.equal(view.lore().length,1);
    view.updated(2);assert.deepEqual(view.lore(),[]);
    const edited=view.begin();view.invalidate();assert.throws(()=>edited.commit());
    const changed=view.begin();store.current().focus='小禾';assert.throws(()=>changed.project([],null));
    const empty=view.begin();empty.commit();assert.deepEqual(view.lore(),[]);
    assert.equal(allowedLore({comment:'[叙笺知情:芦青'},'芦青'),false);
    assert.equal(allowedLore({comment:'[叙笺知情:芦青〔站长〕]'},'芦青'),false);
});
test('verified past turns strip reasoning and stale quotes; only explicitly submitted player row is raw',()=>{
    const {ctx,view,store,host}=setup();
    const rows=ctx.chat;
    rows[8].extra.reasoning='黑曜';rows[9].mes='玩家写下无人听见的密信';store.reconcile(9);
    const active=view.begin();let out=active.project(rows,null);
    assert.doesNotMatch(JSON.stringify(out)+host.prompt,/蓝蜡|黑曜|密信/);
    assert.match(JSON.stringify(out),/芦青接过铜钥匙/);
    assert.equal(out.find(m=>m.mes.includes("芦青接过铜钥匙")).name,"芦青");
    const row=store.rows()[2],note=store.current().records[row.id].notes[0];
    store.toggleNote(row,note.id);out=active.project(rows,null);
    assert.doesNotMatch(JSON.stringify(out)+host.prompt,/小禾看见芦青接过铜钥匙。/);
    ctx.chat.push({is_user:true,name:'小禾',mes:'刚刚明确提出的问题',extra:{}});store.reconcile(ctx.chat.length-1);
    assert.match(JSON.stringify(active.project(ctx.chat,ctx.chat.at(-1))),/刚刚明确提出的问题/);
});
test('candidate never rescans a world book and fits even when the host tokenizer is unavailable',async()=>{
    const {ctx,store}=setup();
    ctx.getWorldInfoPrompt=()=>{throw Error('rescan');};
    ctx.getCharacterCardFields=()=>({personality:'先报时，再答事。',description:'长篇资料。'.repeat(400)});
    const worlds=Array.from({length:24},(_,i)=>({position:0,text:'站钟。'.repeat(65)+i}));
    const packet=await candidateContext(ctx,store.snapshot(),false,'铜钥匙',worlds);
    assert.ok(new TextEncoder().encode(JSON.stringify(packet)).length<=1800);
    assert.equal(packet.authorReference.voice,'先报时，再答事。');
    assert.ok(packet.current.some(n=>n.quote.includes('铜钥匙')));
});

test('replacement uses the same explicit input, discards the reply to replace and keeps the cue on that reply',()=>{
    const {ctx,store,host,view}=setup();
    assert.ok(store.arm('只在这一条提及灯芯。',1));
    const msg={is_user:true,name:'小禾',mes:'我明确提出这次的问题。',extra:{}};
    ctx.chat.push(msg);store.reconcile(ctx.chat.length-1);
    assert.ok(view.begin().project(ctx.chat,msg).some(m=>m.mes===msg.mes));
    const discarded='待替换的正文中，芦青把铜钥匙收到匣子里。';
    ctx.chat.push({name:'芦青',mes:discarded,extra:{}});store.reconcile(ctx.chat.length-1);
    const reply=store.rows().at(-1);
    const notes=validateNotes({notes:[raw(reply,{slot:'铜钥匙/持有人'})]},store.sources(reply));
    assert.ok(store.commit(store.token(reply),{status:'done',notes}));
    assert.equal(store.snapshot().cue,'done');
    const replacement=view.begin();
    const regenerated=replacement.project(ctx.chat,null,true);
    assert.equal(regenerated.filter(m=>m.mes===msg.mes).length,1);
    assert.doesNotMatch(JSON.stringify(regenerated)+host.prompt,/待替换的正文/u);
    assert.doesNotMatch(host.prompt,/只在这一条提及灯芯/u);
    assert.match(replacement.setup.turnWriting,/只在这一条提及灯芯/u);
    store.current().focus='芦青';
    assert.doesNotMatch(JSON.stringify(view.begin().project(ctx.chat,null,true)),/这次的问题/u);
    store.current().focus='小禾';
    msg.mes='改过的旁白留在聊天里。';store.reconcile(ctx.chat.length-2);
    assert.doesNotMatch(JSON.stringify(view.begin().project(ctx.chat,null,true)),/改过的旁白/u);
});


test('short request IDs resolve to original dependencies and withdrawal removes the derived quote',async()=>{
    const {ctx,store}=story(5);const snap=store.snapshot(),first=snap.rows[2],later=snap.rows[4];
    const [parent]=validateNotes({notes:[raw(first,{slot:'铜钥匙/持有人'})]},store.sources(first));
    store.commit(store.token(first),{status:'done',notes:[parent]});
    const extractReply=async(_,data)=>{
        if (data.notes) {
            assert.deepEqual(data.notes[0].dependsOn,['P1']);
            assert.equal(data.notes[0].source,'S2');
            return {keep:['N1']};
        }
        assert.equal(data.prior[0].id,'P1');assert.equal(data.sources.at(-1).id,'S2');
        return {notes:[raw(later,{source:'S2',subject:'左袋',dependsOn:['P1']})]};
    };
    const {notes}=await extract(extractReply,[],store.sources(later),[parent],()=>{});
    assert.equal(notes[0].source,later.id);assert.deepEqual(notes[0].dependsOn,[parent.id]);
    store.commit(store.token(later),{status:'done',notes});
    assert.equal(store.snapshot().supported(notes[0].id),true);
    store.toggleNote(first,parent.id);
    assert.equal(store.snapshot().supported(notes[0].id),false);
});

