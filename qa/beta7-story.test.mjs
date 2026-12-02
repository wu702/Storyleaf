import test from 'node:test';
import assert from 'node:assert/strict';
import {batchPov,candidates} from '../src/candidates.js';
import {candidateContext,writingFrame} from '../src/context.js';
import {storyStore} from '../src/store.js';
import {perspective} from '../src/perspective.js';
import {requestsPlayerReply} from '../src/voice.js';
import {literalSpeech,playerDeclaration,spokenInput,sourceAllows} from '../src/attribution.js';
import {validateNotes,extract} from '../src/memory.js';
import {story as station,seed,msg} from './fixture.mjs';

const player='Mira',actor='Orr',absent='Ken';
const message=(name,mes)=>({name,mes,is_user:name===player,extra:{}});
function story(fields={}) {
    const c={name1:player,name2:actor,chatMetadata:{},getCurrentChatId:()=>'fiction',
        chat:[message(actor,'The chart is on the desk.')],maxContext:16000,
        getTokenCountAsync:async t=>Math.ceil(Buffer.byteLength(t)/2),getCharacterCardFields:()=>fields};
    const store=storyStore(()=>c);store.begin();
    function append(name,text) {
        c.chat.push(message(name,text));store.reconcile(c.chat.length-1);
        return store.rows().at(-1);
    }
    function commit(owner,notes) {assert.equal(store.commit(store.token(owner),{status:'done',notes}),true);}
    async function cards(direction='') {
        const context=await candidateContext(c,store.snapshot(),false,direction);
        const packets=[];
        await candidates(async(prompt,data)=>{
            packets.push({prompt,data});
            return data.cards?{decisions:[{id:1,basis:'新选择',verdict:'保留',quote:'Wait here.'}]}:
                {cards:[{title:'Wait',body:'"Wait here."'}]};
        },context,{category:'context',pov:'follow',direction},()=>{});
        assert.equal(packets.length,2);
        return packets;
    }
    return {c,store,append,commit,cards};
}

test('候选与审卡在首轮都能取到玩家起点、作者定案和真正发出的改稿，另一份草稿留在楼外',async()=>{
    const {c,store,append,cards}=story({persona:'Mira avoids spirits.\n职业：地图师\n作者定案：地图师身份保留\n[叙笺作者私密]封存案卷[/叙笺作者私密]'});
    for (const {data,prompt} of await cards()) {
        assert.match(data.persona,/avoids spirits/);
        assert.match(data.persona,/职业：地图师/);assert.match(data.persona,/作者定案/);
        assert.doesNotMatch(JSON.stringify(data),/封存案卷/);
        assert.match(prompt,/可以第一次发生/);assert.equal(data.playerWriting.narration,'unknown');
    }
    const picked='I drink the wine.',changed='I only smell it.';
    append(player,changed);
    store.noteDraft(c.chat.at(-1),{session:store.current().id,text:picked,pov:'first'});
    const injected=[];
    const view=perspective(store,{context:()=>c,inject:s=>injected.push(s)});
    const turn=view.begin(false,undefined,actor);
    const before=turn.project(c.chat,c.chat.at(-1));
    assert.ok(before.some(r=>r.mes===changed));
    assert.doesNotMatch(JSON.stringify(before)+injected.join(''),/I drink the wine/);
});

test('人称等到实发与实际角色回复，纯对白与生成候选不作玩家风格，人工批指令忽略否定和另一执笔者',async()=>{
    const {c,store,append}=story({mesExamples:'{{user}}: 我伸手拿笔。'});
    const frame=()=>writingFrame(store.rows(),player,actor,c.getCharacterCardFields().mesExamples,Infinity,store.snapshot().voiceRevision);
    append(player,'"I agree."');assert.equal(frame().playerPovState,'awaiting-exchange');
    append(actor,'"Good."');assert.equal(frame().playerPovState,'no-narration');
    append(player,'She lifts the map.');store.noteDraft(c.chat.at(-1),{session:store.current().id,text:c.chat.at(-1).mes,pov:'third'});
    store.reconcile(3);append(actor,'Orr opens the door.');assert.equal(frame().pov,'unknown');
    c.chat[3].mes='She lifts the new map.';store.reconcile(3);assert.equal(frame().pov,'unknown');
    append(player,'I turn the map over.');append(actor,'Orr looks down.');assert.equal(frame().pov,'first');
    const pairs=[
        ['不要用第一人称，改用第三人称','third'],['不要用第三人称','first'],
        ['玩家旁白用第二人称；角色正文用第三人称','second'],
        ['角色正文，用第三人称','first'],['用第三人称写Orr','first'],
        ['玩家正文改用第三人称','third'],['“请用第三人称”','first'],
        ['Do not use third person. Use second person for the player.','second'],
    ];
    for (const [directive,want] of pairs) assert.equal(batchPov(directive,'first',player,actor),want,directive);
    assert.equal(requestsPlayerReply('写Mira的回答，再给她一点时间。',player,actor),true);
    assert.equal(requestsPlayerReply('先看她的手势。不要写Mira的回答。',player,actor),false);
    assert.equal(requestsPlayerReply('请写Mira听Orr的回答。',player,actor),false);
    assert.equal(requestsPlayerReply("Please write Mira's reply, then continue.",player,actor),true);
    assert.equal(requestsPlayerReply('请写Mira的回答，接着写Orr的回答。',player,actor),false);
});

test('英文楼内实际说者可以不同于楼作者；私语收件人、说者的主张和不在场的人分开',async()=>{
    const {store,append}=story();
    append(player,'I turn toward the map.');
    const row=append(actor,'Linn whispered to Mira, "The blue route is open." Orr thought, "The red file is sealed."');
    const notes=literalSpeech(store.sources(row));
    assert.equal(notes.length,1);assert.equal(notes[0].speaker,'Linn');
    assert.deepEqual(notes[0].known,['Linn',player]);assert.equal(notes[0].source,row.id);
    assert.ok(sourceAllows(row,player,notes[0].quoteStart,notes[0].quote.length));
    assert.equal(sourceAllows(row,actor,notes[0].quoteStart,notes[0].quote.length),false);
    assert.doesNotMatch(spokenInput(row.text,actor,absent),/blue route|red file/);
    assert.doesNotMatch(spokenInput(row.text,actor,player),/red file/);
    const result=await extract(async(_,data)=>data.notes?{keep:data.notes.map(n=>n.checkId)}:{notes:[{
        source:'S3',kind:'喜好',mode:'state',basis:'明示',matter:'route',quote:'The blue route is open.',
        subject:player,speaker:'Linn',known:[player,'Linn'],knowledge:'说者声称',value:'Mira prefers this route.',dependsOn:[],
    }]},[],store.sources(row),[],()=>{});
    assert.ok(!result.notes.some(n=>n.kind==='喜好'));assert.ok(result.notes.some(n=>n.speaker==='Linn' && n.kind==='发言'));
});

test('同一话题一次破例、独立新决定、不同见证范围、替换正文后的依赖撤回同时反映在候选和角色正文',async()=>{
    const {c,store,append,cards,commit}=story();
    const chapter=text=>{append(player,'"Which route?"');return append(actor,text);};
    const note=(row,quote,fields,prior=[])=>validateNotes({notes:[{source:row.id,subject:actor,known:[actor,player,absent],
        kind:'喜好',matter:'route',mode:'state',quote,value:quote,basis:'明示',dependsOn:[],knowledge:'直接见闻',...fields}]},[row],prior)[0];
    const old=chapter('Orr preferred the open ridge route.');
    const initial=note(old,old.text,{});commit(old,[initial]);
    const exception=chapter('Orr took the tunnel route just this once.');
    assert.throws(()=>note(exception,exception.text,{}),/例外/);
    const event=note(exception,exception.text,{mode:'event'});commit(exception,[event]);
    assert.ok(store.snapshot().currentAt(initial.id,player,Infinity));
    const next=chapter('Orr said to Mira, "From now on I avoid the exposed route."');
    const q='From now on I avoid the exposed route.';
    const change=note(next,q,{kind:'禁忌',known:[actor,player],speaker:actor,knowledge:'当面转告',revises:initial.id},[initial]);
    commit(next,[change]);
    const snap=store.snapshot();
    assert.equal(snap.currentAt(initial.id,player,Infinity),false);assert.ok(snap.currentAt(initial.id,absent,Infinity));
    assert.ok(snap.select(player,'open ridge').some(h=>h.note.id===change.id));
    for (const {data} of await cards('Which route now?')) {
        const n=[...data.current,...data.latestExchange].find(n=>n.kind==='禁忌');
        assert.ok(n);assert.equal(n.floor,next.index);assert.equal(n.speaker,actor);assert.equal(n.amendsFloor,old.index);
    }
    const effect=chapter('Orr marked the map with a new reminder.');
    const dependent=note(effect,effect.text,{kind:'行动',mode:'event',matter:'',dependsOn:[change.id],known:[actor,player]},[change]);
    commit(effect,[dependent]);assert.ok(store.snapshot().supported(dependent.id));
    let injection='';
    const view=perspective(store,{context:()=>c,inject:s=>{injection=s;}});
    const before=view.begin(false,undefined,actor);before.project(c.chat,null);
    assert.match(injection+' '+before.setup.expression,/avoid the exposed route/);
    c.chat[next.index].mes='Orr closed the map without choosing.';store.reconcile(next.index);
    assert.equal(store.snapshot().supported(dependent.id),false);
    assert.equal(store.snapshot().visible(change.id,player),false);assert.ok(store.snapshot().currentAt(initial.id,player,Infinity));
    for (const {data} of await cards('Which route now?')) assert.doesNotMatch(JSON.stringify(data),/avoid the exposed route/);
    const after=view.begin(false,undefined,actor);after.project(c.chat,null);
    assert.doesNotMatch(injection+' '+after.setup.expression,/avoid the exposed route/);
});

for (const f of [
    {id:'中',early:'Mira把杯往旁边挪了挪。',old:'Orr看着空台。',prompt:'我把酒杯放下。“尝过就够了。从今天起我决定戒酒，以后庆功也请给我清茶。”',
        decisive:'从今天起我决定戒酒，以后庆功也请给我清茶。',reply:'Orr把清茶推过去。\n\n“那这杯归我。”',response:'那这杯归我。',topic:'戒酒 清茶'},
    {id:'EN',early:'Mira lifted a bow.',old:'Orr held the baton.',prompt:'I set the bow down. "From now on I will play the drums."',
        decisive:'From now on I will play the drums.',reply:'Orr shut the case.\n\n"The rhythm is yours."',response:'The rhythm is yours.',topic:'drums rhythm'},
]) {
    test('取得最新一对实发楼、修复漏楼并保存明确决定，小预算与重载仍可找回 · '+f.id,async()=>{
        const {c,store,append,cards,commit}=story();
        c.maxContext=2400;
        append(player,f.early);append(actor,f.old);
        const choice=append(player,f.prompt);
        // Use the normal body projection to bind the actual receipt to this row.
        const body=perspective(store,{context:()=>c,inject(){}});
        body.begin(false,undefined,actor).project(c.chat,c.chat.at(-1));
        const latest=append(actor,f.reply);
        const known=store.snapshot().submittedTo(choice);
        assert.equal(known,actor);
        const records=await extract(async(_,data)=>data.notes?{keep:data.notes.map(n=>n.checkId)}:{notes:[
            {source:'S1',kind:'抉择',mode:'state',subject:player,quote:f.decisive,value:f.decisive,
                knowledge:'说者声称',known:[player,actor],basis:'明示'},
        ]},[],store.sources(latest),[],()=>{},store.snapshot().submittedTo);
        commit(latest,records.notes);
        const kept=records.notes.find(n=>n.speaker===player && n.quote.includes(f.decisive));
        assert.ok(kept);assert.equal(kept.mode,'event');assert.equal(kept.retention,'持续');
        assert.deepEqual(kept.known,[player,actor]);assert.equal(store.snapshot().visible(kept.id,absent),false);

        const calls=[];
        await store.prepareScene(player,Infinity,null,async(_,data)=>{
            calls.push(data.sources.map(s=>s.floor));
            const floor=calls.length===1?2:4;
            const part=data.sources.find(s=>s.floor===floor).parts.find(p=>floor===2 || p.text.includes(f.response));
            return {spans:[{part:part.part,subject:actor,kind:floor===4?'发言':'行动'}]};
        },()=>{});
        assert.equal(calls.length,2);assert.equal(calls[0][0],4);
        assert.ok(calls[1].includes(4) && !calls[1].includes(2));
        for (const {data} of await cards(f.topic)) {
            const visible=JSON.stringify(data.latestExchange);
            assert.match(visible,new RegExp(f.decisive));assert.match(visible,new RegExp(f.response));
            assert.ok((data.actionPlans||[]).every(p=>!Number.isInteger(p.floor)||p.floor>=choice.index));
        }
        for (let i=0;i<30;i++) {append(player,'"Here."');append(actor,'"Fine."');}
        store.reset();
        assert.ok(store.snapshot().select(player,f.topic).some(h=>h.note.id===kept.id));
        c.chat[choice.index].mes='"Perhaps later."';store.reconcile(choice.index);
        assert.equal(store.snapshot().supported(kept.id),false);
    });
}
test('旁人引语、读旧信、假设和独处不产生面向在场众人的明确决定',()=>{
    for(const text of ['我把旧信读完。“从今我决定上山。”','我看见她转过身。“从今我决定上山。”',
        'I read the note. "From now on I will stay."','I set the pen down. "If I decided to stay?"']) {
        assert.equal(playerDeclaration({user:true,name:player,text},actor),undefined,text);
    }
    const n=playerDeclaration({user:true,name:player,text:'I set the pen down. "From now on I will stay."'});
    assert.deepEqual(n.known,[player]);assert.equal(n.target,'');
});

test('没有分词器时，最后的实发问题与其相关旧证一起进入候选，而非被前楼长封签占满',async()=>{
    const {ctx,store}=station(101);
    for (const m of ctx.chat.slice(13)) m.mes+='。站内的工作人员在楼梯边核对下一班列车的时刻，候车厅的人继续排队。'.repeat(6);
    store.reconcile();seed(store,{dense:true});
    ctx.chat.push(msg(ctx.name1,'旧柜的铜钥匙交给了谁？',true));store.reconcile(101);
    const current=async()=>(await candidateContext(ctx,store.snapshot(),false)).current.map(n=>n.floor);
    assert.ok((await current()).includes(2));
    ctx.chat[101].mes='末班车几点开？';store.reconcile(101);
    const answer=await current();
    assert.ok(answer.includes(6));assert.ok(answer.includes(101));assert.ok(!answer.includes(12));
});
