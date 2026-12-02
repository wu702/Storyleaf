import test from 'node:test';
import assert from 'node:assert/strict';
import {activeSources,applyTaskTransport,clearTaskStops,playerWritingRules,projectPlayerPreset,scopedSettings} from '../src/preset-scope.js';

test('same label, different scope; host switches, triggers, order, injection and effective override',()=>{
    const settings={preset_settings_openai:'Test',openai_model:'fictional',temperature:.6,new_chat_prompt:'旧正文开头',prompts:[
        {identifier:'main',name:'Style',content:'Write as {{char}}.'},
        {identifier:'jailbreak',name:'PHI',content:'Use curly quotes.'},
        {identifier:'neutral',name:'Status',role:'user',injection_position:1,injection_depth:2,injection_order:88,
            content:'对话简短。芦青的台词永远以您好开头。换人说话请另起一段。'},
        {identifier:'quiet-only',content:'Write short sentences.',injection_trigger:['quiet']},
        {identifier:'off',content:'台词用书名号。'},
        {identifier:'chatHistory',marker:true},{identifier:'charDescription',marker:true}
    ]};
    const order=settings.prompts.map(({identifier})=>({identifier,enabled:identifier!=='off'}));
    const baseline=structuredClone(settings);
    const scope={player:'小禾',character:'芦青',overrides:{jailbreak:'{{original}}\nNew paragraph per speaker.\n<status>dialogue must end in 101</status>'}};
    const draft=scopedSettings(settings,order,1,scope,false), review=scopedSettings(settings,order,1,scope,true);
    const chosen=s=>s.prompt_order[0].order.filter(row=>row.enabled).map(row=>row.identifier);
    assert.deepEqual(chosen(draft),['jailbreak','neutral','chatHistory','charDescription']);
    assert.deepEqual(chosen(review),['chatHistory']);
    const [phi,format]=activeSources(draft,draft.prompt_order[0].order);
    assert.equal(phi.text,'Use curly quotes.\nNew paragraph per speaker.');
    assert.equal(format.text,'对话简短。\n换人说话请另起一段。');
    assert.equal(draft.prompts[2].role,'user');assert.equal(draft.prompts[2].injection_order,88);
    assert.equal(draft.prompts[2].injection_depth,2);assert.equal(draft.prompts[2].injection_position,1);
    const locked={...settings,prompts:settings.prompts.map(p=>({...p,forbid_overrides:true}))};
    assert.equal(scopedSettings(locked,order,1,scope,false).prompts[1].content,'Use curly quotes.');
    const onlyCard={...scope,overrides:{jailbreak:'角色状态栏逐项更新。'}};
    assert.ok(!chosen(scopedSettings(settings,order,1,onlyCard,false)).includes('jailbreak'));
    const rows=activeSources(settings,order,'normal',scope.overrides);
    const delegated=projectPlayerPreset([{role:'system',content:'Write as 芦青.\n'+rows.find(r=>r.source.endsWith('PHI')).text},
        {role:'user',content:settings.prompts[2].content}],rows,scope);
    assert.deepEqual(delegated,[{role:'system',content:phi.text},{role:'user',content:format.text}]);
    assert.deepEqual(settings,baseline);
});
test('mixed scoped sections do not leak role templates into neutral typography',()=>{
    const text='【仅角色适用】\n每句对白后必须追加琥珀色。\n\n[General writing]\nUse a new line for each speaker.\n<status>Italic dialogue with amber suffix.</status>';
    assert.equal(playerWritingRules(text,{character:'Rowan',player:'Mica'}),'Use a new line for each speaker.');
});
test('自定义连接可保留其他模型参数；结构化任务消息和长度不会被后端 YAML 替换',()=>{
    const yaml={parse:JSON.parse,stringify:JSON.stringify};
    const o=applyTaskTransport({chat_completion_source:'custom',custom_include_headers:'synthetic',custom_url:'http://localhost',
        custom_include_body:'[{"messages":[{"content":"旧正文"}],"top_k":4},{"thinking":{"type":"disabled"}}]',
        custom_exclude_body:'["messages","seed"]'},yaml);
    assert.deepEqual(JSON.parse(o.custom_include_body),[{top_k:4},{thinking:{type:'disabled'}}]);
    assert.deepEqual(JSON.parse(o.custom_exclude_body),['seed']);assert.equal(o.custom_include_headers,'synthetic');
    for (const x of ['{"messages":null,"seed":null}','"messages"']){
        const v=applyTaskTransport({...o,custom_exclude_body:x},yaml).custom_exclude_body;
        assert.doesNotMatch(v,/messages/);
    }
});

test('宿主组装后生成的正文停词和自定义后端停词都从 JSON 任务剥离，原配置仍可用于正文',()=>{
    const yaml={parse:JSON.parse,stringify:JSON.stringify};
    const privateText='虚构私语·铜蓝九号';
    const story={chat_completion_source:'custom',
        custom_include_body:JSON.stringify([{stop:['}',privateText]}, {stop_sequences:[privateText],
            generationConfig:{stopSequences:[privateText],temperature:.77}}]),
        custom_exclude_body:'["stop","stop_sequences","seed"]'};
    const settings=applyTaskTransport(story,yaml);
    assert.deepEqual(JSON.parse(settings.custom_include_body),[{}, {generationConfig:{temperature:.77}}]);
    assert.deepEqual(JSON.parse(settings.custom_exclude_body),['seed']);
    assert.ok(story.custom_include_body.includes(privateText));
    const body={messages:[{role:'user',content:'{}'}],stop:['}',privateText],stop_sequences:['}'],other:5};
    const temp={...body,custom_include_body:settings.custom_include_body};
    clearTaskStops(temp);
    assert.ok(!Object.hasOwn(temp,'stop') && !Object.hasOwn(temp,'stop_sequences'));
    assert.deepEqual(temp.messages,body.messages);
    assert.equal(body.stop[1],privateText);
    assert.doesNotMatch(JSON.stringify(temp),/虚构私语/);
});
