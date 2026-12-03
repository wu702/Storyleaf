import assert from 'node:assert/strict';
import test from 'node:test';
import {storyStore} from '../src/store.js';
import {validateNotes} from '../src/memory.js';
import {candidateContext,storyPrompt} from '../src/context.js';
import {mapGroups,travelMaterial,travelSelection} from '../src/geography.js';
import {mapProjection,overviewRows} from '../src/map-projection.js';
import {journalGroups} from '../src/journal.js';
import {storyAgenda} from '../src/story-time.js';
import {uiText} from '../src/i18n.js';
import {diagramLayout} from '../src/map-diagram.js';
import {pinnedPlace} from '../src/map-board.js';

const player='Iris',actor='Remy';
const message=(name,mes)=>({name,mes,is_user:name===player,extra:{}});
function streetScene() {
    const c={name1:player,name2:actor,chat:[message(actor,'The survey begins.')],chatMetadata:{},maxContext:16000,
        getCurrentChatId:()=>'route regression',getTokenCountAsync:async text=>Math.ceil(Buffer.byteLength(text)/2.8)};
    const store=storyStore(()=>c);store.begin();
    function append(who,text) {
        c.chat.push(message(who,text));store.reconcile(c.chat.length-1);
        return store.rows().at(-1);
    }
    function enter(text,subject,spatial,known=[player,actor]) {
        append(player,'Continue.');const row=append(actor,text);
        const notes=validateNotes({notes:[{kind:'地点',mode:'state',subject,known,source:row.id,
            slot:spatial.type==='position'?'所在':'connection',quote:text,value:text,knowledge:'直接见闻',dependsOn:[],spatial}]},store.sources(row));
        assert.equal(notes.length,1);assert.ok(store.commit(store.token(row),{status:'done',notes}));
        return [row,notes[0]];
    }
    return {c,store,enter,append};
}

test('an open route survives thirteen unrelated closures in the player packet and in character narration',async()=>{
    const {c,store,enter,append}=streetScene();
    const road=enter('The Blue Walk from the Basin to the Mill is open both ways.','Blue Walk',
        {type:'route',from:'Basin',to:'Mill',via:'Blue Walk',access:'open',way:'both'});
    const nums=['First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth','Ninth','Tenth','Eleventh','Twelfth','Thirteenth'];
    for (const n of nums) {
        const from=n+' Patio',to=n+' Porch',via=n+' Walk';
        enter('The '+via+' from '+from+' to '+to+' is blocked.',via,{type:'route',from,to,via,access:'blocked',way:'both'});
    }
    enter('Iris is now at the Mill.',player,{type:'position',place:'Mill'});
    enter('Remy is now at the Mill.',actor,{type:'position',place:'Mill'});
    const question='How do I return to the Basin from the Mill?';
    append(player,question);
    const snap=store.snapshot(),packet=await candidateContext(c,snap,false,question);
    assert.equal(store.locations(player).atlas.edges.length,14);
    assert.deepEqual(packet.itinerary.legs.map(x=>x.via),['Blue Walk']);
    assert.ok(packet.geography.some(x=>x.via==='Blue Walk' && x.access==='open'));
    assert.match(storyPrompt(snap,store.current(),actor),/Blue Walk/);
    assert.equal(snap.travelFor('Stranger',question).trip,undefined);
    assert.ok(store.toggleNote(road[0],road[1].id));
    assert.equal(packet.stillVisible(store.snapshot()),false);
    assert.equal(store.snapshot().travelFor(player,question).trip,undefined);
});

test('explicit bilingual place signs connect an alias; neighboring words or hearsay do not',()=>{
    const note=(id,quote,spatial,extra={})=>({floor:id,current:true,note:{id:String(id),subject:player,source:'s'+id,
        kind:'地点',mode:'state',quote,value:quote,quoteStart:0,sourceRevision:'v',knowledge:'直接见闻',spatial,...extra}});
    const location=note(3,'Iris现在位于北码头。',{type:'position',place:'北码头'});
    const route=note(1,'Bridge from North Pier to Gate is open both ways.',{type:'route',from:'North Pier',to:'Gate',via:'Bridge',way:'both',access:'open'});
    const marker=note(2,'路牌标着 North Pier（北码头）。',{type:'place',place:'North Pier'});
    const known=[location,marker,route];
    const atlas=mapGroups(known).atlas;
    assert.equal(atlas.nodes.length,2);assert.equal(atlas.edges[0].from,atlas.nodes.find(n=>n.people.includes(player)).key);
    assert.deepEqual(travelSelection(travelMaterial(known),[],player,'return to Gate').trip.legs.map(x=>x.via),['Bridge']);
    for (const unproven of [[location,route],[location,route,{...marker,note:{...marker.note,knowledge:'猜测'}}],
        [location,route,note(2,'North Pier is near 北码头。',{type:'place',place:'North Pier'})]]) {
        assert.equal(mapGroups(unproven).atlas.nodes.length,3);
        assert.deepEqual(travelSelection(travelMaterial(unproven),[],player,'return to Gate').trip.legs,[]);
    }
});

test('the calendar uses the source-day clock, keeps an unaccepted amendment and omits finished work from the scene',()=>{
    const opts={viewer:'甲',player:'乙',exchangeIds:new Set(['m5','m6'])};
    const issue=(id,sourceFloor,condition,phase,topic)=>({id,source:'m'+sourceFloor,sourceFloor,topic,phase,condition,subject:'甲',target:'乙',
        current:true,mode:'state',kind:'事项',quote:topic,value:topic});
    const clock={id:'clock',source:'m1',sourceFloor:1,kind:'时间',mode:'state',current:true,quote:'今天是2026年12月3日。',value:'今天是2026年12月3日。'};
    const soon=issue('a',2,'明早','答应','交灯'),pending=issue('b',3,'后天','改期请求','交灯');
    const distant=issue('c',5,'明年','答应','转信'),done=issue('z',6,'今晚','completed','还钥匙');
    const proposal=issue('q',4,'下次碰面时','请求','借册子');
    const decision={...proposal,id:'x',kind:'抉择',topic:'往哪边走'};
    const records=[done,distant,decision,proposal,pending,soon,clock];
    const agenda=journalGroups('日历',records,opts), group=t=>agenda.find(g=>g.title===t)?.items || [];
    assert.deepEqual(group('待回应').map(n=>n.id),['q']);
    const active=group('未完的事');assert.deepEqual(active.map(n=>n.id),['a']);
    assert.equal(active[0].pendingChange.id,pending.id);assert.equal(active[0].agendaDue.resolved,'2026-12-04');
    assert.deepEqual(group('远期约定').map(n=>n.id),['c']);assert.deepEqual(group('事项沿革').map(n=>n.id),['z']);
    assert.ok(!agenda.some(g=>g.items.includes(decision)));
    assert.equal(storyAgenda([])(proposal).resolved,undefined);
    const isolated=overviewRows(journalGroups('现场总览',[done],opts),'甲');
    assert.equal(isolated.find(j=>j.label==='待处理').items.length,0);
    assert.equal(uiText('en','待回应'),'Awaiting a reply');
    const undatedScene=[issue('last',1,'2027-01-02','答应','meet'),issue('pm',2,'2026-12-04 16:00','答应','read'),issue('am',3,'2026-12-04 08:00','答应','write')];
    assert.deepEqual(journalGroups('日历',undatedScene,opts).find(g=>g.title==='未完的事').items.map(n=>n.id),['am','pm','last']);
});

test('player text maps update after an edit and stay separate from witnessed travel',()=>{
    const {c,store,append}=streetScene();
    const source=append(player,'Map: Dock -> Gate via Lane');
    const before=store.locations(player).atlas;
    assert.deepEqual(before.edges.map(e=>[e.from,e.to,e.via,e.access,e.standing]),[['dock','gate','Lane','unknown','map']]);
    assert.equal(before.nodes.some(n=>n.people.length),false);
    assert.equal(store.locations(actor).atlas.edges.length,0);
    assert.equal(store.snapshot().travelFor(player,'return to Gate',source.index).items.some(e=>e.mapLegend),false);
    c.chat[source.index].mes='Map: Dock -> Hall via Lane';store.reconcile(source.index);
    assert.deepEqual(store.locations(player).atlas.nodes.map(n=>n.name).sort(),['Dock','Hall']);
    assert.equal(store.snapshot().travelFor(player,'return to Hall').items.find(e=>e.via==='Lane').sourceRevision,store.rows().at(-1).rev);
});

test('bound layer landmarks and map-only connectors remain explorable without promising navigation',()=>{
    const {store,enter}=streetScene();
    enter('Iris is now at the Gate.',player,{type:'position',place:'Gate'});
    const points=[{name:'Gate',group:'House',quote:'House · Gate, 门房',aliases:['门房']},
        {name:'Yard',group:'House',quote:'House · Yard'}, {name:'Market',group:'Town',quote:'Town · Market'}];
    const link={from:'Gate',to:'Yard',group:'House',quote:'House · Gate — Yard'};
    const text=[...points.map(p=>p.quote),link.quote].join('\n');
    const source={id:'atlas:bound',rev:'v',title:'Home map',known:[player],type:'atlas',text,points,layoutLinks:[link]};
    assert.ok(store.setAuthoredMap([source],store.current().id));
    assert.equal(store.setAuthoredMap([source],store.current().id),false);
    const {atlas}=store.locations(player),snapshot=store.snapshot();
    assert.equal(snapshot.mapSource(source.id).index,null);assert.equal(snapshot.mapSource(source.id).name,'Home map');
    assert.deepEqual(atlas.layers.map(l=>[l.label,l.places.length]).sort(),[['House',2],['Town',1]]);
    const plotGate=atlas.nodes.find(n=>n.people.includes(player)),externalGate=atlas.nodes.find(n=>n.aliases.includes('门房'));
    assert.equal(plotGate.name,'Gate');assert.equal(externalGate.name,'Gate');assert.notEqual(plotGate.key,externalGate.key);
    assert.equal(pinnedPlace({name:'Gate'},atlas.nodes),undefined);
    assert.equal(pinnedPlace({name:'Gate',nodeKey:externalGate.key,scope:externalGate.scope},atlas.nodes),externalGate.key);
    assert.equal(pinnedPlace({name:'门房'},atlas.nodes),externalGate.key);
    assert.equal(atlas.edges[0].relation,'layout');assert.equal(atlas.edges[0].access,'unknown');
    assert.deepEqual(snapshot.travelFor(player,'return to Yard').trip.legs,[]);
    assert.ok(!snapshot.travelFor(player,'return to Yard').items.some(n=>n.mapLayout));
    assert.equal(store.locations(actor).atlas.layers.length,0);
    const house=atlas.layers.find(l=>l.label==='House'),nodes=atlas.nodes.filter(n=>house.places.includes(n.key));
    assert.equal(diagramLayout(nodes,atlas.edges,nodes[0].key).points.length,2);
    const unlinked=diagramLayout(atlas.nodes,[],plotGate.key,24,true);
    assert.equal(unlinked.points.length,4);assert.deepEqual(unlinked.links,[]);
    assert.equal(store.setAuthoredMap([],'different chat'),false);
    assert.equal(store.locations(player).atlas.layers.length,2);
    assert.ok(store.setAuthoredMap([]));
    assert.equal(store.locations(player).atlas.layers.length,0);
});

test('being at the same dock does not teach the other resident a chart or expose a player-only reference',async()=>{
    const {store,c,enter,append}=streetScene();
    enter('Iris is now at the Dock.',player,{type:'position',place:'Dock'});
    enter('Remy is now at the Dock.',actor,{type:'position',place:'Dock'});
    const chart={id:'character:regional-chart',type:'character',rev:'r1',title:'Harbor guide',text:'Map: Dock -> Pier via Canal',known:[actor],browse:[player]};
    const reference={id:'world:private-atlas',type:'world',rev:'r2',title:'Player chart',text:'Map: Dock -> Windmill via Meadow',known:[],browse:[player],referenceOnly:true};
    assert.ok(store.setAuthoredMap([chart,reference]));
    append(player,'How do we get to the Pier from the Dock?');
    const snap=store.snapshot();
    assert.equal(store.referenceLocations().atlas.edges.length,2);
    assert.equal(store.locations(player).atlas.edges.length,0);
    assert.deepEqual(store.locations(actor).atlas.edges.map(e=>e.via),['Canal']);
    const query='return to the Pier';
    assert.ok(!snap.travelFor(player,query).items.some(r=>r.source===chart.id || r.source===reference.id));
    const known=snap.travelFor(actor,query);
    assert.ok(known.items.some(r=>r.source===chart.id && r.via==='Canal' && r.standing==='map'));
    assert.ok(!known.items.some(r=>r.source===reference.id));assert.deepEqual(known.trip.legs,[]);
    const draft=await candidateContext(c,snap,false,query);
    assert.doesNotMatch(JSON.stringify(draft),/Canal|Meadow|Windmill/);
    const role=storyPrompt(snap,{...store.current(),focus:actor},actor);
    assert.match(role,/Canal/);assert.doesNotMatch(role,/Meadow|Windmill|undefined楼/);
    assert.equal(store.snapshot().mapSource(reference.id).name,'Player chart');
});

test('named pupils know a documented public entrance; classmates do not inherit private rooms or a live road status',async()=>{
    const {c,store,append}=streetScene();
    const landmarks=['Main Gate','Staff Office','Classroom B','Visitor Lobby'];
    const points=landmarks.map(name=>({name,group:'Central School',quote:'Central School · '+name}));
    const school={type:'atlas',id:'map:school',mapScope:'world:Central District',rev:'s1',title:'Town chart',known:[],browse:[player],referenceOnly:true,points,
        text:points.map(v=>v.quote).join('\n')};
    const background={type:'character',id:'character:biographies',mapScope:'world:Central District',rev:'p1',title:'School enrollment',known:[],browse:[],
        text:'Avery attends Central School.',familiarity:[{person:'Avery',relation:'school',quote:'Avery attends Central School.',places:['Central School'],publicAreas:['Central School'],routes:[]}]};
    store.setAuthoredMap([school,background]);
    const frames=who=>store.locations(who).atlas.nodes.map(n=>n.name);
    assert.ok(frames('Avery').includes('Main Gate'));assert.ok(frames('Avery').includes('Central School'));
    assert.ok(!frames('Avery').includes('Staff Office'));assert.ok(!frames('Avery').includes('Classroom B'));
    assert.ok(!frames(actor).includes('Main Gate'));
    assert.equal(store.referenceLocations().atlas.nodes.some(n=>n.name==='Classroom B'),true);
    append(player,'Which way to the Main Gate at Central School?');
    const s=store.snapshot(),knowledge=s.travelFor('Avery','Which way to the Main Gate?').items;
    assert.ok(knowledge.some(n=>n.place==='Main Gate' && n.standing==='familiar' && n.access==='unknown'));
    const actorRole=storyPrompt(s,{...store.current(),focus:'Avery'},'Avery');
    assert.match(actorRole,/Main Gate/);assert.doesNotMatch(actorRole,/Staff Office|Classroom B/);
    assert.doesNotMatch(JSON.stringify((await candidateContext(c,s,false,'Which way to the Main Gate?')).geography),/School enrollment|Staff Office/);
    store.setAuthoredMap([{...school,mapScope:'world:Unrelated Story'},background]);
    assert.ok(!store.locations('Avery').atlas.nodes.some(n=>n.name==='Main Gate'));
});

test('a prose layer resolves to exactly one matching explicit layer ID inside its own map',()=>{
    function mark(scope,place,id) {
        return {source:scope,id:scope+place,mapScope:scope,mapLegend:true,mapStanding:'map',sourceType:'world',
            spatial:{type:'place',standing:'map',place,area:'雾湾镇',...(id?{layerId:id}:{})}};
    }
    const atlas=legend=>mapProjection({current:[],route:[],visited:[],place:[],legend});
    for (const rows of [
        [mark('world:CoastalAtlas','钟楼','town'),mark('world:CoastalAtlas','车站')],
        [mark('world:CoastalAtlas','车站'),mark('world:CoastalAtlas','钟楼','town')]]) {
        const graph=atlas(rows);
        assert.equal(graph.layers.length,1);assert.equal(graph.layers[0].id,'town');
        assert.equal(graph.layers[0].places.length,2);
    }
    const ambiguous=atlas([mark('world:CoastalAtlas','东岸','east'),mark('world:CoastalAtlas','西岸','west'),mark('world:CoastalAtlas','渡口')]);
    assert.equal(ambiguous.layers.length,3);
    assert.ok(ambiguous.layers.every(l=>l.places.length===1));
    const independent=atlas([mark('world:CoastalAtlas','车站','town'),mark('world:日常','车站')]);
    assert.equal(independent.layers.length,2);assert.equal(independent.nodes.filter(n=>n.name==='车站').length,2);
});
