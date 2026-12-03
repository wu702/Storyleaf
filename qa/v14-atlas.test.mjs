import test from 'node:test';
import assert from 'node:assert/strict';
import {collectMapSources} from '../src/map-sources.js';
import {authoredAtlasNotes,withoutMapLayout} from '../src/text-atlas.js';
import {mapGroups} from '../src/geography.js';
import {interiorFacts} from '../src/physical-atlas.js';
import {storyStore} from '../src/store.js';

const chinese=['柳宅一楼有玄关、客厅和父母房。','房间：玄关','玄关的北门外接东西走廊。','东西走廊中段有岔口。',
    '岔口向北经南北走廊到客厅。','东西走廊中段西侧的门通往父母房。','东西走廊东端北侧的门通往客房。',
    '房间：客厅','沿西墙的沙发。','边几下层的遥控器。','进门左手是画架。','一楼的楼梯通往二楼的楼梯。','柳宅二楼有走廊和客房。',
    '松宅一楼有走廊和书房。','东河中学一楼有校门和办公室。','南岭中学一楼有校门和办公室。'];
const english=['Cedar House / first floor: foyer, lounge and parents’ room.','Room: foyer',
    'The north door of the foyer opens onto an east-west corridor.','The east-west corridor has a junction in its middle.',
    'From the junction, go north through the north-south corridor to the lounge.',
    'At the middle of the east-west corridor, the west door leads to the parents’ room.',
    'At the east end of the east-west corridor, the north exit opens into the guest bedroom.',
    'Room: lounge','The sofa stands against the west wall.','The remote is on the lower shelf of the side table.',
    'The stairs connect the first floor and the second floor.','Cedar House / second floor: hallway and bedroom.','Pine House / first floor: hallway and study.',
    'North Academy / first floor: school gate and office.','West School / first floor: school gate and office.'];
function setup(player,actor,background){
    const c={name1:player,name2:actor,characterId:0,characters:[{avatar:actor+'.png',data:{extensions:{world:'Independent guide'}}}],
        chat:[{name:actor,mes:'…',is_user:false,extra:{}}],chatMetadata:{},maxContext:16000,
        getCurrentChatId:()=>'independent-'+player,getCharacterCardFields:()=>({description:background}),getTokenCountAsync:async t=>Math.ceil(t.length/2)};
    const store=storyStore(()=>c);store.begin();
    return {c,store};
}
async function load(c,store,text,active=true){
    const entry={world:'Independent guide',uid:5,constant:true,comment:'Local notes',content:text,disable:!active};
    const sources=await collectMapSources(c,[entry],[c.name1,c.name2]);
    store.setAuthoredMap(sources,store.current().id);return sources;
}
for(const [lang,player,actor,minor,lines,background,home,foyer,corridor,junction,passage,lounge,parents,guest,remote,container,gate] of [
    ['中文','南柯','叶禾','林莲',chinese,'叶禾和父母住在柳宅。林莲和父母住在柳宅。','柳宅','玄关','东西走廊','岔口','南北走廊','客厅','父母房','客房','遥控器','边几','校门'],
    ['English','Rowan','Mira','Linn',english,'Mira lives in Cedar House with her parents. Linn lives in Cedar House with her parents.','Cedar House','foyer','east-west corridor','junction','north-south corridor','lounge','parents’ room','guest bedroom','remote','side table','school gate']]){
    test(lang+' unmarked bound book and card build the same house per observer, with room details, side, port and separate doors',async()=>{
        const {c,store}=setup(player,actor,background);
        const sources=await load(c,store,lines.join('\n'));
        const all=store.referenceLocations().atlas;
        const pick=(atlas,name,b=home)=>atlas.nodes.find(n=>n.name===name && n.building===b);
        const link=(atlas,a,b)=>atlas.edges.find(e=>!e.relation && e.from===pick(atlas,a)?.key && e.to===pick(atlas,b)?.key);
        const f=pick(all,foyer),h=pick(all,corridor),l=pick(all,lounge);
        assert.equal(all.nodes.filter(n=>n.name===home).length,1,'one building across its floors');
        const staircase=all.edges.find(e=>e.kind==='stairs');
        assert.ok(staircase);assert.notEqual(staircase.from,staircase.to);
        assert.notEqual(all.nodes.find(n=>n.key===staircase.from).floor,all.nodes.find(n=>n.key===staircase.to).floor);
        assert.ok(f&&h&&l);assert.equal(h.axis,'ew');assert.equal(pick(all,passage).axis,'ns');
        assert.equal(link(all,foyer,corridor)?.fromSide,'n');assert.equal(link(all,corridor,junction)?.fromPort,'middle');
        assert.equal(link(all,junction,passage)?.fromSide,'n');assert.equal(link(all,passage,lounge)?.fromSide,'n');
        assert.equal(link(all,corridor,parents)?.fromPort,'middle');assert.equal(link(all,corridor,guest)?.fromPort,'e');
        assert.ok(!link(all,foyer,lounge));assert.equal(l.objects.length,2);
        const device=l.objects.find(o=>o.name===remote);assert.equal(device.container,container);assert.ok(device.quote.includes(remote));
        assert.ok(!all.nodes.some(n=>n.name===remote));assert.equal(all.nodes.filter(n=>n.name===gate).length,2);
        assert.ok(!all.edges.some(e=>!e.relation && e.evidence?.spatial?.relativePosition));
        for(const who of [actor,minor]){
            const known=store.locations(who).atlas;
            assert.ok(pick(known,parents),'resident can name family room');
            assert.ok(!pick(known,guest),'unfamiliar private room retained by reference only');
            assert.equal(link(known,corridor,parents)?.fromSide,'w');
            assert.equal(link(known,corridor,parents)?.access,'unknown');
            assert.equal(pick(known,lounge)?.objects.length,0);
        }
        const visitor=store.locations(player).atlas;
        assert.ok(!visitor.nodes.some(n=>n.name===parents));assert.equal(visitor.edges.length,0);
        assert.deepEqual(authoredAtlasNotes(sources,player,player,{purpose:'writing'}).filter(n=>n.spatial.type==='object'),[]);
        await load(c,store,lines.join('\n'),false);assert.ok(!store.referenceLocations().atlas.nodes.some(n=>n.name===remote||n.name===parents));
    });
}
test('ordinary bilingual material masks spatial clauses, keeps the public sentence and ignores intentions and negated links',()=>{
    const ordinary='店主总会记住来客的名字。';
    const before=ordinary+'\n'+chinese.slice(0,6).join('\n')+'\nRobin collects postcards.';
    const publicText=withoutMapLayout(before,'普通角色资料');
    assert.ok(publicText.includes(ordinary));assert.ok(publicText.includes('Robin collects postcards.'));
    assert.ok(!/东西走廊|父母房|向北经/u.test(publicText));
    for(const s of ['玄关的北门并没有通往密室。','The south door does not open into the vault.',
        'Mira plans to put the key in the drawer.','我打算把遥控器放回客厅的边几下层。'])assert.deepEqual(interiorFacts(s,{place:'foyer'}),[]);
});
test('object placements are revised independently of routes and keep absolute and relative placements and containers',()=>{
    const first=interiorFacts('我把遥控器放在抽屉里。',{place:'书房',building:'柳宅'})[0];
    const second=interiorFacts('我把遥控器放回边几下层。',{place:'客厅',building:'柳宅'})[0];
    const en=interiorFacts('I put the remote back on the lower shelf of the side table.',{place:'lounge'})[0];
    assert.equal(second.spatial.container,'边几');assert.equal(en.spatial.container,'side table');assert.equal(en.spatial.object,'remote');
    const row=(f,i)=>({note:{id:'source'+i,source:'m'+i,mode:'state',kind:'物品',known:['我'],subject:f.spatial.object,
        quote:f.quote,quoteStart:0,sourceRevision:'1',knowledge:'直接见闻',spatial:f.spatial,sceneOnly:true,sceneGrounded:true},current:true,floor:i});
    const old=row(first,1),next=row(second,2),projection=mapGroups([next,old]).atlas;
    assert.deepEqual(projection.nodes.filter(n=>n.objects.length).map(n=>[n.name,n.objects[0].position]),[['客厅','边几下层']]);
    assert.deepEqual(projection.edges,[]);
    const read=rows=>mapGroups(rows).atlas.nodes.filter(n=>n.objects.length).map(n=>[n.name,n.objects[0].position]).sort();
    assert.deepEqual(read([old,next]),[['客厅','边几下层']]);
    assert.deepEqual(read([old]),[['书房','抽屉里']],'withdrawing the transfer restores the previous placement');
    const lamp1=interiorFacts('沿西墙的台灯。',{place:'书房',building:'柳宅'})[0];
    const lamp2=interiorFacts('沿东墙的台灯。',{place:'客厅',building:'柳宅'})[0];
    assert.deepEqual(read([row(lamp1,1),row(lamp2,2)]),[['书房','沿西墙'],['客厅','沿东墙']]);
});

test('browsing an ordinary bound, dormant keyword entry reveals its map only in player reference and preserves the other WI filters',async()=>{
    const {c,store}=setup('Rowan','Mira','Mira likes pottery.');
    const item={world:'Independent guide',uid:12,key:['unmentioned activation'],constant:false,comment:'Site notes',
        content:'Pine House / first floor: foyer and lounge.\nThe north door of the foyer opens onto an east-west corridor.\nMira lives in Pine House.'};
    const entries=[item,{...item,uid:13,world:'Unbound'}, {...item,uid:14,disable:true},{...item,uid:15,useProbability:true,probability:20},
        {...item,uid:16,cooldown:7},{...item,uid:17,characterFilter:{names:['other'],isExclude:false}},
        {...item,uid:18,comment:'[叙笺知情:Mira] Site notes'},{...item,uid:19,content:'The baker sells postcards.'}];
    const sources=await collectMapSources(c,entries,[c.name1,c.name2]);assert.deepEqual(sources.map(s=>s.id),['world:Independent guide:12']);
    assert.deepEqual(sources[0].known,[]);assert.deepEqual(sources[0].familiarity,[]);
    store.setAuthoredMap(sources,store.current().id);
    assert.ok(store.referenceLocations().atlas.nodes.some(n=>n.name==='foyer'));
    assert.ok(!store.locations(c.name1).atlas.nodes.some(n=>n.name==='foyer'));
    assert.ok(!store.snapshot().travelFor(c.name1,'return to the foyer').items.some(r=>r.from==='foyer'||r.place==='foyer'));
    // The map can independently ground a named resident in their own home's
    // common area even before a lore keyword fires. Access and arrival remain unknown.
    assert.ok(store.locations(c.name2).atlas.nodes.some(n=>n.name==='foyer'&&n.knowledge==='familiar'));
    assert.equal(store.sceneAt(c.name2).here,null);
});

test('native unmarked card layout, Chinese room-first address and a named temporary guide stay accessible to their proper readers',async()=>{
    const {c,store}=setup('席音','书棠','书棠是钟匠。\nThe Scarlet Workshop is on the second floor of Chestnut Manor.');
    const entries=[['一页建筑笔记','琥珀档案室位于栖山行政楼一层。'],['向导的工作','临时向导熟悉琥珀档案室。']]
        .map(([comment,content],uid)=>({world:'Independent guide',uid,constant:true,comment,content}));
    const sources=await collectMapSources(c,entries,[c.name1,c.name2,'临时向导']);
    store.setAuthoredMap(sources,store.current().id);
    const reference=store.referenceLocations().atlas;
    assert.deepEqual(reference.nodes.filter(n=>n.name==='琥珀档案室').map(n=>[n.building,n.floor,n.kind]),[['栖山行政楼','一层','room']]);
    assert.equal(reference.nodes.filter(n=>n.name==='栖山行政楼').length,1);
    assert.ok(reference.nodes.some(n=>n.name==='Scarlet Workshop'&&n.building==='Chestnut Manor'));
    assert.ok(store.locations('临时向导').atlas.nodes.some(n=>n.name==='琥珀档案室'));
    for(const p of [c.name1,c.name2])assert.ok(!store.locations(p).atlas.nodes.some(n=>n.name==='琥珀档案室'||n.name==='Scarlet Workshop'));
});
test('an object blocks only the specifically witnessed exit and a later explicit clearance restores it',()=>{
    const notes=authoredAtlasNotes([{id:'layout',rev:'1',type:'character',title:'Plan',known:['Mira'],text:
        'Room: foyer\nThe north door of the foyer opens onto an east-west corridor.\nThe west door of the foyer opens onto a north-south corridor.'}],'Mira','Mira');
    const observed=(line,floor)=>interiorFacts(line,{place:'foyer'}).map((f,i)=>({floor,current:true,note:{id:'seen'+floor+':'+i,
        source:'m'+floor,sourceRevision:'r',quote:f.quote,quoteStart:f.start,mode:'state',kind:f.spatial.type==='object'?'物品':'地点',
        subject:f.spatial.object||f.spatial.via||'Mira',known:['Mira'],knowledge:'直接见闻',spatial:f.spatial,sceneGrounded:true}}));
    const refs=notes.map(note=>({current:true,note})),boxes=observed('The crate blocks the north door.',1);
    const routes=rows=>Object.fromEntries(mapGroups(rows).atlas.edges.filter(e=>e.kind==='door').map(e=>[e.fromSide,e.access]));
    assert.deepEqual(routes([...refs,...boxes]),{n:'blocked',w:'unknown'});
    assert.deepEqual(routes([...refs,...boxes,...observed('The north door is now clear.',2)]),{n:'open',w:'unknown'});
    assert.deepEqual(routes([...refs,...observed('I put the crate by the door.',3)]),{n:'unknown',w:'unknown'});
});
