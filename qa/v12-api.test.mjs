import test from 'node:test';
import assert from 'node:assert/strict';
import {apiEndpoint,saveTaskApi,taskApiSettings,taskApiConnection,requestCustomCompletion} from '../src/custom-api.js';

const account=()=>({extensionSettings:{storyleaf:{uiLanguage:'en'}},getRequestHeaders:()=>({'X-CSRF-Token':'host-only'})});
const inputs={mode:'custom',url:'https://writing.example/v1/',model:'fixture-model',key:'fixture-only'};
const rows=[{role:'user',content:'A synthetic example.'}];
const reply=()=>Response.json({choices:[{message:{content:'{}'}}],usage:{total_tokens:7,extra:'server text'}});
test('fresh accounts use the host. Only URL, model and authentication mode persist',()=>{
    const c=account();
    assert.equal(taskApiConnection(c),null);
    saveTaskApi(c,inputs);
    assert.equal(taskApiSettings(c).url,'https://writing.example/v1/chat/completions');
    assert.doesNotMatch(JSON.stringify(c.extensionSettings),/fixture-only/);
    const reload={extensionSettings:structuredClone(c.extensionSettings)};
    assert.throws(()=>taskApiConnection(reload),/Re-enter/);
    assert.throws(()=>saveTaskApi(c,{...inputs,url:'https://other.example/v1',key:''}),/Re-enter/);
    saveTaskApi(c,{mode:'host'});
    assert.equal(taskApiConnection(c),null);
    assert.throws(()=>saveTaskApi(c,{...inputs,key:''}),/Re-enter/);
});
test('the custom URL is unambiguous and existing completion paths work',()=>{
    const c=account();
    assert.equal(apiEndpoint('http://127.0.0.1:8000/v1',c),'http://127.0.0.1:8000/v1/chat/completions');
    assert.equal(apiEndpoint('https://writing.example/chat/completions/',c),'https://writing.example/chat/completions');
    for(const url of ['https://a:b@writing.example/v1','http://writing.example/v1','file:///tmp/x','https://server.example/v1?k=x','https://server.example/v1#junk'])
        assert.throws(()=>apiEndpoint(url,c));
});
test('browser transport sends only the selected endpoint key, never a host header or provider override',async()=>{
    const c=account();saveTaskApi(c,inputs);
    let seen;
    const result=await requestCustomCompletion(c,taskApiConnection(c),rows,97,undefined,{native:false,send:async(url,init)=>{
        seen={url,init};return reply();
    }});
    assert.deepEqual(result.usage,{total_tokens:7});
    assert.equal(seen.url,'https://writing.example/v1/chat/completions');
    assert.equal(seen.init.redirect,'error');assert.equal(seen.init.credentials,'omit');
    assert.deepEqual(seen.init.headers,{'Content-Type':'application/json',Authorization:'Bearer fixture-only'});
    assert.deepEqual(JSON.parse(seen.init.body),{model:'fixture-model',messages:rows,stream:false,max_tokens:97});
});
test('the verified native route uses the account-specific request key, without ambient provider settings',async()=>{
    const c=account();saveTaskApi(c,inputs);
    await requestCustomCompletion(c,taskApiConnection(c),rows,97,undefined,{native:true,send:async(url,init)=>{
        assert.equal(url,'/api/backends/chat-completions/generate');
        assert.deepEqual(init.headers,{'X-CSRF-Token':'host-only'});
        const dto=JSON.parse(init.body);
        assert.equal(dto.reverse_proxy,'https://writing.example/v1');assert.equal(dto.proxy_password,'fixture-only');
        assert.equal(dto.chat_completion_source,'openai');assert.equal(dto.secret_id,undefined);return reply();
    }});
});
test('official Flash uses the native DeepSeek wire builder and the independent endpoint credential',async()=>{
    const c=account();saveTaskApi(c,{...inputs,url:'https://api.deepseek.com/v1',model:'deepseek-flash'});
    for(const native of [false,true]) {
        await requestCustomCompletion(c,taskApiConnection(c),rows,120,undefined,{native,send:async(url,init)=>{
            const dto=JSON.parse(init.body);
            assert.deepEqual(dto.thinking,{type:'disabled'});
            if (native) {
                assert.equal(dto.chat_completion_source,'deepseek');assert.equal(dto.include_reasoning,false);
                assert.equal(dto.reverse_proxy,'https://api.deepseek.com/v1');assert.equal(dto.proxy_password,inputs.key);
            } else {
                assert.equal(dto.include_reasoning,undefined);assert.equal(dto.proxy_password,undefined);
                assert.equal(url,'https://api.deepseek.com/v1/chat/completions');
            }
            return reply();
        }});
    }
});
test('failures only yield a fixed description and never replay through another endpoint',async()=>{
    const c=account();saveTaskApi(c,inputs);
    for (const response of [()=>{throw Error(inputs.key);},()=>Response.json({error:{message:inputs.key}}),()=>new Response(inputs.key,{status:401})]) {
        let calls=0;
        await assert.rejects(requestCustomCompletion(c,taskApiConnection(c),rows,100,undefined,{native:false,
            send:()=>{calls++;return response();}}),error=>!error.message.includes(inputs.key));
        assert.equal(calls,1);
    }
    const stale=taskApiConnection(c);
    saveTaskApi(c,{...inputs,url:'https://other.example/v1',key:'',anonymous:true});
    let calls=0;
    await assert.rejects(requestCustomCompletion(c,stale,rows,97,undefined,{native:false,send:()=>{calls++;}}),/changed/);
    assert.equal(calls,0);
    await requestCustomCompletion(c,taskApiConnection(c),rows,97,undefined,{native:false,send:(_url,init)=>{
        assert.equal(init.headers.Authorization,undefined);return reply();
    }});
});
test('pre-aborted custom work cannot send a request',async()=>{
    const c=account();saveTaskApi(c,inputs);
    const stop=new AbortController();stop.abort();
    let calls=0;
    await assert.rejects(requestCustomCompletion(c,taskApiConnection(c),rows,97,stop.signal,{native:false,send:()=>calls++}),{name:'AbortError'});
    assert.equal(calls,0);
});
