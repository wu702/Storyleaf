import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {collectMapSources} from '../src/map-sources.js';
import {boundCatalogEntries} from '../src/map-catalog.js';
import {withoutMapLayout} from '../src/text-atlas.js';

const bitmap='data:image/png;base64,iVBORw0KGgo=';
function caseFor(lang='en'){
    const en=lang==='en',visitor=en?'Rowan':'南柯',resident=en?'Mira':'叶禾',local=en?'Tess':'陈桐',world=en?'Household records':'柳宅住户簿',extra=en?'County field map':'镇区宅院图';
    const place=en?'east-west corridor':'东西走廊',room=en?'parents’ room':'父母房',property=en?'Cedar House':'柳宅';
    const initial=en?'Mira and Rowan stand together in the east-west corridor.':'叶禾和南柯一起站在东西走廊。';
    const grid=(en?[
        'Cedar House / first floor: east-west corridor, parents’ room and hidden studio.',
        'At the middle of the east-west corridor, the west door leads to the parents’ room.',
        'Room: east-west corridor','The wooden bench stands against the east wall.',
        'A porcelain token is inside the closed cabinet.','The secret south door leads to the hidden studio.',
    ]:[
        '柳宅一楼有东西走廊、父母房和隐蔽画室。','东西走廊中段西侧的门通往父母房。',
        '房间：东西走廊','沿东墙的木凳。','闭合的木柜里放着青瓷牌。','南侧暗门通往隐蔽画室。',
    ]).join('\n');
    const profile=en?'Mira lives in Cedar House. Tess lives in Cedar House with her parents.':'叶禾长期住在柳宅。陈桐和父母住在柳宅。';
    const card={avatar:resident+'.png',data:{extensions:{world},description:profile}};
    const c={name1:visitor,name2:resident,characterId:0,characters:[card],chat:[{name:resident,mes:initial,is_user:false,extra:{}}],
        chatMetadata:{},getCurrentChatId:()=>'atlas-'+lang,maxContext:16000,getCharacterCardFields:()=>({description:profile}),
        worldInfo:{charLore:[{name:resident,extraBooks:[extra]}]}};
    const entry=(uid,comment,content,more={})=>({uid,comment,content,world:extra,constant:false,key:['no automatic match'],...more});
    const entries=[entry(0,'Survey',grid,{useProbability:true,probability:3,extensions:{storyleafAtlas:{images:[
        {title:'Floor scan',src:bitmap,building:property,source:'Original page 1'},{title:'External',src:'https://example.org/image.png'}]}}}),
        entry(1,en?'Earlier structure':'原图索引',en?'Alder House / first floor: linen room.':'梧宅一楼有被服间。',{disable:true}),
        entry(2,'Alternate layout',en?'Pine House / second floor: summer room.':'桐宅二楼有夏日室。'),
        entry(3,'Room index',en?'Ash House / first floor: gatehouse.':'李宅一楼有门房。',{characterFilter:{names:['Someone else'],isExclude:false}}),
        entry(4,'[叙笺知情:Other] Floor plan',en?'The hidden Archive is on the first floor of Flint House.':'秘藏档案室位于石宅一楼。',{vectorized:true}),
        entry(5,'Unbound layout',en?'Oak House / first floor: diamond room.':'橡宅一楼有宝石室。',{world:'Another world'})];
    return {c,entries,visitor,resident,local,room,initial,place,grid,extra,property};
}
async function start(f){
    const store=storyStore(()=>f.c);store.begin();
    const sources=await collectMapSources(f.c,f.entries,[f.visitor,f.resident]);
    store.setAuthoredMap(sources);
    return store;
}
for(const lang of ['zh','en']){
    test(lang+' full native reference ignores triggers, probability and audience; dormant alternatives stay out of current places',async()=>{
        const f=caseFor(lang),s=await start(f),ref=s.referenceLocations().atlas,en=lang==='en';
        const names=ref.nodes.map(n=>n.name);
        for(const n of [f.room,en?'hidden studio':'隐蔽画室',en?'hidden Archive':'秘藏档案室'])assert.ok(names.some(p=>p.toLowerCase()===n.toLowerCase()),n);
        assert.ok(!names.includes(en?'diamond room':'宝石室'));
        assert.deepEqual(ref.variants.map(v=>v.state).sort(),['alternative','disabled','inapplicable']);
        for(const v of ref.variants)assert.ok(v.places.some(n=>!names.includes(n)));
        assert.deepEqual(ref.images.map(i=>[i.title,i.src,i.building]),[['Floor scan',bitmap,f.property]]);
        const cabinet=ref.nodes.find(n=>n.name===f.place)?.objects.find(o=>o.name===(en?'porcelain token':'青瓷牌'));
        assert.ok(cabinet?.container);assert.equal(cabinet.sight,'hidden');assert.ok(ref.edges.some(e=>e.hidden));
        assert.ok(!JSON.stringify(s.sceneAt(f.visitor)).includes(bitmap));
    });
    test(lang+' same ordinary door gives a visitor actionable senses and the resident an identified family room without borrowing other knowledge',async()=>{
        const f=caseFor(lang),s=await start(f),en=lang==='en';
        for(const who of [f.visitor,f.resident]){
            const a=s.sceneAt(who),ex=a.surroundings.exits;assert.equal(a.here.place,f.place);
            assert.equal(ex.length,1);assert.equal(ex[0].side,'w');assert.equal(ex[0].port,'middle');
            assert.ok(ex[0].actions.includes('look') && ex[0].actions.includes('knock') && !ex[0].actions.includes('pass'));
            assert.equal(ex[0].destination,who===f.resident?f.room:undefined);
            assert.ok(a.surroundings.objects.some(o=>o.name===(en?'wooden bench':'木凳') && o.actions.includes('touch')));
            assert.ok(a.surroundings.objects.some(o=>o.name===(en?'cabinet':'木柜')));
            assert.ok(!JSON.stringify(a.surroundings).includes(en?'porcelain token':'青瓷牌'));
            const atlas=s.locations(who).atlas;
            assert.ok(!atlas.images);assert.ok(!atlas.nodes.some(n=>n.name===(en?'hidden studio':'隐蔽画室')));
            if(who===f.visitor){assert.ok(!JSON.stringify(atlas).includes(f.room));assert.ok(atlas.nodes.some(n=>n.anonymous && n.visibility==='current'));}
        }
        assert.ok(s.sceneAt(f.local).familiar.places.includes(f.room));
        assert.deepEqual(s.sceneAt(f.local).surroundings.exits,[]);
        assert.ok(!withoutMapLayout(f.grid,'').includes(en?'porcelain token':'青瓷牌'));
    });
}
test('an addressed identification of a west door is retained only by the recipient, and revisions/retraction/reopening rebuild the knowledge',async()=>{
    const f=caseFor('en'),s=await start(f);
    const append=mes=>{f.c.chat.push({name:f.resident,mes,is_user:false,extra:{}});s.reconcile(f.c.chat.length-1);};
    append('Mira told Rowan, "The west door leads to the parents’ room."');
    let a=s.sceneAt(f.visitor);assert.equal(a.surroundings.exits[0].basis,'reported');assert.equal(a.surroundings.exits[0].destination,f.room);
    assert.equal(s.sceneAt(f.visitor,1).surroundings.exits[0].destination,undefined);
    f.c.chat[1].mes='Mira told Tess, "The west door leads to the parents’ room."';s.reconcile(1);
    assert.equal(s.sceneAt(f.visitor).surroundings.exits[0].destination,undefined);
    f.c.chat.pop();s.reconcile(1,true);
    const newStore=storyStore(()=>f.c);newStore.begin();newStore.setAuthoredMap(await collectMapSources(f.c,f.entries,[f.visitor,f.resident]));
    assert.equal(newStore.sceneAt(f.visitor).surroundings.exits[0].destination,undefined);
});
test('native catalog loading requests each bound book once and preserves disabled entries without requesting global/unbound books',async()=>{
    const f=caseFor(),asked=[];
    const rows=await boundCatalogEntries(f.c,[f.extra,f.extra],async world=>{asked.push(world);return {entries:{0:{uid:0,content:'Layout',disable:true}}};});
    assert.deepEqual(asked.sort(),['County field map','Household records']);assert.ok(rows.every(e=>e.disable));
});

test('opening a closed cabinet discloses its contents only locally; closing or editing the action updates history at its original cutoff',async()=>{
    const f=caseFor('en'),s=await start(f);
    const check=(before)=>s.sceneAt(f.visitor,before).surroundings.objects.map(o=>o.name);
    const append=mes=>{f.c.chat.push({name:f.visitor,mes,is_user:true,extra:{}});s.reconcile(f.c.chat.length-1);};
    const secret='porcelain token';assert.ok(!check().includes(secret));
    append('I open the cabinet.');assert.ok(check().includes(secret));
    assert.ok(!check(1).includes(secret));assert.ok(!s.sceneAt(f.local).surroundings.objects.some(o=>o.name===secret));
    append('I close the cabinet.');assert.ok(!check().includes(secret));assert.ok(check(2).includes(secret));
    f.c.chat[1].mes='I plan to open the cabinet.';s.reconcile(1);
    assert.ok(!check(2).includes(secret));
});
test('normal pupils and a temporary regular commuter can start with supported public places and routes, including a layout from their bound supplemental book',async()=>{
    const f=caseFor('en');
    f.c.getCharacterCardFields=()=>({description:'Mira studies at North Academy. Tess walks daily from Cedar House through Ash Lane to North Gate.'});
    f.entries.push({world:f.extra,uid:77,comment:'Campus notes',constant:false,useProbability:true,probability:7,key:['never in opening'],
        content:'North Academy / first floor: school gate, east-west corridor, library and staff office.\nThe north door of the school gate opens onto an east-west corridor.\nAt the middle of the east-west corridor, the east door leads to the library.'});
    const s=await start(f),pupil=s.sceneAt(f.resident).familiar,commuter=s.sceneAt(f.local).familiar;
    assert.ok(pupil.places.includes('school gate') && pupil.places.includes('library'));assert.ok(!pupil.places.includes('staff office'));
    assert.ok(pupil.routes.some(r=>r.to==='library'));assert.deepEqual(commuter.routes,[{from:'Cedar House',to:'Ash Lane'},{from:'Ash Lane',to:'North Gate'}]);
    assert.ok(!s.sceneAt(f.local).here);
});
test('two independent mirrors retain exact source identity, and first-person embedded/character/persona ownership is scoped to its actual speaker',async()=>{
    const f=caseFor('en'),p=f.c.characters[0].data,grid=f.grid;
    p.character_book={name:'Separate property',entries:[{id:1,enabled:true,comment:'Survey',content:grid},
        {id:2,enabled:true,comment:'Different house',content:'Alder House / first floor: east-west corridor and studio.'}]};
    f.c.getCharacterCardFields=()=>({description:'I live in Cedar House with my parents.',persona:'I live in Alder House.'});
    const s=await start(f),ref=s.referenceLocations().atlas;
    assert.deepEqual(ref.nodes.filter(n=>n.name===f.place && n.building).map(n=>n.building).sort(),['Alder House','Cedar House']);
    assert.ok(s.sceneAt(f.resident).familiar.households.some(h=>h.resident===f.resident && h.home==='Cedar House'));
    assert.ok(!s.sceneAt(f.visitor).familiar.households.length);
    // Current story named only a corridor and the two houses both contain one.
    assert.deepEqual(s.sceneAt(f.visitor).surroundings.exits,[]);
});
test('explicit solar direction, cross-floor stair identity and a master-only entry condition survive structured native imports',async()=>{
    const f=caseFor('en');
    const text='One: stairs and an east-west corridor.\nTwo: stairs.\nGround stairs connect to upstairs stairs only with a pass.';
    const meta={schema:2,reference:true,mapName:'Stairs',points:[
        {name:'stairs',pointId:'ground-stair',building:'Birch House',floor:'ground floor',kind:'stairs',quote:'One: stairs and an east-west corridor.'},
        {name:'east-west corridor',pointId:'main-corridor',building:'Birch House',floor:'ground floor',kind:'corridor',axis:'ew',quote:'One: stairs and an east-west corridor.'},
        {name:'stairs',pointId:'upper-stair',building:'Birch House',floor:'first floor',kind:'stairs',quote:'Two: stairs.'}],
        routes:[{from:'stairs',to:'stairs',fromId:'ground-stair',toId:'upper-stair',fromFloor:'ground floor',toFloor:'first floor',kind:'stairs',way:'both',
            condition:'only with a pass',quote:'Ground stairs connect to upstairs stairs only with a pass.'}]};
    f.entries=[{uid:1,world:f.extra,comment:'Bound plan',content:text,extensions:{storyleafAtlas:meta},constant:false,key:[]}];
    const s=await start(f),a=s.referenceLocations().atlas;
    const e=a.edges.find(e=>e.kind==='stairs');assert.ok(e);assert.notEqual(e.from,e.to);assert.ok(e.entryCondition.includes('pass'));assert.equal(e.access,'conditional');
    assert.ok(a.nodes.some(n=>n.kind==='corridor'&&n.axis==='ew'));
});

test('named structural halls and stairs belong to the entire residential or school descendant hierarchy; same-ID roots span layers and same-named classrooms remain distinct',async()=>{
    const f=caseFor('en');
    f.c.getCharacterCardFields=()=>({description:'Mira attends North Academy.'});
    const defs=[
        ['North Academy','school','building','','','','campus'],['Grade Wing','wing','building','North Academy','','','campus'],
        ['North Academy','school','building','','','','campus-map'],['second floor','upper','floor','Grade Wing','Grade Wing','','wing'],
        ['Willow Spine','spine','corridor','second floor','Grade Wing','second floor','wing'],
        ['Upper Rise','rise','stairs','second floor','Grade Wing','second floor','wing'],
        ['Class Seven','class-secondary','room','second floor','Grade Wing','second floor','wing'],
        ['Class Seven','class-primary','room','ground floor','Annex Building','ground floor','next'],
    ];
    const points=defs.map(([name,pointId,kind,parent,building,floor,group])=>({name,pointId,kind,parent,building,floor,group,layerId:group,quote:name+' @ '+pointId+' / '+group}));
    const edge={from:'Willow Spine',to:'Upper Rise',fromId:'spine',toId:'rise',way:'both',kind:'passage',building:'Grade Wing',floor:'second floor',quote:'Willow Spine connects to Upper Rise.'};
    const content=[...points.map(n=>n.quote),edge.quote].join('\n');
    let at=0;for(const p of points){p.quoteStart=at;at+=p.quote.length+1;}
    f.entries=[{uid:9,world:f.extra,comment:'Town map',content,key:[],constant:false,extensions:{storyleafAtlas:{schema:2,reference:true,points,routes:[edge]}}}];
    const s=await start(f),master=s.referenceLocations().atlas,known=s.sceneAt(f.resident).familiar;
    assert.equal(master.nodes.filter(n=>n.name==='North Academy').length,1);
    assert.equal(master.nodes.find(n=>n.name==='North Academy').groups.length,2,
        JSON.stringify(master.nodes.find(n=>n.name==='North Academy').groups));
    assert.equal(master.nodes.filter(n=>n.name==='Class Seven').length,2);
    assert.ok(known.places.includes('Willow Spine')&&known.places.includes('Upper Rise'));
    assert.ok(known.routes.some(r=>r.from==='Willow Spine'&&r.to==='Upper Rise'));
    assert.ok(!known.places.includes('Class Seven'));
});

test('active global books participate even without a character binding, disabled/alternative entries remain labelled, author-only geography stays out of both people and writing',async()=>{
    const f=caseFor(),global='Selected global map';
    f.c.worldInfo.globalSelect=[global];
    const priv='[叙笺作者私密]\nRoom: east-west corridor\nThe south door leads to the Copper Vault.\nThe silver trophy stands against the south wall.\n[/叙笺作者私密]';
    const setting={world:global,uid:88,comment:'Global site map',constant:true,content:'Birch Lodge / second floor: lobby and office.\n'+priv};
    f.entries.push(setting,{world:global,uid:89,disable:true,comment:'Out of service',content:'Winter House / first floor: maple room.'});
    const s=await start(f),master=s.referenceLocations().atlas;
    assert.ok(master.nodes.some(n=>n.name==='Copper Vault'));assert.ok(master.nodes.some(n=>n.objects.some(o=>o.name==='silver trophy')));
    assert.ok(master.variants.some(v=>v.state==='disabled'&&v.places.includes('maple room')));
    for(const person of [f.visitor,f.resident]){
        assert.ok(!JSON.stringify(s.sceneAt(person).surroundings).includes('silver trophy'));
        assert.ok(!s.locations(person).atlas.nodes.some(n=>n.name==='Copper Vault'));
    }
    const {writingBookEntry}=await import('../src/map-writing.js');
    assert.ok(!JSON.stringify(writingBookEntry(setting,f.resident)).includes('Copper Vault'));
    const untouched=[...f.c.worldInfo.globalSelect];assert.deepEqual(untouched,[global]);
    s.setAuthoredMap(await collectMapSources(f.c,f.entries,[f.visitor,f.resident],{globalBooks:[]}));
    assert.ok(!s.referenceLocations().atlas.nodes.some(n=>n.name==='Copper Vault'));
    assert.deepEqual(f.c.worldInfo.globalSelect,untouched,'an authoritative empty native selection does not mutate saved settings');
});
test('a named routine is available before a dormant book triggers; a general school journey never becomes a physical doorway; return transport remains optional',async()=>{
    const f=caseFor('zh');f.entries.push({world:f.extra,uid:95,comment:'同校日常',constant:false,key:['no trigger'],
        content:'叶禾通常从柳宅去南山中学上学。陈桐通常从柳宅去南山中学上学。\n放学可等公交，也可沿路步行。'});
    const s=await start(f);
    for(const p of [f.resident,f.local]){
        const route=s.sceneAt(p).familiar.routes.find(r=>r.from==='柳宅'&&r.to==='南山中学');
        assert.ok(route);assert.deepEqual(route.returnOptions,['walk','bus']);
        assert.ok(!s.sceneAt(p).surroundings.exits.some(e=>e.destination==='南山中学'));
        assert.ok(s.locations(p).atlas.edges.some(e=>e.relation==='itinerary'));
    }
});
