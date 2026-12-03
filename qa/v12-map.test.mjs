import test from 'node:test';
import assert from 'node:assert/strict';
import {mapGroups} from '../src/geography.js';
import {overviewRows,routeBearing} from '../src/map-projection.js';

function stamp(id,subject,quote,spatial,extra={}) {
    const floor=extra.floor || 0;
    return {floor,current:true,note:{id,subject,source:'s'+floor,known:['Lin'],kind:'地点',mode:'state',quote,value:quote,
        sourceRevision:'r',quoteStart:0,knowledge:'直接见闻',spatial,...extra}};
}

test('map deduplicates the same current place across extraction and observation, without promoting rumors',()=>{
    const a=stamp('a','Lin','Lin is now at the Yard.',{type:'position',place:'Yard'});
    const b=stamp('b','Lin','Lin is now at the Yard.',{type:'position',place:'Yard'});
    const rumor=stamp('c','Lin','I heard that the Tower exists.',{type:'place',place:'Tower'},{knowledge:'说者声称'});
    const map=mapGroups([a,b,rumor]);
    assert.deepEqual(map.groups.find(g=>g.title==='当前位置').items.map(x=>x.id),['a']);
    assert.deepEqual(map.atlas.nodes.map(x=>[x.name,x.people]),[['Yard',['Lin']]]);
    assert.ok(map.groups.find(g=>g.title==='听说与设想'));
});

test('map keeps all known places across pages, separates route access and preserves evidence for both endpoints and closure',()=>{
    const route=stamp('route','Hall','The Hall from the Yard to the Dock is open both ways.',{type:'route',from:'Yard',to:'Dock',via:'Hall',access:'open',way:'both'},{floor:1});
    const closed=stamp('closed','Hall','The Hall is now blocked.',{type:'route',via:'Hall',access:'blocked'},{floor:3});
    const places=Array.from({length:15},(_,i)=>stamp('v'+i,'Lin','Lin visited Place'+i,{type:'visit',place:'Place'+i},{mode:'event',floor:i+4}));
    const rows=[closed,route,...places],first=mapGroups(rows);
    assert.equal(first.atlas,mapGroups(rows,1).atlas);
    assert.ok(first.more);assert.equal(first.atlas.nodes.length,17);
    assert.deepEqual(first.atlas.edges.map(r=>[r.from,r.to,r.access,r.origin?.id,r.evidence?.id]),[['yard','dock','blocked','route','closed']]);
    const other=mapGroups([route]);assert.equal(other.atlas.edges[0].access,'open');
});

test('compass uses stated orientation only, and viewing from the other end reverses geographical bearing',()=>{
    assert.equal(routeBearing('向东'), 'e');assert.equal(routeBearing('North-West',true),'se');
    assert.equal(routeBearing('via the gardens'),'');assert.equal(routeBearing(undefined,true),'');
});

test('overview stays within the selected viewpoint and highlights only supported co-location',()=>{
    const a=stamp('a','Lin','Lin is now at the Yard.',{type:'position',place:'Yard'}).note;
    const b=stamp('b','Rowan','Rowan is now at the Yard.',{type:'position',place:'Yard'}).note;
    const c=stamp('c','Iris','Iris is now at the Dock.',{type:'position',place:'Dock'}).note;
    const g=[{title:'当前位置',items:[b,c,a]}];
    const result=overviewRows([],'Lin',{locations:g,people:[]});
    assert.equal(result[0].value,'Yard');assert.deepEqual(new Set(result[1].value.split(' · ')),new Set(['Rowan','Lin']));
    assert.deepEqual(overviewRows([],'Unlocated',{locations:g,people:[]}).map(x=>x.items),[[],[],[],[]]);
});