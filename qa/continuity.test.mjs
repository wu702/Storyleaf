import test from 'node:test';
import assert from 'node:assert/strict';
import {extract,validateNotes} from '../src/memory.js';
import {storyStore} from '../src/store.js';
import {storyPrompt} from '../src/context.js';
import {batchPov,candidates} from '../src/candidates.js';

const row=(id,name,text,user=false)=>({id,name,text,user,rev:id+'v'});
const proposed=(quote,extra={})=>({source:'S2',kind:'发言',mode:'event',subject:'小禾',speaker:'小禾',
    target:'芦青',known:['小禾','芦青'],value:'小禾告知芦青蓝蜡来自阿苇',quote,knowledge:'当面转告',dependsOn:[],...extra});

async function reviewed(sources,notes,prior=[]){
    return extract(async(_,data)=>data.notes ? {keep:data.notes.map(n=>n.checkId)} : {notes},[],sources,prior,()=>{});
}

test('alpha.7 first answer replay keeps 小禾 as speaker and leaves the questioner unidentified',async()=>{
    const instruction='请用小禾的口吻回应。你知道那道暗格口令吗？是谁告诉你的？她是怎么知道的？';
    const text='你问的是暗格口令。我知道的是“蓝蜡”这个词，别的就不清楚了。是芦青刚才当面告诉我的，她还说，这是阿苇贴着耳朵跟她说的。至于阿苇又是怎么知道的，芦青没有说，我也没再问。';
    const source=[row('u','小禾',instruction,true),row('r','芦青',text)];
    const quote='我知道的是“蓝蜡”这个词，别的就不清楚了。是芦青刚才当面告诉我的，她还说，这是阿苇贴着耳朵跟她说的。';
    const result=await reviewed(source,[proposed(quote)]);
    assert.equal(result.notes[0].speaker,'小禾');
    assert.equal(result.notes[0].audienceStatus,'未明');
    assert.equal(result.notes[0].target,'');
    assert.deepEqual(result.notes[0].known,['小禾']);
    const wrongSpeaker=await reviewed(source,[proposed(quote,{speaker:'芦青',subject:'芦青'})]);
    assert.equal(wrongSpeaker.notes[0].speaker,'小禾');
    assert.deepEqual(wrongSpeaker.notes[0].known,['小禾']);

    const message=({name,text,user})=>({name,mes:text,is_user:user,extra:{}});
    const c={name1:'小禾',name2:'芦青',chatMetadata:{},getCurrentChatId:()=>'雾站',chat:[{name:'芦青',mes:'雾站开门。'},...source.map(message)]};
    const store=storyStore(()=>c);store.begin();
    const owner=store.rows().at(-1);
    const old={...result.notes[0],source:owner.id,sourceRevision:owner.rev,id:'old',target:'芦青',known:['小禾','芦青']};
    delete old.audienceStatus;
    assert.ok(store.commit(store.token(owner),{status:'done',notes:[old]}));
    store.reset();
    assert.equal(store.page('逐楼').notes[0].audienceStatus,'未明');
    assert.doesNotMatch(storyPrompt(store.snapshot(),store.current(),'小禾'),/蓝蜡/);
    assert.doesNotMatch(storyPrompt(store.snapshot(),store.current(),'芦青'),/蓝蜡/);
});

test('an addressed question, a vocative and direct hearing establish real listeners',async()=>{
    for (const [question,answer,quote] of [
        ['阿苇问小禾：“口令从哪里听来的？”请写小禾的回答。','我知道是蓝蜡。','我知道是蓝蜡。'],
        ['阿苇在交接桌问小禾：“口令从哪里听来的？”请写小禾的回答。','我知道是蓝蜡。','我知道是蓝蜡。'],
        ['请代写小禾的回答。','“阿苇，我知道是蓝蜡。”','阿苇，我知道是蓝蜡。'],
        ['请写小禾的回答。','我对阿苇低声说：“我知道是蓝蜡。”','我知道是蓝蜡。'],
    ]) {
        const result=await reviewed([row('u','小禾',question,true),row('r','芦青',answer)],
            [proposed(quote,{target:'阿苇',known:['小禾','芦青','阿苇']})]);
        assert.equal(result.notes[0].audienceStatus,'有据');
        assert.equal(result.notes[0].target,'阿苇');
        assert.deepEqual(result.notes[0].known,['小禾','阿苇']);
    }
    const unspoken=await reviewed([row('u','小禾','请写小禾的回答。',true),row('r','芦青','我没有对芦青说：“我知道是蓝蜡。”')],
        [proposed('我知道是蓝蜡。')]);
    assert.equal(unspoken.notes[0].target,'');
});

test('the existing review can recover a literal completed handoff, excluding quoted wishes and extra witnesses',async()=>{
    const action='阿苇从芦青手中接回铜钥匙。';
    const sources=[row('u','小禾',action+'我问：“芦青能把登记簿给我吗？”',true),row('r','芦青','“验封须本人做。”')];
    const memory=proposed('验封须本人做。',{speaker:'芦青',subject:'芦青',target:'小禾',value:'芦青说验封须本人做',known:['小禾','芦青']});
    const recover={source:'S1',kind:'物品',mode:'state',subject:'铜钥匙',slot:'铜钥匙持有',value:'由阿苇持有',quote:action,
        known:['小禾','芦青','阿苇'],knowledge:'直接见闻',dependsOn:[]};
    const result=await extract(async(_,data)=>data.notes ? {keep:['N1'],add:[recover,
        {...recover,subject:'登记簿',quote:'芦青能把登记簿给我吗？'},
        {...recover,subject:'第二把钥匙',known:['小禾','某人']}]} : {notes:[memory]},[],sources,[],()=>{});
    assert.deepEqual(result.notes.map(n=>n.subject),['芦青','铜钥匙']);
    assert.equal(result.rejected,2);
});

test('a direct witnessed handoff reaches review even when drafting omitted it',async()=>{
    const prior=[{id:'p',source:'older',kind:'在场',mode:'state',subject:'阿苇',known:['小禾','阿苇','芦青'],value:'阿苇在雾站'}];
    const statement='我亲眼看见阿苇亲手从芦青手中接回铜钥匙';
    let calls=0;
    const sources=[row('u','小禾','第二声钟前。'+statement+'，系在腰间。',true),row('r','芦青','接下去等。')];
    const result=await extract(async(_,data)=>{
        calls++;
        if (!data.notes) return {notes:[]};
        assert.equal(data.notes[0].quote,statement);
        return {keep:['N1']};
    },[],sources,prior,()=>{});
    assert.equal(calls,2);
    assert.equal(result.notes[0].value,'由阿苇持有');
    const quoted=await reviewed([row('u','小禾','我问：“'+statement+'？”',true),sources[1]],[],prior);
    assert.equal(quoted.notes.length,0);
});

test('a witnessed disclosure does not make the listener depend on seeing the private original',async()=>{
    const prior=[{id:'private',kind:'发言',mode:'event',subject:'阿苇',known:['阿苇','芦青'],source:'private-row',value:'阿苇私语',quote:'暗格口令是蓝蜡。'}];
    const sources=[row('u','小禾','我问芦青：“我离开后，阿苇在你耳边说了什么？”',true),
        row('r','芦青','芦青压低声音：“阿苇说，暗格口令是蓝蜡。”')];
    const proposal=proposed('阿苇说，暗格口令是蓝蜡。',{subject:'芦青',speaker:'芦青',target:'小禾',
        value:'阿苇的私下话伴有未经本次转告的细节。',known:['芦青','小禾'],dependsOn:['P1']});
    const {notes}=await reviewed(sources,[proposal],prior);
    assert.deepEqual(notes[0].dependsOn,[]);
    assert.deepEqual(notes[0].known,['芦青','小禾']);
    assert.doesNotMatch(notes[0].value,/未经本次转告/);
    const hidden=await reviewed([row('u','小禾','我去门外。',true),sources[1]],[proposal],prior);
    assert.deepEqual(hidden.notes[0].dependsOn,['private']);
});

test('literal private speech and a direct vocative disclosure survive extractor omission as separate evidence',async()=>{
    const sources=[row('u','小禾','我离开候车室。',true),row('r','芦青','阿苇贴在芦青耳边说：“暗格口令是蓝蜡。”')];
    const original=(await reviewed(sources,[])).notes[0];
    assert.equal(original.quote,'暗格口令是蓝蜡。');
    assert.deepEqual(original.known,['阿苇','芦青']);
    const later=[row('u2','小禾','我问芦青：“阿苇刚才说什么？”',true),row('r2','芦青','小禾，阿苇告诉我：“暗格口令是蓝蜡。”劳驾。')];
    const disclosure=(await reviewed(later,[],[original])).notes[0];
    assert.equal(disclosure.speaker,'芦青');
    assert.equal(disclosure.target,'小禾');
    assert.deepEqual(disclosure.dependsOn,[]);
    const imagined=await reviewed([sources[0],row('r3','芦青','若阿苇贴在芦青耳边说：“暗格口令是蓝蜡。”')],[]);
    assert.equal(imagined.notes.length,0);
});

test('reverse inference and guesses cannot replace a specific supported relationship',async()=>{
    const p={id:'p',kind:'关系',mode:'state',subject:'芦青',target:'小禾',known:['小禾','芦青'],source:'earlier',
        value:'芦青愿意让小禾在自己在场时核对交接条',quote:'我在场你才核。',slot:'交接条的页码'};
    const sources=[row('u','小禾','已经交完条。',true),row('r','芦青','芦青对小禾点了点头。')];
    const n={source:'S2',kind:'关系',mode:'state',subject:'小禾',target:'芦青',basis:'明示',knowledge:'直接见闻',
        quote:'芦青对小禾点了点头。',known:['小禾','芦青'],slot:p.slot,value:'小禾此后信任芦青独自掌管雾站',revises:'P1',dependsOn:[]};
    const result=await reviewed(sources,[n,{...n,subject:'芦青',target:'小禾',knowledge:'猜测'}],[p]);
    assert.deepEqual(result,{notes:[],rejected:2});
});

test('the old key holder expires while duties and an open promise stay retrievable',()=>{
    const c={name1:'小禾',name2:'芦青',chatMetadata:{},getCurrentChatId:()=>'雾站',chat:[{name:'芦青',mes:'雾站开门。'}]};
    const store=storyStore(()=>c);store.begin();
    function append(text,entries){
        c.chat.push({name:'小禾',mes:'我在交接桌。',is_user:true},{name:'芦青',mes:text}); store.reconcile(c.chat.length-2);
        const source=store.rows().at(-1);
        const notes=validateNotes({notes:entries.map(n=>({source:source.id,known:['小禾','芦青'],quote:text,
            dependsOn:[],mode:'state',...n}))},store.sources(source));
        assert.ok(store.commit(store.token(source),{status:'done',notes}));return {source,notes};
    }
    append('第一声钟后，钥匙在芦青手里，阿苇负责验封。',[
        {kind:'物品',subject:'铜钥匙',value:'芦青代拿铜钥匙',slot:'铜钥匙持有人'},
        {kind:'职责',subject:'阿苇',value:'只有阿苇有权验封签字',slot:'验封权限'},
        {kind:'约定',subject:'小禾',value:'第二夜第一声钟前应交签齐的交接条',slot:'夜班交条'},
    ]);
    const {source,notes}=append('第二声钟前，阿苇接回铜钥匙。',[
        {kind:'物品',subject:'铜钥匙',value:'阿苇持有铜钥匙',slot:'钥匙保管人'},
    ]);
    for(let n=0;n<30;n++) append('候车室里很安静。',[]);
    const prompt=()=>storyPrompt(store.snapshot(),store.current(),'小禾');
    assert.match(prompt(),/只有阿苇有权验封签字/);
    assert.match(prompt(),/第二夜第一声钟前应交签齐的交接条/);
    assert.doesNotMatch(prompt(),/芦青代拿铜钥匙/);
    assert.ok(store.toggleNote(source,notes[0].id));
    assert.match(prompt(),/芦青代拿铜钥匙/);
});

test('candidate narration overrides apply to the current batch only',()=>{
    assert.equal(batchPov('用第三人称，等阿苇来。','first'),'third');
    assert.equal(batchPov('问阿苇：“用第三人称？”','first'),'first');
    assert.equal(batchPov('看一眼铜钥匙。','first'),'first');
});

test('an earlier handoff stays completed even if model review keeps a contradictory card',async()=>{
    const cards=[{title:'放回交接条',body:'小禾把签齐的交接条放回桌边。'},
        {title:'趁手去对',body:'小禾趁条还没收走，先核对页码。'},
        {title:'等候',body:'小禾退开一步，等阿苇验封。'}];
    const context={player:'小禾',character:'芦青',afterFloors:[4],current:[{floor:4,kind:'物品',author:'芦青',item:'交接条',
        statement:'交接条 · 经芦青点数后收进交接桌抽屉'}]};
    const result=await candidates(async(_,data)=>data.cards ? {decisions:cards.map(({body},i)=>({id:i+1,verdict:'保留',basis:'新选择',quote:body}))} : {cards},
        context,{category:'context',pov:'third'},()=>{});
    assert.deepEqual(result.keep,[cards[2]]);
    assert.equal(result.counts.冲突,2);
});
test('repairing a missing speaker requires independent confirmation of the literal speaker and listener',async()=>{
    const sources=[row('u','小禾','交接时怎么办？',true),row('r','芦青','芦青把簿子合上。“留在这张桌子上。”')];
    const line=proposed('留在这张桌子上。',{subject:'芦青',speaker:'',target:'小禾',value:'芦青让小禾把簿子留在桌上'});
    for (const [speaker,expected] of [['芦青',1],['别的人',0],['',0]]) {
        const result=await extract(async(_,data)=>{
            if (!data.notes) return {notes:[line]};
            assert.deepEqual(data.confirmSpeaker,['N1']);
            return {keep:['N1'],speakers:speaker?[{id:'N1',speaker,target:'小禾'}]:[]};
        },[],sources,[],()=>{});
        assert.equal(result.notes.length,expected);
    }
});
test('a named first-person location before the observed handoff preserves its exact source span',async()=>{
    const prior=[{id:'p',source:'past',kind:'在场',known:['小禾','芦青','阿苇'],value:'曾在场'}];
    const text='第二个夜班，第二声钟还没响。我在交接桌旁，亲眼看见阿苇从芦青手中接回铜钥匙，系在自己腰间。';
    const result=await reviewed([row('u','小禾',text,true),row('r','芦青','她点了点头。')],[],prior);
    assert.equal(result.notes.length,1);
    assert.equal(result.notes[0].quote,'我在交接桌旁，亲眼看见阿苇从芦青手中接回铜钥匙');
    assert.equal(result.notes[0].value,'由阿苇持有');
});
