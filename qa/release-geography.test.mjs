import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {validateNotes,extract} from '../src/memory.js';
import {candidateContext} from '../src/context.js';
import {perspective} from '../src/perspective.js';
import {candidates} from '../src/candidates.js';
import {knownRoutes,itinerary,routeConflict} from '../src/geography.js';
import {observedPlaces} from '../src/spatial-observations.js';

const player='Iris',actor='Remy',outside='Linn';
const msg=(name,mes)=>({name,mes,is_user:name===player,extra:{}});
function story(opening='The survey begins.') {
    const c={name1:player,name2:actor,chatMetadata:{},chat:[msg(actor,opening)],maxContext:16000,
        getCurrentChatId:()=>'synthetic itinerary',getTokenCountAsync:async s=>Math.ceil(Buffer.byteLength(s)/2.8)};
    const s=storyStore(()=>c);s.begin();
    const append=(name,text)=>{c.chat.push(msg(name,text));s.reconcile(c.chat.length-1);return s.rows().at(-1);};
    const chapter=text=>{append(player,'"Continue."');return append(actor,text);};
    const commit=(owner,drafts)=>{
        const notes=validateNotes({notes:drafts.map(n=>({kind:'地点',mode:'state',subject:player,known:[actor,player],source:owner.id,
            slot:'所在',quote:owner.text,value:n.quote||owner.text,knowledge:'直接见闻',dependsOn:[],...n}))},s.sources(owner));
        assert.ok(s.commit(s.token(owner),{status:'done',notes}));return notes;
    };
    const map=(title,who=player,n=0)=>s.locations(who,n).groups.find(g=>g.title===title)?.items||[];
    const wrap=(body,dir='How do we return to the Basin?')=>candidateContext(c,s.snapshot(),false,dir).then(async packet=>{
        const calls=[];
        const result=await candidates(async(prompt,data)=>{
            calls.push({prompt,data});return data.cards?{decisions:data.cards.map(card=>({id:card.id,verdict:'保留',basis:'新选择',
                quote:card.body,action:'Next step',effect:'Move',sameAs:''}))}:{cards:[{title:'Assess the route',body}]};
        },packet,{category:'context',pov:'first',direction:dir},()=>{});
        return {packet,calls,result};
    });
    return {s,c,append,chapter,commit,map,wrap};
}

test('旧地点同批按原楼和起始位置排序；事件、传言不会取代现址；离开明确结束所在',()=>{
    const {s,append,commit,map,c}=story();
    const earlier=append(player,'Iris先到钟亭。');
    const owner=append(actor,'Iris后来抵达书库。Iris又抵达温室。');
    const first='Iris后来抵达书库。',last='Iris又抵达温室。';
    const notes=commit(owner,[{source:earlier.id,quote:earlier.text},{quote:last},{quote:first}]);
    assert.deepEqual(s.page('地图',null,player).notes.map(n=>n.quote),[last]);
    assert.deepEqual(map('当前位置').map(n=>n.quote),[last]);assert.deepEqual(map('曾到地点').map(n=>n.quote),[first,earlier.text]);
    const late=append(player,'Iris曾去过山屋。');const hearsay=append(actor,'Remy说：“Iris现在在码头。”');
    commit(hearsay,[{source:late.id,quote:late.text,mode:'event',spatial:{type:'visit',place:'山屋'}},
        {quote:'Iris现在在码头。',spatial:{type:'position',place:'码头'}}]);
    assert.equal(map('当前位置')[0].quote,last);assert.equal(map('听说与设想')[0].spatial.standing,'report');
    const leaving=append(player,'Iris离开温室。');const end=append(actor,'Night fell.');
    commit(end,[{source:leaving.id,quote:leaving.text,mode:'event',spatial:{type:'visit',place:'温室',movement:'depart'}}]);
    assert.deepEqual(map('当前位置'),[]);
    c.chat[leaving.index].mes='Iris在温室门口停下。';s.reconcile(leaving.index);
    assert.equal(map('当前位置')[0].spatial.place,'温室门口');
    c.chat[leaving.index].mes='Iris打算在温室门口停下。';s.reconcile(leaving.index);
    assert.equal(map('当前位置')[0].quote,last);
    s.toggleNote(owner,notes[1].id);assert.equal(map('当前位置')[0].quote,first);
    s.reset();assert.equal(map('当前位置')[0].quote,first);
});

test('已知的双向通路才可组成可行归路；封闭修订、知情人、撤回/恢复、当前状态与原楼同时保留',async()=>{
    const {s,c,chapter,append,commit,map,wrap}=story();
    const r1=chapter('The Red Walk from the Basin to the Mill is open both ways.');
    commit(r1,[{subject:'Red Walk',known:[player,actor,outside],slot:'connection',spatial:{type:'route',from:'Basin',to:'Mill',via:'Red Walk',access:'open',way:'both'}}]);
    const r2=chapter('The North Stair from the Mill to the Loft is open both ways. Iris is now at the Loft.');
    const route='The North Stair from the Mill to the Loft is open both ways.';
    commit(r2,[{subject:'North Stair',slot:'connection',known:[player,actor,outside],quote:route,spatial:{type:'route',from:'Mill',to:'Loft',via:'North Stair',access:'open',way:'both'}},
        {quote:'Iris is now at the Loft.',spatial:{type:'position',place:'Loft'}}]);
    const query='How do we return to the Basin from the Loft?';
    let travel=s.snapshot().spatialEvidence(player,query);
    assert.deepEqual(itinerary(travel,player,query).legs.map(x=>x.via),['North Stair','Red Walk']);
    const close=chapter('The North Stair is now bolted shut.');
    const [changed]=commit(close,[{subject:'North Stair',slot:'access',spatial:{type:'route',via:'North Stair',access:'blocked'}}]);
    const road=map('路线与通行').find(n=>n.spatial.via==='North Stair');
    assert.equal(road.id,changed.id);assert.equal(road.display,'已封闭');assert.equal(road.routeOrigin.source,r2.id);
    assert.equal(map('路线与通行',outside).find(n=>n.spatial.via==='North Stair').display,'已通行');
    assert.deepEqual(itinerary(s.snapshot().spatialEvidence(player,query),player,query).legs,[]);
    append(player,query);
    let body='';
    const turn=perspective(s,{context:()=>c,inject:p=>{body=p;}}).begin(false,undefined,actor);
    turn.project(c.chat,c.chat.at(-1));
    assert.match(body+turn.setup.expression,/bolted shut/);
    assert.match(body+turn.setup.expression,/未见过的近道/);
    const bad=await wrap('I walk through the North Stair and cross to the Mill.');
    assert.deepEqual(bad.result.keep,[]);assert.ok(bad.calls.filter(x=>x.data.cards).every(x=>x.prompt.includes('landmark')));
    assert.equal((await wrap('I ask whether the North Stair has reopened.')).result.keep.length,1);
    assert.equal((await wrap('I head back to the Basin by the east windows.')).result.keep.length,0);
    s.toggleNote(close,changed.id);assert.equal(map('路线与通行')[0].display,'已通行');
    s.toggleNote(close,changed.id);assert.equal(map('路线与通行')[0].display,'已封闭');
});

test('普通英语和汉语并行实测未记事的新楼：明确同走、已到位置、在场者和目击封门均有出处',async()=>{
    for (const item of [
        {a:'Iris and Remy walk from the Yard through the Lower Hall to the Mint.',b:'I reach the gate of the Lower Hall. It is bolted shut.',road:'Lower Hall',end:'Mint'},
        {a:'Iris和Remy从瓷房穿过上廊，到达灯塔。',b:'我沿上廊走到灯塔后门，亲眼看到木条把后门封住。',road:'上廊',end:'灯塔'},
    ]) {
        const {c,s,append,wrap}=story(item.a);
        const initial=await wrap('"Which way back?"','I want to return to the start.');
        assert.ok(initial.packet.geography.some(n=>n.via===item.road && n.to===item.end));
        assert.ok(initial.packet.geography.some(n=>n.subject===player && n.place===item.end));
        const watched=append(player,item.b),owner=append(actor,'Remy waits.');
        const extracted=await extract(async(_,data)=>data.notes?{keep:[]}:{notes:[]},[],s.sources(owner),[],()=>{});
        assert.ok(s.commit(s.token(owner),{status:'done',...extracted}));
        assert.ok(s.locations(player).groups.find(g=>g.title==='路线与通行').items.some(n=>n.display==='已封闭'));
        assert.ok(!s.locations(outside).groups.length);
        const guarded=await candidateContext(c,s.snapshot(),false,'Which way back now?');
        assert.ok(guarded.geography.some(n=>n.access==='blocked' && [n.floor,n.statusFloor].includes(watched.index)));
    }
});
test('单向、相反方位、重开、同名路线歧义和条件阻隔；假设或引用不制造实际移动',()=>{
    const stamp={type:'route',standing:'observed',via:'风廊',from:'东楼',to:'西厅',access:'open',way:'forward',direction:'向北',floor:1,quote:'风廊由东楼向北单向通至西厅。'};
    assert.ok(routeConflict('我从西厅穿过风廊回到东楼。',[stamp]));
    assert.ok(routeConflict('我从东楼向南穿过风廊到西厅。',[stamp]));
    assert.equal(routeConflict('我从东楼向北穿过风廊到西厅。',[stamp]),'');
    const closed={...stamp,from:'',to:'',access:'blocked',floor:2,quote:'风廊已封闭。'};
    const opened={...closed,access:'open',floor:3,quote:'风廊重新开放。'};
    assert.equal(knownRoutes([stamp,closed,opened])[0].access,'open');
    assert.ok(knownRoutes([stamp,{...stamp,from:'北楼'},closed]).every(e=>e.access==='unknown'));
    const here={type:'position',standing:'observed',subject:player,status:'当前所在',place:'东楼'};
    assert.equal(itinerary([here,{...stamp,access:'conditional',condition:'仅白天'}],player,'前往西厅').legs.length,0);
    for(const text of ['Iris plans to walk from Yard via Gate to Loft.','Iris said, "I walked from Yard via Gate to Loft."',
        '如果Iris从南巷穿过石桥，到达北门。','听说Iris从塔顶穿过新廊，到达东门。']){
        assert.deepEqual(observedPlaces({id:'x',name:actor,user:false,text},[actor,player]),[]);
    }
});

for (const f of [
    {label:'中',journey:'Iris和Remy从纸坊北门穿过蓝巷，到达钟亭。',submitted:'我沿蓝巷走到纸坊北门，亲眼看到木条把北门封住。我停下来。“还有别的入口吗？”',from:'纸坊北门',via:'蓝巷',to:'钟亭',barrier:'纸坊北门'},
    {label:'EN',journey:'Iris and Remy walk from the Observatory through the Copper Walk to the Salt Mill.',submitted:'I reach the gate of the Copper Walk. It is bolted shut. "Do you know another way back?"',from:'Observatory',via:'Copper Walk',to:'Salt Mill',barrier:'Copper Walk'},
]) {
    test('角色正文明确本人走过哪一趟、谁报告最新封门，并去掉原段中的重复碎片 · '+f.label,async()=>{
        const {s,c,append}=story(f.journey);
        // A scene reader can return fragments of a journey that the local
        // parser has already located as a whole. Reproduce that provider reply.
        await s.prepareScene(actor,Infinity,null,async(_,data)=>({spans:data.sources.flatMap(r=>r.parts.map(p=>({
            part:p.part,kind:'行动',subject:actor,...(p.text.includes('Copper Walk')?{quote:'Copper Walk'}:{})}))) }),()=>{});
        append(player,f.submitted);
        const view=perspective(s,{context:()=>c,inject(){}});
        const turn=view.begin(false,undefined,actor);
        const history=turn.project(c.chat,c.chat.at(-1));
        assert.equal(history.find(h=>!h.is_user).mes,f.journey);
        assert.equal(history.find(h=>h.is_user).mes,f.submitted);
        const guide=turn.setup.expression;
        assert.ok(guide.includes('第0楼 · Remy本人的去程经历') && guide.includes('从'+f.from+'出发，经'+f.via+'到达'+f.to));
        assert.ok(guide.includes('第1楼 · 本轮玩家Iris报告其刚见到的变化：'+f.barrier+'，通路封闭'));
        assert.ok(guide.includes('当前能否原路折返仍待确认') && guide.includes('其他入口需要另外的亲历依据'));
        assert.ok(!guide.includes(f.journey),'avoid another verbatim copy of the witnessed trip in the system block');
        assert.deepEqual(s.current().records,{},'presenting a route report has no persistent story side effects');
    });
}
