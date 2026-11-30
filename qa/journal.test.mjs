import assert from 'node:assert/strict';
import test from 'node:test';
import {storyStore} from '../src/store.js';
import {extract,validateNotes} from '../src/memory.js';
import {candidateContext,storyPrompt} from '../src/context.js';
import {perspective} from '../src/perspective.js';
import {candidates} from '../src/candidates.js';
import {chapters,seedFixed,character,player,outsider,secret,lateQuestion} from './journal-fixture.mjs';

function fixture() {
    const c={chat:[{name:character,mes:'潮水站的值房敞着门。',extra:{}}],chatMetadata:{},name1:player,name2:character,
        getCurrentChatId:()=>'tide',maxContext:8192,getTokenCountAsync:async text=>Math.ceil(Buffer.byteLength(text)/3.25),
        getCharacterCardFields:()=>({description:'潮水站初始能力：芦青会读潮尺。',personality:'沉着，留人答话。'})};
    const store=storyStore(()=>c);store.begin();
    const notes=seedFixed(store,c);
    const session=store.current();
    const flatten=(view,viewer,subject=character,target=player)=>store.journal(view,viewer,subject,target).groups.flatMap(g=>g.items);
    return {store,notes,c,session,flatten};
}
const value=(items,kind)=>items.filter(n=>n.kind===kind).map(n=>n.value);
const quoteOf=(notes,value)=>notes.find(n=>n.quote.includes(value));
function setWithdrawal(store,note) {
    const snap=store.snapshot();
    assert.ok(store.toggleNote(snap.lookup(snap.entry(note.id).owner),note.id));
}

test('on turn 21 the viewer and profile subject are independent, and one drink does not become a preference',()=>{
    const {store,flatten}=fixture();
    assert.equal(chapters.length,21);
    const own=flatten('人物档案',character), heard=flatten('人物档案',player), absent=flatten('人物档案',outsider);
    assert.equal(own[0].label,'角色描述');
    assert.ok(!heard.some(n=>n.key));
    assert.deepEqual(value(heard,'喜好'),['芦青爱喝苦茶']);
    assert.equal(heard.find(n=>n.kind==='喜好').condition,'值夜');
    assert.equal(heard.find(n=>n.kind==='厌恶').condition,'白天');
    assert.ok(!value(absent,'喜好').length);
    assert.doesNotMatch(JSON.stringify(flatten('人物档案',player,player)),/爱喝苦茶/);
    for (const kind of ['衣着','姿态','健康','物品','能力','职责','意图']) assert.ok(value(own,kind).length,kind);
    assert.doesNotMatch(JSON.stringify(own.filter(n=>['喜好','习惯'].includes(n.kind))),/桂花饮/);
    assert.ok(store.page('人物知情',null,player).notes.some(n=>n.kind==='喜好'));
});

test('missed promise changes one kind of trust in one direction; summary keeps progression, commitment and choice',()=>{
    const {store,flatten}=fixture();
    const forward=flatten('人物关系',player);
    assert.deepEqual(forward.filter(n=>n.dimension==='信任').map(n=>[n.value,n.current]),[
        ['失约后芦青暂时收回交班信任，先自己复核登记簿',true],['芦青信任小禾做交班',false]]);
    assert.ok(forward.some(n=>n.dimension==='边界' && n.permission.includes(secret)));
    assert.ok(forward.some(n=>n.dimension==='托付' && n.permission==='可核登记簿'));
    assert.ok(forward.some(n=>n.dimension==='亲密' && n.condition==='雨停以前'));
    assert.equal(flatten('人物关系',player,player,character).length,0);
    assert.equal(flatten('人物关系',outsider).length,0);
    const summary=store.journal('摘要',player,'','').groups;
    assert.deepEqual(summary.map(g=>g.title),['发生了什么','当前进度','未完约定','留给玩家的选择']);
    assert.match(JSON.stringify(summary[0]),/临期失约/);
    assert.match(JSON.stringify(summary[1]),/再一轮夜班/);
    assert.match(JSON.stringify(summary[2]),/第一声钟前/);
    assert.match(JSON.stringify(summary[3]),/可自行接班/);
    assert.doesNotMatch(JSON.stringify(summary),/白天我嫌苦茶涩/);
    assert.doesNotMatch(JSON.stringify(store.journal('摘要',outsider,'','')),/可自行接班/);
});

test('compatible old claims coexist; new conditions and permissions use different slots and reject cross-scope replacement',()=>{
    const {store,notes}=fixture();
    const row=store.snapshot().rows.at(-1);
    const previous=notes.find(n=>n.kind==='喜好');
    const draft={kind:'喜好',basis:'明示',mode:'state',source:row.id,subject:character,value:'喜欢茶',matter:'苦茶',condition:'下雨',known:[character],quote:row.text,dependsOn:[]};
    assert.throws(()=>validateNotes({notes:[{...draft,revises:previous.id}]},[row],notes),/条件/);
    assert.throws(()=>validateNotes({notes:[{...draft,basis:'累积',dependsOn:[notes.find(n=>n.kind==='健康').id]}]},[row],notes),/其他楼/);
    const one=validateNotes({notes:[{...draft,mode:'event'}]},[row],notes)[0];
    assert.equal(one.basis,'行为');
    assert.equal(one.mode,'event');
});

test('scene retrieval late in the story and after withdrawal reaches body, candidate and review without the withdrawn quote',async()=>{
    const {store,session,c,notes}=fixture();
    const boundary=notes.find(n=>n.dimension==='边界');
    const lost=notes.find(n=>n.dimension==='信任' && n.revises);
    const direction=lateQuestion+' 写小禾不同的候选行动。';
    let body='';
    const host=perspective(store,{context:()=>c,inject:text=>{body=text;}});
    function bodyFor(viewer,text=lateQuestion) {
        session.focus=viewer;
        const input={name:player,is_user:true,mes:text,extra:{}};
        c.chat.push(input);store.reconcile(c.chat.length-1);
        const txn=host.begin();const result=txn.project(c.chat,input);
        txn.commit();
        c.chat.pop();store.reconcile(c.chat.length,true);
        return body+'\n'+JSON.stringify(result);
    }
    async function candidateWire() {
        const materials=await candidateContext(c,store.snapshot(),null,direction,[]);
        const wire=[];
        await candidates(async(_system,data)=>{
            wire.push(JSON.stringify(data));
            if (wire.length===1) return {cards:[{title:'请芦青复核',body:'“芦青，需要我站在这里等吗？”'}]};
            return {decisions:[{id:1,verdict:'保留',basis:'新选择',quote:'需要我站在这里等吗'}]};
        },materials,{category:'context',pov:'follow',direction},()=>{});
        assert.equal(wire.length,2);
        return wire;
    }
    assert.match(bodyFor(character),/爱喝苦茶/);
    assert.match(body,/失约后/);
    assert.doesNotMatch(body,/桂花饮|夜班爱喝桂花/);
    assert.doesNotMatch(bodyFor(outsider),/爱喝苦茶|返潮银签|失约后/);
    assert.doesNotMatch(bodyFor(character,'我到站台搬瓦罐，接写站台上的动作。'),/白天我嫌苦茶涩/);
    for (const wire of await candidateWire()) {assert.match(wire,/爱喝苦茶/);assert.match(wire,/返潮银签/);}
    setWithdrawal(store,boundary);setWithdrawal(store,lost);
    assert.doesNotMatch(bodyFor(character),new RegExp(secret+'|暂时收回交班信任','u'));
    assert.match(body,/芦青信任小禾做交班/);
    for (const wire of await candidateWire()) assert.doesNotMatch(wire,new RegExp(secret+'|暂时收回交班信任','u'));
});

test('a second extraction cannot restore the withheld span through a different label',()=>{
    const {store,notes,session}=fixture();
    const boundary=notes.find(n=>n.dimension==='边界');
    const snap=store.snapshot(), owner=snap.lookup(snap.entry(boundary.id).owner);
    setWithdrawal(store,boundary);
    assert.ok(store.recheck(owner.id));
    const source=snap.lookup(boundary.source);
    const [duplicate]=validateNotes({notes:[{kind:'发言',mode:'event',speaker:character,subject:character,target:player,quote:boundary.quote,
        value:boundary.quote,source:source.id,known:[character,player],dependsOn:[],knowledge:'说者声称'}]},[source]);
    assert.ok(store.commit(store.token(owner),{status:'done',notes:[duplicate]}));
    store.reset();
    assert.ok(store.snapshot().supported(duplicate.id));
    assert.equal(store.snapshot().promptAllows(duplicate.id),false);
    assert.doesNotMatch(storyPrompt(store.snapshot(),{...session,focus:player},player,new Set(),[],[],undefined,
        {latest:{user:true,text:'私人抽屉有什么？'}}),/返潮银签/);
});

test('a grounded verifier can recover explicit trust, a distinct boundary and the player choice from separate quotations',async()=>{
    const c={name1:player,name2:character,chatMetadata:{},getCurrentChatId:()=>'recover-dossier',
        chat:[{name:character,mes:'潮水站。'},{name:player,is_user:true,mes:'我问下一班的安排。'},
            {name:character,mes:'芦青对小禾说：“我信你会交班。”芦青又对小禾说：“私人抽屉只许我开。”芦青接着对小禾说：“你可以接班，也可以等到明天决定。”'}]};
    const store=storyStore(()=>c);store.begin();
    const owner=store.snapshot().rows.at(-1);
    const known=[character,player], common={mode:'state',known,source:'S3',knowledge:'当面转告',dependsOn:[]};
    let calls=0;
    const response=await extract(async(_system,data)=>{
        calls++;
        if (calls===1) return {notes:[]};
        assert.equal(data.spoken.length,3);
        return {keep:[],add:[
            {...common,quote:'我信你会交班。',kind:'关系',dimension:'信任',matter:'交班',subject:character,target:player,value:'芦青相信小禾会交班'},
            {...common,quote:'私人抽屉只许我开。',kind:'关系',dimension:'边界',matter:'私人抽屉',subject:character,target:player,value:'私人抽屉只由芦青开',permission:'仅芦青可开'},
            {...common,quote:'你可以接班，也可以等到明天决定。',kind:'抉择',matter:'是否接班',subject:player,value:'小禾可以今天接班，或明天再决定'},
            {...common,quote:'私人抽屉只许我开。',kind:'关系',dimension:'边界',matter:'柜门',subject:character,target:player,value:'错误扩散',known:[...known,outsider]},
        ]};
    },[],store.sources(owner),[],()=>{});
    const relevant=response.notes.filter(n=>n.kind!=='发言');
    assert.deepEqual(relevant.map(n=>n.kind),['关系','关系','抉择']);
    assert.equal(relevant[1].basis,'明示');
    assert.equal(relevant[2].target,character);
    assert.ok(!relevant.some(n=>n.known.includes(outsider)));
});
