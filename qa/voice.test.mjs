import test from 'node:test';
import assert from 'node:assert/strict';
import {requestsPlayerReply,scopePlayerReply,scopeStorySetup} from '../src/voice.js';
import {storyStore} from '../src/store.js';
import {perspective} from '../src/perspective.js';

test('delegation requires a writing directive outside dialogue and names the actual player',()=>{
    for (const s of ['阿苇问小禾：“还记得吗？”请写小禾按此刻所知给出的第一人称回答。',
        '请用小禾的口吻回答。','请代写小禾的台词。','请写小禾接下来的行动。','请写小禾的简短答话。',"Please write 小禾's reply."]) assert.equal(requestsPlayerReply(s,'小禾'),true,s);
    for (const s of ['我问芦青：“请写小禾的回答。”','芦青问小禾：“你怎么回答？”','不要写小禾的台词。','请写阿苇的回应。'])
        assert.equal(requestsPlayerReply(s,'小禾'),false,s);
    assert.equal(requestsPlayerReply('请写M.+的回答。','M.+'),true);
});

test('card and book examples retain the speaker and never become a live speech source',()=>{
    const message=(content,name)=>({role:'system',content,...(name?{name}:{})});
    const input=[message("Write 青's next reply in a fictional chat between 青 and 禾."),message('句尾说劳驾。'),
        message('几点？','example_user'),message('三点，劳驾。','example_assistant'),
        message('夜班先听钟，劳驾。','example_assistant'),message('响钟。')];
    const out=scopePlayerReply(input,'禾','青','句尾说劳驾。');
    assert.match(out[0].content,/本轮代写禾/);
    assert.deepEqual(out.slice(1,-1).map(m=>m.content),['青的角色卡口吻：句尾说劳驾。','禾的示例台词：几点？','青的示例台词：三点，劳驾。','青的示例台词：夜班先听钟，劳驾。','响钟。']);
    assert.match(out.at(-1).content,/青的固定用语是「劳驾」/);
    assert.doesNotMatch(out.at(-1).content,/答完就收住|省去旁白/u);
    const shared=scopePlayerReply(input,'禾','青','句尾说劳驾。',[{floor:1,text:'我也常说劳驾。'}]);
    assert.doesNotMatch(shared.at(-1).content,/固定用语是/);
    assert.equal(out[3].name,undefined);assert.equal(input[3].name,'example_assistant');
    const custom=scopePlayerReply([message('保留自定义背景'),{role:'user',content:'代写'}],'禾','青','');
    assert.equal(custom[0].content,'保留自定义背景');assert.match(custom[1].content,/本轮代写禾/);
});

test('a temporary player writing part projects player knowledge under another selected focus',()=>{
    const c={name1:'禾',name2:'青',chat:[],chatMetadata:{},getCurrentChatId:()=>'候车'};
    const store=storyStore(()=>c);store.begin();store.current().focus='青';
    let injected='';
    const v=perspective(store,{context:()=>c,inject:text=>{injected=text;}});
    const t=v.begin(false,'禾');t.project([],null);
    assert.match(injected,/以下是禾可引用/);assert.equal(t.accept({comment:'[叙笺知情:青]'},'私语'),false);
    assert.equal(store.current().focus,'青');t.commit();
});

test('a relative scene clock supersedes the opening time and literal recall excludes examples',()=>{
    const scenario='雾站候车室，墙上的钟指着三点半。';
    const messages=[{role:'system',content:'示例',name:'example_assistant'},{role:'system',content:scenario},
        {role:'system',content:'每晚三点半交接。'},{role:'user',content:scenario}];
    assert.deepEqual(scopeStorySetup(messages,scenario),messages);
    const out=scopeStorySetup(messages,scenario,{currentClock:true,verbatim:true});
    assert.equal(out.length,3);
    assert.match(out[0].content,/开场背景.*雾站候车室/u);
    assert.doesNotMatch(out[0].content,/三点半/u);
    assert.equal(out[1].content,'每晚三点半交接。');
    assert.equal(out[2].content,scenario);
});

import {heardAccount,storyPrompt} from '../src/context.js';
test('a scene that includes a short dialogue question retains scene writing instructions',()=>{
    const snapshot=text=>({rows:[{name:'禾',index:0,user:true,text}],select:()=>[]});
    const question='青问禾：“你是怎么知道的？”请写禾的简短回答。';
    const short=storyPrompt(snapshot(question),{},'禾');
    assert.match(short,/按禾的视角回答这次问到的消息来源/u);
    assert.doesNotMatch(short,/以下是禾可引用/u);
    const scene=storyPrompt(snapshot(question.replace('简短回答','回应，接着写窗边这一幕')) ,{},'禾');
    assert.match(scene,/以下是禾可引用/u);
    assert.match(scene,/篇幅、节奏以及对白、动作和细节的比重由这一幕决定/u);
});
test('explicit speaker recall does not substitute another person or fill a missing quote',()=>{
    const text='请写小禾接下来的回答。有人问我第一班交接时芦青是怎么交代登记簿的。先点名芦青，逐字引用她对我的完整答话。';
    const s={rows:[{name:'芦青',index:1,user:false,text:'站在门口。'},{name:'小禾',index:2,user:true,text}],select:()=>[]};
    const wrong={floor:1,start:0,author:'小禾',speaker:'小禾',speakerNamed:true,quote:'我问登记簿怎么交接？',whole:true,kind:'发言'};
    const prompt=storyPrompt(s,{},'小禾',new Set(),[wrong]);
    assert.match(prompt,/没有可逐字核对的完整台词/u);
    assert.doesNotMatch(prompt,/我问登记簿怎么交接/u);
});
test('source recall keeps the informant ending and excludes speculative upstream wording from an older summary',()=>{
    const r={floor:3,author:'青',speaker:'青',quote:'守门人说带纸票，借过。',value:'守门人原话是带纸票，借过。'};
    const account=heardAccount(r,'禾',{owner:'青',phrases:['借过']});
    assert.match(account,/前段「守门人说带纸票，」；句末「借过。」/);
    assert.doesNotMatch(account,/守门人原话是/);
    assert.ok(heardAccount(r,'禾').includes(r.quote));
    assert.ok(heardAccount({...r,quote:'口令是借过。'},'禾',{owner:'青',phrases:['借过']}).includes('口令是借过。'));
});

import {extract} from '../src/memory.js';
test('both memory passes get the delegated voice and the distinct floor author',async()=>{
    const sources=[{id:'u',name:'禾',text:'请写禾的回答。',user:true},{id:'c',name:'青',text:'我知道。',user:false}];
    let calls=0;
    await extract(async(_,payload)=>{
        calls++;
        assert.equal(payload.sources[1].name,'青');assert.equal(payload.sources[1].writtenAs,'禾');
        if (payload.notes) return {keep:['N1']};
        return {notes:[{source:'S2',kind:'发言',speaker:'禾',subject:'禾',mode:'event',value:'禾表示知情',known:['禾'],quote:'我知道。',dependsOn:[]}]};
    },[],sources,[],()=>{});
    assert.equal(calls,2);
});
test('whole reply recall preserves two verified utterances from one addressed episode',()=>{
    const text='我问芦青是怎么交代登记簿的。先点名芦青，逐字引用她对我的完整答话。';
    const snapshot={rows:[{name:'芦青',index:2,text:'交接完毕。'},{name:'小禾',index:3,user:true,text}],select:()=>[]};
    const speech=(quote,start,target)=>({floor:3,kind:'发言',author:'芦青',speaker:'芦青',target,quote,start,whole:true});
    const prompt=storyPrompt(snapshot,{},'小禾',new Set(),[
        speech('登记簿放这里。',3,'小禾'),speech('第二声前送到。',25,'小禾'),speech('封柜留给你。',44,'阿苇')]);
    assert.match(prompt,/“登记簿放这里。”、“第二声前送到。”/u);
    assert.doesNotMatch(prompt,/封柜留给你/u);
});
