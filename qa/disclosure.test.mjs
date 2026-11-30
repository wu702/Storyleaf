import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {extract,validateNotes} from '../src/memory.js';
import {candidateContext} from '../src/context.js';
import {perspective} from '../src/perspective.js';

test('hearing a disclosure has its own source and withdrawal removes just that route from body and cards',async()=>{
    const msg=(name,mes,is_user=false)=>({name,mes,is_user,extra:{}});
    const c={name1:'小禾',name2:'芦青',chatMetadata:{},getCurrentChatId:()=>'西站交接',
        chat:[msg('芦青','夜雾。'),msg('小禾','我走出候车室。',true),msg('芦青','阿苇当众说：“西门开了。”阿苇对芦青耳语：“南窗留灯。”')]};
    const store=storyStore(()=>c);store.begin();
    function say(row,speaker,target,quote,value,known){
        return {kind:'发言',mode:'event',subject:speaker,speaker,speakerNamed:true,target,quote,value,source:row.id,known,dependsOn:[]};
    }
    const original=store.rows().at(-1);
    const [secret,publicNote]=validateNotes({notes:[
        {...say(original,'阿苇','芦青','南窗留灯。','阿苇嘱咐芦青把灯留在南窗。',['阿苇','芦青']),condition:'低声耳语'},
        {...say(original,'阿苇','众人','西门开了。','阿苇说西门已经开了。',['小禾','芦青','阿苇']),condition:'当众'},
    ]},[original]);
    store.commit(store.token(original),{status:'done',notes:[secret,publicNote]});
    c.chat.push(msg('小禾','我问她要留意什么。',true),msg('芦青','芦青说：“阿苇提醒我，南窗留灯。”'));
    store.reconcile(3);
    const row=store.rows().at(-1);
    async function ask(_,data){
        if (!data.notes) return {notes:[{...say(row,'芦青','小禾','阿苇提醒我，南窗留灯。','芦青告诉小禾，阿苇提醒她在南窗留灯。',['小禾','芦青']),source:'S2'}]};
        assert.deepEqual(data.prior,[]);
        return {keep:[data.notes[0].checkId]};
    }
    const result=await extract(ask,[],store.sources(row),[secret],()=>{});store.commit(store.token(row),{status:'done',...result});
    const [disclosure]=result.notes;
    const view=async viewer=>{
        store.current().focus=viewer;let system;
        const projected=perspective(store,{context:()=>c,inject:s=>{system=s;}}).begin().project(c.chat,null);
        return JSON.stringify(projected)+system;
    };
    const cards=async()=>JSON.stringify(await candidateContext(c,store.snapshot(),false));
    assert.match(await view('小禾'),/发言人 芦青[^\n]*南窗留灯/);
    assert.doesNotMatch(await view('小禾'),/发言人 阿苇[^\n]*南窗留灯/);
    assert.match(await cards(),/阿苇提醒我，南窗留灯/);
    c.chat.push(msg('小禾','阿苇问小禾：南窗的安排是什么，消息来源是谁？',true));
    store.reconcile(c.chat.length-1);
    assert.match(await view('小禾'),/获知经过：小禾听芦青当面说过下列话/);
    store.toggleNote(row,disclosure.id);
    assert.doesNotMatch(await view('小禾'),/南窗留灯/);
    assert.doesNotMatch(await cards(),/南窗留灯/);
    c.chat.push(msg('小禾','阿苇在你耳边说了什么？',true));store.reconcile(c.chat.length-1);
    const recalled=await view('芦青');
    assert.match(recalled,/发言人 阿苇[^\n]*南窗留灯/);
    assert.match(recalled,/逐字照录：“南窗留灯。”/);
    assert.doesNotMatch(recalled,/西门开了/);
});
test('a second label on the same quoted disclosure cannot expand its audience or survive withdrawal',()=>{
    const c={name1:'小禾',name2:'芦青',chatMetadata:{},getCurrentChatId:()=>'same-span',chat:[
        {name:'芦青',mes:'候车室开门。'},{name:'小禾',is_user:true,mes:'我来问问。'},
        {name:'芦青',mes:'芦青对小禾说：“南窗留灯。”白榆在门边。'}]};
    const store=storyStore(()=>c);store.begin();
    const r=store.rows().at(-1);
    const note=(kind,quote,subject,known)=>({source:r.id,kind,quote,subject,known,mode:'event',value:quote,dependsOn:[]});
    const notes=validateNotes({notes:[
        {...note('发言','南窗留灯。','芦青',['小禾','芦青']),speaker:'芦青',target:'小禾'},
        note('未知','芦青对小禾说：“南窗留灯。”','小禾',['小禾','芦青','白榆']),
        note('在场','白榆在门边。','白榆',['小禾','白榆'])]},[r]);
    store.commit(store.token(r),{status:'done',notes});
    const [speech,derived,other]=notes;
    assert.equal(store.snapshot().knows(derived.id,'白榆'),false);
    assert.equal(store.snapshot().knows(derived.id,'小禾'),true);
    store.toggleNote(r,speech.id);store.reset();
    assert.equal(store.snapshot().supported(derived.id),false);
    assert.equal(store.snapshot().supported(other.id),true);
    assert.equal(store.snapshot().select('小禾','南窗').some(x=>x.note.quote.includes('南窗')),false);
    store.toggleNote(r,speech.id);
    assert.equal(store.snapshot().supported(derived.id),true);
});
