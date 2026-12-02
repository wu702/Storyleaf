import test from 'node:test';
import assert from 'node:assert/strict';
import {authoredProfile,characterWriting,scopeProfileMessages,profileProse} from '../src/author.js';
import {expressionGuide} from '../src/interior.js';
import {storyStore} from '../src/store.js';
import {candidateContext} from '../src/context.js';
import {makeWireReceipt,readWireReceipt} from '../src/evidence.js';
import {journalGroups} from '../src/journal.js';

const card={description:'她常被人问起家乡。\n出生地：芦湾\n惯用手：左手\n血型：未知\n名字意象：旧月暗纹\n自订家规：不得擅开银匣\n[叙笺作者私密]她的旧姓是涧。[/叙笺作者私密]',
    personality:'目标：想修好父亲留下的木盒。\n价值矛盾：愿意保护证人，有时却替对方作主。'};
const persona='小禾是一名画工。\n惯用手：右手\n名字寓意：逆鳞伏线\n[叙笺作者私密]冬眠暗号[/叙笺作者私密]';
test('自订档案随当前工作取用；作者意象、留白与私密块无知情效果',()=>{
    const all=authoredProfile(card);
    assert.ok(all.some(f=>f.label==='自订家规'));
    assert.doesNotMatch(JSON.stringify(all),/旧月暗纹|旧姓|血型/);
    assert.match(characterWriting(card,'医师','阿迭','请你辨认这封信的笔迹'),/左手/);
    assert.doesNotMatch(characterWriting(card,'医师','阿迭','请你辨认这封信的笔迹'),/芦湾|银匣|木盒/);
    assert.equal(characterWriting(card,'医师','阿迭','几点了？'),'');
    assert.match(characterWriting(card,'医师','阿迭','你明天有空一起出门吗？'),/木盒/);
    assert.match(characterWriting(card,'医师','阿迭','你愿意替证人决定把名字给我吗？'),/保护证人/);
    assert.match(characterWriting(card,'医师','阿迭','那只银匣可以打开吗？'),/擅开银匣/);
    assert.equal(profileProse(persona),'小禾是一名画工。');
    const scoped=scopeProfileMessages([{role:'system',content:[{type:'text',text:'说明\n'+card.description}]}],card);
    assert.match(scoped[0].content[0].text,/家乡/);
    assert.doesNotMatch(scoped[0].content[0].text,/旧月暗纹|左手|芦湾|旧姓/);
});
test('同一项生长保持方向、时间和可见依据；撤回早先认识时清掉回顾',()=>{
    const old={id:'n1',source:'s1',subject:'医师',target:'证人',kind:'态度',value:'遇到危险时替证人隐去名字'};
    const current={...old,id:'n2',source:'s2',revises:'n1',value:'先让证人自己选择是否署名'};
    let visible=true;
    const snap={visible:()=>visible,entry:()=>({note:old}),lookup:()=>({index:1})};
    const frame=[{label:'对眼前的人',n:current,floor:4}];
    assert.match(expressionGuide(frame,'医师','standard',snap),/此前第1楼.*隐去名字/);
    visible=false;
    const now=expressionGuide(frame,'医师','standard',snap);
    assert.match(now,/先让证人自己选择/);assert.doesNotMatch(now,/隐去名字/);
});
test('两位人物各自的初始资料在档案页和候选实用材料内遵循所有者与本幕',async()=>{
    const c={chat:[{name:'医师',mes:'医师对小禾说：“可以帮忙辨认笔迹吗？”',extra:{}}],
        chatMetadata:{},getCurrentChatId:()=>'qa',name1:'小禾',name2:'医师',getCharacterCardFields:()=>({...card,persona}),
        maxContext:8192,getTokenCountAsync:async t=>Math.ceil(t.length/2)};
    const store=storyStore(()=>c);store.begin();
    const profile=(viewer,subject)=>JSON.stringify(store.journal('人物档案',viewer,subject,''));
    assert.match(profile('小禾','小禾'),/右手/);assert.match(profile('医师','医师'),/左手/);
    assert.doesNotMatch(profile('小禾','医师'),/左手|木盒/);
    const packet=await candidateContext(c,store.snapshot(),false,'先辨认笔迹');
    assert.match(packet.persona,/右手/);
    assert.doesNotMatch(JSON.stringify(packet),/旧月暗纹|逆鳞伏线|暗号|左手|银匣|芦湾/);
});
test('最终消息按执笔者、聊天和历史修订隔离，保留原角色、顺序与长文本省略提示',()=>{
    const source={session:'line-one',wireFence:4};
    for (const size of [4,16010,31900,35000]) {
        const message='头'+'字'.repeat(size)+'尾';
        const receipt=makeWireReceipt([{role:'system',content:[{text:message}]},{role:'user',content:'请答'}],'澄',source);
        const text=readWireReceipt(receipt,'澄',source).text;
        assert.match(text,/1 · system/);assert.match(text,/尾\n\n〔2 · user〕\n请答/);
        if (size<32000) assert.ok(text.includes(message));else assert.match(text,/个字符已省略/);
        assert.equal(readWireReceipt(receipt,'寒',source),null);
        assert.equal(readWireReceipt(receipt,'澄',{...source,wireFence:5}),null);
        assert.equal(readWireReceipt(receipt,'澄',{...source,session:'two'}),null);
    }
});
test('总览把本幕提起的事项排在前面，远期未了的约定可单独展开',()=>{
    const issue=(topic,condition,source)=>({id:source,kind:'事项',phase:'答应',topic,condition,source,quote:topic,
        subject:'甲',target:'乙',current:true,mode:'state'});
    const notes=[issue('交灯','明年','旧灯'),issue('抄书','明天','旧书'),issue('转信','明年','本楼')];
    const groups=journalGroups('总览',notes,{viewer:'甲',player:'乙',exchangeIds:new Set(['本楼'])});
    assert.deepEqual(groups.find(g=>g.title==='未完的事').items.map(n=>n.topic),['转信','抄书']);
    assert.deepEqual(groups.find(g=>g.title==='远期约定').items.map(n=>n.topic),['交灯']);
});
