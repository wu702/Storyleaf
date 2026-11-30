import test from 'node:test';
import assert from 'node:assert/strict';
import {storyStore} from '../src/store.js';
import {validateNotes,extract} from '../src/memory.js';
import {candidateContext,storyPrompt} from '../src/context.js';
import {perspective} from '../src/perspective.js';

const player='小禾', lead='芦青', absent='阿苇';
function fixture() {
    const voice='先报钟点再答事，句尾说劳驾。';
    const c={name1:player,name2:lead,chatMetadata:{},getCurrentChatId:()=>'雾站成长',
        chat:[{name:lead,mes:'雾站开门。',is_user:false,extra:{}}],
        getCharacterCardFields:()=>({personality:voice}),maxContext:8192};
    const store=storyStore(()=>c);store.begin();
    function append(text) {
        c.chat.push({name:player,mes:'我在值班室。',is_user:true,extra:{}},{name:lead,mes:text,is_user:false,extra:{}});
        store.reconcile(c.chat.length-2);
        return store.snapshot().rows.at(-1);
    }
    function change(row,fields={},prior=[]) {
        const data={kind:'关系',mode:'state',subject:lead,target:player,value:row.text,
            slot:'芦青/小禾/登记簿托付',source:row.id,quote:row.text,known:[player,lead],dependsOn:[],...fields};
        return validateNotes({notes:[data]},store.sources(row),prior)[0];
    }
    function commit(row,notes) {assert.ok(store.commit(store.token(row),{status:'done',notes}));}
    return {c,store,append,change,commit,voice};
}

test('trust changes in one direction, under a condition, and only for witnesses; withdrawing the evidence restores the earlier state',async()=>{
    const {c,store,append,change,commit,voice}=fixture();
    const first=append('三人都听见芦青说：“登记簿暂时由我自己看。”');
    const old=change(first,{known:[player,lead,absent],value:'芦青还不肯托小禾看登记簿'});commit(first,[old]);
    const later=append('阿苇离开后，芦青对小禾说：“你守了一夜。以后我晚班时，你可以替我看登记簿。”');
    const newTrust=change(later,{value:'芦青愿意把登记簿托给小禾',condition:'芦青上晚班',revises:old.id},[old]);
    commit(later,[newTrust]);store.reset();
    const snap=store.snapshot();
    const visible=(who)=>snap.select(who,'登记簿').map(x=>x.note.id);
    assert.deepEqual(visible(player),[newTrust.id]);
    assert.deepEqual(visible(absent),[old.id]);
    const viewHost={context:()=>c,inject:t=>{viewHost.prompt=t;}};
    const turn=perspective(store,viewHost).begin();
    turn.project(c.chat,null);
    assert.match(viewHost.prompt,/目前的关系：芦青 · → 小禾 · 芦青愿意把登记簿托给小禾 · 条件 芦青上晚班/);
    const cards=await candidateContext(c,snap,false,'登记簿');
    assert.deepEqual(cards.current.map(n=>n.quote),[later.text]);assert.equal(cards.authorReference.voice,voice);
    assert.ok(store.toggleNote(later,newTrust.id));
    assert.deepEqual(visible(player),[old.id]);
});

test('a single incident cannot supply a cumulative personality change; explicit lasting change needs a reviewable quote',()=>{
    const {store,append,change,commit}=fixture();
    const row=append('芦青今天拒绝了交接。');
    assert.throws(()=>change(row,{kind:'性格',basis:'累积'}),/其他楼/);
    assert.throws(()=>change(row,{kind:'性格'}),/依据/);
    const single=change(row,{kind:'行动',mode:'event',slot:'',value:'芦青今天拒绝交接'});commit(row,[single]);
    const later=append('芦青对小禾说：“这几个月我养成了交接前再核一遍的习惯。”');
    const habit=change(later,{kind:'习惯',basis:'明示',slot:'芦青/交接前复核',condition:'交接前'});commit(later,[habit]);
    assert.ok(storyPrompt(store.snapshot(),store.current(),lead).includes(later.text));
});

test('review receives verbatim evidence from both episodes; derived tendency disappears if its premise is withdrawn',async()=>{
    const {store,append,change,commit}=fixture();
    const first=append('芦青把登记簿逐页复核过，才交班。');
    const old=change(first,{kind:'行动',mode:'event',slot:'',value:'交班前逐页复核'});commit(first,[old]);
    const later=append('新一班交接时，芦青又等到每页都核完才肯签字。');
    const run=async(_prompt,data)=>{
        if(data.notes){
            assert.deepEqual(data.comparison,[{id:'P1',quote:first.text}]);
            assert.equal(data.notes[0].quote,later.text);
            return {keep:['N1']};
        }
        return {notes:[{kind:'性格',mode:'state',basis:'累积',source:'S2',quote:later.text,
            subject:lead,target:'登记簿',condition:'值班交接',value:'芦青在交班签字时变得谨慎',
            known:[lead,player],slot:'芦青/交班签字/谨慎',dependsOn:['P1']}]};
    };
    const {notes}=await extract(run,[],store.sources(later),[old],()=>{});commit(later,notes);
    assert.equal(notes[0].basis,'累积');
    const current=()=>store.snapshot().select(lead,'谨慎').some(x=>x.note.id===notes[0].id);
    assert.ok(current());store.toggleNote(first,old.id);assert.equal(current(),false);
});
