import test from 'node:test';
import assert from 'node:assert/strict';
import {connect} from '../src/controller.js';
import {newSession,NS,cueState,frames} from '../src/state.js';

test('Android duplicate STOPPED followed by retained text leaves the note and cue pending until keep',async()=>{
    const doc=new EventTarget(), input=new EventTarget();
    Object.assign(input,{value:'',focus(){}});
    const previousDocument=globalThis.document, previousStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
    globalThis.document=doc;
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null,setItem(){},removeItem(){}}});
    const ctx={chatMetadata:{[NS]:newSession()},extensionSettings:{},name2:'守门人',chat:[
        {name:'守门人',mes:'我在石阶上等。'}],getCurrentChatId:()=>'test',saveSettingsDebounced(){}};
    const handlers=new Map(), elements=new Map();
    const el=id=>{
        if (!elements.has(id)) elements.set(id,{hidden:false,value:'',open:false});
        return elements.get(id);
    };
    const ui={el,root:{remove(){}},cards(){},records(){}};
    const host={context:()=>ctx,on:(k,fn)=>handlers.set(k,fn),save:async()=>{},inject(){},dispose(){}};
    let close;
    try {
        close=connect(host,ui,input);
        el('cue-text').value='船铃';el('cue-turn').value='1';await el('arm').onclick();
        handlers.get('GENERATION_STARTED')('normal',{},false);
        ctx.chat.push({is_user:true,name:'客人',mes:'等等。'});handlers.get('MESSAGE_SENT')(1);
        ctx.chat.push({is_user:false,name:'守门人',mes:'...'});
        await handlers.get('GENERATION_STOPPED')();await handlers.get('GENERATION_STOPPED')();handlers.get('GENERATION_ENDED')();
        ctx.chat[2].mes='我扶住栏杆。';handlers.get('MESSAGE_RECEIVED')(2);handlers.get('MESSAGE_RECEIVED')(2);
        const state=ctx.chatMetadata[NS];assert.equal(ctx.chat[2].extra[NS].partial,true);
        assert.equal(el('cue-state').textContent,'下次有效回复 · 船铃');assert.deepEqual(state.records,{});
        await el('keep').onclick();assert.equal(el('cue-state').textContent,'已过触发楼 · 船铃');
    } finally {
        close?.();if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;
        if(previousStorage)Object.defineProperty(globalThis,'localStorage',previousStorage);else delete globalThis.localStorage;
    }
});
