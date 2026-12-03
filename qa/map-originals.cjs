// Local-only acceptance for a prepared native book or a scanned map index.
// Arguments: <plate directory> <evidence directory> [native worldbook JSON].
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {chromium}=require(process.env.STORYLEAF_QA_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..'),dir=path.resolve(process.argv[2]),dest=path.resolve(process.argv[3]);
const bookPath=process.argv[4]&&path.resolve(process.argv[4]),mapName='Local plates';
const records=JSON.parse(fs.readFileSync(path.join(dir,'index.json'),'utf8'));
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const originals=records.map(p=>{
    assert.match(p.key,/^[a-z\d_-]+$/i);const bytes=fs.readFileSync(path.join(dir,p.key+'.png'));
    assert.equal(digest(bytes),p.sha256);return {...p,bytes};
});
const byTitle=new Map(originals.map(p=>[p.title,p]));
let source;
if(bookPath){
    const raw=JSON.parse(fs.readFileSync(bookPath,'utf8').replace(/^\uFEFF/,''));
    source=Object.entries(raw.entries||{}).map(([id,e])=>({...e,uid:e.uid??id,world:mapName}));
    assert.ok(source.length,'No native worldbook entries');
}else{
    source=[{world:mapName,uid:0,comment:'Atlas plates',content:'[Storyleaf reference map]\nMap: Foyer ↔ Hall\n[/Storyleaf reference map]',
        constant:false,key:['no match in scene'],extensions:{storyleafAtlas:{images:originals.map(p=>({title:p.title,src:'data:image/png;base64,'+p.bytes.toString('base64')}))}}}];
}
const mapped=new Map();
for(const e of source) for(const im of e.extensions?.storyleafAtlas?.images||[]) {
    if(bookPath && typeof im?.src==='string' && im.src.startsWith('/user/images/') && byTitle.has(im.title)) {
        const assetRoot=path.resolve(path.dirname(bookPath),'..','user','images');
        const url=new URL(im.src,'http://127.0.0.1:19794');
        assert.equal(url.origin,'http://127.0.0.1:19794');assert.ok(url.pathname.startsWith('/user/images/'));
        const local=path.resolve(assetRoot,decodeURIComponent(url.pathname.slice('/user/images/'.length)));
        assert.ok(local.startsWith(assetRoot+path.sep));
        const actual=fs.readFileSync(local);assert.equal(digest(actual),byTitle.get(im.title).sha256);
        mapped.set(url.pathname,actual);
    }
}
(async()=>{
    fs.mkdirSync(dest,{recursive:true});
    const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking']});
    try {
        const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true}),unapproved=[];
        await page.route('**/*',r=>{
            const u=new URL(r.request().url());
            if(u.origin!=='http://127.0.0.1:19794'){unapproved.push(u.origin);return r.abort();}
            if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh"><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><link rel=stylesheet href=/style.css><style>body{font:16px/1.45 system-ui;background:#f7f4eb;color:#202d31}</style><body><form id=form></form></body></html>'});
            if(u.pathname==='/__book.json')return r.fulfill({contentType:'application/json',body:JSON.stringify(source)});
            if(mapped.has(u.pathname))return r.fulfill({contentType:'image/png',body:mapped.get(u.pathname)});
            if(!/^\/(?:src\/[\w-]+\.js|manifest\.json|style\.css)$/.test(u.pathname))return r.fulfill({status:404,body:''});
            return r.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':u.pathname.endsWith('.json')?'application/json':'text/javascript',body:fs.readFileSync(path.join(root,u.pathname.slice(1)))});
        });
        await page.goto('http://127.0.0.1:19794');
        const loaded=await page.evaluate(async mapName=>{
            const {drawer}=await import('/src/ui.js'),{collectMapSources}=await import('/src/map-sources.js'),{storyStore}=await import('/src/store.js');
            const c={name1:'Traveler',name2:'Guide',characterId:0,characters:[{avatar:'Guide.png',data:{extensions:{world:mapName}}}],
                chat:[{name:'Guide',mes:'…',is_user:false,extra:{}}],chatMetadata:{},maxContext:16000,getCurrentChatId:()=>'verify-source-plates',getCharacterCardFields:()=>({description:'A guide.'})};
            const store=storyStore(()=>c);store.begin();store.setAuthoredMap(await collectMapSources(c,await (await fetch('/__book.json')).json(),['Traveler','Guide']));
            const ui=drawer(document.getElementById('form'));ui.root.hidden=false;ui.language('zh');ui.people(['Traveler','Guide'],'Guide');
            const reference=store.referenceLocations().atlas,known=store.locations('Guide').atlas;
            const refresh=()=>ui.records([],id=>store.snapshot().lookup(id)||store.snapshot().mapSource?.(id),()=>{},()=>{},()=>{},()=>{},undefined,
                {mapPlayer:'Traveler',viewer:'Guide',sessionId:'verification',atlas:known,referenceAtlas:reference,sceneAt:store.sceneAt('Guide')});
            ui.el('view').addEventListener('change',refresh);ui.el('memory').addEventListener('storyleaf-page',refresh);
            return {referenceCount:reference.images?.length||0,characterCount:known.images?.length||0};
        },mapName);
        assert.equal(loaded.referenceCount,originals.length);assert.equal(loaded.characterCount,0);
        await page.locator('#tw-map-entry').click();const board=page.locator('#tw-atlas');
        const assertFenced=async()=>{
            assert.equal(await board.locator('#tw-map-originals').count(),0);
            const text=await board.evaluate(n=>n.innerHTML);for(const p of originals) assert.ok(!text.includes(p.title));
        };
        await assertFenced();await board.locator('#tw-map-mode-reference').click();
        assert.equal(await board.locator('#tw-map-original-image').count(),0);
        await board.locator('#tw-map-originals-toggle').click();
        const select=board.locator('#tw-map-original-select'),img=board.locator('#tw-map-original-image'),viewport=board.locator('#tw-map-original-viewport');
        await select.waitFor({state:'visible'});assert.equal(await select.locator('option').count(),originals.length);
        const checks=[];
        for(const [i,p] of originals.entries()) {
            await select.selectOption({label:p.title});await img.evaluate(im=>im.decode());
            const result=await img.evaluate(async im=>{
                const bytes=await(await fetch(im.currentSrc)).arrayBuffer(),hash=await crypto.subtle.digest('SHA-256',bytes);
                return {size:[im.naturalWidth,im.naturalHeight],sha256:[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join(''),bytes:bytes.byteLength};
            });
            assert.deepEqual(result.size,p.size);assert.equal(result.sha256,p.sha256);
            await board.locator('#tw-map-original-native').click();assert.equal(await img.evaluate(im=>im.clientWidth),p.size[0]);
            await viewport.evaluate(v=>{v.scrollLeft=Math.round((v.scrollWidth-v.clientWidth)/2);v.scrollTop=Math.round((v.scrollHeight-v.clientHeight)/2);});
            assert.ok(await viewport.evaluate(v=>v.scrollLeft>0));
            if(i===0)await viewport.screenshot({path:path.join(dest,'01-原始尺寸局部.png')});
            await board.locator('#tw-map-original-fit').click();
            if(i===0)await viewport.screenshot({path:path.join(dest,'02-适合宽度.png')});
            checks.push({title:p.title,...result,nativeWidthVerified:true,panningVerified:true});
        }
        await board.locator('#tw-map-mode-known').click();await assertFenced();assert.deepEqual(unapproved,[]);
        const receipt={source:bookPath?path.basename(bookPath):'Isolated native worldbook constructed from the supplied plate index',
            sourceSha256:bookPath?digest(fs.readFileSync(bookPath)):null,localPreparedAssetCount:mapped.size,engine:browser.version(),viewport:[390,844],...loaded,
            providerCalls:0,networkOutsideLocalFixture:0,characterViewAfterReading:'no original image node or plate title',checks};
        fs.writeFileSync(path.join(dest,'originals-result.json'),JSON.stringify(receipt,null,2)+'\n');
        console.log(checks.length+' source plates decoded with exact byte hashes and native sizes.');
    }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
