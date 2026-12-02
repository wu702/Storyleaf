import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as nextTask} from 'node:timers/promises';
import {connect} from '../src/controller.js';
import {newSession,NS} from '../src/state.js';

const speech='芦青对小禾说：“你可以坐在门口，也可以等我，由你选。”';
function deferred() {
    let resolve;
    const promise=new Promise(r=>{resolve=r;});
    return {promise,resolve};
}
function mounted() {
    const doc=new EventTarget(),previous=globalThis.document;
    globalThis.document=doc;
    const hooks=new Map(),elements=new Map(),calls=[],parsed=deferred(),started=deferred(),saved=deferred();
    const el=name=>{
        if (!elements.has(name)) elements.set(name,{open:false,value:'',hidden:false});
        return elements.get(name);
    };
    const ctx={chatMetadata:{[NS]:newSession()},extensionSettings:{},name1:'小禾',name2:'芦青',getCurrentChatId:()=>'priority',
        chat:[{name:'芦青',mes:'门开着。'},{name:'小禾',is_user:true,mes:'“我在哪里等？”'},{name:'芦青',mes:speech}]};
    const stop=connect({context:()=>ctx,on:(key,fn)=>hooks.set(key,fn),inject(){},dispose(){},
        save:async()=>saved.resolve(),
        async ask(system,data,budget,onUsage,signal) {
            if (system.includes('【叙笺·记事】')) {calls.push('提取');started.resolve(signal);return parsed.promise;}
            assert.ok(system.includes('【叙笺·核证】'));calls.push('核证');return {keep:[]};
        }},
    {el,root:{remove(){}},cards(){}},Object.assign(new EventTarget(),{value:'',focus(){}}));
    return {ctx,calls,started,parsed,saved,event:(type,...args)=>hooks.get(type)(...args),close(){stop();globalThis.document=previous;}};
}
test('后台提取已开始时，未发出的核证等前台正文结束再发，随后仍能提交同一条记事',{timeout:5500},async()=>{
    const app=mounted();
    try{
        await app.started.promise;app.event('GENERATION_STARTED','normal',{},false);
        app.parsed.resolve({notes:[]});await nextTask();
        assert.deepEqual(app.calls,['提取']);
        app.event('GENERATION_ENDED');
        await app.saved.promise;
        assert.deepEqual(app.calls,['提取','核证']);
        assert.equal(Object.values(app.ctx.chatMetadata[NS].records)[0].status,'done');
    }finally{app.close();}
});
test('切换聊天作废已发出的后台提取，旧返回不会写进新聊天',{timeout:5500},async()=>{
    const app=mounted();
    try{
        const signal=await app.started.promise;
        app.ctx.chatMetadata={[NS]:newSession()};app.ctx.chat=[{name:'芦青',mes:'新一幕。'}];app.event('CHAT_CHANGED');
        assert.ok(signal.aborted);
        app.parsed.resolve({notes:[]});await nextTask();
        assert.deepEqual(app.calls,['提取']);assert.deepEqual(app.ctx.chatMetadata[NS].records,{});
    }finally{app.close();}
});
