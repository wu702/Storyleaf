import test from 'node:test';
import assert from 'node:assert/strict';
import {collectMapSources,familiarityRules} from '../src/map-sources.js';
import {authoredAtlasNotes} from '../src/text-atlas.js';
const player='Rowan',actor='Mira',bindings=[player,actor];
const c={name1:player,name2:actor,characterId:0,characters:[{avatar:'Mira.png',data:{extensions:{world:'Fog Atlas'}}}],
    worldInfo:{charLore:[{name:'Mira',extraBooks:['City supplement']}]},chatMetadata:{world_info:'This chat'},powerUserSettings:{persona_description_lorebook:'Private home'}};
const entry=(world,uid,fields={})=>({world,uid,constant:true,content:'Map: Hall → Pier',comment:'Town map',...fields});
const views=(s,who,purpose='view')=>authoredAtlasNotes(s,who,player,{purpose});

test('only bound and active world, chat, persona and extra books contribute; strict tags limit view and writing',async()=>{
    const books=[entry('Fog Atlas',1),entry('City supplement',2),entry('This chat',3),entry('Private home',4),entry('Globally loaded',5),
        entry('Fog Atlas',6,{constant:false,key:['chalk']}),entry('Fog Atlas',7,{disabled:true}),entry('Fog Atlas',8,{delay:2}),
        entry('Fog Atlas',9,{content:'Map: {{getvar::secret}} → Hall'}),entry('Fog Atlas',10,{comment:'[叙笺知情:Mira] Town map'}),
        entry('Fog Atlas',11,{characterFilter:{names:['Another'],isExclude:false}})];
    const sources=await collectMapSources(c,books,[{viewer:player,query:'chalk'},actor]);
    assert.deepEqual(sources.map(s=>s.id),['world:Fog Atlas:1','world:City supplement:2','world:This chat:3','world:Private home:4','world:Fog Atlas:6','world:Fog Atlas:10']);
    assert.equal(views(sources,player,'writing').length,0);
    assert.deepEqual(views(sources,actor,'writing').map(n=>n.source),['world:Fog Atlas:10']);
    assert.ok(!views(sources,actor).some(n=>n.source==='world:Private home:4'));
});

test('being in the same place does not teach both actors the reference atlas; Chinese and English familiarity stays scoped',async()=>{
    for(const [description,area] of [['Mira is familiar with North Ward.\nMap: North Ward → Glass Cellar','North Ward'],
        ['Mira熟悉北区。\n地图：北区 → 玻璃地下室','北区']]) {
        const ctx={...c,chat:[{name:actor,mes:'Mira and Rowan stand together.'}],getCharacterCardFields:()=>({description,persona:'Map: Hidden Loft → Sea Gate'})};
        const sources=await collectMapSources(ctx,[entry('Fog Atlas',1)],bindings);
        const moss=views(sources,actor,'writing');
        assert.deepEqual(moss.map(n=>[n.spatial.type,n.spatial.place]),[['place',area]]);
        assert.equal(moss[0].mapFamiliar,true);
        assert.deepEqual(views(sources,player,'writing'),[]);
        assert.ok(views(sources,player).some(n=>n.source.startsWith('persona')));
        assert.ok(!views(sources,actor).some(n=>n.source.startsWith('persona')));
    }
});

const index="const world = 'Fog Atlas';\nconst enabled = () => currentCard()?.data?.extensions?.world === world;";
const locations="const home=[{id:'A',name:'Loft',aliases:['Upper Loft']},{id:'B',name:'Garden',aliases:[]}];\nconst town=[{id:'C',name:'Arch',aliases:[]}];\nexport const layers={home:{name:'House',points:home,linkedCount:2,linkLabel:'Near the stair'},town:{name:'Town',points:town}};\nthrow Error('must never execute');";
test('optional legacy JS is read as literal data for its bound book; arrays and link counters do not create paths',async()=>{
    const reads=[];const readLocalFile=async key=>{reads.push(key);return key==='index.js'?index:locations;};
    const sources=await collectMapSources(c,[],bindings,{readLocalFile});
    assert.deepEqual(reads,['index.js','locations.mjs']);assert.equal(sources.length,1);
    assert.deepEqual(sources[0].groups.map(g=>g.name),['House','Town']);
    const notes=views(sources,player);assert.deepEqual(notes.map(n=>n.spatial.place),['Loft','Garden','Arch']);
    assert.deepEqual(notes[0].spatial.aliases,['Upper Loft']);
    assert.deepEqual(views(sources,actor,'writing'),[]);assert.deepEqual(views(sources,player,'writing'),[]);
    const rejected=await collectMapSources(c,[],bindings,{readLocalFile:async key=>key==='index.js'?index:locations.replace("name:'Loft'","name:run()")});
    assert.deepEqual(rejected,[]);
    const wrong=[];await collectMapSources(c,[],bindings,{readLocalFile:async key=>{wrong.push(key);return index.replace('Fog Atlas','Other map');}});
    assert.deepEqual(wrong,['index.js']);
});

test('explicitly bound reference books can be browsed without triggering keywords and reveal nothing through other bindings',async()=>{
    const reference={constant:false,key:['not-in-dialogue'],comment:'[叙笺参考地图] Harbor',
        content:'Mira is familiar with North Ward.\nMap: Harbor → Pier'};
    const result=await collectMapSources(c,[entry('Fog Atlas',21,reference),entry('Unbound',22,reference),
        entry('Fog Atlas',23,{...reference,disabled:true}),entry('Fog Atlas',24,{...reference,disable:true}),
        entry('This chat',25,{constant:false,extensions:{storyleafAtlas:{reference:true}}})],bindings);
    assert.deepEqual(result.map(s=>s.id),['world:Fog Atlas:21','world:This chat:25']);
    assert.ok(result.every(s=>s.referenceOnly && s.known.length===0 && !s.familiarity.length));
    assert.ok(views(result,player).length>0);
    for(const who of bindings) assert.deepEqual(views(result,who,'writing'),[]);
});

test('natural backgrounds belong to their actual person; regular commutes do not establish current access or arrival',async()=>{
    const text=['Linn studies at North Academy.','木青长期住在雾湾镇。','阿澄每天从北门通勤到码头。','Orr commutes from East Gate to Market Square.',
        'Mira might live in North Ward.','阿原没有就读于雾湾中学。','[叙笺熟悉范围] 立秋｜东巷｜听说',
        '[Storyleaf familiarity] Nell | Garden | regular | public areas=Garden'].join('\n');
    const result=await collectMapSources({...c,getCharacterCardFields:()=>({description:text})},[],bindings);
    const get=who=>familiarityRules(result,who,player);
    assert.deepEqual(get('Linn').map(r=>[r.relation,r.places,r.publicAreas]),[['school',['North Academy'],['North Academy']]]);
    assert.deepEqual(get('木青').map(r=>[r.relation,r.places]),[['residence',['雾湾镇']]]);
    assert.deepEqual(get('阿澄')[0].routes,[{from:'北门',to:'码头',way:'forward'}]);
    assert.deepEqual(get('Orr')[0].routes,[{from:'East Gate',to:'Market Square',way:'forward'}]);
    assert.deepEqual(get('Mira'),[]);assert.deepEqual(get('阿原'),[]);assert.deepEqual(get('Rowan'),[]);
    assert.deepEqual(get('立秋'),[]);assert.equal(views(result,'立秋','writing')[0].mapStanding,'report');
    assert.equal(views(result,'Orr','writing')[0].spatial.access,'unknown');assert.ok(!views(result,'Orr','writing').some(n=>n.spatial.type==='position'));
    assert.deepEqual(get('Nell')[0].publicAreas,['Garden']);
});
