import assert from 'node:assert/strict';
import test from 'node:test';
import {storyStore} from '../src/store.js';
import {candidateContext,bodyIntent} from '../src/context.js';
import {perspective} from '../src/perspective.js';
import {immediateScene} from '../src/exchange.js';
import {extract,validateNotes} from '../src/memory.js';
import {spokenInput} from '../src/attribution.js';

function story(player,actor,rows) {
    const c={name1:player,name2:actor,getCurrentChatId:()=>'evidence',chatMetadata:{},
        chat:rows.map(([name,mes])=>({name,mes,extra:{},is_user:name===player})),getTokenCountAsync:async()=>20};
    const store=storyStore(()=>c);
    store.begin();
    return {c,store};
}
const cases=[
    {label:'中文',player:'小禾',actor:'芦青',door:'候车室的门敞着。',handoff:'小禾把铜钥匙交到芦青手里。',
        ask:'初次见面，在门口我把铜钥匙交给了谁？',state:'初次见面时，门是开着的吗？'},
    {label:'English',player:'Rowan',actor:'Mira',door:'The station door was open.',handoff:'Rowan handed the brass key to Mira.',
        ask:'When we first met by the station door, who did I hand the brass key to?',state:'When we first met, was the station door open?'},
    {label:'mixed',player:'Rowan',actor:'Mira',door:'The station door was open.',handoff:'Rowan handed the brass key to Mira.',
        ask:'初次见面，在 station door 我把 brass key 交给了谁？',state:'第一次见面，站台的门是开着的吗？'},
];
for(const example of cases) test('opening recall selects the witnessed relation · '+example.label,async()=>{
    const {player,actor,door,handoff,ask,state}=example;
    const {store,c}=story(player,actor,[[actor,door+' '+handoff],[player,'…'],[actor,'…'],[player,'…'],[actor,'…'],[player,ask]]);
    const role=()=>{const turn=perspective(store,{context:()=>c,inject(){}}).begin();
        turn.project(c.chat,c.chat.at(-1));return turn.setup.terms;};
    assert.equal(bodyIntent(ask),'recipient');
    assert.ok(role().includes(handoff.replace(/[.。]$/u,'')),role());
    assert.ok(!role().includes(door));
    const packet=await candidateContext(c,store.snapshot(),false,ask);
    assert.ok(packet.current.some(n=>n.floor===0 && n.quote.includes(handoff.replace(/[.。]$/u,''))));
    c.chat.at(-1).mes=state;store.reconcile(c.chat.length-1);
    assert.ok(role().includes(door));assert.ok(!role().includes(handoff));
});

test('a partial reading retries only unresolved pieces; another viewer and changed text have independent receipts',async()=>{
    const {store,c}=story('Linn','Mira',[['Mira','A bronze bell rang. A paper pinwheel spun.']]);
    const calls=[];
    const ask=async(prompt,data)=>{
        calls.push({prompt,parts:data.sources.flatMap(r=>r.parts)});
        const part=calls.at(-1).parts[0];
        return {spans:[{part:part.part,kind:'event',subject:'Mira'}]};
    };
    const read=who=>store.prepareScene(who,Infinity,null,ask,()=>{});
    await read('Linn'); await read('Linn'); await read('Linn');
    assert.equal(calls.length,2);
    assert.deepEqual(calls[1].parts.map(p=>p.text),['A paper pinwheel spun.']);
    assert.ok(calls.every(v=>v.prompt.includes('viewer') && !v.prompt.includes('最新两楼')));
    const seen=who=>immediateScene(store.snapshot(),who,c.name1,c.name2).map(n=>n.quote);
    assert.deepEqual(seen('Linn'),['A bronze bell rang.','A paper pinwheel spun.']);
    await read('Mira');assert.equal(calls.length,3);
    c.chat[0].mes='A silver whistle sounded.';store.reconcile(0);
    assert.deepEqual(seen('Linn'),[]);await read('Linn');
    assert.deepEqual(seen('Linn'),['A silver whistle sounded.']);
});

test('concurrent requests share a reader for the same viewpoint and revision',async()=>{
    const {store}=story('Linn','Mira',[['Mira','A paper pinwheel spun.']]);
    let release,started=0;
    const ask=async(_,data)=>{started++;await new Promise(resolve=>release=resolve);
        return {spans:[{part:data.sources[0].parts[0].part,kind:'行动',subject:'Mira'}]};};
    const read=()=>store.prepareScene('Linn',Infinity,null,ask,()=>{});
    const one=read(),two=read();await Promise.resolve();
    assert.equal(started,1);release();await Promise.all([one,two]);
    await read();assert.equal(started,1);
});

test('ordinary addressed exchanges remain available in the current scene without promotion',async()=>{
    for (const [viewer,actor,text,quote] of [['小禾','芦青','芦青对小禾说：“今天的茶还热吗？”','今天的茶还热吗？'],
        ['Linn','Mira','Mira said to Linn, "Is the tea still warm?"','Is the tea still warm?']]) {
        const {store}=story(viewer,actor,[[actor,text]]);
        const result=await extract(async()=>({notes:[]}),[],store.rows(),[],()=>{});
        assert.ok(!result.notes.some(n=>n.kind==='发言'));
        await store.prepareScene(viewer,Infinity,null,async()=>({spans:[]}),()=>{});
        assert.ok(immediateScene(store.snapshot(),viewer,viewer,actor).some(n=>n.quote===quote));
    }
});

test('a directly written private thought does not acquire an unrelated retrieved premise when dependencies are omitted',async()=>{
    const {store}=story('小禾','芦青',[['芦青','开场。'],['小禾','停一下。'],['芦青','晚照独自记下门牌。'],['小禾','小禾停下脚步。'],['芦青','芦青心想：门上的泥点也许是信使留下的。']]);
    const [, ,old,,current]=store.rows();
    const [prior]=validateNotes({notes:[{source:old.id,kind:'经历',mode:'event',subject:'晚照',known:['晚照'],knowledge:'直接见闻',quote:old.text,value:old.text,dependsOn:[]}]},[old]);
    store.commit(store.token(old),{status:'done',notes:[prior]});
    const ask=async(_,data)=>data.notes?{keep:data.notes.map(n=>n.checkId)}:{notes:[{source:'S2',kind:'判断',mode:'state',subject:'芦青',known:['芦青'],knowledge:'猜测',quote:'门上的泥点也许是信使留下的。',value:'芦青猜测泥点是信使留下的。',slot:'泥点来源'}]};
    const record=await extract(ask,[],store.sources(current),[prior],()=>{});
    store.commit(store.token(current),{status:'done',...record});
    const note=record.notes.find(n=>n.kind==='判断');
    assert.ok(note);assert.deepEqual(note.dependsOn,[]);
    assert.equal(store.snapshot().visible(note.id,'芦青'),true);
    assert.equal(store.snapshot().visible(note.id,'晚照'),false);
});

test('a late result after editing never replaces the new floor; a failed second read keeps its first source',async()=>{
    const {store,c}=story('Linn','Mira',[['Mira','A paper pinwheel spun.'],['Linn','Rain fell.'],['Mira','An iron bell rang.']]);
    let follow=0;
    const read=ask=>store.prepareScene('Linn',Infinity,null,ask,()=>{});
    await assert.rejects(read(async(_,data)=>{
        if(++follow===2) throw Error('interrupted');
        const floor=data.sources.find(r=>r.floor===0);
        return {spans:[{part:floor.parts[0].part,kind:'action',subject:'Linn'}]};
    }),/interrupted/);
    assert.ok(immediateScene(store.snapshot(),'Linn','Linn','Mira').some(n=>n.quote==='A paper pinwheel spun.'));
    let release,packet;
    const delayed=read(async(_,data)=>{packet=data;await new Promise(done=>release=done);
        return {spans:data.sources.flatMap(r=>r.parts.map(p=>({part:p.part,kind:'action',subject:'Linn'})))};});
    assert.ok(packet.sources.every(r=>r.floor!==0));
    c.chat[2].mes='A silver whistle sounded.';store.reconcile(2);release();await delayed;
    assert.ok(!immediateScene(store.snapshot(),'Linn','Linn','Mira').some(n=>n.quote==='An iron bell rang.'));
    await read(async(_,d)=>({spans:d.sources.flatMap(r=>r.parts.map(p=>({part:p.part,kind:'action',subject:'Linn'})))}));
    assert.ok(immediateScene(store.snapshot(),'Linn','Linn','Mira').some(n=>n.quote==='A silver whistle sounded.'));
});

test('an aborted subscriber leaves the owner running, and an aborted owner permits the second reader to finish',async()=>{
    for (const stopOwner of [false,true]) {
        const {store}=story('Linn','Mira',[['Mira','A bronze bell rang.']]);
        const controllers=[new AbortController(),new AbortController()];
        let release,calls=0;
        const start=i=>{
            const signal=controllers[i].signal, guard=()=>signal.throwIfAborted();guard.signal=signal;
            return store.prepareScene('Linn',Infinity,null,async(_,data)=>{
                calls++;
                if(!i) await new Promise((finish,fail)=>{release=finish;signal.addEventListener('abort',()=>fail(signal.reason),{once:true});});
                return {spans:[{part:data.sources[0].parts[0].part,kind:'action',subject:'Linn'}]};
            },guard);
        };
        const first=start(0),second=start(1);controllers[stopOwner?0:1].abort();
        if(stopOwner) {await assert.rejects(first,{name:'AbortError'});await second;}
        else {await assert.rejects(second,{name:'AbortError'});release();await first;}
        assert.equal(calls,stopOwner?2:1);
        assert.ok(immediateScene(store.snapshot(),'Linn','Linn','Mira').some(n=>n.quote.includes('bronze bell')));
    }
});

test('English memory requests use one instruction language, normalize schema and preserve original quotes',async()=>{
    const {store}=story('Rowan','Mira',[['Mira','Mira saw a broken axle on the cart.']]);
    const prompts=[];
    const result=await extract(async(prompt,data)=>{
        prompts.push(prompt);
        if(data.notes) {
            assert.equal(data.notes[0].kind,'experience');return {keep:['N1']};
        }
        return {notes:[{source:'S1',kind:'experience',mode:'event',subject:'Mira',known:['Mira'],
            value:'She saw the broken axle.',quote:'Mira saw a broken axle on the cart.',knowledge:'firsthand',impact:'progress'}]};
    },[],store.rows(),[],()=>{});
    assert.equal(prompts.length,2);assert.ok(prompts.every(p=>!/\p{Script=Han}/u.test(p)));
    const [evidence]=result.notes;assert.equal(evidence.kind,'经历');assert.equal(evidence.knowledge,'直接见闻');
    const original=store.rows()[0].text;
    assert.equal(original.slice(evidence.quoteStart,evidence.quoteStart+evidence.quote.length),evidence.quote);
});

test('private English material is absent from another viewer’s reader even without quotation marks',async()=>{
    const text='Mira whispered to Linn: The red seal is false.\nOrr thought: The blue seal is real.\nThe window rattled.';
    const {store}=story('Linn','Mira',[['Mira',text]]);
    assert.ok(!spokenInput(text,'Mira','Orr').includes('red seal'));
    assert.ok(!spokenInput(text,'Mira','Linn').includes('blue seal'));
    let sent='';
    await store.prepareScene('visitor',Infinity,null,async(_,data)=>{sent+=JSON.stringify(data);return {spans:[]};},()=>{});
    assert.ok(sent.includes('window rattled'));assert.doesNotMatch(sent,/red seal|blue seal/);
});
