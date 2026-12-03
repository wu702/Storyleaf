import test from 'node:test';
import assert from 'node:assert/strict';
import {housePlan,boundHouseBook} from './v14-map-fixture.mjs';
import {northMapLayout,mapArea,scenePlace} from '../src/north-map.js';
import {objectRecords} from '../src/map-inspector.js';

const plan=housePlan(),foreign=housePlan('Guest'),foyer=plan.nodes.find(n=>n.key==='foyer');
const byKey=layout=>new Map(layout.points.map(p=>[p.node.key,p]));
test('a north door opens onto a horizontal corridor; each documented midpoint and end attaches independently',()=>{
    const chart=northMapLayout(plan.nodes,plan.edges,'foyer'),pos=byKey(chart);
    assert.equal(pos.get('foyer').x,0);assert.equal(pos.get('foyer').y,0);
    const h=pos.get('eastHall'),v=pos.get('northHall'),l=pos.get('lounge');
    assert.ok(h.y<0 && h.rx>h.ry);
    assert.ok(v.y<h.y && v.ry>v.rx && l.y<v.y);
    const middle=chart.links.find(e=>e.edge.to==='northHall');
    const west=chart.links.find(e=>e.edge.to==='sideRoom');
    assert.ok(middle && west && west.start.x<middle.start.x);
    assert.ok(pos.get('parents').x<h.x && pos.get('steps').x>h.x);
    assert.equal(chart.links.filter(e=>e.edge.from==='eastHall'||e.edge.to==='eastHall').length,5);
    assert.equal(pos.has('entryDoor'),false);
    assert.equal(pos.has('upper'),false);
    assert.ok(!chart.links.some(e=>e.edge.relation));
});
test('panning changes the origin while cardinal and port geometry stays fixed across browsing and filtered knowledge',()=>{
    const resident=byKey(northMapLayout(plan.nodes,plan.edges,'foyer'));
    const moved=byKey(northMapLayout(plan.nodes,plan.edges,'eastHall'));
    const guest=byKey(northMapLayout(foreign.nodes,foreign.edges,'foyer'));
    for(const [key,p] of moved) assert.deepEqual([p.x,p.y],[resident.get(key).x-resident.get('eastHall').x,resident.get(key).y-resident.get('eastHall').y]);
    for(const [key,p] of guest) assert.deepEqual([p.x,p.y],[resident.get(key).x,resident.get(key).y]);
    assert.equal(guest.get('parents').node.name,'西边一扇门');
});
test('geography and proposals never become paths; an isolated bearing positions a landmark without a walkable line',()=>{
    const layout=northMapLayout(plan.nodes,[...plan.edges,{from:'foyer',to:'studio',standing:'plan',direction:'north'}],'inn');
    const pos=byKey(layout);
    assert.ok(pos.get('jetty').x>0);
    assert.deepEqual(layout.links,[]);assert.ok(!pos.has('foyer') && !pos.has('studio'));
    const local=mapArea(plan.nodes,foyer,'near',plan.edges);
    assert.deepEqual(local.map(n=>n.key).sort(),['eastHall','entryDoor','foyer']);
    assert.ok(mapArea(plan.nodes,foyer,'building',plan.edges).some(n=>n.key==='upper'));
    assert.ok(mapArea(plan.nodes,foyer,'town',plan.edges).some(n=>n.key==='jetty'));
    assert.ok(!mapArea(plan.nodes,foyer,'floor',plan.edges).some(n=>n.key==='upper'));
});
test('a disputed place name never selects one of two same-name rooms by list order',()=>{
    const location={place:'西段储藏室'};
    assert.equal(scenePlace(plan.nodes,'NoOne',location),undefined);
    assert.equal(scenePlace(plan.nodes,'NoOne',{...location,level:'二层'}).key,'upperSide');
    assert.equal(scenePlace(plan.nodes,'NoOne',{place:'云岬馆'}).key,'inn');
    assert.equal(scenePlace(plan.nodes,'Lin',null,true),undefined);
});
test('room inventory remains scoped and updates its container without creating a new route',()=>{
    const room=plan.nodes.find(n=>n.key==='lounge');
    const next={...plan,objects:[{room:'客厅',name:'遥控器',placement:'边几下层',container:'边几'}]};
    assert.equal(objectRecords(room,next,plan.nodes).find(i=>i.name==='遥控器').placement,'边几下层');
    const sameName=plan.nodes.find(n=>n.key==='upperSide');
    assert.deepEqual(objectRecords(sameName,{...plan,objects:[{room:'西段储藏室',name:'剪刀'}]},plan.nodes),[]);
});
for(const lang of ['zh','en']) test(lang+' bound prose produces a north-facing exit, a junction on the corridor, and independent floor geometry',async()=>{
    const f=await boundHouseBook(lang),{nodes,edges}=f.reference;
    const named=name=>nodes.find(n=>n.name===name && n.building===f.home);
    const foyer=named(f.foyer),hall=named(f.hall),turn=named(f.turn),north=named(f.north),room=named(f.lounge);
    assert.ok(foyer&&hall&&turn&&north&&room);
    const local=byKey(northMapLayout(mapArea(nodes,foyer,'near',edges),edges,foyer.key));
    assert.ok(local.get(hall.key).y<0);
    const floor=mapArea(nodes,hall,'floor',edges);
    const graph=northMapLayout(floor,edges,hall.key),p=byKey(graph);
    assert.deepEqual([p.get(turn.key).x,p.get(turn.key).y],[0,0]);
    assert.ok(p.get(north.key).y<0 && p.get(room.key).y<p.get(north.key).y);
    // The door to the foyer has no corridor slot in the book. It cannot
    // silently become the door opposite the documented middle junction.
    assert.equal(p.has(foyer.key),false);
    assert.ok(room.objects.some(i=>i.name===f.remote && i.container));
});
