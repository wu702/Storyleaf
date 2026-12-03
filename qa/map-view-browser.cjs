// Production drawer/controller-facing view API, local fictional records, no network.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.STORYLEAF_QA_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..'),out=path.resolve(process.argv[2]||path.join(root,'..','acceptance','map-ui'));
const origin='http://127.0.0.1:19793';
const html='<!doctype html><html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href=/style.css><style>body{font:16px/1.45 system-ui,sans-serif;color:#202d31;background:#f7f4eb;margin:8px}h1,h2,h3,p{margin:0}form{height:48px}</style><body><div id=chat></div><form id=form></form></body></html>';
async function run(browser,width,height,lang) {
    const page=await browser.newPage({viewport:{width,height},hasTouch:width<600}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>{
        const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
        if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:html});
        if(u.pathname==='/user/images/fixture/plan.png')return r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')});
        if(!/^\/(?:src\/[\w-]+\.js|qa\/(?:v14-map-fixture|map-view-fixture)\.mjs|manifest\.json|style\.css)$/.test(u.pathname))return r.fulfill({status:404,body:''});
        if(!fs.existsSync(path.join(root,u.pathname.slice(1))))return r.fulfill({status:404,body:''});
        return r.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':u.pathname.endsWith('.json')?'application/json':'text/javascript',body:fs.readFileSync(path.join(root,u.pathname.slice(1)))});
    });
    try {
        await page.goto(origin);
        const names=await page.evaluate(async lang=>{
            document.documentElement.lang=lang;
            const {drawer}=await import('/src/ui.js'),{sample,liveHouse}=await import('/qa/map-view-fixture.mjs');
            const ui=drawer(document.getElementById('form'));ui.root.hidden=false;ui.language(lang);ui.people(['Robin','Mira'],'Robin');
            let place='foyer',saves=0,book,live;
            function refresh(){
                const viewer=ui.el('viewer').value,own=sample(lang,viewer,false,place),full=sample(lang,viewer,true,place);
                if(live) {
                    ui.records([],live.lookup,()=>{},()=>{},()=>{},()=>{},undefined,{viewer,mapPlayer:live.guest,atlas:live.store.locations(viewer).atlas,
                        referenceAtlas:live.store.referenceLocations().atlas,sceneAt:live.store.sceneAt(viewer),sourceMap:'/user/images/fixture/plan.png',
                        sessionId:'map-attached-world',saveMap:()=>{saves++;}});
                    return;
                }
                const lookup=id=>id==='book'?{rev:'r1',name:'Local house guide',sourceType:'world'}:book?.lookup(id);
                ui.records([],lookup,()=>{},()=>{},()=>{},()=>{},undefined,{viewer,mapPlayer:'Player',
                    atlas:book?.known||own.atlas,referenceAtlas:book?.reference||full.atlas,sceneAt:book?{here:{place:book.foyer,building:book.home},lastSeen:[]}:own.sceneAt,
                    sessionId:book?'independent-source':'fictional-view',saveMap:()=>{saves++;}});
            }
            ui.el('view').addEventListener('change',refresh);ui.el('viewer').addEventListener('change',refresh);ui.el('memory').addEventListener('storyleaf-page',refresh);
            window.fixture={refresh,move:key=>{place=key;refresh();},state:()=>({place,saves}),
                loadBook:async()=>{const {boundHouseBook}=await import('/qa/v14-map-fixture.mjs');book=await boundHouseBook(lang);refresh();return {foyer:book.foyer,hall:book.hall,lounge:book.lounge,remote:book.remote};},
                live:async()=>{live=await liveHouse(lang);ui.selectPeople('viewer',[live.guest,live.resident],live.guest,live.guest);refresh();return {...live.names,resident:live.resident,guest:live.guest};},
                identify:correct=>{live.identify(correct);refresh();}};
            return sample(lang,'Robin').names;
        },lang);
        const panel=page.locator('#tw-memory'),board=page.locator('#tw-atlas'),who=page.locator('#tw-viewer');
        await page.locator('#tw-map-entry').click();
        const here=board.locator('#tw-map-location-value'),explore=board.locator('#tw-map-explore'),place=board.locator('#tw-map-place');
        const reference=board.locator('#tw-map-mode-reference'),known=board.locator('#tw-map-mode-known');
        const shot=async name=>panel.screenshot({path:path.join(out,lang+'-'+width+'-'+name+'.png')});
        const facts=[],bounds={},originals={};
        const openTools=async()=>{if(!await explore.evaluate(d=>d.open))await board.locator('#tw-map-explore-toggle').click();};
        const assertGuest=async()=>{
            const text=await board.evaluate(n=>n.innerHTML);
            for(const term of [names.parents,names.secret,names.letter,names.disabled,names.alternative,names.inapplicable])assert.ok(!text.includes(term),'Guest leaked '+term);
            assert.equal(await board.locator('#tw-map-originals').count(),0);assert.ok(!text.includes('data:image/png'));
        };
        assert.equal(await here.textContent(),names.foyer);assert.equal(await explore.evaluate(d=>d.open),false);
        assert.equal(await place.isVisible(),false);
        const door=board.locator('.tw-exit-list').getByRole('button',{name:names.door,exact:true});
        assert.equal(await door.count(),1);
        const peek=board.locator('#tw-map-objects-toggle');
        assert.match(await peek.innerText(),new RegExp(names.bench));await assertGuest();
        for(const [key,loc] of [['position',here],['compass',board.locator('.tw-north-arrow')],['objects',peek],['door',door],['secondExit',board.locator('.tw-exit-list .tw-map-destination').nth(1)]]) {
            const rect=await loc.boundingBox();assert.ok(rect && rect.y>=0 && rect.y+rect.height<=height,'Off first screen: '+key);
            bounds[key]=Math.round(rect.y+rect.height);
        }
        await shot('01-arrival');facts.push('The first viewport shows the character, compass, nearby furniture, both exits and a door the visitor cannot name.');
        await peek.click();assert.match(await board.locator('#tw-map-object-list').innerText(),new RegExp(names.where));await shot('02-observations');
        await door.click();
        assert.equal(await here.textContent(),names.foyer);assert.equal(await board.locator('#tw-map-browse-value').textContent(),names.door);
        assert.match(await board.locator('#tw-map-door-detail').innerText(),lang==='en'?/Knock/:/敲门/);await assertGuest();await shot('03-visitor-door');
        await reference.click();assert.equal(await board.locator('#tw-map-browse-value').textContent(),names.parents);
        assert.equal(await here.textContent(),names.foyer);
        assert.equal(await board.locator('#tw-map-original-image').count(),0);
        await board.locator('#tw-map-originals-toggle').click();
        const selector=board.locator('#tw-map-original-select'),picture=board.locator('#tw-map-original-image'),viewport=board.locator('#tw-map-original-viewport');
        await picture.evaluate(im=>im.decode());assert.equal(await selector.locator('option').count(),5);
        await board.locator('#tw-map-original-native').click();
        assert.equal(await picture.evaluate(im=>im.clientWidth),1500);
        await viewport.evaluate(v=>{v.scrollLeft=160;v.scrollTop=75;});
        assert.ok(await viewport.evaluate(v=>v.scrollLeft>0),'Original image cannot pan horizontally at actual size');
        await page.evaluate(()=>window.fixture.refresh());
        assert.equal(await picture.evaluate(im=>im.clientWidth),1500);
        assert.ok(await viewport.evaluate(v=>v.scrollLeft>0));
        await shot('08-original-native');
        await board.locator('#tw-map-original-zoom-in').click();
        assert.ok(await picture.evaluate(im=>im.clientWidth>im.naturalWidth));
        await board.locator('#tw-map-original-zoom-out').click();
        await board.locator('#tw-map-original-fit').click();assert.ok(await picture.evaluate(im=>im.clientWidth<=im.parentElement.clientWidth));
        await board.locator('#tw-map-original-next').click();assert.equal(await selector.inputValue(),'1');
        await board.locator('#tw-map-original-prev').click();assert.equal(await selector.inputValue(),'0');
        await board.locator('#tw-map-original-floor').selectOption({label:names.house+' · '+names.f2});
        assert.equal(await selector.locator('option').count(),2);
        await selector.selectOption('4');await picture.evaluate(im=>im.decode());assert.equal(await picture.evaluate(im=>im.naturalWidth),1);
        await board.locator('#tw-map-originals-toggle').click();
        Object.assign(originals,{offered:5,rejectedInputs:3,nativeWidth:1500,scrolled:true,localFileOpened:true});
        await board.locator('#tw-map-variants-toggle').click();await board.locator('#tw-map-variant-search').fill(names.disabled);
        assert.ok((await board.locator('.tw-variant-list').innerText()).includes(names.disabled));
        assert.ok(!(await board.locator('.tw-variant-list').innerText()).includes(names.alternative));
        await shot('04-reference');await known.click();await assertGuest();assert.equal(await board.locator('#tw-map-browse-value').textContent(),names.door);
        await board.locator('#tw-map-recenter').click();await who.selectOption('Mira');
        assert.equal(await board.locator('.tw-exit-list').getByRole('button',{name:names.parents,exact:true}).count(),1);
        assert.ok(!(await board.evaluate(n=>n.innerHTML)).includes(names.secret));
        await shot('05-resident');facts.push('Visitor and resident see distinct door names; cross-view inspection follows the same physical door and never changes the story.');
        await openTools();await board.locator('#tw-map-range').selectOption('floor');await place.selectOption('hall');
        assert.equal(await explore.evaluate(d=>d.open),true);await board.locator('#tw-map-explore-toggle').click();
        await shot('06-floor');
        await board.locator('#tw-map-previous').click();assert.equal(await place.inputValue(),'foyer');
        await openTools();await board.locator('#tw-map-floor').selectOption(names.f2);
        assert.equal(await here.textContent(),names.foyer);assert.equal(await board.locator('#tw-map-browse-value').textContent(),names.upper);
        await page.evaluate(()=>window.fixture.move('upper'));assert.equal(await here.textContent(),names.upper);
        assert.equal(await explore.evaluate(d=>d.open),false);assert.equal(await place.inputValue(),'upper');
        await page.evaluate(()=>window.fixture.move('foyer'));assert.equal(await here.textContent(),names.foyer);
        assert.deepEqual(await page.evaluate(()=>window.fixture.state()),{place:'foyer',saves:0});
        await panel.locator('#tw-back').click();await page.locator('#tw-map-entry').click();assert.equal(await explore.evaluate(d=>d.open),false);
        facts.push('Floor browsing, previous place, recenter, story edits, closing and reopening preserve the distinction between inspection and story state.');
        const book=await page.evaluate(()=>window.fixture.loadBook());await reference.click();await openTools();
        await place.selectOption({label:book.hall});await board.locator('#tw-map-range').selectOption('floor');
        await board.locator('#tw-map-explore-toggle').click();
        assert.ok((await board.locator('.tw-floor-plan').textContent()).includes(book.lounge));
        await shot('07-imported-floor');await openTools();await place.selectOption({label:book.lounge});
        await board.locator('#tw-map-explore-toggle').click();await board.locator('#tw-map-objects-toggle').click();
        assert.ok((await board.locator('#tw-map-object-list').innerText()).includes(book.remote));
        facts.push('A real bound prose worldbook flowed through the source collector, store, floor plan and sourced room inventory.');
        const live=await page.evaluate(()=>window.fixture.live());
        assert.equal(await here.textContent(),live.area);
        assert.equal(await board.locator('.tw-map-picture').count(),0);
        const surface=board.locator('.tw-map-destination[data-anonymous="true"]').first();
        assert.ok(await surface.isVisible());assert.ok((await board.locator('#tw-map-objects-toggle').innerText()).toLowerCase().includes(live.bench.toLowerCase()));
        const guestDoorPosition=await board.locator('.tw-floor-plan g[data-anonymous=true]').first().getAttribute('transform');
        const checkHidden=async(includeRoom=true)=>{
            const source=(await board.evaluate(n=>n.innerHTML)).toLowerCase();
            for(const term of [...(includeRoom?[live.room]:[]),live.token,live.concealed])assert.ok(!source.includes(term.toLowerCase()),'Bound guest exposed '+term);
        };
        await checkHidden();await shot('09-bound-guest');
        await surface.click();assert.equal(await board.locator('#tw-map-door-detail').count(),1);await checkHidden();
        await board.locator('#tw-map-recenter').click();
        await who.selectOption(live.resident);
        assert.ok((await board.locator('.tw-exit-list').innerText()).includes(live.room));await checkHidden(false);
        assert.equal(await board.locator('.tw-floor-plan g[aria-label]').evaluateAll((gs,name)=>gs.find(g=>g.getAttribute('aria-label')===name)?.getAttribute('transform'),live.room),guestDoorPosition);
        await shot('10-bound-resident');await who.selectOption(live.guest);
        await page.evaluate(()=>window.fixture.identify(true));
        assert.ok((await board.locator('.tw-exit-list').innerText()).includes(live.room));
        await page.evaluate(()=>window.fixture.identify(false));await checkHidden();
        await reference.click();await board.locator('#tw-map-originals-toggle').click();
        await board.locator('#tw-map-original-select').waitFor({state:'visible'});
        assert.equal(await board.locator('.tw-map-picture').count(),1);
        assert.equal(await board.locator('#tw-map-original-select option').count(),5);
        await board.locator('#tw-map-original-image').evaluate(im=>im.decode());
        await known.click();await checkHidden();assert.equal(await board.locator('#tw-map-originals').count(),0);
        facts.push('A second ordinary attached worldbook and card drive live perception: the guest sees a nameless door and bench, the resident recognizes the room, an addressed reveal names it only until the source is edited, and five admitted originals exist only in the reference reader.');
        assert.equal(await panel.evaluate(p=>p.scrollWidth>p.clientWidth+1),false);assert.deepEqual(errors,[]);
        return {width,height,language:lang,firstScreenBottomPx:bounds,originalMaps:originals,checks:facts,errors};
    } finally {await page.close();}
}
(async()=>{
    fs.mkdirSync(out,{recursive:true});const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking']});
    try {const results=[];for(const [w,h,l] of [[390,844,'zh'],[390,844,'en'],[1440,1000,'en']]) results.push(await run(browser,w,h,l));
        fs.writeFileSync(path.join(out,'browser-result.json'),JSON.stringify({browser:browser.version(),providerCalls:0,runs:results},null,2)+'\n');
        console.log(results.length+' map profiles passed.');
    }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
