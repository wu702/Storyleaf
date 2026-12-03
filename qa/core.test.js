import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {frames,views,jsonAnswer,cardsFrom,cueState,reviewed} from '../src/state.js';
import {scene,project,panels} from '../src/scene.js';
import {validateNotes,extract,exchangeSources} from '../src/memory.js';
import {candidates,povInstruction} from '../src/candidates.js';
import {genres} from '../src/genres.js';
import {requestJSON} from '../src/model.js';
import {candidateContext,storyPrompt} from '../src/context.js';

const message=(name,mes,is_user=false)=>({name,mes,is_user,extra:{}});
function fixture() {
    const ctx={name1:'小岑',name2:'阿遥',chatMetadata:{},getCurrentChatId:()=>'码头',chat:[
        message('阿遥','我还捏着票角。'),message('小岑','那我等你。',true),message('阿遥','我松开手，把票放下。')]};
    const store=storyStore(()=>ctx);
    assert.equal(store.active(),false); assert.equal(store.begin(),true);
    return {ctx,store};
}
const token=(s,r)=>s.token(r);
const note=(r,fields={})=>({id:r.id+'/0',source:r.id,sourceRevision:r.rev,quote:r.text,kind:'物品',
    mode:'state',subject:'船票',target:'小岑',known:['阿遥','小岑'],speaker:'',condition:'',value:'小岑持票',revises:'',...fields});
const done=notes=>({status:'done',notes});

test('existing unmarked chats are inert; groups are excluded',()=>{
    const ctx={chat:[message('甲','旧线')],chatMetadata:{},groupId:'group',getCurrentChatId:()=>'old'};
    const s=storyStore(()=>ctx);assert.deepEqual(s.rows(),[]);assert.equal(s.begin(),false);
    assert.deepEqual(ctx.chat[0].extra,{});assert.deepEqual(ctx.chatMetadata,{});
});
test('source revisions, session scope and idempotent commit',()=>{
    const {ctx,store:s}=fixture(),snap=s.snapshot(),r=snap.rows[2],t=token(s,r);
    assert.equal(s.commit(t,done([note(r)])),true);assert.equal(s.commit(t,done([])),false);
    ctx.chat[0].mes='票已放下。';s.reconcile();assert.equal(s.commit(t,done([])),false);
    assert.deepEqual(s.current().records,{});assert.equal(s.matches(snap,true),false);
    assert.equal(s.rows()[2].id,r.id);ctx.chatMetadata={};s.begin();assert.equal(s.matches(t),false);
});
test('out-of-order completion folds by story order; return, correction and end preserve a timeline',()=>{
    const {ctx,store:s}=fixture();ctx.chat.push(message('小岑','我把票还给你。',true),message('阿遥','我接回票。'));
    const rs=s.rows(),first=note(rs[2]),last=note(rs[4],{revises:first.id,value:'阿遥接回船票',target:'阿遥'});
    s.commit(token(s,rs[4]),done([last]));s.commit(token(s,rs[2]),done([first]));
    let v=scene(rs,s.current().records);assert.deepEqual(v.current,[last]);assert.equal(v.timeline.length,2);
    assert.ok(s.toggleNote(rs[4],last.id));assert.deepEqual(scene(rs,s.current().records).current,[first]);
    s.toggleNote(rs[4],last.id);ctx.chat.push(message('阿遥','这张票已核销。'));const end=s.rows().at(-1);
    s.commit(token(s,end),done([note(end,{revises:last.id,mode:'end'})]));v=scene(s.rows(),s.current().records);
    assert.equal(v.current.length,0);assert.equal(v.timeline.length,3);
});
test('partial and error outputs never consume a cue until explicitly kept',()=>{
    const {ctx,store:s}=fixture();s.arm('铃响',1);
    ctx.chat.push(message('小岑','等等。',true),message('阿遥','我停下。'));s.partial(ctx.chat.at(-1));
    assert.equal(cueState(s.current().foreshadow,s.rows()),'due');s.partial(ctx.chat.at(-1),true);s.reconcile(ctx.chat.length-1);
    assert.equal(cueState(s.current().foreshadow,s.rows()),'done');ctx.chat[2].mes='锚点已改';s.reconcile(2);assert.equal(cueState(s.current().foreshadow,s.rows()),'stale');
    assert.equal(frames([message('系统','...'),message('系统','[错误] 502'),{...message('系统','提示'),is_system:true}]).length,0);
});
test('only unchanged sent wording may retain candidate narration',()=>{
    const {ctx,store:s}=fixture(),m=ctx.chat[1],draft={session:s.current().id,pov:'second',text:m.mes};
    s.noteDraft(m,{...draft,text:'你抽走票。'});assert.equal(s.rows()[1].narration,'follow');
    s.noteDraft(m,draft);s.reconcile(1);assert.equal(s.rows()[1].narration,'second');
});
test('view lenses limit derived knowledge and expose distinct map, health and calendar entries',()=>{
    const {store:s}=fixture(),r=s.rows()[2];s.commit(token(s,r),done([
        note(r,{id:'place',kind:'地点',value:'在码头'}),note(r,{id:'arm',kind:'健康',subject:'阿遥',value:'右臂擦伤'}),
        note(r,{id:'time',kind:'约定',value:'次日等船'}),note(r,{id:'secret',kind:'意图',known:['阿遥'],value:'私下打算离开'})]));
    const player=scene(s.rows(),s.current().records,'小岑');assert.equal(player.current.length,3);
    assert.equal(scene(s.rows(),s.current().records,'阿遥').current.length,4);
    const p=panels(player);assert.equal(p.地图[0].id,'place');assert.equal(p.健康[0].id,'arm');assert.equal(p.日历[0].id,'time');
});
test('failed memory does not block recent input or retry the host story',()=>{
    const {ctx,store:s}=fixture(),r=s.rows()[2];s.commit(token(s,r),{status:'failed',error:'503',notes:[]});
    ctx.chat.push(message('小岑','好。',true));const v=scene(s.rows(),s.current().records);
    assert.equal(v.recent.at(-1).text,'好。');assert.equal(v.recent.at(-2).text,r.text);
    assert.equal(s.retry('missing'),false);assert.equal(s.page('逐楼').notes[0].failed,'503');
    assert.equal(s.retry(r.id),true);assert.deepEqual(s.current().records,{});
});
test('grounding rejects unsupported inference even with a verbatim quote',async()=>{
    const r={id:'one',rev:'r',text:'我没告诉她。',name:'阿遥'};
    const wrong=note(r,{kind:'意图',value:'对方不知道',mode:'event'});
    const calls=[];const ask=async(system)=>{calls.push(system);return calls.length===1?{notes:[wrong]}:{keep:[]};};
    assert.deepEqual(await extract(ask,[],[r],[],()=>{}),{notes:[],rejected:1});assert.equal(calls.length,2);
    for (const change of [{quote:'她不知道'},{source:'bad'},{mode:'end',revises:'missing'},{kind:'发言',speaker:''},{known:[]}]) {
        assert.throws(()=>validateNotes({notes:[{...wrong,...change}]},[r]));
    }
    assert.deepEqual(validateNotes({notes:[]},[]),[]);
});
test('two bodies with one decision, category miss, leak and veto are separately counted',()=>{
    const bodies=['我扶门。','我替她扶门。','绕开。','她一定答应。','我知道密令。'];
    const cards=bodies.map(body=>({title:'接法',body}));const verdicts=['保留','重复','分类','越权','泄底'];
    const result=reviewed(cards,{decisions:verdicts.map((verdict,i)=>({id:i+1,verdict,quote:bodies[i]}))});
    assert.equal(result.keep.length,1);for(const v of verdicts.slice(1)) assert.equal(result.counts[v],1);
    assert.throws(()=>reviewed(cards,{decisions:[]}));
});
for (const category of Object.keys(genres)) test('candidate request and review carry category '+category,async()=>{
    const samples={
        context:{body:'阿遥停下脚步。'},
        director:{body:'阿遥请对方等一等。'},
        twist:{body:'阿遥翻转双面车票，露出回程印记。“这一程已经有座，下船时再决定怎么回。”',
            proof:{expected:'要留下等下一班',turn:'露出回程印记',result:'下船时再决定怎么回'}},
        character:{body:'对讲机传来值班船长的报到声，阿遥按下通话键向船长问好。',
            proof:{contact:'值班船长',entry:'对讲机传来值班船长的报到声'}},
        explicit:{body:'“今晚我想和你做爱，你愿意吗？”',proof:{intent:'今晚我想和你做爱'}},
    };
    const {body,proof}=samples[category],payloads=[];
    const ask=async(_,data)=>{
        payloads.push(data);
        if (!data.cards) return {cards:[{plan:data.actionPlans[0].id,title:'决定',body}]};
        return {decisions:[{id:1,verdict:'保留',basis:'新选择',quote:body,action:'当场作出选择',effect:'对方可以回应',categoryEvidence:proof}]};
    };
    const seed=category==='twist'?'双面车票上印着回程的座号。大家以为阿遥要留下等下一班。':
        category==='character'?'值班室的对讲机能呼叫船长。':'两人站在值班室门口。';
    const result=await candidates(ask,{player:'阿遥',character:'小景',
        latestExchange:[{floor:2,kind:'行动',author:'阿遥',subject:'阿遥',statement:seed}]},
        {category,pov:'third',direction:'只限这段'},()=>{});
    assert.equal(result.keep.length,1);assert.equal(payloads[0].category,payloads[1].category);
    assert.ok(payloads.every(p=>p.perspective===povInstruction('third') && p.request==='只限这段'));
});
test('all narration modes, malformed JSON, empty cards and late-result fence',async()=>{
    assert.equal(new Set(Object.keys(views).map(povInstruction)).size,5);
    assert.deepEqual(cardsFrom({cards:[]}),[]);assert.throws(()=>jsonAnswer('oops'));
    let count=0;await assert.rejects(candidates(async()=>{count++;return {cards:[{title:'等',body:'等。'}]};},{},{},()=>{throw Error('expired');}));
    assert.equal(count,1);
    const raw={generateRawData:async()=>({candidates:[{content:{parts:[{thought:true,text:'omit'},{text:'{"notes":[]}'}]}}]})};
    assert.deepEqual(await requestJSON(raw,'test',{},100),{notes:[]});
});
test('220 floors preserve distant relevant episodes, bounded input and shared live revision',async()=>{
    const {ctx,store:s}=fixture();
    for(let i=0;i<220;i++)ctx.chat.push(message('阿遥',i===219?'红雨伞在哪？':'往下游走第'+i+'步。'));
    const rows=s.rows();
    for(const [i,r] of rows.entries())s.commit(token(s,r),done([note(r,{id:r.id,mode:'event',value:i===3?'在南门寄存红雨伞':' ordinary '+i})]));
    const snap=s.snapshot(),v=scene(rows,snap.records);const data=project(v);assert.equal(data.recent.length,8);
    assert.ok(data.memory.some(n=>n.statement.includes('寄存红雨伞')));
    const ctxData=await candidateContext(ctx,snap,false);assert.ok(ctxData.current.some(n=>n.statement.includes('寄存红雨伞') && n.floor===3));
    assert.match(storyPrompt(snap,s.current(),ctx.name2),/红雨伞/);
});

test('one unsupported claim cannot discard a grounded sibling; punctuation is stored verbatim',async()=>{
    const row={id:'r',rev:'v',name:'甲',text:'她说：“等我。”'};
    const good=note(row,{kind:'发言',mode:'event',speaker:'甲',quote:'她说:"等我。"'}),bad={...good,quote:'她已经同行'};
    let calls=0;
    const result=await extract(async()=>++calls===1?{notes:[good,bad]}:{keep:['N1']},[],[row],[],()=>{});
    assert.equal(result.notes[0].quote,row.text);assert.equal(result.rejected,1);
});

test('calendar resolves tomorrow from an explicit same-floor clock and leaves a question open',()=>{
    const {ctx,store:s}=fixture();
    function calendar(text) {
        ctx.chat[2].mes=text;s.reconcile(2);
        const r=s.rows()[2];
        s.commit(token(s,r),done([note(r,{kind:'约定',value:'明早在北门等',condition:'明早'})]));
        return panels(scene(s.rows(),s.current().records)).日历[0];
    }
    assert.match(calendar('“今天是周二，明早在北门等。”').display,/周三/);
    assert.equal(calendar('“今天是周二？明早在北门等。”').display,undefined);
});

test('opening evidence and consecutive player floors are grounded once in the next completed exchange',()=>{
    const rows=[false,true,true,false,true,false].map((user,i)=>({id:i,user}));
    assert.deepEqual(exchangeSources(rows,3).map(r=>r.id),[0,1,2,3]);
    assert.deepEqual(exchangeSources(rows,5).map(r=>r.id),[4,5]);
});
