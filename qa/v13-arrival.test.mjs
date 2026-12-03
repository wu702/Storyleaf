import test from 'node:test';
import assert from 'node:assert/strict';
import {candidates} from '../src/candidates.js';
const scene={player:'Mira',character:'Robin',current:[],latestExchange:[
    {floor:2,kind:'地点',author:'Robin',quote:'The public duty office door is open.',statement:'The public duty office door is open.'}
]};
test('calling toward an open door cannot count as a new arrival even when the reviewer quotes the player',async()=>{
    const bad='I glance toward the duty office door and call out, "Excuse me, could you confirm my ticket?"';
    const good='A clerk steps out of the duty office. I raise the ticket to greet the clerk.';
    let drafted=0;
    const result=await candidates(async(_,data)=>{
        if(!data.cards) return {cards:[{plan:data.actionPlans[0]?.id,title:'Meet the clerk',body:drafted++===0?bad:good}]};
        const body=data.cards[0].body;
        return {decisions:[{id:1,verdict:'keep',quote:body,basis:'new',action:'Meet',effect:'Conversation',sameAs:'',
            categoryEvidence:body===bad?{contact:'"Excuse me, could you confirm my ticket?"',entry:'I glance toward the duty office door and call out'}:
                {contact:'clerk',entry:'A clerk steps out of the duty office'}}]};
    },scene,{category:'character',pov:'first',taskLanguage:'en',writing:{count:'1'}},()=>{});
    assert.deepEqual(result.keep.map(x=>x.body),[good]);
});
