import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {validateNotes} from '../src/memory.js';
import {candidateContext,storyPrompt,writingFrame,sharedCardFields} from '../src/context.js';
import {candidates} from '../src/candidates.js';
import {spokenInput} from '../src/attribution.js';

test('each viewpoint sees its own evidence in journal, story, player draft and reviewer',async()=>{
    const c={name1:'青禾',name2:'秋溪',chatMetadata:{},getCurrentChatId:()=>'隔窗',chat:[
        {name:'秋溪',mes:'天亮了。'},{name:'青禾',is_user:true,mes:'我停在门口。'},
        {name:'秋溪',mes:'秋溪心想，明天要去找蓝铃。父母已经出门。房间没有热水器。秋溪右手擦伤。'}],
        getCharacterCardFields:()=>({description:'性别：女性\n秋溪独有的秘密是紫铜印。',personality:'只在独处时练习影戏。',
            scenario:'昨夜她梦见青鱼。',mesExamples:'秘密口令是雾蓝。',persona:'青禾已成年。'})};
    const store=storyStore(()=>c);store.begin();
    const snap=store.snapshot(), r=snap.rows.at(-1);
    const both=[c.name1,c.name2];
    const make=(kind,subject,quote,known)=>({kind,mode:'state',subject,source:r.id,quote,value:quote,slot:kind+'/'+subject,known,dependsOn:[],knowledge:'直接见闻'});
    const notes=validateNotes({notes:[
        make('意图','秋溪','秋溪心想，明天要去找蓝铃。',both),
        make('在场','父母','父母已经出门。',both),make('地点','房间','房间没有热水器。',both),
        make('健康','秋溪','秋溪右手擦伤。',both)]},[r]);
    store.commit(store.token(r),{status:'done',notes});
    store.reset();const current=store.snapshot();
    for (const view of ['逐楼','现场','人物知情','健康']) {
        const items=store.page(view,null,'青禾').notes;
        assert.ok(items.every(n=>!n.quote.includes('蓝铃')));
        if (view==='健康') assert.equal(items.length,0);
    }
    assert.match(JSON.stringify(store.journal('总览','秋溪','秋溪','青禾')),/蓝铃/);
    assert.doesNotMatch(JSON.stringify(store.journal('总览','青禾','青禾','秋溪')),/蓝铃|擦伤/);
    assert.match(storyPrompt(current,store.current(),'秋溪'),/蓝铃/);
    assert.doesNotMatch(storyPrompt(current,store.current(),'青禾'),/蓝铃/);
    const material=await candidateContext(c,current,null,'门口');
    const draft={title:'等候',body:'我望向门口。'};
    const captured=[];
    await candidates(async(_,data)=>{
        captured.push(JSON.stringify(data));
        return data.cards?{decisions:[{id:1,verdict:'保留',basis:'新选择',quote:draft.body}]}:{cards:[draft]};
    },material,{category:'context',pov:'follow'},()=>{});
    assert.equal(captured.length,2);
    for (const wire of captured) {
        assert.match(wire,/父母已经出门/);assert.match(wire,/没有热水器/);
        assert.doesNotMatch(wire,/蓝铃|紫铜印|影戏|昨夜她梦见|雾蓝/);
        assert.match(wire,/性别：女性/);
    }
    assert.ok(store.toggleNote(r,notes[1].id));
    assert.doesNotMatch(JSON.stringify(store.page('逐楼',null,'青禾')),/出门/);
    assert.match(JSON.stringify(store.page('逐楼')),/出门/);
});

test('scene conflicts and actor errors get one repair and full second review',async()=>{
    const current=[{floor:2,mode:'state',kind:'在场',subject:'父母',quote:'父母已经出门。',statement:'父母已经出门。'},
        {floor:2,mode:'state',kind:'地点',subject:'房间',quote:'房间没有热水器。',statement:'房间没有热水器。'}];
    const bad=['我看见父母正在客厅。','我打开热水器。','他伸手去接信。'];
    const good='我抬眼望向你。';
    let calls=0;
    const result=await candidates(async(_,d)=>{
        calls++;
        if (d.cards) return {decisions:d.cards.map(c=>({id:c.id,verdict:'保留',basis:'新选择',quote:c.body}))};
        return {cards:(d.repair?[good]:bad).map(body=>({title:'接法',body}))};
    },{player:'阿远',current},{category:'context',pov:'first'},()=>{});
    assert.equal(calls,4);assert.equal(result.retried,true);assert.deepEqual(result.keep.map(c=>c.body),[good]);
});
test('camera, direct address, quotations and explicitly private input are independent',()=>{
    const actor=(text)=>({name:'芦',index:2,text,user:false});
    assert.equal(writingFrame([actor('我低头看着你。')],'禾','芦').pov,'first');
    assert.equal(writingFrame([actor('她望向你。')],'禾','芦').pov,'second');
    assert.equal(writingFrame([actor('他抬眼看向她。')],'禾','芦').pov,'third');
    assert.equal(writingFrame([actor('“我还在等你。”')],'禾','芦').pov,'first');
    assert.equal(spokenInput('我点头。（心声：密信藏在床下）“好。”','禾','芦'),'我点头。“好。”');
    assert.equal(spokenInput('我心想：“其实不想去。”我摇头。','禾','禾'),'我心想：“其实不想去。”我摇头。');
    assert.equal(sharedCardFields({description:'年龄：19岁\n她喜欢香草。'},'芦'),'年龄：19岁');
});

test('the same health slot for two people retains both current states independently',()=>{
    const c={name1:'青禾',name2:'秋溪',chatMetadata:{},getCurrentChatId:()=>'值房',chat:[
        {name:'秋溪',mes:'值房。'},{name:'青禾',is_user:true,mes:'都还好吗？'},
        {name:'秋溪',mes:'青禾手冷。秋溪擦伤。'}]};
    const store=storyStore(()=>c);store.begin();const r=store.rows().at(-1);
    const notes=validateNotes({notes:[['青禾','青禾手冷。'],['秋溪','秋溪擦伤。']].map(([subject,quote])=>({
        kind:'健康',mode:'state',subject,source:r.id,slot:'当前身体',quote,value:quote,known:['秋溪','青禾'],dependsOn:[]
    }))},[r]);
    store.commit(store.token(r),{status:'done',notes});
    for (const who of ['青禾','秋溪']) assert.deepEqual(store.page('健康',null,who).notes.map(n=>n.subject),[who]);
});
