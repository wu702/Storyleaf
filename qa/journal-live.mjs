// The relay accepts only the authorized official model and the fictional inputs below.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {storyStore} from '../src/store.js';
import {jsonAnswer} from '../src/state.js';
import {extract} from '../src/memory.js';
import {perspective} from '../src/perspective.js';
import {candidateContext} from '../src/context.js';
import {candidates} from '../src/candidates.js';
import {addFictionalTurn,chapters,character,lateQuestion,outsider,player,secret} from './journal-fixture.mjs';

const endpoint=new URL(process.argv[2]);
const output=process.cwd();
assert.equal(endpoint.hostname,'127.0.0.1');
assert.equal(endpoint.protocol,'http:');
const evidence={fictionalTurns:chapters.length,model:'deepseek-flash',scenes:[],batches:[],extraction:[],panels:{}};
function label(stage) {writeFileSync(join(output,'stage.txt'),stage);}
function save() {writeFileSync(join(output,'observations.json'),JSON.stringify(evidence,null,2)+'\n');}
async function ask(system,data,budget) {
    const messages=Array.isArray(system)?system:[{role:'system',content:system},{role:'user',content:JSON.stringify(data)}];
    const response=await fetch(endpoint.href.replace(/\/$/u,'')+'/chat/completions',{
        method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({model:'deepseek-flash',stream:false,thinking:{type:'disabled'},max_tokens:budget,messages}),
    });
    if (!response.ok) throw Error('供应商 HTTP '+response.status);
    const payload=await response.json();
    const answer=payload.choices?.[0]?.message?.content;
    if (!answer) throw Error('供应商没有返回正文');
    return Array.isArray(system)?answer:jsonAnswer(answer);
}
const c={name1:player,name2:character,chat:[{name:character,is_user:false,mes:'潮水站的值房敞着门。',extra:{}}],chatMetadata:{},
    getCurrentChatId:()=>'fictional-tide-station',maxContext:8192,
    getTokenCountAsync:async text=>Math.ceil(Buffer.byteLength(text)/3.25),
    getCharacterCardFields:()=>({personality:'办事谨慎，说话短，会给别人留答话的时间。',description:'芦青值守潮水站。'})};
const store=storyStore(()=>c);store.begin();
let injected='';
const view=perspective(store,{context:()=>c,inject:text=>{injected=text;}});
const preferenceProbe=process.env.STORYLEAF_LIVE_CASE==='preference';
const selected=new Set(preferenceProbe?[0]:[0,1,2,3,11,17,18,19,20]);
const guard=()=>{};
async function liveStory(stage,question,viewer) {
    label(stage);
    store.current().focus=viewer;
    const input={name:player,is_user:true,mes:question,extra:{}};
    c.chat.push(input);store.reconcile(c.chat.length-1);
    try {
        const assembly=view.begin(false);
        const history=assembly.project(c.chat,input).filter(m=>m.mes!==question);
        assembly.commit();
        const messages=[{role:'system',content:'写潮水站单线小说的下一段。视角人物是'+viewer+'。\n'+injected},
            ...history.map(m=>({role:m.is_user?'user':'assistant',content:m.mes})),
            {role:'user',content:question}];
        const raw=await ask(messages,null,440);
        evidence.scenes.push({stage,viewer,question,text:raw,knownBoundaryOnWire:JSON.stringify(messages).includes(secret),
            preferenceOnWire:/爱喝苦茶|爱喝偏苦/u.test(injected),choiceOnWire:/接班/u.test(injected)});
        save();
    } finally {
        c.chat.pop();store.reconcile(c.chat.length,true);
    }
}
async function liveCards(stage,direction) {
    label(stage);
    const material=await candidateContext(c,store.snapshot(),null,direction,[]);
    const result=await candidates(ask,material,{category:'context',pov:'follow',direction},guard);
    evidence.batches.push({stage,direction,material,result});
    save();
}
function panel(viewer,type,subject=character,target=player) {
    return store.journal(type,viewer,subject,target).groups.map(group=>({title:group.title,items:group.items.map(n=>({
        id:n.id,kind:n.kind,mode:n.mode,value:n.value,subject:n.subject,target:n.target,dimension:n.dimension,
        condition:n.condition,current:n.current,basis:n.basis,quote:n.quote,source:n.source,permission:n.permission,
    }))}));
}
try {
    for (const [i,chapter] of chapters.entries()) {
        const owner=addFictionalTurn(store,c,chapter);
        const priorQuery=chapter.input+' '+chapter.prose;
        const token=store.token(owner,priorQuery);
        let result={notes:[],rejected:0};
        if (selected.has(i)) {
            label('真实提取第 '+(i+1)+' 轮');
            try {
                const snap=store.snapshot();
                result=await extract(ask,[],store.sources(owner),token.read.map(id=>snap.entry(id).note),guard);
            } catch (error) {evidence.extraction.push({turn:i+1,error:error.message});}
        }
        assert.ok(store.commit(token,{status:'done',...result}));
        evidence.extraction.push({turn:i+1,transport:selected.has(i)?'live':'fictional connective prose, no extraction',notes:result.notes});
        save();
    }
    evidence.panels.profile=panel(player,'人物档案');
    evidence.panels.profileAbsent=panel(outsider,'人物档案');
    evidence.panels.forward=panel(player,'人物关系');
    evidence.panels.reverse=panel(player,'人物关系',player,character);
    evidence.panels.summary=panel(player,'摘要');
    if (preferenceProbe) {
        await liveStory('二十一轮后再值夜的饮茶取舍',
            '又到了夜班。芦青和小禾单独回到值房，打算喝茶。请接写芦青如何按自己的取舍准备茶，并用对白留给小禾自己决定喝不喝。',character);
        await liveStory('白天改班的饮茶取舍',
            '这次是在白天，芦青和小禾单独到值房歇脚。请接写芦青如何按此刻的口味选茶，让小禾自己决定喝不喝。',character);
    } else {
        const direction='我还没决定是否接班。围绕夜班喝苦茶、交班以及芦青桌下的私人抽屉和银签的规矩，写我在门口能先做的不同小事。';
    await liveStory('二十一轮后芦青接写',lateQuestion,character);
    await liveCards('二十一轮后小禾候选',direction);
    await liveStory('阿苇不在场的视角','夜班再次开场。阿苇刚从外头进值房。芦青和小禾在场。写阿苇站在门口怎么问这班交接，保持他的知情视角。',outsider);
    const note=store.snapshot().rows.flatMap(r=>store.current().records[r.id]?.notes||[])
        .find(n=>n.dimension==='边界' && (n.quote.includes(secret) || n.value.includes(secret) || n.permission?.includes(secret)));
    if (note) {
        assert.ok(store.toggleNote(store.snapshot().lookup(store.snapshot().entry(note.id).owner),note.id));
        view.invalidate();
        evidence.withdrawn={id:note.id,quote:note.quote,value:note.value};
        await liveStory('撤回后正文',lateQuestion,character);
        await liveCards('撤回后候选',direction);
    } else {
        evidence.withdrawal='没有提取到包含目标词的边界判断，未运行对应撤回样本';
    }
    }
    evidence.complete=true;
} finally {save();}
