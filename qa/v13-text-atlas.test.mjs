import test from 'node:test';
import assert from 'node:assert/strict';
import {textAtlasNotes,authoredAtlasNotes} from '../src/text-atlas.js';
const docs=(text,title='雾湾地图',type='world')=>[{id:'fictional atlas',rev:'1',text,title,type,known:['Rowan']}];
const view=(source,viewer='Rowan',purpose='view')=>authoredAtlasNotes(source,viewer,'Rowan',{purpose});

test('explicit bilingual arrows, via and one-way passages preserve source offsets and unknown access',()=>{
    for(const [text,from,to,via,way] of [['Map: Hall -> Pier via Canal','Hall','Pier','Canal','forward'],['地图：前厅 ↔ 中庭（长廊）','前厅','中庭','长廊','both'],
        ['地图：中庭 ↔ 茶坊（石径）','中庭','茶坊','石径','both'],
        ['Map: Market <- North Gate','North Gate','Market',undefined,'forward'],['雾湾地理\n从北站途经石桥可到仓库。','北站','仓库','石桥','forward']]) {
        const source=docs(text);const n=view(source).find(n=>n.spatial.type==='route');assert.ok(n,text);
        assert.deepEqual([n.spatial.from,n.spatial.to,n.spatial.via,n.spatial.way,n.spatial.access],[from,to,via,way,'unknown']);
        assert.equal(text.slice(n.quoteStart,n.quoteStart+n.quote.length),n.quote);
        assert.equal(n.mapStanding,'map');assert.equal(n.mode,'event');
    }
});

test('place lists, region trees and real bearings do not invent links, travel or reverse exits',()=>{
    const source=docs('地图\n雾城：\n├── 钟楼\n└── 广场\n地点：药铺、北井\n钟楼位于广场以北。\nNorth Pier is east of Market Square.');
    const notes=view(source),places=notes.filter(n=>n.spatial.type==='place');
    for(const wanted of ['钟楼','广场','药铺','北井','North Pier']) assert.ok(places.some(n=>n.spatial.place===wanted),wanted);
    assert.equal(places.find(n=>n.spatial.place==='钟楼' && n.mapArea)?.mapArea,'雾城');
    assert.ok(places.some(n=>n.spatial.place==='钟楼' && n.spatial.from==='广场' && n.spatial.direction==='北'));
    assert.ok(places.some(n=>n.spatial.place==='North Pier' && n.spatial.direction==='east'));
    assert.ok(notes.every(n=>n.spatial.type==='place'));
});

test('planned or reported routes, unrelated mind maps and private author markup stay separate',()=>{
    const source=docs('计划路线：北门 → 灰台\n传闻地图：仓库 ↔ 湾口\n[叙笺作者私密]蓝台 ↔ 密门[/叙笺作者私密]','路线信息');
    assert.deepEqual(view(source).map(n=>[n.mapStanding,n.spatial.access]),[['plan','unknown'],['report','unknown']]);
    assert.deepEqual(view(source,'Mira'),[]);
    assert.deepEqual(view(docs('情绪地图\n快乐 → 兴奋','人物关系与情绪地图')),[]);
    assert.deepEqual(view(docs('Anger leads to fear.','Character profile','character')),[]);
    const chat={id:'m',rev:'1',index:1,user:true,name:'Rowan',text:'Map: Red Hall ↔ North Pier'};
    assert.deepEqual(textAtlasNotes(chat,'Rowan')[0].known,['Rowan']);
});

test('a bound structured atlas preserves layers and local aliases; explicit layout links do not prove passage',()=>{
    const one='{id:"one",name:"East Hall",aliases:["Dawn Room"]}',two='{id:"two",name:"East Hall",aliases:["School Hall"]}',edge='East Hall ↔ Library';
    const [source]=docs([one,two,edge].join('\n'),'Local plan','atlas');
    Object.assign(source,{known:[],browse:['Rowan'],referenceOnly:true,points:[{name:'East Hall',aliases:['Dawn Room','Not written'],quote:one,group:'Home',layerId:'h',pointId:'one'},
        {name:'East Hall',aliases:['School Hall'],quote:two,group:'School',layerId:'s',pointId:'two'}],layoutLinks:[{from:'East Hall',to:'Library',quote:edge,group:'School',layerId:'s'}]});
    const result=view([source]);
    assert.deepEqual(result.slice(0,2).map(n=>[n.spatial.area,n.spatial.aliases]),[['Home',['Dawn Room']],['School',['School Hall']]]);
    assert.equal(result[2].mapLayout,true);assert.equal(result[2].spatial.layerId,'s');
    assert.equal(result[2].spatial.access,'unknown');
    assert.deepEqual(view([source],'Rowan','writing'),[]);
    assert.deepEqual(view([source],'Mira'),[]);
});

test('native text lists can state a bilingual name and a separate explicit adjacency list',()=>{
    const source=docs('# 地图\n地点：北码头（North Pier）、药铺\n邻接表\n药铺：车站、码头');
    const result=view(source);
    assert.deepEqual(result.find(n=>n.spatial.place==='北码头').spatial.aliases,['North Pier']);
    assert.deepEqual(result.filter(n=>n.spatial.type==='route').map(n=>[n.spatial.from,n.spatial.to,n.spatial.access]),[['药铺','车站','unknown'],['药铺','码头','unknown']]);
});
