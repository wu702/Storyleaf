import assert from 'node:assert/strict';
import test from 'node:test';
import {uiLocale,uiText,uiStatus} from '../src/i18n.js';
import {journalGroups} from '../src/journal.js';

test('UI language follows the host unless explicitly overridden; substitutions preserve authored text',()=>{
    assert.equal(uiLocale('auto','zh-Hant-TW'),'zh');
    assert.equal(uiLocale(undefined,'en-GB'),'en');
    assert.equal(uiLocale('zh','en-US'),'zh');
    assert.equal(uiLocale('en','zh-CN'),'en');
    assert.equal(uiText('en','为{name}拟回复',{name:'地图 {name}'}),'Draft replies for 地图 {name}');
    assert.equal(uiText('zh','为{name}拟回复',{name:'Mira'}),'为Mira拟回复');
    assert.equal(uiStatus('en','候选未完成 · 候选模型请求失败（HTTP 503），上批已保留'),'Drafting incomplete · Model request failed (HTTP 503), previous drafts retained');
    assert.match(uiStatus('en','正文已生成 · 1.2 秒 · 首段 0.7 秒 · 正文 输入 34 / 输出 6 token'),/Character reply generated · 1.2 s · First text: 0.7 s · Character reply: Input 34 \/ output 6 token/);
    assert.equal(uiStatus('en','Provider reported a daily limit'), 'Provider reported a daily limit');
});

test('plans and dates keep open and historic commitments apart and show each source only once',()=>{
    const base={subject:'Rowan',target:'Mira',kind:'事项',mode:'state',current:true,source:'m1',value:'return the atlas',quote:'I will return the atlas.'};
    const pending={...base,id:'P',topic:'return',phase:'答应'},past={...base,id:'C',topic:'old promise',phase:'完成',current:false};
    const date={...base,id:'T',kind:'时间',value:'tomorrow morning'},oldDate={...date,id:'old',current:false};
    const result=journalGroups('日历',[pending,past,date,oldDate],{viewer:'Rowan',player:'Rowan'});
    assert.deepEqual(result.map(g=>[g.title,g.items.map(n=>n.id)]),[['未完的事',['P']],['事项沿革',['C']],['时间与约定',['T']]]);
});

test('scene history stays pageable without repeating the plans tab',()=>{
    const events=Array.from({length:15},(_,i)=>({id:String(i),subject:'Mira',kind:'行动',mode:'event',knowledge:'直接见闻'}));
    const plan={id:'plan',subject:'Mira',kind:'事项',mode:'state',current:true,topic:'return the atlas',phase:'答应'};
    const groups=journalGroups('现场总览',[plan,...events],{viewer:'Mira',player:'Rowan'});
    assert.ok(!groups.some(g=>g.title==='未完的事'));
    assert.equal(groups.find(g=>g.title==='最近发生').items.length,15);
});
