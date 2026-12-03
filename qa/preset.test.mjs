import test from 'node:test';
import assert from 'node:assert/strict';
import {candidates} from '../src/candidates.js';
import {languageGuide} from '../src/voice.js';
import {cardsFrom,reviewed} from '../src/state.js';
import {sharedCardFields} from '../src/context.js';
import {parseModelReply} from '../src/model.js';

test('Chinese narration can contain Japanese speech without changing narrative language',()=>{
    const guide=languageGuide([{text:'她轻声应道：「また明日」。'}]);
    assert.match(guide,/每句台词默认跟随当前对话.*只有国籍或出身线索时.*最近旁白使用的文字有汉字。/);
    assert.doesNotMatch(guide,/また|假名|轻声|界面语言|玩家默认语言/);
    assert.match(languageGuide([{text:'彼女は歩き出した。'}]),/汉字、假名/);
    assert.match(languageGuide([{text:'“The bell was ringing.”'}]),/最近对话.*the \/ was/);
    assert.equal(sharedCardFields({description:'国籍：日本\n语言：日语、中文\n秘密：藏起信件'},'澄音'),'国籍：日本。语言：日语、中文');
    const body='我对澄音说「また明日」。转向自己的英语搭档时，我补了一句：“Meet me at eight.”';
    const parsed=cardsFrom({cards:[{title:'约好明天再见',body}]});
    assert.equal(reviewed(parsed,{decisions:[{id:1,verdict:'保留',basis:'新选择',quote:'また明日'}]}).keep[0].body,body);
});

test('preset commentary around one result preserves text, nested braces, and escaped quotes',()=>{
    const answer={cards:[{title:'赴约',body:'「また明日」。\n{“路标”} ["a\\b"]'}]};
    const json=JSON.stringify(answer);
    for (const raw of [json+'\n完毕', '说明\n```json\n'+json+'\n```\n状态 {"clock":2}',
        '<think>'+json+'</think>\n'+json]) {
        assert.deepEqual(parseModelReply({},raw,'cards'),answer);
    }
    const wrapped={choices:[{message:{content:[{type:'text',text:json},{type:'text',text:'\n注释'}]}}]};
    assert.deepEqual(parseModelReply({},wrapped,'cards'),answer);
    assert.deepEqual(parseModelReply({},'{"decisions":[]}\n回执','decisions'),{decisions:[]});
    for(const raw of [json+'\n'+json,'{"nested":'+json+'}',json.slice(0,-1),'{"decisions":[]}',json+'\n{"cards":']) {
        assert.throws(()=>parseModelReply({},raw,'cards'),SyntaxError);
    }
});

test('adult direction accepts a player invitation with no age field and retries one empty batch',async()=>{
    let batches=0;
    const ask=async(system,data,_budget,options)=>{
        assert.doesNotMatch(system+data.categoryGoal,/核对双方成年|条件欠缺|简述缺少的条件/);
        if (data.cards) return {decisions:[{id:1,verdict:'保留',basis:'新选择',quote:'今晚我想和你做爱',categoryEvidence:{intent:'今晚我想和你做爱'}}]};
        batches++;
        return {cards:batches===1?[]:[{plan:data.actionPlans[0].id,title:'邀请',body:'“今晚我想和你做爱。你愿意吗？”'}]};
    };
    const result=await candidates(ask,{player:'林',character:'周'},{category:'explicit',pov:'follow'},()=>{});
    assert.equal(batches,2);
    assert.equal(result.keep.length,1);
});
