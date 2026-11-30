import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {validateNotes} from '../src/memory.js';
import {innerLife} from '../src/interior.js';
import {storyPrompt,candidateContext,references} from '../src/context.js';

const lead='芦青',player='小禾';
function setup() {
    const c={name1:player,name2:lead,maxContext:8192,getCurrentChatId:()=>'旧渡口',chatMetadata:{},
        chat:[{name:lead,mes:'渡口开门。'}]};
    const store=storyStore(()=>c);store.begin();
    const entry=(subject,quote,slot='纸船',kind='情绪')=>({kind,mode:kind==='情绪'?'event':'state',subject,quote,
        slot,value:quote,knowledge:'直接见闻',known:[subject],dependsOn:[]});
    function append(text,drafts=[],prior=[],question='我点头。') {
        c.chat.push({name:player,is_user:true,mes:question},{name:lead,mes:text});
        store.reconcile();const r=store.rows().at(-1);
        const notes=validateNotes({notes:drafts.map(n=>({...n,source:r.id}))},[r],prior);
        assert.ok(store.commit(store.token(r),{status:'done',notes}));
        return {r,notes};
    }
    const select=(query='',who=lead,before=Infinity)=>{
        const s=store.snapshot(),{refs}=references(s,who,query,before);
        return innerLife(s,who,query,refs,{before});
    };
    return {c,store,entry,append,select};
}
test('overlapping feelings coexist; later reaction to the same cause replaces its earlier expression',()=>{
    const {append,entry,select,store}=setup();
    const angry='芦青为纸船生气。', delighted='芦青为重逢而欢喜。', relieved='怒气退了，芦青终于松口气。';
    append(angry+delighted,[entry(lead,angry),entry(lead,delighted,'重逢')]);
    assert.deepEqual(new Set(select().map(x=>x.n.value)),new Set([angry,delighted]));
    const last=append(relieved,[entry(lead,relieved)]);
    assert.deepEqual(new Set(select().map(x=>x.n.value)),new Set([relieved,delighted]));
    assert.equal(select('',player).length,0);
    assert.match(JSON.stringify(select('',lead,last.r.index)),/生气/);
    assert.doesNotMatch(JSON.stringify(select('',lead,last.r.index)),/松口气/);
    assert.ok(store.toggleNote(last.r,last.notes[0].id));
    assert.match(JSON.stringify(select()),/生气/);
});
test('scene break and elapsed turns cool a reaction; a topical reminder recalls it as a past experience',()=>{
    const {append,entry,select}=setup();
    append('听见纸船二字，她心里酸涩。',[entry(lead,'听见纸船二字，她心里酸涩。')]);
    assert.equal(select('次日，纸船怎么办？')[0].label,'被提起的往事');
    for(let i=0;i<4;i++) append('换班的人陆续离开。');
    assert.equal(select('核对班次。').length,0);
    assert.equal(select('还记得纸船吗？')[0].label,'被提起的往事');
});
test('a concern can stay unresolved and later end; direct sourcing and withdrawal hold across reload',async()=>{
    const {c,store,append,entry,select}=setup(),value='她仍惦记着纸船的主人。';
    const a=append(value,[entry(lead,value,'找人','心事')]);
    assert.equal(select('纸船')[0].label,'仍在意的事');
    const b=append('她找到了纸船的主人，终于放下此事。',[{...entry(lead,'她找到了纸船的主人，终于放下此事。','找人','心事'),mode:'end',revises:a.notes[0].id}],a.notes);
    assert.doesNotMatch(JSON.stringify(select('纸船')),/仍在意的事/);
    assert.ok(store.toggleNote(b.r,b.notes[0].id));store.reset();
    assert.equal(select('纸船')[0].n.value,value);
    assert.doesNotMatch(JSON.stringify(await candidateContext(c,store.snapshot(),false,'纸船')),/仍惦记/);
    assert.ok(store.toggleNote(a.r,a.notes[0].id));
    assert.doesNotMatch(storyPrompt(store.snapshot(),store.current(),lead),/仍惦记/);
});
test('private mental evidence and an overlapping purported public observation never cross the viewpoint',()=>{
    const {store,append,entry,select}=setup(),q='她偷偷庆幸信还没寄出去。';
    const r=append(q,[{...entry(lead,q),known:[lead,player],expression:'没有写过这句话'},
        {...entry(lead,q),kind:'行动',known:[lead,player]}]);
    assert.equal(r.notes[0].expression,undefined);
    assert.deepEqual(r.notes[0].known,[lead]);assert.equal(select('',player).length,0);
    assert.doesNotMatch(storyPrompt(store.snapshot(),store.current(),player),/偷偷庆幸/);
    assert.throws(()=>validateNotes({notes:[{...entry(lead,q),source:r.r.id,knowledge:'猜测'}]},[r.r]));
});

test('a factual question suppresses emotion even in the player writing samples',async()=>{
    const {c,store,entry}=setup();
    const own='我为重逢而雀跃，声音轻快起来。';
    c.chat.push({name:player,is_user:true,mes:own},{name:lead,mes:'她也在门口等。'});
    store.reconcile();
    const [u,r]=store.rows().slice(-2);
    const notes=validateNotes({notes:[{...entry(player,own,'重逢'),source:u.id,expression:'轻快起来'}]},[u,r]);
    store.commit(store.token(r),{status:'done',notes});
    const scene=await candidateContext(c,store.snapshot(),false,'继续写等候');
    assert.match(scene.expression,/轻快起来/);
    const clock=await candidateContext(c,store.snapshot(),false,'只核对时刻表');
    assert.doesNotMatch(JSON.stringify(clock),/雀跃|轻快起来/);
});
