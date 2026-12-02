import test from 'node:test';
import assert from 'node:assert/strict';
import {ownTurnUtterance} from '../src/attribution.js';
import {candidates} from '../src/candidates.js';

test('recover only a standalone player utterance or literal self-attribution',()=>{
    const own=text=>ownTurnUtterance({user:true,name:'小禾',text});
    assert.equal(own('进来吧'),'进来吧');
    assert.equal(own('算了，你还是出去吧'),'算了，你还是出去吧');
    assert.equal(own('我放下铅笔。我低声说：“再放一遍。”'),'再放一遍。');
    assert.equal(own('陆荻说：“再放一遍。”'),'');
    assert.equal(own('我心想：“暗号是海盐。”'),'');
    assert.equal(own('我回忆我说：“别寄了。”'),'');
    assert.equal(own('“可以。”（心声：暗号）'),'');
    assert.equal(ownTurnUtterance({user:false,name:'芦青',text:'“秘密”'}),'');
});

test('a previously offered draft or a repair example cannot supply an anchor',async()=>{
    const old='我这就打给她。',bad='我刚才打电话时，她说过了。';
    const batches=[];
    const result=await candidates(async(_system,data)=>{
        batches.push(data);
        if(!data.cards)return {cards:[{title:'通话',body:bad}]};
        return {decisions:[{id:1,verdict:'保留',basis:'承接旧事',quote:bad,
            anchors:[{floor:1,owner:'小禾',kind:'行动',text:old}]}]};
    },{player:'小禾',character:'芦青',current:[],latestExchange:[]},{category:'context',pov:'follow',previous:[{title:'致电',body:old}]},()=>{});
    assert.equal(batches.length,4);
    assert.deepEqual(result.keep,[]);
    assert.ok(batches[2].repair.rejected[0].includes('引据'));
    assert.ok(!JSON.stringify(batches[2].repair).includes(bad));
    assert.equal(result.counts.冲突,1);
});

test('a bare confirmation may be a deliberate bluff without an earlier refusal',async()=>{
    const card={title:'借机诈他一回',body:'你真没听见？'};
    const result=await candidates(async(_s,d)=>d.cards?{decisions:[{id:1,verdict:'保留',basis:'试探',
        quote:card.body,intentQuote:'借机诈他一回'}]}:{cards:[card]},{player:'小禾',character:'芦青'},
        {category:'context',pov:'follow'},()=>{});
    assert.deepEqual(result.keep,[card]);
});
