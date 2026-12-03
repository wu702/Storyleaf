import test from 'node:test';
import assert from 'node:assert/strict';
import {candidates} from '../src/candidates.js';
import {normalizeCandidateReview,reviewMaterial} from '../src/candidate-review.js';

const noop=()=>{};
function exchange(words) {
    return {player:'Mira',character:'Robin',current:[],latestExchange:[
        {kind:'发言',floor:12,author:'Robin',speaker:'Robin',target:'Mira',whole:true,quote:words},
    ]};
}
const prefs=(count='1',rest={})=>({category:'context',pov:'follow',writing:{count},...rest});
const keep=c=>({id:c.id,verdict:'keep',basis:'new',quote:c.body,action:c.body,effect:c.title});

test('ordinary Chinese and English choices use only the draft; only grounded words and a voluntary gesture qualify',async()=>{
    for(const [question,body,lang] of [
        ['你想喝乌龙茶还是桂花茶？','我笑了笑，“我想喝桂花茶，谢谢。”','zh'],
        ['Would you prefer mint tea or coffee?','I nod. "Coffee, please."','en'],
        ['What would you like to drink?','"I’d like some tea, please."','en'],
        ['今天想聊什么？','“我在听，你接着说。”','zh'],
    ]) {
        const calls=[];
        const result=await candidates(async(system,data)=>{
            calls.push(system);assert.ok(!data.cards);
            return {cards:[{plan:data.actionPlans[0].id,title:'Choice',body}]};
        },exchange(question),prefs(),noop);
        assert.equal(calls.length,1);assert.equal(result.keep[0].body,body);
        assert.equal(result.diagnostics.local,1);assert.equal(result.diagnostics.independent,0);
        if (lang==='en') assert.doesNotMatch(calls[0],/\p{Script=Han}/u);
        else assert.match(calls[0],/候选/u);
    }
});

test('English and mixed scenes review claimed history and the partner’s decisions independently',async()=>{
    for(const [source,direction,expected,body] of [
        ['Would you prefer mint tea or coffee?','', 'en','“Coffee. You promised yesterday.”'],
        ['我先问你，mint tea or coffee？','用英文回答','en','“Coffee.” You nod and pour it for me.'],
        ['Mint tea or coffee?','请用中文','zh','“我昨天就知道你已经同意了。”'],
    ]) {
        const stages=[];
        const report=await candidates(async(system,data)=>{
            stages.push([system,data]);
            if(data.cards)return {decisions:[{id:1,verdict:'agency',reason:'Determines the partner’s past or action.'}]};
            return data.repair?{cards:[],blockedReason:'done'}:{cards:[{plan:data.actionPlans[0].id,title:'Choice',body}]};
        },exchange(source),prefs('1',{direction}),noop);
        assert.equal(stages[1][1].promptLocale,expected);assert.ok(stages[1][1].cards);
        if (expected==='en') assert.doesNotMatch(stages[0][0]+stages[1][0],/\p{Script=Han}/u);
        assert.equal(report.keep.length,0);assert.equal(report.diagnostics.contentErrors,1);
    }
});

test('different choices can share a plan while identical actions with different labels still collapse',async()=>{
    const choices=[
        {plan:'choose',title:'拿薄荷茶',body:'“我喝薄荷茶。”'}, {plan:'choose',title:'拿咖啡',body:'“我喝咖啡。”'},
        {plan:'condition',title:'等船',body:'“我再等一班。”'}, {plan:'ask',title:'换个等法',body:'“我在这里等下一班船。”'},
    ];
    const result=await candidates(async(_,data)=>{
        if(data.cards)return {decisions:data.cards.map(keep)};
        return data.repair?{cards:[],blockedReason:'done'}:{cards:choices};
    },exchange('你想喝薄荷茶还是咖啡？'),prefs('4'),noop);
    assert.deepEqual(result.keep.map(c=>c.title),choices.slice(0,3).map(c=>c.title));
    assert.equal(result.diagnostics.duplicates,1);
});

test('targeted review retains the cited source and earlier decision while dropping unrelated reference material',()=>{
    const make=(floor,fact)=>({floor,author:'Robin',kind:'行动',fact});
    const key='The left compartment holds the bronze token.';
    const old=Array.from({length:15},(_,i)=>make(i,'A decorative cushion was embroidered violet. '.repeat(7)));
    old[7]=make(7,'A long formal introduction. '.repeat(11)+key);
    const material={player:'Mira',character:'Robin',category:'context',promptLocale:'en',perspective:'first',
        latestExchange:[make(16,'Robin stands at the desk.')],current:old,expression:'a verbose writing instruction',
        authorReference:{owner:'Robin',character:'Decorative unrelated material.',world:[{text:'Stained glass.'}]},
        playerWriting:{owner:'Mira',narration:'first',samples:[{text:'An unrelated manuscript.'}]}};
    const projected=reviewMaterial(material,[{title:'Inspect the token',body:'I ask about the bronze token.'}],[],[]);
    assert.equal(projected.current.length,1);assert.equal(projected.current[0].floor,7);
    assert.equal(projected.current[0].fact,key);assert.equal(projected.current[0].author,'Robin');
    assert.doesNotMatch(JSON.stringify(projected),/cushion|manuscript|verbose|Stained glass/u);
    assert.ok(JSON.stringify(projected).length<JSON.stringify(material).length/4);
});

test('every raw card has a diagnostic outcome across kept, duplicate, invalid, wrong content and over-target cards',async()=>{
    const make=(title,body)=>({plan:'answer',title,body});
    const cards=[make('A','“我想谈选题。”'),make('A2','“我想谈选题。”'),{title:'invalid'},
        make('B','你答应替我写完。'),make('C','“我们几点见？”')];
    const feedback=[];
    const result=await candidates(async(_,data)=>data.cards?{decisions:data.cards.map(c=>c.title==='B'?
        {id:c.id,verdict:'agency',reason:'decides for partner'}:keep(c))}:{cards,requestFormatErrors:1},
    exchange('你想先聊什么？'),prefs(),noop,noop,d=>feedback.push(d));
    const d=result.diagnostics;assert.deepEqual(d.cards.map(c=>c.outcome),['kept','duplicate','format-error','content-error','overflow']);
    assert.equal(d.parsed,4);assert.equal(d.raw,5);assert.equal(d.kept,1);assert.equal(d.requestFormatErrors,1);
    assert.deepEqual(feedback.at(-1),d);
    for(const count of [d.duplicates,d.formatErrors,d.contentErrors,d.overflow]) assert.equal(count,1);
});

test('both compact English verdicts and old-style Chinese review receipts go through the same validation',()=>{
    const cards=[{id:1,body:'A quote.'}];
    for(const [verdict,basis] of [['keep','new'],['保留','新选择']]) {
        const decision={id:1,quote:'quote',verdict,basis,action:'ask',effect:'answer'};
        assert.equal(normalizeCandidateReview({decisions:[decision]},cards).decisions[0].verdict,'保留');
        delete decision.effect;assert.equal(normalizeCandidateReview({decisions:[decision]},cards).decisions[0].verdict,'核证不足');
    }
});

test('same-floor rerolls can accept the other literal offer with a single draft in Chinese and English',async()=>{
    for(const [question,first,second,echo,expected] of [
        ['你想看画册还是听唱片？','“我选画册。”','“我想听唱片，谢谢。”','“我想看画册，谢谢。”','唱片'],
        ['Would you prefer the atlas or the notebook?','The atlas, please.','I’ll take the notebook, thanks.','I’ll go with the atlas, thanks.','notebook'],
    ]) {
        const scene=exchange(question);
        async function run(reply,previous=[],extra={}) {
            const calls=[];
            const result=await candidates(async(system,data)=>{
                calls.push(data);
                if(data.cards) return {decisions:data.cards.map(keep)};
                if(data.repair) return {cards:[],blockedReason:'end'};
                return {cards:[{plan:data.actionPlans[0].id,title:'Reply',body:reply}]};
            },scene,prefs('1',{previous,sceneKey:['first chat',2,0],...extra}),noop);
            return {calls,result};
        }
        const original=await run(first);
        assert.equal(original.calls.length,1);
        const warm=await run(second,original.result.keep);
        assert.equal(warm.calls.length,1);assert.equal(warm.result.keep[0].body,second);
        assert.equal(warm.calls[0].remainingOffer.option,expected);
        assert.equal(warm.result.diagnostics.local,1);assert.equal(warm.result.diagnostics.independent,0);
        const repeat=await run(echo,original.result.keep);
        assert.equal(repeat.result.keep.length,0);assert.equal(repeat.result.diagnostics.duplicates,1);
        const exhausted=await run(echo,warm.result.keep);
        assert.ok(exhausted.calls.some(x=>x.cards));assert.equal(exhausted.result.keep.length,0);
        const edited=await run(second,original.result.keep,{sceneKey:['another chat',2,0]});
        assert.ok(edited.calls.some(x=>x.cards));assert.equal(edited.calls[0].remainingOffer,undefined);
        const copied=await run(second,structuredClone(original.result.keep));
        assert.ok(copied.calls.some(x=>x.cards));
        const risk=await run(second+' I have always felt ill holding the atlas.',original.result.keep);
        assert.ok(risk.calls.some(x=>x.cards));assert.equal(risk.result.diagnostics.local,0);
    }
});
