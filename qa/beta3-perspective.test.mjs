import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateContext,currentScene,writingFrame,currentThoughts} from '../src/context.js';
import {candidateBookEntries,rankCandidateLore} from '../src/lore.js';
import {traceRows,sentTrace} from '../src/evidence.js';
import {perspective} from '../src/perspective.js';
import {storyStore} from '../src/store.js';
import {validateNotes} from '../src/memory.js';
import {candidates} from '../src/candidates.js';

const player='小禾', actor='芦青';
const message=(name,mes)=>({name,mes,is_user:name===player,extra:{}});
function replay(chat,fields={}) {
    const c={name1:player,name2:actor,chatMetadata:{},chat,getCharacterCardFields:()=>fields,
        getCurrentChatId:()=>'合成回放',getTokenCountAsync:async text=>Math.ceil(text.length/2),maxContext:16000};
    const store=storyStore(()=>c);store.begin();
    let prompt='';
    const body=perspective(store,{context:()=>c,inject:t=>{prompt=t;}});
    return {c,store,body,project(who) {
        const turn=body.begin(false,who),history=turn.project(c.chat,null);
        return {turn,history,guide:turn.setup.turnWriting,materials:prompt};
    }};
}
test('speaker-tagged examples guide the role while dialogue-only player turns wait for narration',async()=>{
    const fields={mesExamples:'<START>\n{{char}}: 我拿起乌银假图，递给你。\n{{user}}: 小禾握住乌银假图。',personality:'只在暗夜里念青蟒咒。'};
    const {c,store,project}=replay([message(actor,'“我来拿。”'),message(player,'“好。”'),message(actor,'“再等等。”')],fields);
    const packet=await candidateContext(c,store.snapshot(),false);
    assert.equal(packet.playerWriting.narration,'unknown');assert.equal(packet.playerWriting.subject,undefined);
    assert.doesNotMatch(JSON.stringify(packet),/乌银假图|青蟒咒/);
    assert.match(project().guide,/芦青的旁白采用第一人称/);
    fields.mesExamples='';
    assert.equal((await candidateContext(c,store.snapshot(),false)).playerWriting.narration,'unknown');
    assert.match(project().guide,/沿用宿主角色卡、当前预设/);
    const plain=[message(actor,'你先说。'),message(player,'我知道了。'),message(actor,'我来拿。')]
        .map((m,index)=>({index,user:m.is_user,name:m.name,text:m.mes}));
    assert.equal(writingFrame(plain,player,actor).pov,'unknown');
});
test('shared pronouns resolve to names; long dialogue, explicit switches and edits respect the acting author',async()=>{
    const {c,store}=replay([message(actor,'她拿起灯。'),message(player,'她抬手示意。'),message(actor,'“我来拿。”')]);
    for (let i=0;i<120;i++) c.chat.push(message(i%2?actor:player,'“好。”'));
    store.reconcile();const frame=()=>writingFrame(store.rows(),player,actor,'',Infinity,store.snapshot().voiceRevision);
    assert.equal(frame().pov,'third');assert.equal(frame().playerSubject,player);
    assert.match(frame().characterVoice,/开头点名芦青/);
    c.chat[1].mes='我望向灯。';store.reconcile(1);assert.equal(frame().pov,'first');
    c.chat.push(message(player,'以后改用第二人称写小禾。'));store.reconcile(c.chat.length-1);
    assert.equal(frame().pov,'second');assert.match(frame().characterVoice,/第三人称/);
    c.chat.push(message(player,'请用第一人称写芦青。'));store.reconcile(c.chat.length-1);
    assert.equal(frame().pov,'second');assert.match(frame().characterVoice,/第一人称/);
});
test('each world-book search uses the current writer’s own evidence before any body generation',async()=>{
    const {c,store}=replay([message(actor,'芦青对小禾说：“潮铃响了。”')]);
    const books=[
        {key:['潮铃'],content:'退潮后潮铃响三声。',comment:'[叙笺知情:小禾]'},
        {key:['潮铃'],content:'密舱中藏着靛石。',comment:'[叙笺知情:芦青]'},
        {constant:true,content:'远山顶上有银杉。'},{key:['月蚀'],content:'观测台开放。'},
        {key:['潮铃'],keysecondary:['钥匙'],selective:true,selectiveLogic:0,content:'没有次级触发条件。'},
        {key:['潮铃'],disable:true,content:'已禁用。'},{key:['潮铃'],cooldown:2,content:'受宿主时间条件管理。'}];
    let scans=0;
    const read=task=>{scans++;return candidateBookEntries(books,task);};
    const p=await candidateContext(c,store.snapshot(),false,'潮铃',read);
    assert.equal(scans,1);assert.deepEqual(p.authorReference.world.map(r=>r.text),['退潮后潮铃响三声。','远山顶上有银杉。']);
    assert.deepEqual(rankCandidateLore([{text:'无关联资料。'}],'钥匙'),[]);
});
test('ferry whispers and fragments agree in the UI projection, body and player packets; hidden clauses never enter the player reader',async()=>{
    const {c,store,body,project}=replay([
        message(actor,'小禾看到渡口停着一艘青篷船。芦青只对阿苇说：“寄存号九七。”'),
        message(player,'“我看见船了。”'),
        message(actor,'芦青只对阿苇说：“等退潮时再来，封条藏在第三块砖下。”小禾只听清前半句：“等退潮时再来。”芦青对小禾说：“上船，还是留在岸上，由你选。”（心声：藏起玉印。）')]);
    const reads=[];
    for (const viewer of [player,actor]) {
        await store.prepareScene(viewer,Infinity,null,async(_,data)=>{
            reads.push({viewer,data});
            return {spans:data.sources.flatMap(source=>source.parts.filter(p=>p.text.includes('看到渡口')).map(p=>({part:p.part,kind:'地点',subject:'渡口'})))};
        },()=>{});
    }
    const s=store.snapshot(),p=await candidateContext(c,s,false),scene=currentScene(s,player,player,actor);
    const character=project(),playerBody=project(player);
    const visible=[...p.current.map(r=>r.quote),...scene.map(r=>r.quote)].join('\n');
    assert.match(visible,/等退潮时再来。/);assert.match(visible,/由你选/);
    for (const items of [p,scene,playerBody.materials,playerBody.guide,reads.filter(r=>r.viewer===player)]) {
        assert.doesNotMatch(JSON.stringify(items),/寄存号九七|封条藏在|第三块砖|藏起玉印/);
    }
    assert.ok(character.turn.scanHistory.some(r=>r.mes.includes('封条藏在第三块砖下')));
    assert.ok(!playerBody.turn.scanHistory.some(r=>r.mes.includes('第三块砖')));
    assert.match(character.guide,/藏起玉印/);
    assert.equal(currentThoughts(s,player).length,0);
    const sent=[{role:'system',content:character.guide}];
    const outgoing=project();outgoing.turn.commit(sent);
    assert.deepEqual(body.trace().items.map(n=>n.quote),['藏起玉印。']);
});
test('the candidate audit checks the provider material, including escaped dialogue, for both drafting and review',async()=>{
    const {c,store}=replay([message(actor,'芦青对小禾说：“铜钥匙给你。”')]);
    const s=store.snapshot(),p=await candidateContext(c,s,false);
    const rows=traceRows(s,player,p.traceRows),calls=[];
    const draft={title:'问时限',body:'“这把钥匙何时还？”'};
    await candidates(async(system,data)=>{
        const dto={messages:[{role:'system',content:system},{role:'user',content:JSON.stringify(data)}]};
        const trace=sentTrace(rows,dto.messages);
        calls.push({isReview:Array.isArray(data.cards),trace});
        return data.cards?{decisions:data.cards.map(n=>({id:n.id,verdict:'保留',basis:'新选择',quote:n.body}))}:{cards:[draft]};
    },p,{category:'context',pov:'follow',writing:{count:'1'}},()=>{});
    assert.deepEqual(calls.map(r=>r.isReview),[false,true]);
    for (const r of calls) assert.ok(r.trace.some(n=>n.floor===0 && n.quote==='铜钥匙给你。'));
    assert.deepEqual(sentTrace(rows,[{role:'user',content:'已经裁掉的原句不在这里。'}]),[]);
    const onlyDraft={current:[],latestExchange:[],cards:[{body:'铜钥匙给你。'}]};
    assert.deepEqual(sentTrace(rows,[{role:'user',content:JSON.stringify(onlyDraft)}]),[]);
    assert.deepEqual(sentTrace([{quote:'say "yes"'}],[{role:'user',content:[{type:'text',text:JSON.stringify({text:'say "yes"'})}]}]),[{quote:'say "yes"'}]);
});

test('a new counter question keeps the latest schedule next to the writing turn while indexing catches up',()=>{
    const {project}=replay([
        message(actor,'开门。'),message(player,'“何时还？”'),message(actor,'芦青对小禾说：“钥匙给你，明早还我。”'),
        message(player,'“好。”'),message(actor,'芦青对小禾说：“明早在值班台还我。”'),
        message(player,'“能改在今晚还吗？”'),message(actor,'芦青对小禾说：“可以，改在今晚。值班台不变。”'),
        message(player,'“那我现在就放桌上？”')]);
    const result=project();
    assert.match(result.turn.setup.terms,/第6楼 芦青.*可以，改在今晚。值班台不变。/);
    assert.doesNotMatch(result.turn.setup.terms,/明早|能改在今晚还吗/);
});

for (const [label,line,done] of [
    ['已执行','到了夜里，小禾在栈桥把通行牌递到芦青手中。',true],
    ['第一人称已执行','我亲手将通行牌交到芦青手里。',true],
    ['明确交给了对方','我将通行牌交给了芦青。',true],
    ['意图','小禾在栈桥打算把通行牌递到芦青手中。',false],
    ['询问','小禾在栈桥把通行牌递到芦青手中？',false],
    ['转述','“小禾在栈桥把通行牌递到芦青手中。”',false],
]) test('当前发送楼先于旧归还记录 · '+label,()=>{
    const {c,store,body}=replay([message(actor,'码头开门。'),message(player,'借这件东西。'),
        message(actor,'芦青把通行牌交到小禾手里。芦青对小禾说：“夜里请把通行牌还我。”')]);
    const r=store.rows()[2],known=[player,actor];
    const fields={source:r.id,mode:'state',known,dependsOn:[],knowledge:'直接见闻'};
    const notes=validateNotes({notes:[
        {...fields,kind:'物品',subject:'通行牌',slot:'通行牌持有人',value:'由小禾持有',quote:'芦青把通行牌交到小禾手里'},
        {...fields,kind:'事项',subject:actor,target:player,topic:'归还通行牌',phase:'请求',value:'等玩家归还通行牌',quote:'夜里请把通行牌还我。',knowledge:'当面转告'}
    ]},[r]);
    store.commit(store.token(r),{status:'done',notes});
    c.chat.push(message(player,line));store.reconcile(3);
    const turn=body.begin();
    assert.ok(turn.project(c.chat,c.chat.at(-1)).some(m=>m.mes===line));
    if (done) {
        assert.match(turn.setup.terms,/通行牌现由芦青持有/);
        assert.match(turn.setup.terms,/从接手后的状态/);
        assert.doesNotMatch(turn.setup.terms,/由小禾持有|等玩家归还/);
    } else {
        assert.match(turn.setup.terms,/由小禾持有/);
        assert.doesNotMatch(turn.setup.terms,/从接手后的状态|由芦青持有/);
    }
    assert.ok(!store.current().records[store.rows()[3].id]);
});
