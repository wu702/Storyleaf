import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {literalSpeech,witnessDisclosure} from '../src/attribution.js';
import {validateNotes} from '../src/memory.js';
import {candidateContext,storyPrompt} from '../src/context.js';
import {allowedLore} from '../src/perspective.js';
import {inquiryRoutes} from '../src/decision.js';

test('a named circle hears the whole line, another member hears nothing, an outsider later learns only the forwarded part',async()=>{
    const ctx={name1:'小禾',name2:'芦青',getCurrentChatId:()=>'潮亭书社',chatMetadata:{},
        chat:[{name:'芦青',mes:'午后开门。'}]};
    const store=storyStore(()=>ctx);store.begin();
    function say(text) {
        ctx.chat.push({name:'小禾',is_user:true,mes:'门口传来风声。'},{name:'芦青',mes:text});
        store.reconcile();const row=store.rows().at(-1);
        const notes=validateNotes({notes:literalSpeech([row])},[row]);
        assert.equal(notes.length,1);
        store.commit(store.token(row),{status:'done',notes});
        return {row,note:notes[0]};
    }
    const first=say('雁叔只对芦青和白榆两人说：“花册已到。封口是鹤印，只在我们三人之间。”');
    assert.deepEqual(first.note.known,['雁叔','芦青','白榆']);
    const snap=()=>store.snapshot();
    for (const who of ['芦青','白榆']) assert.ok(snap().visible(first.note.id,who));
    for (const who of ['小禾','阿苇']) assert.ok(!snap().visible(first.note.id,who));
    const body=()=>storyPrompt(snap(),{focus:'小禾'},'小禾');
    const packet=async()=>JSON.stringify(await candidateContext(ctx,snap(),false));
    assert.doesNotMatch(body(),/花册已到|鹤印/);
    assert.doesNotMatch(await packet(),/花册已到|鹤印/);
    const question='想查清花册的下落，从哪里查？';
    const inspect=async()=>candidateContext(ctx,snap(),false,question);
    assert.equal((await inspect()).inquiry,undefined);
    const partial=say('白榆对小禾说：“花册已到。”');
    const route=(await inspect()).inquiry;
    assert.match(route,/白榆核对/);assert.doesNotMatch(route,/雁叔|鹤印/);
    assert.deepEqual(inquiryRoutes('小禾','要喝茶吗？',[]),[]);
    assert.match(body(),/花册已到/);assert.doesNotMatch(body(),/鹤印|我们三人/);
    assert.match(await packet(),/花册已到/);assert.doesNotMatch(await packet(),/鹤印/);
    assert.ok(!snap().visible(partial.note.id,'阿苇'));
    store.toggleNote(partial.row,partial.note.id);
    assert.doesNotMatch(body(),/花册已到|鹤印/);
    assert.equal((await inspect()).inquiry,undefined);
    assert.ok(snap().visible(first.note.id,'白榆'));
});
test('a named question after a small action supplies its listener and writing directions cannot establish a fact',()=>{
    const prompt={id:'u',user:true,name:'陆棠',text:'陆棠放下伞，问季葵：“花册收到了吗？”接写季葵的回答。'};
    const reply={id:'a',user:false,name:'季葵',text:'季葵点头：“收到了。”'};
    const line={kind:'发言',knowledge:'当面转告',speaker:'季葵',target:'陆棠',known:['季葵','陆棠'],quote:'收到了。',quoteStart:6,dependsOn:['私下来源']};
    assert.deepEqual(witnessDisclosure(line,reply,[prompt,reply]).dependsOn,[]);
    const absent={...prompt,text:'陆棠放下伞。白榆问季葵：“花册收到了吗？”'};
    assert.deepEqual(witnessDisclosure(line,reply,[absent,reply]).dependsOn,['私下来源']);
    assert.throws(()=>validateNotes({notes:[{kind:'在场',mode:'event',source:'u',subject:'两人',value:'两人在场',quote:'接写季葵的回答',known:['陆棠'],knowledge:'直接见闻'}]},[prompt]),/写作指令/);
});
test('closed-circle lore requires every named chat identity, including delegated writers, and rejects malformed lists',()=>{
    const e={comment:'社内交接 [叙笺仅组内:白榆|芦青|雁叔]'};
    assert.ok(allowedLore(e,'白榆',['芦青','白榆']));
    for(const audience of [[],['芦青','小禾'],['芦青','白榆','小禾']]) assert.ok(!allowedLore(e,'芦青',audience));
    for(const comment of ['[叙笺仅组内:芦青','[叙笺仅组内:芦青||白榆]','[叙笺仅组内:*]','[叙笺仅组内:芦青][叙笺仅组内:白榆]'])
        assert.ok(!allowedLore({comment},'芦青',['芦青']));
});

