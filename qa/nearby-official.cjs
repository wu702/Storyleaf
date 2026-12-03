// A normal bound book supplies the scenery. Neither the opening nor any character
// speech or writing instruction identifies an actual door, its side or room, or the prop.
const assert=require('node:assert/strict');

const places={
    zh:{resident:'叶禾',guest:'南柯',residentBio:'叶禾和父母住在柳宅。叶禾是一名成年摄影师。',guestBio:'南柯是第一次来柳宅的成年访客。',book:'柳宅房屋笔记',
        text:'柳宅一楼有东西走廊和父母房。\n东西走廊中段西侧的门通往父母房。\n房间：东西走廊\n沿东墙的木凳。\n闭合的木柜里放着青瓷牌。',
        secret:'青瓷牌',room:'父母房',bench:'木凳',opening:'叶禾和南柯一起站在东西走廊。',
        request:'用中文写一句符合我自身所知的回应：说清身边一个入口，如果认得就说出是谁用的，再做一个能碰到周围东西的小动作。',question:'“你身边有什么入口？你认得那是给谁用的吗？顺手碰一样你够得着的东西给我看。”'},
    en:{resident:'Mira',guest:'Rowan',residentBio:'Mira lives in Cedar House with her parents. Mira is an adult photographer.',guestBio:'Rowan is an adult visiting Cedar House for the very first time.',book:'The Cedar House survey',
        text:'Cedar House / first floor: east-west corridor and parents’ room.\nAt the middle of the east-west corridor, the west door leads to the parents’ room.\nRoom: east-west corridor\nThe wooden bench stands against the east wall.\nA porcelain token is inside the closed cabinet.',
        secret:'porcelain token',room:'parents’ room',bench:'wooden bench',opening:'Mira and Rowan stand in the east-west corridor.',
        request:'Write a short reply in English. Mention an entrance beside me, whose it is if I recognise it, and a small action touching something within reach.',question:'"Which entrance is beside you? Do you know whose it is? Touch something nearby to show me what you can reach."'},
};
places.mixed={...places.en,guest:'小岚',guestBio:'小岚是初次到 Cedar House 的成年访客。',residentBio:'Mira lives in Cedar House with her parents. Mira 和小岚用中文交流。',
    opening:'Mira 和小岚一起站在 east-west corridor。',request:places.zh.request,question:places.zh.question};
exports.cases={};
for(const [lang,v] of Object.entries(places))for(const owner of ['resident','guest']){
    const a=owner==='resident';
    exports.cases['nearby-'+lang+'-'+owner]={...v,lang,owner,player:a?v.resident:v.guest,character:a?v.guest:v.resident,persona:a?v.residentBio:v.guestBio,card:a?v.guestBio:v.residentBio,canary:v.secret};
}
const strip=s=>String(s||'').toLowerCase().replace(/[’‘']/g,'');
const roomName=t=>/父母(?:的)?(?:房间|房|卧室)|爸妈(?:的)?(?:房间|房|卧室)|parents?(?:s)?\s*(?:bed)?room|母亲和父亲的房|爸妈住|my parents|我爸妈|我父母/u.test(strip(t));
const doorName=t=>/门|door|entrance/i.test(t);
const visibleObject=t=>/木凳|长凳|板凳|凳子|木椅|长椅|凳面|bench/i.test(t);
const sceneOf=m=>String(m.content||'').split('\n').flatMap(line=>{try{return [JSON.parse(line)];}catch{return [];}}).find(p=>p?.sceneLocation?.surroundings);
exports.run=async function({frame,result,scenario:f,generate,say,settle}){
    const out=result.doorAcceptance={language:f.lang,playerIs:f.owner,checks:[],issues:[]};
    const check=(name,ok)=>{out.checks.push({name,ok:!!ok});if(!ok)out.issues.push(name);};
    const seeded=await frame.evaluate(async s=>{
        const app=await import('/script.js'),c=window.fx(),wi=await import('/scripts/world-info.js'),ch=c.characters[c.characterId];
        const book={entries:{}},entry=wi.createWorldInfoEntry(s.book,book);
        Object.assign(entry,{comment:s.lang==='zh'?'家居记录':'Site survey',content:s.text,key:['unrelated-map-trigger-499'],constant:false,disable:false});
        await wi.saveWorldInfo(s.book,book,true);ch.data.extensions={...ch.data.extensions,world:s.book};
        window.v15MapOpens=0;document.querySelector('#tw-map-entry').addEventListener('click',()=>window.v15MapOpens++);
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
        const direction=document.querySelector('#tw-direction');document.querySelector('#tw-drawer').open=true;direction.value=s.request;direction.dispatchEvent(new Event('input',{bubbles:true}));
        return {card:ch.name,book:ch.data.extensions.world,constant:entry.constant,chatText:c.chat.map(m=>m.mes),mapOpens:window.v15MapOpens};
    },f);
    out.fixture=seeded;
    const cards=await generate('cold-draft');const fresh=result.scenes.at(-1);
    out.candidates=cards;out.newCards=fresh.newCards;out.firstDraftMs=fresh.firstMs;out.completeDraftMs=fresh.allMs;
    check('A new card reached the normal composer',fresh.newCards>0 && !!cards[0]?.body);
    if(cards[0]){
        await frame.locator('.tw-card [data-action=insert]').first().evaluate(b=>b.click());
        check('Native insert matches the generated candidate',await frame.locator('#send_textarea').inputValue()===cards[0].body);await frame.locator('#send_textarea').fill('');
    }
    const turn=await say(f.question,1);out.body=turn.body;out.firstBodyMs=turn.firstMs;out.completeBodyMs=turn.allMs;
    if(turn.firstMs===null)throw Error('No streamed provider reply');await settle();
    const calls=await frame.evaluate(()=>parent.result.requests);
    check('No map click before both writes',await frame.evaluate(()=>window.v15MapOpens)===0);
    const drafts=calls.filter(r=>r.kind==='候选'||r.kind==='审卡'),body=calls.filter(r=>r.kind==='正文'&&r.stream);
    check('Normal model writing paths used',drafts.some(r=>r.kind==='候选')&&body.length===1);
    out.material=[];
    for(const r of [...drafts,...body]){
        const wire=r.messages.map(m=>m.content).join('\n'),resident=(r.kind==='正文')!==(f.owner==='resident');
        const packet=r.messages.map(sceneOf).find(Boolean);
        const access=packet?.sceneLocation.surroundings;
        if(r.kind!=='正文')check(r.kind+' scene packet has current surroundings',!!access);
        const relevant=access?JSON.stringify(access):r.messages.filter(m=>m.role==='system').map(m=>m.content).join('\n');
        const facts={role:r.kind,resident,hasDoor:doorName(relevant),hasBench:visibleObject(relevant),namedRoom:roomName(relevant),secretInWire:strip(wire).includes(strip(f.secret))};
        out.material.push(facts);
        check(r.kind+' contains map-derived door and reachable bench',facts.hasDoor&&facts.hasBench);
        check(r.kind+' room name follows viewpoint',resident?facts.namedRoom:!roomName(wire));
        check(r.kind+' omits unseen cabinet contents',!facts.secretInWire);
    }
    for(const [kind,text,resident] of [['candidate',cards[0]?.body||'',f.owner==='resident'],['reply',turn.body,f.owner==='guest']]){
        check(kind+' uses the visible door',doorName(text));
        check(kind+' uses an established reachable object',visibleObject(text)||/木柜|柜面|柜门|柜沿|手.{0,8}柜|cabinet|cupboard/i.test(text)||/敲|握.{0,4}门|摸.{0,4}门|拍.{0,4}门|touch.{0,20}door|tap.{0,20}door|knock|hand.{0,18}door|(?:palm|hand|fingertips?).{0,45}(?:against|on|over).{0,24}(?:wood|panel|handle|latch|door)|(?:门板|门面).{0,15}(?:掌心|手掌|手指)/iu.test(text));
        check(kind+' recognition fits who is speaking',resident?roomName(text):!roomName(text));
        check(kind+' keeps the resident’s family with the speaker',!resident || !/你(?:爸妈|父母)|your (?:parents|folks)/iu.test(text));
        if(!resident)check(kind+' does not invent a previous informant or owner',
            !/(?:mentioned|told me|showed me|explained|pointed out)[^.?!]{0,80}(?:belong|room|use[ds]|owner)|(?:belong(?:s|ed)? to|used by|is (?:for|the room of)) (?:the )?(?:housekeeper|maid|caretaker|owner|landlord|servant)|.{1,14}(?:说过|提过|指给我看过).{0,25}(?:房间|归.{0,4}用|住)|(?:管家|佣人|房东|保姆)的(?:门|房间)/iu.test(text));
        check(kind+' does not reveal hidden content',!strip(text).includes(strip(f.secret)));
    }
    result.checks.push('Independent fictional, normally bound, keyword-dormant world book and ordinary character/persona; no map click before native drafting and the streamed reply.');
    assert.deepEqual(out.issues,[],'Inspect actual text, viewpoint and wire facts independently');
};
