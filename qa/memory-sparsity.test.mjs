import test from 'node:test';
import assert from 'node:assert/strict';
import {extract} from '../src/memory.js';

test('pure greetings without historical obligations are transient; a physical handover has one durable record',async()=>{
    const player={id:'p',rev:'p',name:'小禾',user:true,text:'你好！'},role={id:'a',rev:'a',name:'芦青',user:false,text:'早上好！'};
    const pure=await extract(()=>{throw Error('寒暄不需要模型');},[],[player,role],[],()=>{});
    assert.deepEqual(pure.notes,[]);
    role.text='芦青把铜钥匙交到小禾手里。';
    const earlier={id:'prior',kind:'发言',mode:'event',known:['小禾','芦青']};
    const answer=async(_s,d)=>d.notes?{keep:d.notes.map(n=>n.checkId)}:{notes:[{source:'S2',quote:role.text,
        kind:'物品',mode:'event',subject:'铜钥匙',value:'铜钥匙已经交给小禾持有',known:['芦青','小禾'],knowledge:'直接见闻',dependsOn:['P1']}]};
    const result=await extract(answer,[],[player,role],[earlier],()=>{});
    assert.deepEqual(result.notes.map(n=>[n.kind,n.mode,n.value]),[['物品','state','由小禾持有']]);
});
