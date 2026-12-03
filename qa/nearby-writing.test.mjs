import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {collectMapSources} from '../src/map-sources.js';
import {candidateBookEntries} from '../src/lore.js';
import {writingBookEntry,writingCardMessages} from '../src/map-writing.js';
import {candidateContext} from '../src/context.js';
import {candidates} from '../src/candidates.js';
import {perspective} from '../src/perspective.js';
import {connect} from '../src/controller.js';
import {newSession,NS} from '../src/state.js';

const zh={visitor:'南柯',resident:'叶禾',room:'东西走廊',home:'柳宅',destination:'父母房',object:'木凳',secret:'青瓷牌',
    background:'叶禾和父母住在柳宅。南柯初次来访。',opening:'南柯和叶禾一起站在东西走廊。',
    book:['柳宅一楼有东西走廊和父母房。','东西走廊中段西侧的门通往父母房。','房间：东西走廊','沿东墙的木凳。','闭合的木柜里放着青瓷牌。'].join('\n'),
    brief:'就眼前的出口和近处东西写下一步。',question:'“能说说你眼前有哪些出口和可以碰到的东西吗？”',
    draft:'我走近西门，轻轻敲了两下。'};
const en={visitor:'Rowan',resident:'Mira',room:'east-west corridor',home:'Cedar House',destination:'parents’ room',object:'wooden bench',secret:'porcelain token',
    background:'Mira lives in Cedar House with her parents. Rowan is a first-time visitor.',opening:'Mira and Rowan stand in the east-west corridor.',
    book:['Cedar House / first floor: east-west corridor, parents’ room.','At the middle of the east-west corridor, the west door leads to the parents’ room.',
        'Room: east-west corridor','The wooden bench stands against the east wall.','A porcelain token is inside the closed cabinet.'].join('\n'),
    brief:'Write the next action using the immediate surroundings.',question:'"What exits and reachable objects can you see from your position?"',
    draft:'I approach the west door and knock twice.'};
const mixed={...en,visitor:'迟青',background:'Mira lives in Cedar House with her parents. 迟青是初访者。',
    opening:'迟青和 Mira 一起站在 east-west corridor。',brief:'继续用中文写眼前的行动。',question:'“你看得到什么，可以在哪里敲一下？”',draft:zh.draft};
async function story(f,role) {
    const player=f[role],actor=role==='visitor'?f.resident:f.visitor;
    const c={name1:player,name2:actor,chatMetadata:{},chat:[],characterId:0,extensionSettings:{},
        characters:[{avatar:actor+'.png',data:{extensions:{world:'Local rooms'}}}],
        getCurrentChatId:()=>'unopened map '+player,getCharacterCardFields:()=>({description:f.background}),
        maxContext:16384,getTokenCountAsync:async s=>Math.ceil(s.length/2.5)};
    function message(who,mes){return {name:who,is_user:who===player,mes,extra:{}};}
    c.chat=[message(actor,f.opening)];
    const store=storyStore(()=>c);store.begin();
    const entries=[{uid:8,world:'Local rooms',constant:true,comment:'Ordinary building notes',content:f.book}];
    const load=async()=>store.setAuthoredMap(await collectMapSources(c,entries,[player,actor]),store.current().id);
    await load();
    const world=task=>candidateBookEntries(entries.map(e=>writingBookEntry(e,task.viewer)),task);
    const packet=()=>candidateContext(c,store.snapshot(),false,f.brief,world);
    const append=(who,mes)=>{c.chat.push(message(who,mes));store.reconcile(c.chat.length-1);};
    return {c,store,entries,load,packet,append};
}
async function writeCards(f,c,context,bodies=[f.draft]) {
    const calls=[];
    const out=await candidates(async(system,data)=>{
        calls.push({system,data});
        if(!data.cards) {
            const draft=bodies[data.repair?1:0]||bodies[0];
            return {cards:[{plan:data.actionPlans[0]?.id,...(typeof draft==='string'?{title:'A choice',body:draft}:draft)}]};
        }
        return {decisions:data.cards.map((card,i)=>({id:i+1,basis:'new',verdict:'keep',action:'interact',effect:'wait',quote:card.body,
            requires:[data.sceneLocation.surroundings.exits[0].label],
            visibleUses:[{target:data.sceneLocation.surroundings.exits[0].label,action:'knock',quote:card.body}]}))};
    },context,{category:'context',direction:f.brief,pov:'first',taskLanguage:f===en?'en':'zh',writing:{count:'1'}},()=>{});
    return {calls,out};
}
test('touch and testing do not relocate a fixture; a move actually supported by the item can be written',async()=>{
    for(const [f,bad,good,title] of [
        [zh,'我朝走廊中段西侧那扇门抬了抬下巴：“那是我爸妈的房间，你要找他们？”说着顺手把东墙边的木凳挪正了些。',
            '我在木凳上按了一下，又轻轻推了推，看它稳不稳。','挪正木凳'],
        [en,'I shift the wooden bench a little closer.','I press my palm against the wooden bench to check its stability.','Straighten the bench'],
    ]) {
        const {c,packet,entries,load}=await story(f,'resident'),p=await packet();
        const item=p.sceneLocation.surroundings.objects.find(o=>o.name===f.object);
        assert.deepEqual(item.actions,['look','touch']);
        for(const draft of [bad,{title,body:good}]) {
            const {out,calls}=await writeCards(f,c,p,[draft,good]);
            assert.deepEqual(out.keep.map(x=>x.body),[good]);assert.ok(calls.some(r=>r.data.repair));
        }
        entries[0].content=entries[0].content.replace(f.object,(f===zh?'可移动':'movable ')+f.object);
        await load();
        const withEvidence=await packet();
        assert.ok(withEvidence.sceneLocation.surroundings.objects.some(o=>o.name.includes(f.object) && o.actions.includes('move')));
        const {out,calls}=await writeCards(f,c,withEvidence,[bad]);
        assert.deepEqual(out.keep.map(x=>x.body),[bad]);assert.ok(!calls.some(r=>r.data.repair));
    }
});
for(const [language,f] of [['中文',zh],['English',en],['混写',mixed]]) for(const role of ['visitor','resident']){
    test(language+' '+role+' writing uses the local visible surface with the map unopened',async()=>{
        const {c,store,packet,append}=await story(f,role);
        const context=await packet(),{calls,out}=await writeCards(f,c,context);
        assert.deepEqual(out.keep.map(x=>x.body),[f.draft]);
        assert.ok(calls.length>=2 && calls.some(r=>Array.isArray(r.data.cards)));
        for(const {data} of calls) {
            const near=data.sceneLocation.surroundings;
            const door=near.exits.find(e=>e.side==='w' && e.port==='middle');
            assert.ok(door.actions.includes('knock') && door.actions.includes('approach'));
            assert.equal(door.access,'unknown');assert.ok(!door.actions.includes('pass'));
            assert.equal(door.destination,role==='resident'?f.destination:undefined);
            assert.deepEqual(door.owner,role==='resident'?{relation:'parents',of:f.resident}:undefined);
            assert.equal(near.objects.find(o=>o.name===f.object)?.actions.includes('touch'),true);
            assert.ok(near.objects.some(o=>o.name===(f===zh?'木柜':'cabinet') && o.actions.includes('touch')));
            assert.equal(JSON.stringify(data).includes(f.destination),role==='resident');
            assert.ok(!JSON.stringify(data).includes(f.secret));
        }
        append(c.name1,f.question);
        let inject='';
        const view=perspective(store,{context:()=>c,inject:v=>{inject=v;},ask:async()=>({spans:[]})});
        await view.prepare(c.name2,Infinity,c.chat.at(-1),new AbortController().signal);
        const turn=view.begin(false,undefined,c.name2);
        const history=turn.project(c.chat,c.chat.at(-1));
        const wire=writingCardMessages([...history.map(m=>({role:m.is_user?'user':'assistant',content:m.mes})),
            {role:'system',content:inject+'\n'+turn.setup.terms+'\n'+turn.setup.turnWriting}],c.getCharacterCardFields(),c.name2);
        const body=JSON.stringify(wire);
        assert.ok(body.includes(f.object));assert.equal(body.includes(f.destination),c.name2===f.resident);
        assert.ok(!body.includes(f.secret));assert.ok(body.includes(f.question.slice(1,-1)));
    });
}

test('moving, editing and replacing a bound source immediately replace both the drafting and the role view',async()=>{
    const {c,store,entries,load,packet,append}=await story(en,'visitor');
    const initial=await packet();assert.ok(initial.sceneLocation.surroundings);
    append(c.name1,'I walk to the garden.');
    const moved=await packet();assert.ok(!moved.sceneLocation.surroundings?.exits.some(e=>e.side==='w'));
    assert.equal(initial.stillVisible(store.snapshot()),false);
    append(c.name1,'I ask over the radio, "Mira, what can you see?"');
    const remote=perspective(store,{context:()=>c,inject(){}}).begin(false,undefined,c.name2);
    remote.project(c.chat,c.chat.at(-1));
    assert.ok(remote.setup.expression.includes(en.object));
    assert.ok(!remote.setup.expression.includes('garden'));
    c.chat[1].mes='I plan to walk to the garden.';store.reconcile(1);
    const edited=await packet();assert.equal(edited.sceneLocation.surroundings.exits[0].side,'w');
    entries[0]={...entries[0],content:en.book.replace('west door','south door').replace('wooden bench','stone stool')};
    await load();
    const replaced=await packet();assert.equal(replaced.sceneLocation.surroundings.exits[0].side,'s');
    assert.ok(!JSON.stringify(replaced).includes(en.object));assert.equal(edited.stillVisible(store.snapshot()),false);
    entries.length=0;await load();
    const cleared=await packet();assert.ok(!cleared.sceneLocation.surroundings);
});

test('a permissive review cannot turn a visible door into guaranteed entry or name what lies beyond it',async()=>{
    const {c,packet}=await story(en,'visitor');
    const p=await packet();
    for(const bad of ['I open the west door and step through the doorway.','I know the door leads to the private room and knock.',
        'I knock on the private bedroom door.','I reach into the cabinet for the porcelain token.',
        'I pause by the west door. It is closed.','There should be another exit at the far end.']){
        const {out,calls}=await writeCards(en,c,p,[bad,en.draft]);
        assert.deepEqual(out.keep.map(n=>n.body),[en.draft]);assert.ok(calls.some(r=>r.data.repair));
    }
    const chinese=await story(zh,'resident'),cp=await chinese.packet();
    for(const bad of ['我摸了摸西门：“那是我爸妈的房间，现在关着。”','“走廊另一头应该还有别的出口。”']){
        const {out,calls}=await writeCards(zh,chinese.c,cp,[bad,zh.draft]);
        assert.deepEqual(out.keep.map(n=>n.body),[zh.draft]);assert.ok(calls.some(r=>r.data.repair));
    }
});

test('resident speech keeps the household of the explicitly named resident in a question and in direct dialogue',async()=>{
    for(const [f,bad,good] of [
        [en,"That one leads to your parents' room, doesn't it?","I point to the west door. “That's my parents' room.”"],
        [zh,'我指了指那扇门：“这是你父母的卧室，对吧？”','我指了指西门：“这是我父母的卧室。”'],
    ]){
        const {c,packet,store}=await story(f,'resident');
        const p=await packet();
        assert.deepEqual(p.sceneLocation.familiar.households,[{resident:f.resident,home:f.home,relations:['parents']}]);
        const {out,calls}=await writeCards(f,c,p,[bad,good]);
        assert.deepEqual(out.keep.map(n=>n.body),[good]);
        assert.ok(calls.some(r=>r.data.repair));
        let injected='';
        const view=perspective(store,{context:()=>c,inject:t=>{injected=t;}});
        const self=view.begin(false,c.name1,c.name2);self.project(c.chat,null);
        assert.ok(injected.includes(f.resident) && /自己的父母|own parents|’s parents/u.test(injected));
    }
    for (const background of ['Mira rents a room in Cedar House.','Mira lives in Cedar House with Rowan’s parents.']){
        const {packet}=await story({...en,background},'resident');
        const p=await packet();assert.ok(!p.sceneLocation.surroundings.exits.some(e=>e.owner?.of==='Mira'));
    }
});

test('ordinary Generate waits for the initial bound-book load; a role reply reads its own room before any map navigation',async()=>{
    const previousDoc=globalThis.document,storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
    globalThis.document=new EventTarget();
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){},removeItem(){}}});
    let release,writer,close,sourceReads=0;
    const gate=new Promise(r=>{release=r;});
    const fields=new Map(),el=id=>{
        if(!fields.has(id))fields.set(id,{value:'',open:false,hidden:false});
        return fields.get(id);
    };
    const ctx={name1:en.visitor,name2:en.resident,characterId:0,chatMetadata:{[NS]:newSession()},extensionSettings:{},
        characters:[{avatar:'Mira.png',data:{extensions:{world:'Ordinary notes'}}}],
        chat:[{is_user:false,name:en.resident,mes:en.opening,extra:{}}],getCurrentChatId:()=>'controller room',
        getCharacterCardFields:()=>({description:en.background}),getTokenCountAsync:async t=>Math.ceil(t.length/3),maxContext:16384};
    const entry={world:'Ordinary notes',uid:9,constant:true,comment:'Architecture',content:en.book};
    const calls=[],injections=[];
    const host={context:()=>ctx,on(){},save:async()=>{},dispose(){},inject:text=>injections.push(text),
        installPerspective:view=>{writer=view;},ask:async()=>({spans:[]}),
        mapSources:async readers=>{sourceReads++;await gate;return collectMapSources(ctx,[entry],readers);},
        startCandidateBatch:()=>({presetSnapshot:{},dispose(){},cancel(){},async ask(system,data){
            calls.push(data);
            return data.cards?{decisions:data.cards.map((card,i)=>({id:i+1,basis:'new',verdict:'keep',action:'knock',effect:'wait',quote:card.body}))}:
                {cards:[{plan:data.actionPlans[0]?.id,title:'Ask',body:en.draft}]};
        }})};
    try {
        close=connect(host,{el,root:{remove(){}},cards(){},records(){}},Object.assign(new EventTarget(),{value:'',focus(){}}));
        el('direction').value=en.brief;
        const work=el('generate').onclick();
        await Promise.resolve();assert.ok(sourceReads>0);assert.equal(calls.length,0);
        release();await work;
        assert.ok(calls.length>=2 && calls.every(c=>c.sceneLocation.surroundings.exits.some(e=>e.side==='w' && !e.destination)));
        assert.ok(!JSON.stringify(calls).includes(en.secret));
        await writer.prepare(ctx.name2,Infinity,null,new AbortController().signal);
        const turn=writer.begin(false,undefined,ctx.name2);turn.project(ctx.chat,null);
        assert.ok(injections.at(-1).includes(en.destination) && injections.at(-1).includes(en.object));
        assert.ok(!injections.at(-1).includes(en.secret));assert.notEqual(el('view').value,'地图');
    } finally {
        release();close?.();
        if(previousDoc===undefined)delete globalThis.document;else globalThis.document=previousDoc;
        if(storage)Object.defineProperty(globalThis,'localStorage',storage);else delete globalThis.localStorage;
    }
});

test('personal rooms follow the actual actor or speaker, with no inferred bedroom at a bare residence or ambiguous pronoun',async()=>{
    const samples=[
        {player:'景川',actor:'明溪',other:'沈雁',book:[
            '景家一楼有景川的房间、明溪的卧室和沈雁的卧室。',
            '房间：景川的房间','景川的房间的北门外接长廊。','房间：明溪的卧室','明溪的卧室的南门外接长廊。',
            '房间：沈雁的卧室','沈雁的卧室的东门外接长廊。'].join('\n'),
            self:'景川在自己的房间里。',named:'明溪在她的房间里。',minor:'沈雁在自己的房间里。',mine:'景川在我的房间里。',
            ambiguous:'我在他的房间里。',coarse:'明溪现在在景家。',home:'景家'},
        {player:'Mira',actor:'Rowan',other:'Linn',book:[
            'Cedar House / first floor: Mira’s bedroom, Rowan’s room and Linn’s bedroom.','Room: Mira’s bedroom',
            'The north door of Mira’s bedroom opens onto the corridor.','Room: Rowan’s room','The south door of Rowan’s room opens onto the corridor.',
            'Room: Linn’s bedroom','The east door of Linn’s bedroom opens onto the corridor.'].join('\n'),
            self:'Mira stands in her own room.',named:'Rowan is in his room.',minor:'Linn is in their own room.',mine:'Mira is in my room.',
            ambiguous:'I stand in her room.',coarse:'Rowan is now at Cedar House.',home:'Cedar House'},
    ];
    for (const f of samples) {
        const {c,store}=await story({...en,visitor:f.player,resident:f.actor,opening:f.self,book:f.book,background:''},'visitor');
        const set=line=>{c.chat[0].mes=line;store.reconcile(0);};
        let r=store.sceneAt(f.player);assert.equal(r.here.roomOwner,f.player);assert.deepEqual(r.surroundings.exits.map(e=>e.side),['n']);
        set(f.named);r=store.sceneAt(f.actor);assert.equal(r.here.roomOwner,f.actor);assert.deepEqual(r.surroundings.exits.map(e=>e.side),['s']);
        set(f.minor);r=store.sceneAt(f.other);assert.equal(r.here.roomOwner,f.other);assert.deepEqual(r.surroundings.exits.map(e=>e.side),['e']);
        set(f.mine);r=store.sceneAt(f.player);assert.equal(r.here.roomOwner,f.actor);assert.deepEqual(r.surroundings.exits.map(e=>e.side),['s']);
        set(f.ambiguous);r=store.sceneAt(f.actor);assert.equal(r.here.unresolvedOwner,true);assert.deepEqual(r.surroundings.exits,[]);
        set(f.coarse);r=store.sceneAt(f.actor);assert.equal(r.here.place,f.home);assert.equal(r.here.roomOwner,undefined);assert.deepEqual(r.surroundings.exits,[]);
    }
});

test('anonymous exits retain real appearance while unsupported identity, invented provenance and absence of a label cause a directed refill',async()=>{
    const {packet,c}=await story(en,'visitor'),p=await packet();
    assert.equal(p.sceneLocation.surroundings.exits[0].identity,'unknown');
    // Original sendable provider output from the physical-device regression.
    const prior='I glance at the door set into the middle of the west wall—it looks like the one Mira mentioned belongs to the housekeeper—and rest my fingertips on the edge of the cabinet beside me.';
    const safe='I rest a hand on the cabinet. “Whose room is behind the west door?”';
    for (const body of [prior,"I knock on the west door, the cook's, and wait.","That must be the steward's. I approach the door.",
        "I turn to the west door. It is the nurse's.",'I wonder if the door belongs to the housekeeper.',
        'The doorway serves as a records office. I tap the door once.',
        'I recognize the west door as the surveyor’s office from my previous visit.',
        'The west door is unmarked, so I ask what lies beyond it.','I read the nameplate on the door and recognize the archives.']) {
        const {out,calls}=await writeCards(en,c,p,[body,safe]);
        assert.deepEqual(out.keep.map(n=>n.body),[safe]);
        assert.ok(calls.find(call=>call.data.cards)?.data.exitChecks?.length);
        assert.ok(calls.some(call=>call.data.repair));
    }
    for(const body of ['I go to the west door to knock.','I look for a nameplate by the west door and ask who uses the room.',
        'I trace the shape of the west door in the air. “I wonder what lies beyond it.”']){
        assert.deepEqual((await writeCards(en,c,p,[body])).out.keep.map(n=>n.body),[body]);
    }
    const chinese=await story(zh,'visitor'),z=await chinese.packet();
    const open='我敲了敲西门，问：“请问门后是什么地方？”';
    for(const line of ['我回想起叶禾提过这扇门属于值班人员，便敲了敲。','我朝西门看了一眼，那是园丁的。','这扇门是供园丁使用的。我摸了摸门板。',
        '我看着西门；门上没有门牌，我伸手轻敲两下。']){
        const {out,calls}=await writeCards(zh,chinese.c,z,[line,open]);
        assert.deepEqual(out.keep.map(n=>n.body),[open]);assert.ok(calls.some(call=>call.data.repair));
    }
});

test('hearing the actual speaker identify the exit supports that report and destination, not unrelated owners or another informant',async()=>{
    const {packet,c,append}=await story(en,'visitor');
    append(en.resident,'Mira told Rowan, "The west door leads to the parents’ room."');
    const p=await packet(),door=p.sceneLocation.surroundings.exits[0];
    assert.equal(door.identity,'known');assert.equal(door.basis,'reported');
    assert.deepEqual(door.report,{speaker:'Mira',listener:'Rowan'});
    const good='I glance at the west door; Mira mentioned that it leads to the parents’ room.';
    assert.deepEqual((await writeCards(en,c,p,[good])).out.keep.map(n=>n.body),[good]);
    for(const bad of ['I glance at the west door; Mira mentioned that it belongs to the bookbinder.',
        'I glance at the west door; the gardener mentioned that it leads to the parents’ room.']){
        const {out,calls}=await writeCards(en,c,p,[bad,good]);assert.deepEqual(out.keep.map(n=>n.body),[good]);assert.ok(calls.some(call=>call.data.repair));
    }
});
