const assert=require('node:assert/strict');
const path=require('node:path');

// Exercise the production extension inside the official Android web front. Only
// host appearance and fictional provider outputs are controlled by this probe.
module.exports=async function({page,frame,result,outputDir,gate,respond}) {
    const cards=[
        {title:'留在岸上',body:'“我先在岸上等一会儿。”往后退了半步，把石阶让出来，望着青篷船轻轻晃动。'},
        {title:'问清去向',body:'“这班船往哪里去？我想先听你说说，再决定要不要上船。”'},
        {title:'看看石阶',body:'低头看看石阶有没有水痕，挑一块平整的地方站稳。'},
    ];
    result.browser=page.context().browser().version();
    result.paper={views:[],sources:[]};
    const root=frame.locator('#tw-drawer');
    const memory=frame.locator('#tw-memory');
    const write=filename=>page.screenshot({path:path.join(outputDir,filename+'.png')});
    async function changeTone(tone) {
        await frame.evaluate(tone=>{
            // Drive the same inherited variables as host appearance settings. The
            // extension's observer, rather than the harness, chooses data-tone.
            const values=tone==='light'?
                ['#282a27','#f0ede6','#f5f2eb','#f0ede7','#f4f1ea','#40574f','#b9b9ae']:
                ['#e2ded3','#262723','#272824','#292a26','#242521','#bdcbbf','#4b4c43'];
            ['--SmartThemeBodyColor','--SmartThemeBlurTintColor','--SmartThemeChatTintColor',
                '--SmartThemeUserMesBlurTintColor','--SmartThemeBotMesBlurTintColor','--SmartThemeQuoteColor',
                '--SmartThemeBorderColor'].forEach((key,i)=>document.documentElement.style.setProperty(key,values[i]));
        },tone);
        await frame.waitForFunction(t=>document.querySelector('#tw-drawer').dataset.tone===t &&
            document.querySelector('#tw-memory').dataset.tone===t,tone);
    }
    function contrast(foreground,background) {
        const luminance=color=>color.match(/[\d.]+/g).slice(0,3).map(s=>Number(s)/255)
            .map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
            .reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
        const a=luminance(foreground),b=luminance(background);
        return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    }
    async function view(name,{partial=false}={}) {
        const m=await frame.evaluate(()=>{
            const root=document.querySelector('#tw-drawer'),cards=[...root.querySelectorAll('.tw-card')];
            const status=root.querySelector('#tw-card-status'),box=root.querySelector('#tw-status');
            const range=document.createRange();range.selectNodeContents(status);
            const sty=n=>getComputedStyle(n),rect=n=>n.getBoundingClientRect().toJSON();
            return {viewport:[innerWidth,innerHeight],platform:window.__TAURITAVERN_HOST__.platform,theme:root.dataset.tone,
                foreground:sty(document.querySelector('#send_form')).color,paper:sty(root).backgroundColor,ink:sty(root).color,
                bodyInk:sty(cards[0].querySelector('span')).color,noteInk:sty(status).color,
                line:parseFloat(sty(status).lineHeight),progressH:range.getBoundingClientRect().height,
                progress:status.textContent,cardCount:cards.length,first:rect(cards[0]),last:rect(cards.at(-1)),
                heading:rect(root.querySelector('.tw-heading')),drawer:rect(root),status:rect(box),
                controls:rect(root.querySelector('.tw-workbench')),
                contentWidth:root.scrollWidth,availableWidth:root.clientWidth,
                actions:cards.flatMap(c=>[...c.querySelectorAll('button')].map(b=>({label:b.innerText,h:rect(b).height,w:rect(b).width}))),
                detailsOpen:root.querySelector('#tw-timing').open};
        });
        assert.equal(m.platform,'android');assert.equal(m.detailsOpen,false);
        m.textContrast=contrast(m.bodyInk,m.paper);m.progressContrast=contrast(m.noteInk,m.paper);
        assert.ok(m.textContrast>=4.5 && m.progressContrast>=4.5,'paper/ink contrast '+JSON.stringify(m));
        assert.ok(m.contentWidth<=m.availableWidth+1,'horizontal overflow in '+name);
        assert.ok(m.actions.every(a=>a.h>=44 && a.w>=44),'small tap target in '+name+': '+JSON.stringify(m.actions));
        assert.ok(m.last.bottom<=m.status.top+1 && m.status.bottom<=m.controls.top+1,'status order in '+name);
        assert.ok(m.progressH<=m.line*1.4,'wrapped progress in '+name);
        if(partial) {
            assert.ok(m.first.top>=m.heading.bottom-1 && m.status.bottom<=m.drawer.bottom+1,
                'partial cards and progress must be visible together '+JSON.stringify(m));
        }
        result.paper.views.push({name,...m});
        await write(name);
        if(partial) await root.screenshot({path:path.join(outputDir,name+'-sheet.png')});
    }
    await frame.locator('#toast-container .toast:visible').first().waitFor({state:'hidden',timeout:10000});
    await frame.locator('#tw-generate').click();await gate();
    await respond({cards:cards.slice(0,2)});await gate();
    await frame.waitForFunction(()=>document.querySelectorAll('.tw-card').length===2);
    for (const tone of ['light','dark']) {
        await changeTone(tone);await view(tone+'-refilling',{partial:true});
    }
    await respond({error:'HTTP 503'});
    await frame.locator('#tw-refill').waitFor();
    assert.match(await frame.locator('#tw-run-error').innerText(),/503/);
    await view('dark-failed');
    await frame.locator('#tw-refill').click();await gate();await respond({cards:[cards[2]]});
    await frame.waitForFunction(()=>document.querySelectorAll('.tw-card').length===3 && document.querySelector('#tw-cancel').hidden);
    for(const tone of ['light','dark']) {
        await changeTone(tone);await root.evaluate(n=>{n.scrollTop=0;});
        await view(tone+'-complete');
    }
    await page.setViewportSize({width:320,height:844});
    await frame.evaluate(()=>document.documentElement.style.setProperty('--fontScale','1.35'));
    await frame.waitForFunction(()=>innerWidth===320 && parseFloat(getComputedStyle(document.body).fontSize)>=20);
    await root.evaluate(n=>{n.scrollTop=0;});await view('dark-320-large');
    await page.setViewportSize({width:390,height:844});
    await frame.evaluate(()=>document.documentElement.style.setProperty('--fontScale','1'));
    await frame.waitForFunction(()=>innerWidth===390);
    await frame.locator('#tw-memory-entry').click();
    assert.ok(await memory.evaluate(n=>n.open));
    await frame.locator('#tw-sections').getByRole('button',{name:'剧情',exact:true}).click();
    await frame.locator('#tw-view').selectOption('总览');
    await frame.locator('#tw-viewer').selectOption('小禾');
    const records=memory.locator('#tw-records details[data-note] > summary.tw-index-line');
    await records.first().waitFor();
    for(const tone of ['light','dark']) {
        await changeTone(tone);
        await memory.locator('.tw-memory-scroll').evaluate(n=>{n.scrollTop=0;});
        const geometry=await records.evaluateAll(rows=>rows.map(row=>{
            const fact=row.querySelector('.tw-index-fact').getBoundingClientRect();
            const floor=row.querySelector('.tw-index-floor'),r=floor.getBoundingClientRect();
            return {label:floor.textContent,summaryWidth:row.clientWidth,contentWidth:row.scrollWidth,factRight:fact.right,
                floorX:r.left,floorRight:r.right,floorY:r.y,factY:fact.y};
        }));
        assert.ok(await memory.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
        assert.ok(geometry.length>=2 && geometry.every(r=>r.contentWidth<=r.summaryWidth+1 &&
            r.floorX>=r.factRight-1 && /^第\s*\d+\s*楼$/u.test(r.label)),'index columns '+JSON.stringify(geometry));
        assert.ok(Math.max(...geometry.map(r=>r.floorRight))-Math.min(...geometry.map(r=>r.floorRight))<=2,'unaligned page numbers');
        result.paper.sources.push({tone,geometry});
        await write(tone+'-memory');
    }
    const row=records.first();
    await row.click();
    const opened=memory.locator('#tw-records details[open]').first();
    const jump=opened.getByRole('button',{name:/^第\s*\d+\s*楼$/u}).first();
    const floor=Number((await jump.textContent()).match(/\d+/u)[0]);
    const quote=(await opened.locator('blockquote').textContent()).trim();
    const source=await frame.evaluate(i=>window.fx().chat[i].mes,floor);
    assert.ok(quote && source.includes(quote),'source quote does not match original row');
    await jump.click();
    await frame.waitForFunction(i=>{
        const n=document.querySelector('#chat .mes[mesid="'+i+'"]');
        if(document.querySelector('#tw-memory').open||!n)return false;
        const box=document.querySelector('#chat').getBoundingClientRect(),r=n.getBoundingClientRect();
        return box.top<r.bottom && r.top<box.bottom;
    },floor);
    result.paper.sources.push({floor,quote,source});
    await frame.locator('#tw-memory-entry').click();await frame.locator('#tw-back').click();
    assert.ok(!await memory.evaluate(n=>n.open));
    result.checks.push('同一批草稿随宿主浅深色切换，在官方 Android 前端检查首批显示、503、补齐、44px 操作区、320px 大字号、索引展开和原楼定位。');
};
