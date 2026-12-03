// Ordinary Storyleaf map shortcut inside the official host frontend. Only
// this isolated chat, card and private fixture worldbook are used.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
async function preparedBooks({page,frame,result,outputDir},main,extra) {
    const expected=JSON.parse(fs.readFileSync(path.join(process.env.STORYLEAF_QA_PLATES,'index.json'),'utf8'));
    const titles=new Map(expected.map(p=>[p.title,p])),assets=new Map(),served=new Map(),origin=new URL(frame.url()).origin;
    const books=[main,extra].filter(Boolean).map(file=>{
        const bytes=fs.readFileSync(file),data=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
        const root=path.resolve(path.dirname(file),'..','user','images');
        const names=[];
        for(const e of Object.values(data.entries)) for(const img of e.extensions?.storyleafAtlas?.images||[]) {
            const plate=titles.get(img.title);if(!plate)continue;
            const url=new URL(img.src,origin);assert.equal(url.origin,origin);assert.ok(url.pathname.startsWith('/user/images/'));
            const local=path.resolve(root,decodeURIComponent(url.pathname.slice('/user/images/'.length)));
            assert.ok(local.startsWith(root+path.sep));const b=fs.readFileSync(local);assert.equal(sha(b),plate.sha256);
            assets.set(url.pathname,b);names.push(img.title);
        }
        assert.equal(names.length,expected.length);
        return {name:path.basename(file,path.extname(file)),hash:sha(bytes),data,extra:file===extra};
    });
    await page.route('**/user/images/**',route=>{
        const u=new URL(route.request().url()),bytes=assets.get(u.pathname);
        if(u.origin!==origin || !bytes)return route.fulfill({status:404,body:''});
        served.set(u.pathname,sha(bytes));return route.fulfill({contentType:'image/png',body:bytes});
    });
    const binding=await frame.evaluate(async books=>{
        const app=await import('/script.js'),wi=await import('/scripts/world-info.js'),c=window.fx(),ch=c.characters[c.characterId];
        const nativeFetch=window.fetch.bind(window);window.plateBlockedGeneration=0;
        window.fetch=async(input,init)=>{
            const url=new URL(typeof input==='string'?input:input.url,location.href);
            if(url.pathname.endsWith('/chat-completions/generate')){window.plateBlockedGeneration++;return Response.json({choices:[{message:{role:'assistant',content:'{"notes":[]}'}}]});}
            return nativeFetch(input,init);
        };
        for(const book of books)await wi.saveWorldInfo(book.name,book.data,true);
        const main=books.find(b=>!b.extra)?.name||'',extras=books.filter(b=>b.extra).map(b=>b.name),stem=ch.avatar.replace(/\.[^.]+$/,'');
        ch.data.extensions={...ch.data.extensions,world:main};
        wi.world_info.charLore=[...(wi.world_info.charLore||[]).filter(x=>x.name!==stem),{name:stem,extraBooks:extras}];
        app.setUserName('来客');app.setCharacterName('隔离导览员');ch.name=ch.data.name='隔离导览员';
        ch.description=ch.data.description='导览员正在等来客。';c.powerUserSettings.persona_description='来客是本次的读图人。';
        c.chat.splice(0,c.chat.length,{name:'隔离导览员',mes:'来客和隔离导览员一起站在门厅。',extra:{},is_user:false});
        c.chatMetadata.storyleaf.focus='隔离导览员';c.extensionSettings.storyleaf.uiLanguage='zh';
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
        return {main:ch.data.extensions.world,extras:wi.world_info.charLore.find(x=>x.name===stem)?.extraBooks};
    },books.map(({name,data,extra})=>({name,data,extra})));
    assert.equal(binding.main,books.find(b=>!b.extra)?.name||'');assert.deepEqual(binding.extras,books.filter(b=>b.extra).map(b=>b.name));
    const board=frame.locator('#tw-atlas');await frame.locator('#tw-map-entry').click();
    assert.equal(await board.locator('#tw-map-originals').count(),0);
    await board.locator('#tw-map-mode-reference').click();await board.locator('#tw-map-originals-toggle').waitFor({state:'visible',timeout:18000});
    const firstScreen=await board.evaluate(b=>{
        const read=b.querySelector('#tw-map-location-value'),album=b.querySelector('#tw-map-originals'),explore=b.querySelector('#tw-map-explore');
        return {viewport:[innerWidth,innerHeight],story:read.textContent,positionBottom:read.getBoundingClientRect().bottom,
            albumControlBottom:album.querySelector('summary').getBoundingClientRect().bottom,albumClosed:!album.open,filtersClosed:!explore.open,
            imageNodes:album.querySelectorAll('img').length};
    });
    assert.ok(firstScreen.albumClosed && firstScreen.filtersClosed && firstScreen.imageNodes===0);
    assert.ok(firstScreen.positionBottom>0 && firstScreen.positionBottom<firstScreen.viewport[1]);
    assert.ok(firstScreen.albumControlBottom>0 && firstScreen.albumControlBottom<firstScreen.viewport[1]);
    await frame.locator('#tw-memory').screenshot({path:path.join(outputDir,'官方宿主-参考图首屏.png')});
    const actualAliases=[];
    const defined=books.flatMap(b=>Object.values(b.data.entries).flatMap(e=>e.extensions?.storyleafAtlas?.points||[]));
    const aliases=defined.filter(p=>p.name && p.aliases?.some(a=>a!==p.name)).slice(0,2).map(p=>[p.aliases.find(a=>a!==p.name),p.name]);
    if(aliases.length) {
        await board.locator('#tw-map-explore-toggle').click();
        for(const [alias,name] of aliases) {
            await board.locator('#tw-map-search').fill(alias);
            const found=await board.locator('#tw-map-place option').evaluateAll((opts,labels)=>
                opts.map(o=>o.textContent.split(' · ')[0]).filter(s=>labels.includes(s)),[name,alias]);
            assert.deepEqual(found,[name],alias+' must resolve to one canonical place across the native bindings');
            actualAliases.push({alias,place:name,roots:found.length});
        }
        await board.locator('#tw-map-search').fill('');await board.locator('#tw-map-explore-toggle').click();
    }
    await board.locator('#tw-map-originals-toggle').click();
    const sel=board.locator('#tw-map-original-select'),img=board.locator('#tw-map-original-image');await sel.waitFor({state:'visible'});
    assert.equal(await sel.locator('option').count(),expected.length);
    const checks=[];
    for(const [i,p] of expected.entries()) {
        await sel.selectOption({label:p.title});await img.evaluate(im=>im.decode());
        const image=await img.evaluate(im=>({size:[im.naturalWidth,im.naturalHeight],asset:new URL(im.currentSrc).pathname}));
        assert.deepEqual(image.size,p.size);assert.equal(served.get(image.asset),p.sha256);
        const viewport=board.locator('#tw-map-original-viewport');
        const fit=await img.evaluate(im=>({width:im.clientWidth,available:im.parentElement.clientWidth}));
        assert.ok(Math.abs(fit.width-Math.min(image.size[0],fit.available))<=1);
        await board.locator('#tw-map-original-zoom-in').click();const zoom=await img.evaluate(im=>im.clientWidth);assert.ok(zoom>fit.width);
        await board.locator('#tw-map-original-zoom-out').click();
        await board.locator('#tw-map-original-native').click();assert.equal(await img.evaluate(im=>im.clientWidth),p.size[0]);
        await viewport.evaluate(v=>{v.scrollLeft=90;v.scrollTop=45;});assert.ok(await viewport.evaluate(v=>v.scrollLeft>0));
        if(!i)await viewport.screenshot({path:path.join(outputDir,'官方宿主-住宅原图原始尺寸.png')});
        await board.locator('#tw-map-original-fit').click();checks.push({title:p.title,size:image.size,fitWidth:fit.width,zoomWidth:zoom,pan:true,sha256:p.sha256});
    }
    await board.locator('#tw-map-mode-known').click();const role=await board.evaluate(n=>n.innerHTML);
    assert.equal(await board.locator('#tw-map-originals').count(),0);assert.ok(expected.every(p=>!role.includes(p.title)));
    result.preparedMapBooks={binding,books:books.map(b=>({name:b.name,sha256:b.hash})),firstScreen,actualAliases,checks,characterImages:0,
        externalProviderCalls:0,blockedLocalGeneration:await frame.evaluate(()=>window.plateBlockedGeneration)};
    result.checks.push('The '+(result.mode==='desktop'?'SillyTavern desktop host':'official Android frontend')+' loaded the supplied native binding, displayed five distinct original maps at verified native dimensions, and kept their images and titles out of the character view.');
}
module.exports=async({page,frame,result,outputDir})=>{
    if(process.env.STORYLEAF_QA_MAP_MAIN || process.env.STORYLEAF_QA_MAP_EXTRA) return preparedBooks({page,frame,result,outputDir},
        process.env.STORYLEAF_QA_MAP_MAIN,process.env.STORYLEAF_QA_MAP_EXTRA);
    const f={visitor:'南柯',resident:'叶禾',room:'父母房',secret:'青瓷牌',hidden:'隐蔽画室',book:'岬湾宅院笔记',plate:'夹页平面图'};
    await frame.evaluate(async f=>{
        const app=await import('/script.js'),wi=await import('/scripts/world-info.js'),c=window.fx(),ch=c.characters[c.characterId];
        const canvas=document.createElement('canvas');canvas.width=1180;canvas.height=720;
        const g=canvas.getContext('2d');g.fillStyle='#f5f0d8';g.fillRect(0,0,1180,720);g.fillStyle='#273d36';g.font='48px sans-serif';g.fillText('虚构住宅平面图 ↑ 北',90,150);
        g.strokeStyle='#273d36';g.lineWidth=5;g.strokeRect(150,230,750,250);
        const book={entries:{}},entry=wi.createWorldInfoEntry(f.book,book);
        Object.assign(entry,{comment:'一层住宅图',key:['absent-trigger-for-road'],constant:false,disable:false,
            content:['柳宅一楼有东西走廊、父母房和隐蔽画室。','东西走廊中段西侧的门通往父母房。','房间：东西走廊','沿东墙的木凳。','闭合的木柜里放着青瓷牌。','南侧暗门通往隐蔽画室。'].join('\n'),
            extensions:{...(entry.extensions||{}),storyleafAtlas:{images:[{title:f.plate,src:canvas.toDataURL('image/png'),building:'柳宅',floor:'一楼'}]}}});
        await wi.saveWorldInfo(f.book,book,true);ch.data.extensions={...ch.data.extensions,world:f.book};
        app.setUserName(f.visitor);app.setCharacterName(f.resident);ch.name=ch.data.name=f.resident;
        ch.description=ch.data.description='叶禾和父母住在柳宅。';c.powerUserSettings.persona_description='南柯是第一次来柳宅的访客。';
        c.chat.splice(0,c.chat.length,{name:f.resident,mes:'叶禾和南柯一起站在东西走廊。',extra:{},is_user:false});
        c.chatMetadata.storyleaf.focus=f.visitor;c.extensionSettings.storyleaf.uiLanguage='zh';
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());await app.printMessages();
    },f);
    const board=frame.locator('#tw-atlas'),panel=frame.locator('#tw-memory');
    await frame.locator('#tw-map-entry').click();await panel.locator('#tw-viewer').selectOption(f.visitor);
    await board.locator('#tw-map-objects-toggle').waitFor({state:'visible',timeout:15000});
    assert.equal(await board.locator('#tw-map-location-value').textContent(),'东西走廊');
    assert.equal(await board.locator('#tw-map-explore').evaluate(d=>d.open),false);
    const door=board.locator('.tw-map-destination[data-anonymous=true]').first();await door.waitFor({state:'visible'});
    assert.ok((await board.locator('#tw-map-objects-toggle').innerText()).includes('木凳'));
    const guestText=await panel.evaluate(b=>b.innerHTML);
    assert.ok([f.room,f.secret,f.hidden,f.plate].every(term=>!guestText.includes(term)));
    await panel.screenshot({path:path.join(outputDir,'01-host-guest.png')});
    await door.click();assert.equal(await board.locator('#tw-map-door-detail').count(),1);
    await board.locator('#tw-map-recenter').click();await panel.locator('#tw-viewer').selectOption(f.resident);
    await board.locator('.tw-exit-list').getByRole('button',{name:f.room,exact:true}).waitFor({state:'visible'});
    const residentText=await panel.evaluate(b=>b.innerHTML);
    assert.ok([f.secret,f.hidden,f.plate].every(term=>!residentText.includes(term)),'Unseen material leaked in the resident journal or map');
    await panel.screenshot({path:path.join(outputDir,'02-host-resident.png')});
    await board.locator('#tw-map-mode-reference').click();await board.locator('#tw-map-originals-toggle').click();
    const img=board.locator('#tw-map-original-image');await img.evaluate(im=>im.decode());assert.equal(await img.evaluate(im=>im.naturalWidth),1180);
    await board.locator('#tw-map-original-native').click();assert.equal(await img.evaluate(im=>im.clientWidth),1180);
    await board.locator('#tw-map-original-viewport').evaluate(v=>{v.scrollLeft=100;});
    assert.ok(await board.locator('#tw-map-original-viewport').evaluate(v=>v.scrollLeft>0));
    await panel.screenshot({path:path.join(outputDir,'03-host-original.png')});
    await board.locator('#tw-map-mode-known').click();assert.equal(await board.locator('#tw-map-originals').count(),0);
    await panel.locator('#tw-back').click();await frame.locator('#tw-map-entry').click();assert.equal(await board.isVisible(),true);
    result.mapUiV15={entry:'normal map shortcut',providerCalls:0,floor:'东西走廊',nationalLanguage:'zh-CN',
        visitorAnonymousDoor:true,residentRecognizesRoom:true,visibleBench:true,hiddenContentAbsent:true,originalNativeWidth:1180,characterAlbumAbsent:true,
        viewport:await frame.evaluate(()=>[window.innerWidth,window.innerHeight])};
    result.checks.push('Fictional native worldbook and two viewpoints inside the official host UI: location, visible bench, anonymous/identified door, reference-only raster at full size, pan and reopen.');
};
