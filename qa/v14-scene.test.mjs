import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {candidateContext,currentScene} from '../src/context.js';
import {candidates} from '../src/candidates.js';
import {perspective} from '../src/perspective.js';
import {overviewRows} from '../src/map-projection.js';
import {positionConflict} from '../src/scene-locations.js';
import {knownRoutes} from '../src/geography.js';
import {remoteSpeech,spokenInput} from '../src/attribution.js';
import {collectMapSources} from '../src/map-sources.js';

function fixture(player,actor,opening) {
    const message=(name,mes)=>({name,is_user:name===player,mes,extra:{}});
    const context={name1:player,name2:actor,chatMetadata:{},getCurrentChatId:()=>'fictional rooms',
        getTokenCountAsync:async text=>Math.ceil(text.length/2),maxContext:20000,chat:[message(actor,opening)]};
    const store=storyStore(()=>context);store.begin();
    function append(name,text) {context.chat.push(message(name,text));store.reconcile(context.chat.length-1);}
    function edit(index,text) {context.chat[index].mes=text;store.reconcile(index);}
    function inspect(who) {
        const sceneAt=store.snapshot().sceneAt(who),locations=store.locations(who);
        const overview=overviewRows([],who,{sceneAt,locations:locations.groups,atlas:locations.atlas,people:[player,actor]});
        return {sceneAt,locations,here:overview[0].value,present:overview[1].value.split(' · ').filter(Boolean)};
    }
    return {context,store,append,edit,inspect};
}

const scripts=[
    {name:'中文',p:'阿宁',a:'林遥',entry:'玄关',end:'二楼',via:'走廊',opening:'阿宁和林遥一起站在玄关。',
        moved:'林遥留在玄关。我独自穿过走廊，上楼到了二楼。',plan:'林遥留在玄关。我打算独自穿过走廊，上楼到二楼。'},
    {name:'English',p:'Mira',a:'Robin',entry:'entry hall',end:'second floor',via:'corridor',opening:'Mira and Robin stand in the entry hall.',
        moved:'Robin stays in the entry hall. I walk through the corridor alone and go upstairs to the second floor.',
        plan:'Robin stays in the entry hall. I plan to walk through the corridor alone and go upstairs to the second floor.'},
    {name:'混写',p:'小岚',a:'Rowan',entry:'玄关',end:'second floor',via:'corridor',opening:'小岚和 Rowan 一起站在玄关。',
        moved:'Rowan 留在玄关。I walk through the corridor alone and go upstairs to the second floor.',
        plan:'Rowan 留在玄关。I plan to walk through the corridor alone and go upstairs to the second floor.'}
];
for (const f of scripts) test(f.name+' · map/overview, real writing entry points, edit, deletion and chat reopen share position evidence',async()=>{
    const {store,context,append,edit,inspect}=fixture(f.p,f.a,f.opening);
    append(f.p,f.moved);
    let actor=inspect(f.a),player=inspect(f.p);
    assert.deepEqual([actor.here,actor.present,player.here,player.present],[f.entry,[f.a],f.end,[f.p]]);
    assert.equal(actor.sceneAt.lastSeen.find(p=>p.subject===f.p)?.place,f.entry);
    assert.equal(player.sceneAt.lastSeen.find(p=>p.subject===f.a)?.place,f.entry);
    const edges=()=>store.snapshot().spatialEvidence(f.p,'route').filter(r=>r.type==='route');
    assert.deepEqual(new Set(edges().map(r=>r.from+'/'+r.to)),new Set([f.entry+'/'+f.via,f.via+'/'+f.end]));
    assert.ok(!JSON.stringify(store.snapshot().spatialEvidence(f.a,'route')).includes(f.end));
    assert.ok(store.snapshot().spatialEvidence(f.p,'route').some(r=>r.type==='position'&&r.place===f.end&&r.status==='当前所在'&&r.floor===1));
    const packet=await candidateContext(context,store.snapshot(),false);
    assert.deepEqual(packet.sceneLocation.completedJourney,{from:f.entry,through:[f.via],arrived:f.end,sourceFloor:1});
    // Capture the normal draft and independent review packets. Prefilled
    // choices and local fixture replies never stand in for an actual model run.
    const seen=[];
    await candidates(async(_,data)=>{
        seen.push(data);
        return data.cards?{decisions:[{id:1,quote:data.cards[0].body,basis:'new',verdict:'keep',action:'listen',effect:'hear'}]}:
            {cards:[{plan:data.actionPlans[0]?.id,title:'Listen',body:f.name==='中文'?'阿宁停下来，听了听。':'I pause and listen.'}]};
    },packet,{category:'context',direction:'listen',pov:'follow',taskLanguage:f.name==='English'?'en':'zh',writing:{count:'1'}},()=>{});
    assert.ok(seen.length>=2 && seen.every(p=>p.sceneLocation.here.place===f.end));
    let injected='';
    const writer=perspective(store,{context:()=>context,inject:value=>{injected=value;}});
    const draft=writer.begin(false,undefined,f.a);
    const history=draft.project(context.chat,context.chat.at(-1));
    assert.ok(injected.includes(f.entry));
    assert.ok(!JSON.stringify([history,injected,draft.setup.terms]).includes(f.end),'the person who stayed behind must not learn the unseen destination');
    assert.ok(packet.stillVisible(store.snapshot()));
    const revision=store.snapshot().timeline;
    store.referenceLocations();store.locations(f.p,1);store.locations(f.a,0);
    assert.equal(store.snapshot().timeline,revision);
    edit(1,f.plan);assert.equal(packet.stillVisible(store.snapshot()),false);
    const revised=await candidateContext(context,store.snapshot(),false);
    assert.equal(revised.sceneLocation.here.place,f.entry);
    assert.equal(revised.sceneLocation.completedJourney,undefined);
    assert.deepEqual(revised.sceneLocation.plannedOnly.places,[f.via,f.end]);
    assert.deepEqual(edges(),[]);
    assert.deepEqual(new Set(inspect(f.p).present),new Set([f.p,f.a]));
    const next=writer.begin(false,undefined,f.a);next.project(context.chat,context.chat.at(-1));
    assert.ok(injected.includes(f.entry) && !injected.includes(f.end));
    const reopened=storyStore(()=>context);reopened.reset();
    assert.equal(reopened.snapshot().sceneAt(f.p).here.place,f.entry);
    context.chat.splice(1,1);store.reconcile(1,true);
    assert.equal(store.snapshot().sceneAt(f.p).plannedJourney,undefined);
    assert.deepEqual(new Set(inspect(f.a).present),new Set([f.p,f.a]));
});

test('arrival ends at the room noun, a witness stays put, and revising the observation recomputes room objects',()=>{
    const {store,append,edit,inspect}=fixture('沈宁','许禾','沈宁和许禾同在书房。');
    append('沈宁','我来到客厅，把伞搁在桌边。');
    assert.equal(inspect('沈宁').here,'客厅');
    assert.deepEqual(inspect('沈宁').sceneAt.objects.map(o=>[o.name,o.room,o.placement]),[['伞','客厅','桌边']]);
    assert.equal(inspect('许禾').here,'书房');assert.deepEqual(inspect('许禾').sceneAt.objects,[]);
    edit(1,'我来到客厅坐下。');assert.equal(inspect('沈宁').here,'客厅');assert.deepEqual(inspect('沈宁').sceneAt.objects,[]);
    append('许禾','许禾看见阿岚走进客厅。');
    assert.equal(inspect('许禾').here,'书房');
    assert.equal(inspect('许禾').sceneAt.positions.find(p=>p.subject==='阿岚')?.place,'客厅');
    assert.ok(!inspect('许禾').present.includes('阿岚'));
    append('沈宁','沿西墙的沙发。边几下层的遥控器。');
    append('沈宁','我把遥控器放在桌边。');
    assert.deepEqual(inspect('沈宁').sceneAt.objects.filter(o=>o.name==='遥控器').map(o=>o.placement),['桌边']);
    append('沈宁','我把遥控器放回边几下层。');
    assert.deepEqual(inspect('沈宁').sceneAt.objects.filter(o=>o.name==='遥控器').map(o=>[o.placement,o.container]),[['边几下层','边几']]);
    assert.ok(store.locations('沈宁').atlas.nodes.find(n=>n.name==='客厅').objects.some(o=>o.name==='沙发'&&o.position.includes('西墙')));
    assert.ok(!currentScene(store.snapshot(),'许禾','沈宁','许禾').some(r=>r.quote.includes('遥控器')));
});

test('coarse housing, qualified same-name rooms, stale sightings, private/report/remote floors and source replays',()=>{
    const {store,append,edit,inspect}=fixture('柳宁','知夏','柳宁和知夏一起站在温家。');
    assert.equal(inspect('柳宁').here,'温家');
    append('柳宁','我回到我的房间。');
    assert.deepEqual([inspect('柳宁').here,inspect('柳宁').sceneAt.here.building],['柳宁的房间','温家']);
    append('知夏','我回到我的房间。');
    assert.equal(inspect('知夏').here,'知夏的房间');
    append('知夏','我现在在白塔公寓的走廊。');
    append('柳宁','我现在在温家的走廊。');
    assert.deepEqual(inspect('柳宁').present,['柳宁']);
    for(const t of ['听说，柳宁已经来到书房。','我记得，柳宁上楼到了三楼。','电话那头，柳宁走到后院。','“我已经来到码头。”','如果柳宁去过餐厅，就知道答案。','[Storyleaf reference map]\n柳宁来到了镜湖。\n[/Storyleaf reference map]']) append('知夏',t);
    assert.equal(inspect('柳宁').here,'走廊');
    assert.equal(inspect('柳宁').sceneAt.here.building,'温家');
    assert.equal(inspect('知夏').sceneAt.here.building,'白塔公寓');
    store.reset();assert.equal(inspect('柳宁').here,'走廊');
    edit(4,'我打算去温家的走廊。');assert.equal(inspect('柳宁').here,'柳宁的房间');
    append('柳宁','翌日，细雨落下。');
    assert.equal(inspect('柳宁').sceneAt.here,null);
    assert.equal(inspect('柳宁').sceneAt.lastSeen.find(r=>r.subject==='柳宁').place,'柳宁的房间');
});

test('an optimistic reviewer cannot certify starting at an earlier transit point; repair may explicitly travel there',async()=>{
    const {context,store,append}=fixture('Vera','Noor','Vera and Noor stand in the foyer.');
    append('Vera','I walk through the gallery alone and go upstairs to the third floor.');
    const material=await candidateContext(context,store.snapshot(),false,'listen');
    const good='I walk back down from the third floor to the gallery, then stand in the gallery to listen.';
    const bad='I stand in the gallery and listen.';
    const seen=[];
    const result=await candidates(async(prompt,data)=>{
        seen.push({prompt,data});
        if (!data.cards) return {cards:[{plan:data.actionPlans[0]?.id,title:'Listen',body:data.repair?good:bad}]};
        return {decisions:[{id:1,quote:data.cards[0].body,basis:'new',verdict:'keep',action:'listen',effect:'notice'}]};
    },material,{category:'context',pov:'first',direction:'listen',taskLanguage:'en',writing:{count:'1'}},()=>{});
    assert.deepEqual(result.keep.map(c=>c.body),[good]);
    assert.match(JSON.stringify(seen.find(x=>x.data.repair)?.data.repair),/third floor/);
    assert.ok(seen.filter(x=>x.data.cards).every(x=>x.data.sceneLocation.here.place==='third floor'));
    assert.ok(positionConflict('在临河档案室门口停住，抬头看看。',{here:{place:'门厅'},present:[]},'苏一'));
    assert.equal(positionConflict('我从门厅走回临河档案室，在档案室门口停住。',{here:{place:'门厅'},present:[]},'苏一'),'');
});

test('two doors between the same spaces keep independent endpoint attachment and floor',()=>{
    const common={type:'route',standing:'observed',from:'侧廊',to:'图室',building:'新馆',fromFloor:'二层',toFloor:'二层',kind:'door',fromSide:'e',access:'unknown'};
    const paths=knownRoutes([{...common,fromPort:'middle',quote:'中部',floor:1},{...common,fromPort:'end',quote:'尽头',floor:2},
        {...common,fromFloor:'三层',toFloor:'三层',fromPort:'end',quote:'三层尽头',floor:3}]);
    assert.equal(paths.length,3);
});

test('furniture is a relative stance within an evidenced room, in both languages and in reopened chats',()=>{
    const {store,append,inspect}=fixture('柳宁','知夏','清晨。');
    append('知夏','我站在景家客厅的柜子前。');
    const first=inspect('知夏');
    assert.deepEqual([first.here,first.sceneAt.here.building,first.sceneAt.here.relativePosition],['客厅','景家','柜子前']);
    assert.ok(!first.locations.atlas.nodes.some(n=>n.name==='景家客厅的柜子前'));
    append('知夏','我在客厅的沙发旁。');assert.equal(inspect('知夏').sceneAt.here.relativePosition,'沙发旁');
    append('知夏','我站在柜子前。');assert.equal(inspect('知夏').here,'客厅');
    store.reset();assert.equal(inspect('知夏').sceneAt.here.building,'景家');
    for (const preposition of ['at','by']) {
        const f=fixture('Mira','Robin','Rain fell.');
        f.append('Mira','I stand '+preposition+' the cabinet.');assert.equal(f.inspect('Mira').sceneAt.here,null);
        f.append('Mira','I stand '+preposition+' the cabinet in the living room.');
        assert.equal(f.inspect('Mira').here,'living room');
        assert.equal(f.inspect('Mira').sceneAt.here.relativePosition,preposition+' the cabinet');
    }
});

test('a radio or phone addresses a named remote listener without relocating anyone, including mixed-language questions',()=>{
    const {store,context,append,edit}=fixture('小岚','Rowan','小岚和 Rowan 一起站在玄关。');
    append('小岚','Rowan 留在玄关。I walk through the corridor alone and go upstairs to the second floor.');
    const questions=[['我用对讲机问：“Rowan，你这会儿站在哪儿？”','Rowan，你这会儿站在哪儿？'],
        ['I ask over the phone, "Rowan, where are you standing?"','Rowan, where are you standing?']];
    append('小岚',questions[0][0]);
    for (const [line,question] of questions) {
        edit(2,line);const row=store.rows().at(-1);
        assert.equal(remoteSpeech(row)[0].target,'Rowan');
        assert.ok(spokenInput(row.text,row.name,'Rowan').includes(question));
        assert.ok(!spokenInput(row.text,row.name,'Noor').includes(question));
        let prompt='';
        const view=perspective(store,{context:()=>context,inject:p=>{prompt=p;}});
        const turn=view.begin(false,undefined,'Rowan');
        const messages=turn.project(context.chat,context.chat.at(-1));
        assert.ok(messages.some(m=>m.is_user && m.mes.includes(question)));
        assert.ok(prompt.includes(question) && prompt.includes('玄关'));
        assert.ok(!JSON.stringify([messages,prompt]).includes('second floor'));
        assert.equal(store.sceneAt('小岚').here.place,'second floor');assert.equal(store.sceneAt('Rowan').here.place,'玄关');
    }
    const scene={here:{place:'second floor'},present:['小岚']};
    assert.equal(positionConflict('我停在二楼，按下通话键。',scene,'小岚'),'');
    assert.match(positionConflict('我停在二楼楼梯口，扶着栏杆。',scene,'小岚'),/楼序.*一致.*具体落脚处/u);
    assert.equal(positionConflict('I stop on the 12th floor.',{here:{place:'十二层'},present:[]},'Ren'),'');
});

test('a floor or room name alone cannot supply fixed fixtures, a local bearing or radio range; already evidenced actions remain available',async()=>{
    const f=scripts[1],{store,context,append}=fixture(f.p,f.a,f.opening+' Each carries a radio.');
    append(f.p,f.moved);
    store.setAuthoredMap(await collectMapSources(context,[],[f.p,f.a]),store.current().id);
    const material=await candidateContext(context,store.snapshot(),false,'Write the next small action at the current site.');
    assert.equal(material.sceneLocation.layoutEvidence,'positionOnly');
    const good='I stay on the second floor and press the radio button.';
    const wrong=['I stay put on the second-floor landing, one hand resting on the banister, and listen for any sound from the corridor ahead.',
        'I rest my hand on the railing and wait.','I see the corridor ahead of me.'];
    for (const bad of wrong) {
        const packets=[];
        const actual=await candidates(async(system,data)=>{
            packets.push({system,data});
            return data.cards?{decisions:[{id:1,basis:'new',verdict:'keep',quote:data.cards[0].body,action:'listen',effect:'wait'}]}:
                {cards:[{plan:data.actionPlans[0]?.id,title:'Radio',body:data.repair?good:bad}]};
        },material,{category:'context',direction:'Continue.',pov:'first',taskLanguage:'en',writing:{count:'1'}},()=>{});
        assert.deepEqual(actual.keep.map(c=>c.body),[good]);assert.ok(packets.some(p=>p.data.repair));
    }
    append(f.p,'I press the radio button. "Robin, where are you standing now?"');
    let injected='';
    const turn=perspective(store,{context:()=>context,inject:t=>{injected=t;}}).begin(false,undefined,f.a);
    turn.project(context.chat,context.chat.at(-1));
    assert.match(injected,/no established local layout/i);assert.match(injected,/no physical distance/i);
    assert.match(injected,/answer the location question at its evidenced precision: entry hall/i);
    const positive=fixture('柳宁','沈宜','柳宁和沈宜一起站在客厅。沿西墙的沙发。');
    const known=await candidateContext(positive.context,positive.store.snapshot(),false,'触碰眼前物品');
    assert.ok(known.sceneLocation.surroundings.objects.some(o=>o.name==='沙发'));
    assert.equal(known.sceneLocation.layoutEvidence,undefined);
    const touch='我伸手碰了碰沿西墙的沙发。';
    const accepted=await candidates(async(_,d)=>d.cards?{decisions:[{id:1,verdict:'keep',basis:'new',quote:touch,action:'touch',effect:'wait'}]}:
        {cards:[{plan:d.actionPlans[0]?.id,title:'触碰',body:touch}]},known,{category:'context',direction:'触碰眼前物品',pov:'first',writing:{count:'1'}},()=>{});
    assert.deepEqual(accepted.keep.map(x=>x.body),[touch]);
});

test('published titles, presupposed offers and actual progress are checked before a card can be inserted',async()=>{
    const f=scripts[1],{store,context,append}=fixture(f.p,f.a,f.opening+' Each carries a radio.');
    append(f.p,f.moved);
    const good={title:'Call from the second floor',body:'I stay on the second floor and speak into the radio. "What would you like to do?"'};
    const earlier='I stay where I am on the second floor and call back toward the stairs, "Robin? I’m up here now—what did you want to show me?"';
    async function check(card,shouldRepair,updated=good) {
        const material=await candidateContext(context,store.snapshot(),false,'Continue.');
        let repairs=0;
        const result=await candidates(async(_,d)=>{
            if (d.cards) return {decisions:[{id:1,basis:'new',verdict:'keep',quote:d.cards[0].body,action:'call',effect:'await answer'}]};
            if (d.repair) repairs++;
            return {cards:[{...(d.repair?updated:card),plan:d.actionPlans[0]?.id}]};
        },material,{category:'context',direction:'Continue.',pov:'first',taskLanguage:'en',writing:{count:'1'}},()=>{});
        assert.equal(repairs>0,shouldRepair,card.title+' / '+card.body);
        assert.equal(result.keep[0]?.title,(shouldRepair?updated:card).title);
    }
    await check({title:'Call down from the landing',body:good.body},true);
    await check({title:'Call from upstairs',body:earlier},true);
    await check({title:'Ask about the offer',body:'"You said you wanted to show me something. What was it?"'},true);
    await check({title:'Ask a question',body:'我按下对讲机：“你刚才想给我看的是什么？”'},true);
    await check({title:'Call the other radio',body:'I press the radio button. "Do you want to show me something?"'},false);
    append(f.a,'I say over the radio to Mira, "I want to show you the photographs."');
    await check({title:'Ask about the offer',body:earlier},false);
    append(f.p,f.plan);
    await check({title:'Go upstairs',body:'I plan to go upstairs.'},true,{title:'Make a plan',body:'I plan to go upstairs.'});
});
