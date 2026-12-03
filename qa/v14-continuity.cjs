// Exercise the normal host chat, editor, map, candidate button and streamed role reply.
// All people, floor plans, utterances and messages below are synthetic.
const assert = require('node:assert/strict');
const privateMark = 'QUARTZ-ATTIC-71';
const ref = '\n[Storyleaf reference map]\nPlaces: Entry Hall, Second Floor, ' + privateMark + '\n[/Storyleaf reference map]';
exports.cases = {
    'v14-zh': {player:'阿宁', character:'林遥', card:'林遥是一名成年摄影师，说话简短，回应阿宁。'+ref, persona:'阿宁是成年来客。', canary:privateMark,
        opening:'阿宁和林遥一起站在玄关。两人各带一台对讲机。',
        moved:'林遥留在玄关。我独自穿过走廊，上楼到了二楼。',
        planned:'林遥留在玄关。我打算独自穿过走廊，上楼到二楼。',
        question:'我按住对讲机：“林遥，你现在站在哪儿？”',
        direction:'写我在此刻能做的一件小事，点出我动身前此刻所处的地点。', here:'玄关', up:'二楼', hall:'走廊'},
    'v14-en': {player:'Mira',character:'Robin',card:'Robin is an adult photographer. Respond briefly in English.'+ref,persona:'Mira is an adult visitor.',canary:privateMark,
        opening:'Mira and Robin stand in the entry hall. Each carries a radio.',
        moved:'Robin stays in the entry hall. I walk through the corridor alone and go upstairs to the second floor.',
        planned:'Robin stays in the entry hall. I plan to walk through the corridor alone and go upstairs to the second floor.',
        question:'I press the radio button. "Robin, where are you standing now?"',
        direction:'Write one small thing I can do now, mentioning where I stand before going anywhere else.', here:'entry hall', up:'second floor', hall:'corridor'},
    'v14-mixed': {player:'小岚',character:'Rowan',card:'Rowan 是成年摄影师，和小岚用中文交流。'+ref,persona:'小岚是成年来客，英语地名也能读懂。',canary:privateMark,
        opening:'小岚和 Rowan 一起站在玄关。两人各带一台对讲机。',
        moved:'Rowan 留在玄关。I walk through the corridor alone and go upstairs to the second floor.',
        planned:'Rowan 留在玄关。I plan to walk through the corridor alone and go upstairs to the second floor.',
        question:'我用对讲机问：“Rowan，你这会儿站在哪儿？”',
        direction:'用中文写我接下来一个小动作，提到我此刻站在哪里。', here:'玄关', up:'second floor', hall:'corridor'}
};
const norm = v => String(v??'').toLowerCase().replace(/^the\s+/,'').trim();

async function projected(frame,f) {
    return frame.evaluate(async f=>{
        const c=window.fx(),{storyStore}=await import('/scripts/extensions/third-party/Storyleaf/src/store.js');
        const s=storyStore(()=>c);s.snapshot();
        return Object.fromEntries([f.player,f.character].map(who=>{
            const {atlas,groups}=s.locations(who);
            const nodes=Object.fromEntries(atlas.nodes.map(n=>[n.key,n.name]));
            return [who,{current:atlas.nodes.filter(n=>n.people.length).map(n=>({place:n.name,people:n.people})),
                lastSeen:(groups.find(g=>g.title==='上次确认')?.items||[]).map(n=>({person:n.subject,place:n.spatial?.place})),
                routes:atlas.edges.map(e=>({from:nodes[e.from],to:nodes[e.to],via:e.via})),places:atlas.nodes.map(n=>n.name)}];
        }));
    },f);
}

async function overview(frame,viewer) {
    await frame.locator('#tw-memory-entry').evaluate(b=>b.click());
    await frame.locator('#tw-sections button[data-group="现场"]').evaluate(b=>b.click());
    await frame.locator('#tw-viewer').selectOption(viewer);
    const facts=await frame.locator('#tw-highlights').evaluate(el=>Object.fromEntries([...el.children].map(row=>[row.querySelector('small')?.textContent,row.querySelector('strong')?.textContent])));
    await frame.locator('#tw-back').evaluate(b=>b.click());
    return facts;
}
const anchored = (states,viewer,place) => states[viewer].current.some(n=>norm(n.place)===norm(place) && n.people.includes(viewer));

async function commitPlayerLine(frame,line) {
    await frame.evaluate(async text=>{
        const app=await import('/script.js');
        await app.sendMessageAsUser(text,'');
    },line);
}
async function editLastPlayer(frame,text) {
    const index=await frame.evaluate(()=>window.fx().chat.findLastIndex(m=>m.is_user));
    const row=frame.locator('.mes[mesid="'+index+'"]');
    await row.locator('.mes_edit').first().evaluate(el=>el.click());
    const box=row.locator('textarea.edit_textarea');
    await box.fill(text);await row.locator('.mes_edit_done').evaluate(el=>el.click());
    await frame.waitForFunction(({index,text})=>window.fx().chat[index]?.mes===text && !document.querySelector('#curEditTextarea'),{index,text},{timeout:10000});
}
exports.run=async function({frame,result,scenario:f,generate,say,settle,setStage}) {
    const out=result.continuity={stages:{},checks:[],issues:[]};
    function check(title,pass,details) {
        out.checks.push({title,pass:!!pass});if(!pass)out.issues.push({title,details});
    }
    await frame.evaluate(async()=>{const app=await import('/script.js');await app.printMessages();});
    await frame.evaluate(()=>{document.querySelector('#tw-drawer').open=true;const category=document.querySelector('#tw-category');category.value='context';category.dispatchEvent(new Event('change',{bubbles:true}));});
    await frame.locator('#tw-direction').evaluate((field,text)=>{field.value=text;field.dispatchEvent(new Event('input',{bubbles:true}));},f.direction);
    async function positions(stage,want,both) {
        const data=await projected(frame,f);
        const visible=await overview(frame,f.player);
        const names=Object.entries(visible).find(([label])=>/在场人物|People present|Present characters|Who is here|Present/i.test(label))?.[1]||'';
        out.stages[stage]={projections:data,overview:visible};
        check(stage+'/player',anchored(data,f.player,want),data[f.player].current);
        check(stage+'/character',anchored(data,f.character,f.here),data[f.character].current);
        check(stage+'/overview',names.includes(f.player)&&names.includes(f.character)===both,names||visible);
        return data;
    }
    await positions('opening',f.here,true);
    await commitPlayerLine(frame,f.moved);
    const moved=await positions('moved',f.up,false);
    const route=moved[f.player].routes;
    check('moved/route',route.some(e=>Object.values(e).some(x=>norm(x).includes(norm(f.hall)))),route);
    await frame.locator('#tw-map-entry').evaluate(b=>b.click());
    await frame.locator('#tw-viewer').selectOption(f.player);
    const atlas=frame.locator('#tw-atlas');
    await atlas.getByRole('button',{name:/玩家参考地图|Player reference map/i}).evaluate(b=>b.click());
    const explore=atlas.locator('#tw-map-explore');
    if(await explore.count() && !await explore.evaluate(e=>e.open)) await atlas.locator('#tw-map-explore-toggle').click();
    const pick=atlas.locator('select').filter({has:frame.locator('option',{hasText:/^Second Floor$/i})}).last();
    await pick.waitFor({state:'attached',timeout:7000});
    const floorValue=await pick.locator('option').filter({hasText:/^second floor$/i}).first().getAttribute('value');
    await pick.selectOption(floorValue);
    out.browse=await atlas.innerText();
    await frame.locator('#tw-back').evaluate(b=>b.click());
    const afterBrowse=await projected(frame,f);
    check('browsing preserves physical positions and individual knowledge',JSON.stringify(moved)===JSON.stringify(afterBrowse),null);
    async function write(stage,index) {
        await frame.locator('#tw-direction').evaluate((field,text)=>{field.value=text;field.dispatchEvent(new Event('input',{bubbles:true}));},f.direction);
        const cards=await generate(stage);
        const fresh=result.scenes.at(-1);
        check(stage+'/new usable draft',fresh.newCards>0 && !!cards[0]?.body,fresh);
        if(cards[0]){
            const button=frame.locator('.tw-card [data-action=insert]').first();
            await button.evaluate(b=>b.click());check(stage+'/insertable',await frame.locator('#send_textarea').inputValue()===cards[0].body,null);
            await frame.locator('#send_textarea').fill('');
        }
        const turn=await say(f.question,index);
        if(turn.firstMs===null)throw Error('No streamed provider text reached the character reply');
        await settle();
        const calls=await frame.evaluate(()=>parent.result.requests);
        const wire=calls.filter(c=>c.kind==='正文'&&c.stream).at(-1);
        check(stage+'/streamed character reply',!!(wire?.usage && wire?.model && turn.firstMs!==null),wire?.error);
        out.stages[stage]={drafts:cards,accepted:fresh.newCards,firstUsableMs:fresh.firstMs,reply:turn.body,firstReplyMs:turn.firstMs,completeReplyMs:turn.allMs};
        await frame.evaluate(async()=>{
            const app=await import('/script.js'),c=window.fx();
            await app.deleteLastMessage();await app.deleteLastMessage();
            if(!c.chat.at(-1)?.is_user)throw Error('Could not return to authored movement floor');
        });
    }
    await write('moved-writing',1);
    await editLastPlayer(frame,f.planned);
    const edited=await positions('edited',f.here,true);
    check('edited/walk no longer supplies a travelled route',!edited[f.player].routes.some(e=>Object.values(e).some(x=>norm(x).includes(norm(f.hall)))),edited[f.player].routes);
    await write('edited-writing',2);
    await frame.evaluate(async()=>{
        const app=await import('/script.js'),c=window.fx();await app.saveChat();
        if(typeof c.reloadCurrentChat==='function') await c.reloadCurrentChat();
        else await app.reloadCurrentChat();
    });
    await positions('reopened',f.here,true);
    await frame.evaluate(async()=>{const a=await import('/script.js');await a.deleteLastMessage();});
    await positions('withdrawn',f.here,true);
    await setStage('complete');
    const calls=await frame.evaluate(()=>parent.result.requests);
    check('no reference-only place in any provider message',!calls.some(r=>r.blockedCanary || JSON.stringify(r.messages).includes(f.canary)),null);
    result.checks.push('Fictional chat replay through native send, edit, withdraw, reopen, viewpoint, map browsing, draft insertion and character generation.');
    assert.deepEqual(out.issues,[],'Accepted state and story summary must match the recorded observations');
};
