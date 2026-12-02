import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {evidenceLimits,writingPreferences} from '../src/preferences.js';
import {extract,validateNotes} from '../src/memory.js';
import {responseFrame} from '../src/decision.js';
import {readerText,readerMessages} from '../src/author.js';
import {candidateContext,references,storyPrompt,writingFrame} from '../src/context.js';
import {expressionGuide} from '../src/interior.js';
import {literalSpeech} from '../src/attribution.js';
import {languageGuide} from '../src/voice.js';
import {narrationMismatch,playerOpening} from '../src/candidates.js';
import {seedDecision} from './decision-fixture.mjs';

const actor='季葵',player='陆棠';
function history() {
    const c={name1:player,name2:actor,getCurrentChatId:()=>'虚构漆盒',chatMetadata:{},chat:[{name:actor,mes:'开门。'}]};
    const store=storyStore(()=>c);store.begin();
    function append(text,drafts=[],prior=[]) {
        c.chat.push({name:player,is_user:true,mes:'陆棠走过门前。'},{name:actor,mes:text});store.reconcile();
        const row=store.rows().at(-1);
        const notes=validateNotes({notes:drafts.map(n=>({source:row.id,subject:actor,known:[actor],value:text,quote:text,
            dependsOn:[],knowledge:'直接见闻',...n}))},[row],prior);
        store.commit(store.token(row),{status:'done',notes});
        return {row,notes};
    }
    const frame=(who,query,before=Infinity)=>{
        const s=store.snapshot();return responseFrame(s,who,query,references(s,who,query,before).refs,{other:player,before});
    };
    return {c,store,append,frame};
}
test('a private belief closes only for its owner; withdrawal and historical regeneration recover the former belief',()=>{
    const {append,frame,store}=history();
    const first=append('季葵暗想，漆盒里也许装着红蜡。',[{kind:'判断',mode:'state',knowledge:'猜测',slot:'漆盒内容',known:[actor,player]}]);
    assert.deepEqual(first.notes[0].known,[actor]);
    assert.ok(frame(actor,'漆盒有什么？').some(x=>x.label==='尚待证实'));
    assert.doesNotMatch(JSON.stringify(frame(player,'漆盒有什么？')),/红蜡/);
    const second=append('她亲手打开漆盒，只见白缎，原先猜错了。',[{kind:'判断',mode:'end',revises:first.notes[0].id}],first.notes);
    assert.equal(second.notes[0].slot,'漆盒内容');
    assert.doesNotMatch(JSON.stringify(frame(actor,'漆盒有什么？')),/尚待证实/);
    assert.match(JSON.stringify(frame(actor,'漆盒有什么？')),/后来得知/);
    assert.match(JSON.stringify(frame(actor,'漆盒有什么？',second.row.index)),/尚待证实/);
    store.toggleNote(second.row,second.notes[0].id);store.reset();
    assert.match(JSON.stringify(frame(actor,'漆盒有什么？')),/尚待证实/);
    assert.throws(()=>validateNotes({notes:[{...second.notes[0],slot:'别的东西'}]},[second.row],first.notes));
});
test('explicit principles without a slot remain grounded; observed acts alone cannot manufacture a lasting principle',()=>{
    const {append,store,frame}=history();
    const principle=append('她宁可错过邮车，也不在空白单上签字。',[{kind:'原则',mode:'state',basis:'明示'}]);
    assert.ok(principle.notes[0].slot);
    assert.match(expressionGuide(frame(actor,'送走这张单好吗？'),actor),/空白单/);
    assert.throws(()=>validateNotes({notes:[{...principle.notes[0],slot:'',basis:'累积'}]},[principle.row]));
    const s=store.snapshot();
    assert.deepEqual(references(s,actor,'空白单',0).refs,[]);
    assert.equal(frame(actor,'只核对钟次').length,0);
});
test('a conditional relationship stays directional across intervening routine turns and out-of-order topic wording',()=>{
    const c={name1:'小禾',name2:'芦青',getCurrentChatId:()=>'fixture',chatMetadata:{},chat:[]};
    const {scene}=seedDecision(c,'cover');
    c.chat.push({name:'小禾',is_user:true,mes:scene});const store=storyStore(()=>c);store.reset();
    const s=store.snapshot(),refs=references(s,c.name2,scene).refs;
    const selected=other=>responseFrame(s,c.name2,'这封信，要当着众人的面拆吗？',refs,{other});
    assert.ok(selected('小禾').some(x=>x.label==='对眼前的人' && x.n.permission.includes('小禾决定')));
    assert.ok(!selected('雁叔').some(x=>x.label==='对眼前的人'));
    assert.doesNotMatch(storyPrompt(s,store.current(),c.name2),/影响表达的经历 · 第64楼/);
});
test('author-only blocks stay outside role prose, card facts and the player persona; nested or unfinished fields fail closed',async()=>{
    const {c,store}=history(),secret='雪青十四',opening='[叙笺作者私密]',closing='[/叙笺作者私密]';
    const field='起。'+opening+secret+opening+'内'+closing+'外'+closing+'终。';
    assert.equal(readerText(field),'起。终。');
    assert.equal(readerText('前'+opening+secret),'前');
    assert.equal(readerMessages([{role:'system',content:[{type:'text',text:field}]}])[0].content[0].text,'起。终。');
    c.getCharacterCardFields=()=>({description:'公开场景：'+field,persona:field,personality:field});
    assert.doesNotMatch(JSON.stringify(await candidateContext(c,store.snapshot(),false)),new RegExp(secret));
});
test('only visible prose determines player grammar; a Chinese writing instruction does not replace English narration',()=>{
    const rows=[{index:1,user:false,name:actor,text:'She turns to the window and waits.'},{index:2,user:true,name:player,text:'请接写她接下来的一句话。'}];
    assert.match(languageGuide(rows),/最近旁白使用的文字有拉丁字母/);
    assert.doesNotMatch(languageGuide(rows),/文字有汉字/);
    assert.match(writingFrame(rows,player,actor).characterVoice,/第三人称/);
    assert.ok(narrationMismatch('你的行李已经束好。我没催你，只把灯往前递。','second',player));
    assert.ok(!narrationMismatch('你把灯递给她。“我会等你。”','second',player));
    assert.ok(narrationMismatch('陆棠的目光停在门边。','third',player,'她'));
    assert.ok(!narrationMismatch('她把灯收好。','third',player,'她'));
    assert.ok(!narrationMismatch('把灯收好，低低应了句：“我也走。”','omit',player));
});
test('only an unambiguous player name at the start of an action is normalized before review',()=>{
    assert.equal(playerOpening('陆棠没急着开口。“陆棠？”','third',player,'她'),'她没急着开口。“陆棠？”');
    for (const text of ['“陆棠把灯给我。”','陆棠的妹妹把灯收好。','季葵没急着开口。'])
        assert.equal(playerOpening(text,'third',player,'她'),text);
});
test('an independently verified action survives an unrelated private premise; single prior aliases close a belief',async()=>{
    const {append,store}=history();
    const old=append('季葵心想，漆盒里也许是红蜡。',[{kind:'判断',mode:'state',slot:'漆盒内容',knowledge:'猜测'}]);
    const c='季葵亲眼看见盒里是白缎。她这才知道猜错了。季葵心里有了打算：等陆棠回来就告诉她。';
    const next=append(c);store.recheck(next.row.id);
    const ask=async(_,data)=>data.notes?{keep:data.notes.map(n=>n.checkId)}:{notes:[
        {kind:'意图',mode:'state',known:[actor],source:'S2',subject:actor,value:'想告诉陆棠',quote:'季葵心里有了打算：等陆棠回来就告诉她。',knowledge:'直接见闻'},
        {kind:'行动',mode:'event',known:[actor],source:'S2',subject:actor,value:'亲眼看见白缎',quote:'季葵亲眼看见盒里是白缎。',knowledge:'直接见闻'},
        {kind:'判断',mode:'end',known:[actor],source:'S2',subject:actor,value:'收回旧猜测',quote:'她这才知道猜错了。',knowledge:'直接见闻',revises:['P1']},
    ]};
    const {notes}=await extract(ask,[],store.sources(next.row),old.notes,()=>{});
    assert.deepEqual(notes.find(n=>n.kind==='行动').dependsOn,[]);
    assert.deepEqual(notes.find(n=>n.kind==='意图').dependsOn,[]);
    const end=notes.find(n=>n.kind==='判断');
    assert.equal(end.revises,old.notes[0].id);assert.equal(end.slot,'漆盒内容');
    assert.ok(store.commit(store.token(next.row),{status:'done',notes}));
    store.toggleNote(old.row,old.notes[0].id);
    assert.ok(store.snapshot().visible(notes.find(n=>n.kind==='行动').id,actor));
});

test('an invitation can compete with a third-party commitment only while it is known and open',async()=>{
    const {store,append,frame,c}=history();
    const task={kind:'约定',mode:'state',slot:'还琴',target:'严师傅',condition:'收市钟'};
    const first=append('季葵答应严师傅，收市钟响时去还琴。',[task]);
    const invitation='收市钟响，陆棠招呼她：“有空留下坐一会儿吗？”';
    assert.equal(frame(actor,invitation).find(n=>n.label==='自己的安排')?.n.target,'严师傅');
    assert.ok(!frame(actor,'有空喝茶吗？').some(n=>n.label==='自己的安排'));
    assert.ok(!frame(actor,'收市钟已经响过。陆棠留下字条。').some(n=>n.label==='自己的安排'));
    assert.ok(!frame(player,invitation).some(n=>n.label==='自己的安排'));
    assert.doesNotMatch(JSON.stringify(await candidateContext(c,store.snapshot(),false)),/严师傅|还琴/);
    const closed=append('季葵亲手将琴还给严师傅，他收下了。',[{...task,mode:'end',revises:first.notes[0].id}],first.notes);
    assert.ok(!frame(actor,invitation).some(n=>n.label==='自己的安排'));
    assert.ok(frame(actor,invitation,closed.row.index).some(n=>n.label==='自己的安排'));
    store.toggleNote(closed.row,closed.notes[0].id);
    assert.ok(frame(actor,invitation).some(n=>n.label==='自己的安排'));
});

test('a private addressee modifier is not part of the speaker name',()=>{
    const [note]=literalSpeech([{id:'s',name:actor,text:'雁叔只对季葵说：“我没开过。”',user:false}]);
    assert.equal(note.speaker,'雁叔');assert.deepEqual(note.known,['雁叔',actor]);
});
test('account evidence limits affect expression only and unsupported imported settings use defaults',()=>{
    assert.deepEqual(writingPreferences({evidence:'unlimited',count:90,length:'raw'}),{evidence:'standard',count:'auto',length:'auto'});
    assert.deepEqual(writingPreferences({evidence:'light',count:2,length:'short'}),{evidence:'light',count:'2',length:'short'});
    const saved=writingPreferences({bodyStyle:'  慢一点  ',cardStyle:'短句',bodyTokens:'128',cardTokens:32768});
    assert.equal(saved.bodyStyle,'慢一点');assert.equal(saved.cardTokens,32768);assert.equal(saved.bodyTokens,128);
    for (const bad of [-1,0,127,32769,12.5,'无限']) assert.equal(writingPreferences({bodyTokens:bad}).bodyTokens,undefined);
    const entries=Array.from({length:7},(_,i)=>({label:'取舍依据',floor:i+1,n:{value:'她愿意为这个选择让步。'.repeat(7)}}));
    const count=mode=>expressionGuide(entries,actor,mode).split('取舍依据').length-1;
    assert.ok(count('light')<count('standard') && count('standard')<count('rich'));
    assert.equal(evidenceLimits.standard.characters,480);
});
test('mobile material preparation bounds host tokenizer calls and still fits its cap',async()=>{
    const {c,store}=history();let calls=0;
    c.maxContext=2100;c.getTokenCountAsync=async text=>{calls++;return Math.ceil(new TextEncoder().encode(text).length/1.6);};
    c.getCharacterCardFields=()=>({persona:Array.from({length:160},(_,i)=>'陆棠收过编号'+i+'的印样。').join('')});
    const packet=await candidateContext(c,store.snapshot(),false,'',Array.from({length:9},()=>({text:'落日前街上有邮车。'.repeat(35)})));
    assert.ok(calls>0 && calls<=3);assert.ok(Math.ceil(Buffer.byteLength(JSON.stringify(packet))/1.6)<=700);
});
