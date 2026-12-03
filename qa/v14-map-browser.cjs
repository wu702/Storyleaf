// Run against the shipped drawer and map controls with a bounded fictional
// projection. Browser traffic is fulfilled locally. Host/parser tests are separate.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require(process.env.STORYLEAF_QA_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'..','acceptance','map-ui'));
const origin='http://127.0.0.1:19791';
const html='<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><style>body{font:16px/1.45 system-ui,sans-serif;background:#f7f4eb;color:#202d31;margin:8px}h1,h2,h3,p{margin:0}#form{height:48px}</style><body><div id="chat"></div><form id="form"></form></body></html>';
async function run(browser,size,locale) {
    const page=await browser.newPage({viewport:size,hasTouch:size.width<600});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',async r=>{
        const url=new URL(r.request().url());
        if(url.origin!==origin) return r.abort();
        if(url.pathname==='/') return r.fulfill({contentType:'text/html',body:html});
        if(!/^\/(?:src\/[\w-]+\.js|qa\/v14-map-fixture\.mjs|manifest\.json|style\.css)$/.test(url.pathname)) return r.fulfill({status:404,body:''});
        await r.fulfill({contentType:url.pathname.endsWith('.css')?'text/css':url.pathname.endsWith('.json')?'application/json':'text/javascript',
            body:fs.readFileSync(path.join(root,url.pathname.slice(1)))});
    });
    try {
        await page.goto(origin);
        await page.evaluate(async locale=>{
            const {drawer}=await import('/src/ui.js'),{housePlan,boundHouseBook}=await import('/qa/v14-map-fixture.mjs');
            const ui=drawer(document.getElementById('form'));ui.root.hidden=false;ui.language(locale);ui.people(['Lin','Guest'],'Lin');
            let location='foyer',moved=false,saves=0,book;
            function refresh(){
                const viewer=ui.el('viewer').value,own=book?.known || housePlan(viewer,location,moved),reference=book?.reference || housePlan('Lin',location,moved);
                const here=book?{place:book.foyer,building:book.home,status:'current'}:own.nodes.find(n=>n.key===location);
                const sceneAt={here:book?here:here?{place:here.name,nodeKey:here.key,status:'current'}:null,
                    lastSeen:[{subject:'Iris',place:'茶亭',source:'s4',sourceRevision:'r4'}],objects:[],present:[viewer]};
                ui.records([],id=>id==='s4'?{index:4,rev:'r4'}:book?.lookup(id),()=>{},()=>{},()=>{},()=>{},undefined,
                    {atlas:own,referenceAtlas:reference,sceneAt,mapPlayer:'Player',viewer,sessionId:book?'bound-book':'fixture',saveMap:()=>{saves++;}});
            }
            ui.el('memory').addEventListener('storyleaf-page',refresh);
            ui.el('view').addEventListener('change',refresh);
            ui.el('viewer').addEventListener('change',refresh);
            window.fixture={setLocation:key=>{location=key;refresh();},returnObject:()=>{moved=true;refresh();},
                useBook:async()=>{book=await boundHouseBook(locale);refresh();return {hall:book.hall,remote:book.remote,turn:book.turn,lounge:book.lounge,foyer:book.foyer};},
                refresh,get state(){return {location,moved,saves};}};
        },locale);
        const en=locale==='en',label=(zh,english)=>en?english:zh;
        const panel=page.locator('#tw-memory'),board=page.locator('#tw-atlas'),readout=board.locator('.tw-map-location strong');
        await page.locator('#tw-map-entry').click();
        await board.locator('.tw-floor-plan').waitFor();
        await page.evaluate(async()=>{
            document.querySelector('#tw-back').click();
            document.querySelector('#tw-map-entry').click();
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        });
        assert.ok(await board.isVisible(),'A delayed close event hid the reopened map');
        const place=board.getByRole('combobox',{name:label('查看地点','Explore a place')});
        const scope=board.getByRole('combobox',{name:label('浏览范围','Explore'),exact:true});
        const floors=board.getByRole('combobox',{name:label('查看楼层','Browse floor'),exact:true});
        const allChecks=[];
        assert.equal(await readout.textContent(),'玄关');assert.equal(await place.inputValue(),'foyer');
        assert.equal(await board.locator('.tw-map-exit').count(),2);
        assert.match(await board.locator('.tw-exit-list').innerText(),/进门左手/);
        assert.equal(await board.locator('.tw-floor-plan .tw-diagram-edge').count(),1);
        const position=async key=>board.locator('.tw-floor-plan g.tw-diagram-place').evaluateAll((gs,name)=>{
            const g=gs.find(g=>g.getAttribute('aria-label').startsWith(name));
            if(!g) throw Error('Unplotted '+name);
            const m=g.transform.baseVal.consolidate().matrix;return {x:m.e,y:m.f};
        },key);
        assert.deepEqual(await position('玄关'),{x:0,y:0});
        assert.ok((await position('东西走廊')).y<0);
        const bounds=await board.locator('.tw-floor-plan').evaluate(s=>{
            const p=s.querySelector('g.tw-diagram-place[aria-pressed=true]');
            const origin=new DOMPoint(0,0).matrixTransform(p.getScreenCTM()),r=s.getBoundingClientRect();
            return {x:origin.x-r.left-r.width/2,y:origin.y-r.top-r.height/2};
        });
        assert.ok(Math.abs(bounds.x)<1 && Math.abs(bounds.y)<1);
        await panel.screenshot({path:path.join(output,locale+'-'+size.width+'-arrival.png')});
        allChecks.push('Confirmed location centered, north-facing door and horizontal corridor; relative-only door outside compass.');
        await scope.selectOption('floor');
        const north=await position('南北走廊'),lounge=await position('客厅'),hall=await position('东西走廊');
        assert.ok(lounge.y<north.y && north.y<hall.y);
        await place.selectOption('eastHall');
        assert.equal(await board.locator('.tw-map-exit').count(),5);
        assert.match(await board.locator('.tw-exit-list').innerText(),new RegExp(label('已封闭','Blocked|Closed'),'i'));
        assert.match(await board.locator('.tw-exit-list').innerText(),new RegExp(label('中段','middle'),'i'));
        assert.match(await board.locator('.tw-exit-list').innerText(),new RegExp(label('西端','west end'),'i'));
        await panel.screenshot({path:path.join(output,locale+'-'+size.width+'-corridors.png')});
        await board.locator('.tw-north-map').screenshot({path:path.join(output,locale+'-'+size.width+'-floor-plan.png')});
        allChecks.push('Each of five corridor exits remains distinct; west-end and middle doors use distinct contacts; blocked door marked.');
        await floors.selectOption({label:'二层'});assert.equal(await readout.textContent(),'玄关');
        assert.equal(await scope.inputValue(),'floor');
        await place.selectOption('studio');
        assert.deepEqual(await position('画室'),{x:0,y:0});assert.equal(await readout.textContent(),'玄关');
        assert.deepEqual(await page.evaluate(()=>window.fixture.state),{location:'foyer',moved:false,saves:0});
        await board.getByRole('button',{name:label('回到剧情位置','Return to story position')}).click();
        assert.equal(await place.inputValue(),'foyer');assert.equal(await scope.inputValue(),'near');
        await place.selectOption('steps');
        await board.locator('.tw-exit-list').getByRole('button',{name:'楼梯平台',exact:true}).click();
        assert.equal(await floors.inputValue(),'二层');assert.equal(await readout.textContent(),'玄关');
        allChecks.push('Floor selector and an actual staircase independently browse upstairs; the character stays in the foyer.');
        await place.selectOption('lounge');
        await board.locator('.tw-map-objects>summary').click();
        assert.match(await board.locator('.tw-room-inventory').innerText(),/沿西墙/);
        const beforeRoutes=await board.locator('.tw-map-exit').count();
        await page.evaluate(()=>window.fixture.returnObject());
        if(!await board.locator('.tw-map-objects').evaluate(d=>d.open)) await board.locator('.tw-map-objects>summary').click();
        assert.match(await board.locator('.tw-room-inventory').innerText(),/边几下层/);
        assert.doesNotMatch(await board.locator('.tw-room-inventory').innerText(),/靠垫/);
        assert.equal(await board.locator('.tw-map-exit').count(),beforeRoutes);
        await panel.screenshot({path:path.join(output,locale+'-'+size.width+'-objects.png')});
        allChecks.push('Room-relative and container descriptions update; an item move does not create or block a route.');
        await page.locator('#tw-viewer').selectOption('Guest');assert.equal(await place.inputValue(),'foyer');
        await place.selectOption('eastHall');assert.doesNotMatch(await board.innerText(),/父母房|二层|二楼走廊/);
        assert.equal(await board.getByRole('button',{name:'西边一扇门',exact:true}).count()>0,true);
        await board.getByRole('button',{name:label('玩家参考地图','Player reference map')}).click();
        await board.getByRole('combobox',{name:label('图层','Map layer'),exact:true}).selectOption('map');
        await place.selectOption('parents');assert.equal(await place.locator('option:checked').textContent(),'父母房');
        await board.getByRole('button',{name:label('Guest所知','Known to Guest')}).click();
        assert.doesNotMatch(await board.innerText(),/父母房|二层/);
        allChecks.push('Residents and guests use the same physical door; reading the player overlay does not disclose its name in the guest view.');
        await page.locator('#tw-viewer').selectOption('Lin');
        await scope.selectOption('town');await place.selectOption('jetty');
        assert.match(await board.locator('.tw-map-selected').innerText(),new RegExp(label('只闻其名','Known by name'),'i'));
        assert.equal(await board.locator('.tw-exit-list').count(),0);
        await page.evaluate(()=>window.fixture.setLocation('upper'));
        assert.equal(await place.inputValue(),'upper');assert.equal(await readout.textContent(),'楼梯平台');
        await page.evaluate(()=>window.fixture.setLocation('foyer'));assert.equal(await place.inputValue(),'foyer');
        await board.locator('.tw-map-history>summary').click();assert.match(await board.locator('.tw-map-history').innerText(),/Iris.*茶亭/);
        assert.ok(!await panel.evaluate(p=>p.scrollWidth>p.clientWidth+1));
        assert.deepEqual(errors,[]);
        allChecks.push('Name-only town landmark has no route, movement and revision recenter, last confirmation marked, dialog width preserved.');
        const book=await page.evaluate(()=>window.fixture.useBook());
        await board.getByRole('button',{name:label('玩家参考地图','Player reference map')}).click();
        assert.equal(await readout.textContent(),book.foyer);
        await place.selectOption({label:book.hall});
        await scope.selectOption('floor');
        const j=await position(book.turn),h=await position(book.hall);
        assert.deepEqual(j,h);assert.ok((await position(book.lounge)).y<h.y);
        await board.getByRole('button',{name:label('放大地图','Zoom in')}).click();
        const chart=board.locator('.tw-north-map').first();
        assert.equal(await chart.getAttribute('data-zoom'),'2');await page.evaluate(()=>window.fixture.refresh());
        assert.equal(await chart.getAttribute('data-zoom'),'2');
        await board.getByRole('button',{name:label('缩小地图','Zoom out')}).click();
        await chart.screenshot({path:path.join(output,locale+'-'+size.width+'-imported-floor.png')});
        await place.selectOption({label:book.lounge});await board.locator('.tw-map-objects>summary').click();
        assert.ok((await board.locator('.tw-room-inventory').innerText()).includes(book.remote));
        await page.evaluate(()=>window.fixture.refresh());
        assert.equal(await board.locator('.tw-map-objects').evaluate(d=>d.open),true);
        assert.deepEqual(errors,[]);
        allChecks.push('An independent prose worldbook went through the real collector and store: the renderer joins a midpoint junction, preserves the unsited foyer door and shows the sourced room inventory. Zoom and open details survive refresh.');
        return {viewport:size,language:locale,centerErrorPx:bounds,checks:allChecks,errors};
    } finally {await page.close();}
}
async function main() {
    fs.mkdirSync(output,{recursive:true});
    const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking']});
    try {
        const r=[];
        for(const [size,lang] of [[{width:390,height:844},'zh'],[{width:1440,height:1000},'en']]) r.push(await run(browser,size,lang));
        fs.writeFileSync(path.join(output,'browser-result.json'),JSON.stringify({browser:browser.version(),
            fixture:'Fictional projected records through the production drawer and map controls',providerCalls:0,runs:r},null,2)+'\n');
        process.stdout.write(r.length+' browser profiles passed.\n');
    } finally {await browser.close();}
}
main().catch(e=>{process.stderr.write(e.stack+'\n');process.exitCode=1;});
