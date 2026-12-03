import assert from 'node:assert/strict';
import test from 'node:test';
import {storyStore} from '../src/store.js';
import {immediateScene} from '../src/exchange.js';
import {sourceAllows,shownMaterial} from '../src/attribution.js';
import {candidateContext,storyPrompt} from '../src/context.js';
import {chatMap} from '../src/chat-map.js';
import {perspective} from '../src/perspective.js';

test('unavailable optional reader still permits a role reply with verified evidence',async()=>{
    const c={name1:'小禾',name2:'芦青',chatMetadata:{},getCurrentChatId:()=>'reader down',
        chat:[{name:'芦青',mes:'雨点落在铜盘上。芦青只对小禾说：“花开了。”',extra:{}}]};
    const store=storyStore(()=>c);store.begin();
    let calls=0;
    const view=perspective(store,{context:()=>c,inject(){},ask:async()=>{calls++;throw Error('no custom endpoint');}});
    await view.prepare(c.name2,Infinity,null,new AbortController().signal);
    assert.ok(calls>0);
    const turn=view.begin(false,c.name2,c.name2);turn.project(c.chat,null);
    turn.commit([{role:'system',content:turn.setup.turnWriting}]);
    assert.equal(view.trace().reading.localOnly,true);
});

test('existing chat maps come from named player image uploads on the same host',()=>{
    const origin='http://localhost:8080', url='/user/images/角色/42.png';
    const row=(url,title='世界地图.png')=>({is_user:true,mes:'',extra:{media:[{type:'image',source:'upload',url,title}]}});
    const saved=row(url);
    assert.equal(decodeURI(chatMap([saved],origin)),url);
    assert.equal(chatMap([row('https://elsewhere.example/map.png')],origin),'');
    assert.equal(chatMap([row('/api/user/asset.png')],origin),'');
    assert.equal(chatMap([{...saved,is_user:false}],origin),'');
    assert.equal(chatMap([{...saved,is_hidden:true}],origin),'');
    assert.equal(chatMap([row(url,'合照.png')],origin),'');
    assert.equal(decodeURI(chatMap([{...row(url,'42.png'),mes:'地图：一楼'}],origin)),url);
});

test('a user map and manually placed labels stay out of both generation packets',async()=>{
    const c={name1:'迟烟',name2:'槐青',chatMetadata:{},getCurrentChatId:()=>'local board',
        getTokenCountAsync:async()=>10,getCharacterCardFields:()=>({}),
        chat:[{name:'槐青',mes:'候车室的门敞着。',extra:{}}]};
    const store=storyStore(()=>c);store.begin();
    const marker='LOCAL-BOARD-PRIVATE-FIXTURE';
    store.current().mapBoard={image:'data:image/png;base64,'+marker,anchors:[{label:marker}]};
    const snapshot=store.snapshot();
    assert.ok(!JSON.stringify(await candidateContext(c,snapshot,false)).includes(marker));
    assert.ok(!storyPrompt(snapshot,store.current(),c.name2).includes(marker));
});

test('a displayed note retains its audience and cannot turn remembered dialogue into a sighting',()=>{
    const row={name:'记录员',text:'阿织当面拿给迟烟看：“封条是蓝色的。”'};
    const shown=shownMaterial(row)[0];
    assert.deepEqual(shown.known,['阿织','迟烟']);
    assert.ok(sourceAllows(row,'迟烟',row.text.indexOf('封条'),2));
    assert.equal(sourceAllows(row,'记录员',row.text.indexOf('封条'),2),false);
    assert.deepEqual(shownMaterial({name:'芦青',text:'“我记得。阿织当面拿给迟烟看：「封条是蓝色的。」”'}),[]);
});

test('simple first-person movement belongs only to the author until another viewpoint has evidence',async()=>{
    const c={name1:'小禾',name2:'芦青',chatMetadata:{},getCurrentChatId:()=>'two views',
        chat:[{name:'芦青',mes:'我拿起铜钥匙。',extra:{}}]};
    const store=storyStore(()=>c);store.begin();
    let calls=0;
    const ask=async()=>{calls++;return {spans:[],unseenFloors:[0]};};
    await store.prepareScene('芦青',Infinity,null,ask,()=>{});
    assert.equal(calls,0);
    assert.ok(immediateScene(store.snapshot(),'芦青','小禾','芦青').some(n=>n.quote==='我拿起铜钥匙。'));
    await store.prepareScene('小禾',Infinity,null,ask,()=>{});
    assert.equal(calls,1);
    assert.ok(!immediateScene(store.snapshot(),'小禾','小禾','芦青').some(n=>n.quote==='我拿起铜钥匙。'));
});

test('a witnessed route is locally available; a later question can still read unrelated prose',async()=>{
    const c={name1:'迟烟',name2:'槐青',chatMetadata:{},getCurrentChatId:()=>'route fixture',
        chat:[{name:'槐青',is_user:false,mes:'迟烟和槐青从药铺后门穿过东巷，到达青石码头。阿织戴着一枚白色徽章。',extra:{}}]};
    const store=storyStore(()=>c);
    store.begin();
    const packets=[];
    const ask=async (_system,data)=>{
        packets.push(data);
        const piece=data.sources[0].parts.find(p=>p.text.includes('徽章'));
        return {spans:piece?[{part:piece.part,kind:'行动',subject:'阿织'}]:[],unseenFloors:[]};
    };
    const read=query=>store.prepareScene(c.name1,Infinity,null,ask,()=>{},query);
    await read('怎么沿原路返回药铺？');
    assert.equal(packets.length,0);
    const scene=()=>immediateScene(store.snapshot(),c.name1,c.name1,c.name2);
    assert.ok(scene().some(n=>n.spatial?.via==='东巷'));
    await read('阿织戴着什么？');
    assert.equal(packets.length,1);
    assert.ok(scene().some(n=>n.quote.includes('徽章')));
    await read('阿织戴着什么？');
    assert.equal(packets.length,1);
    c.chat[0].mes='迟烟和槐青从药铺后门穿过东巷，到达青石码头。阿织戴着一枚黑色徽章。';
    store.reconcile(0);
    assert.ok(!scene().some(n=>n.quote.includes('白色')));
    await read('阿织戴着什么？');
    assert.equal(packets.length,2);
    assert.ok(scene().some(n=>n.quote.includes('黑色')));
});

test('the map updates on explicit movement before a memory request and drops an edited destination',()=>{
    const actor='芦青',player='小禾';
    const c={name1:player,name2:actor,chatMetadata:{},getCurrentChatId:()=>'live map',
        chat:[{name:actor,mes:'芦青和小禾从前厅穿过长廊，到达中庭。',extra:{}}]};
    const store=storyStore(()=>c);store.begin();
    const locations=who=>store.locations(who).groups.find(g=>g.title==='当前位置')?.items||[];
    assert.ok(locations(player).some(n=>n.subject===player && n.spatial.place==='中庭'));
    assert.ok(!locations('未在场者').length);
    c.chat[0].mes='芦青和小禾从前厅穿过长廊，到达后院。';store.reconcile(0);
    assert.ok(locations(player).some(n=>n.subject===player && n.spatial.place==='后院'));
    assert.ok(!JSON.stringify(store.locations(player)).includes('中庭'));
    c.chat.push({name:player,is_user:true,mes:'我离开了后院。',extra:{}});
    store.reconcile(1);
    assert.ok(!locations(player).some(n=>n.subject===player));
});
