import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {extract,validateNotes} from '../src/memory.js';
import {literalCast,normalizeCast} from '../src/cast.js';

function scene() {
    const c={name1:'Mira',name2:'Eli',chatMetadata:{},chat:[{name:'Eli',mes:'The shop opened.'}],getCurrentChatId:()=>'cast-fixture'};
    const store=storyStore(()=>c);store.begin();
    function add(text,rows,prior=[]) {
        c.chat.push({name:'Mira',is_user:true,mes:'I turn the page.'},{name:'Eli',mes:text});
        store.reconcile(c.chat.length-2);
        const r=store.snapshot().rows.at(-1),sources=store.sources(r);
        const notes=validateNotes({notes:rows.map(o=>({source:r.id,kind:'在场',mode:'event',subject:'Rowan',value:o.quote||text,
            quote:text,known:['Mira','Eli'],impact:'知情',knowledge:'直接见闻',dependsOn:[],...o}))},sources,prior);
        assert.ok(store.commit(store.token(r),{status:'done',notes}));return {r,notes};
    }
    return {c,store,add};
}

test('newly observed, reported and absent cast members have different, source-backed viewpoint profiles',()=>{
    const {c,store,add}=scene();
    add('Mira saw Rowan enter the workshop.',[{known:['Mira'],cast:[{name:'Rowan',role:'present'}]}]);
    let s=store.snapshot();
    assert.equal(s.person('Mira','Rowan').status,'在场');
    assert.equal(s.person('Eli','Rowan'),undefined);assert.equal(s.person('Mira','nobody'),undefined);
    add('Eli had only heard about Juno.',[{subject:'Juno',known:['Eli'],knowledge:'说者声称',cast:[{name:'Juno',role:'mentioned'}]}]);
    s=store.snapshot();assert.equal(s.person('Mira','Rowan').status,'上次见过');
    assert.equal(s.person('Eli','Juno').status,'听说过');assert.equal(s.person('Mira','Juno'),undefined);
    const receipts=s.castEvidence('Mira','Where did Rowan go?');
    assert.equal(receipts[0].floor,2);assert.equal(receipts[0].quote,c.chat[2].mes);
    assert.equal(s.castEvidence('Eli','Where did Rowan go?').length,0);
    add('Mira saw Rowan leave the workshop.',[{known:['Mira'],cast:[{name:'Rowan',role:'left'}]}]);
    s=store.snapshot();assert.equal(s.person('Mira','Rowan').status,'已离开');
    assert.equal(s.person('Mira','Rowan',6).status,'上次见过');
    assert.equal(store.journal('人物档案','Mira','Rowan','').groups[0].items[0].source,s.rows.at(-1).id);
    c.chat[6].mes='Mira closed the door.';store.reconcile(6);
    assert.equal(store.snapshot().person('Mira','Rowan').status,'上次见过');
    assert.ok(!JSON.stringify(store.journal('人物档案','Eli','Rowan','')).includes('workshop'));
});

test('recognition needs an explicit, witnessed identity; a report, shared title or withdrawal keeps records distinct',()=>{
    const {store,add}=scene();
    add('Tern can bind a ledger.',[{kind:'能力',mode:'state',subject:'Tern',known:['Mira','Eli'],cast:[{name:'Tern',role:'seen'}]}]);
    const proof=add('Rowan is also called Tern.',[{known:['Mira'],cast:[{name:'Rowan',role:'identity',alias:'Tern'}]}]);
    let s=store.snapshot();
    assert.equal(s.person('Mira','Tern').name,'Rowan');assert.equal(s.person('Eli','Tern').name,'Tern');
    assert.match(JSON.stringify(store.journal('人物档案','Mira','Rowan','')),/bind a ledger/);
    add('Someone claimed Aster was also called Tern.',[{subject:'Aster',known:['Mira'],knowledge:'说者声称',cast:[{name:'Aster',role:'identity',alias:'Tern'}]}]);
    assert.equal(store.snapshot().person('Mira','Tern').name,'Rowan');
    const other=add('Aster is also called Tern.',[{subject:'Aster',known:['Mira'],cast:[{name:'Aster',role:'identity',alias:'Tern'}]}]);
    assert.equal(store.snapshot().person('Mira','Tern').name,'Tern');
    store.toggleNote(other.r,other.notes[0].id);
    assert.equal(store.snapshot().person('Mira','Tern').name,'Rowan');
    store.toggleNote(proof.r,proof.notes[0].id);store.reset();
    assert.equal(store.snapshot().person('Mira','Tern').name,'Tern');
    assert.equal(store.snapshot().person('Mira','Rowan'),undefined);
});

test('literal sightings survive a sparse extraction without inventing witnesses, speech, plans or names in passing',async()=>{
    const rows=[{id:'p',index:1,user:true,name:'小禾',rev:'p1',text:'我在门口等候。'},
        {id:'r',index:2,user:false,name:'芦青',rev:'r1',text:'小禾亲眼看见阿织走进茶房。'}];
    const ask=async prompt=>prompt.includes('记事')?{notes:[]}:{keep:[]};
    const out=await extract(ask,[],rows,[],()=>{});
    const exact=out.notes.find(n=>n.subject==='阿织' && n.cast?.length);
    assert.deepEqual(exact.known,['小禾']);assert.equal(exact.quote,rows[1].text);
    for(const text of ['听说小禾看见阿织走进茶房。','“小禾看见阿织走进茶房。”','如果小禾看见阿织走进茶房。','若小禾看见阿织走进茶房。','小禾看见阿织离开了吗？','小禾看见阿织离开才怪。','谷舟的名字出现在纸页上。']) {
        assert.deepEqual(literalCast([rows[0],{...rows[1],text}]),[],text);
    }
    assert.equal(normalizeCast([{name:'阿织',role:'identity',alias:'青衣'}],{quote:'有人猜测阿织就是青衣。',knowledge:'直接见闻'})[0].role,'mentioned');
});


test('a quoted self-introduction opens a claimed-name entry without merging the speaker with that name',()=>{
    const {store,add}=scene();
    add('My name is Ash.',[{kind:'发言',mode:'event',subject:'Messenger',speaker:'Messenger',target:'Mira',
        known:['Mira','Messenger'],knowledge:'当面转告'}]);
    const s=store.snapshot();
    assert.equal(s.person('Mira','Ash').status,'听说过');
    assert.equal(s.person('Mira','Ash').source.speaker,'Messenger');
    assert.equal(s.person('Mira','Messenger').aliases.length,0);assert.equal(s.person('Eli','Ash'),undefined);
});

test('questions and counterfactual mentions cannot establish a newly witnessed arrival or departure',()=>{
    const viewer={id:'u',name:'Mira',text:'I am reading.',user:true};
    for (const quote of ['Mira saw Noor enter?', 'If Mira saw Noor enter.', 'Mira never saw Noor enter.']) {
        assert.deepEqual(literalCast([viewer,{id:'c',name:'Eli',text:quote}]),[]);
        assert.deepEqual(normalizeCast([{name:'Noor',role:'present'}],{quote,knowledge:'直接见闻'}),[]);
    }
});

for (const mode of ['state','event']) test('an explicit correction of a '+mode+' identification reaches only its witnesses and later floors',()=>{
    const {store,add}=scene();
    const named=add('Tern is also called Rowan.',[{mode,subject:'Tern',slot:'identity',
        cast:[{name:'Tern',role:'identity',alias:'Rowan'}]}]);
    const known=()=>store.snapshot();
    assert.equal(known().person('Mira','Rowan').name,'Tern');
    const correction=add('Tern is not Rowan. The certificate was incorrect.',[{subject:'Tern',slot:'identity',
        known:['Mira'],mode:'correction',revises:named.notes[0].id}],named.notes);
    assert.notEqual(known().person('Mira','Rowan')?.name,'Tern');
    assert.equal(known().person('Mira','Rowan',correction.r.index).name,'Tern');
    assert.equal(known().person('Eli','Rowan').name,'Tern');
    assert.ok(!known().castEvidence('Mira','Rowan').some(n=>n.aliases?.includes('Rowan')));
    store.toggleNote(correction.r,correction.notes[0].id);
    assert.equal(known().person('Mira','Rowan').name,'Tern');
});
