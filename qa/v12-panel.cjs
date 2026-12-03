const assert=require('node:assert/strict');
const path=require('node:path');

module.exports=async function({page,frame,result,outputDir}) {
    const player='林澈',character='檀青';
    const mapPath='/user/images/TestMap/atlas.png';
    await frame.evaluate(async ({player,character})=>{
        const app=await import('/script.js'),c=window.fx();
        app.setUserName(player);app.setCharacterName(character);
        c.extensionSettings.storyleaf.uiLanguage='zh';
        c.chatMetadata.storyleaf.focus=player;
        c.chat.splice(0,c.chat.length,{name:character,is_user:false,mes:player+'和'+character+'从前厅穿过长廊，到达中庭。',extra:{}});
        await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());
        document.getElementById('tw-drawer').open=true;
    },{player,character});
    await frame.locator('#tw-memory-entry').click();
    const panel=frame.locator('#tw-memory');
    await panel.waitFor({state:'visible'});
    assert.match(await panel.innerText(),/中庭/);
    await panel.screenshot({path:path.join(outputDir,'overview.png')});
    const detail=panel.locator('#tw-highlights details').first();
    await detail.locator('summary').click();
    assert.ok((await detail.locator('blockquote').innerText()).includes('中庭'));
    await panel.screenshot({path:path.join(outputDir,'evidence.png')});
    await frame.locator('#tw-back').click();
    await frame.locator('#tw-map-entry').click();
    assert.equal(await frame.locator('#tw-view').inputValue(),'地图');
    const text=await frame.locator('#tw-records').innerText();
    assert.match(text,/前厅/);assert.match(text,/中庭/);
    const overflows=await panel.evaluate(p=>p.scrollWidth>p.clientWidth+2);
    assert.equal(overflows,false,'Map overflows the phone viewport');
    await panel.screenshot({path:path.join(outputDir,'map.png')});
    await page.route('**'+mapPath,route=>route.fulfill({contentType:'image/png',
        body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAv8B9WtGUwAAAABJRU5ErkJggg==','base64')}));
    await frame.evaluate(async({player,mapPath})=>{
        const c=window.fx();
        c.chat.push({name:player,is_user:true,mes:'地图：一楼',extra:{media:[{type:'image',source:'upload',title:'平面图.png',url:mapPath}]}});
        await c.eventSource.emit(c.eventTypes.MESSAGE_SENT,c.chat.length-1);
    },{player,mapPath});
    const picture=panel.locator('img').filter({visible:true});
    await frame.waitForFunction(p=>[...document.querySelectorAll('#tw-memory img')].some(i=>i.src.endsWith(p) && i.complete && i.naturalWidth),mapPath,{timeout:6500});
    assert.ok(await picture.count()>0);
    await require('./v12-map-panel.cjs')({frame,result});
    const base64=await frame.evaluate(()=>{
        const canvas=document.createElement('canvas');canvas.width=480;canvas.height=260;
        const g=canvas.getContext('2d');
        g.fillStyle='#efe8d8';g.fillRect(0,0,480,260);
        g.strokeStyle='#58675f';g.lineWidth=5;g.strokeRect(30,75,110,130);g.strokeRect(320,35,125,170);
        g.beginPath();g.moveTo(140,130);g.lineTo(320,130);g.stroke();
        g.font='22px sans-serif';g.fillStyle='#27382c';g.fillText('前厅',53,145);g.fillText('中庭',345,138);
        return canvas.toDataURL('image/png').split(',')[1];
    });
    await panel.locator('input[type=file]').setInputFiles({name:'一层平面图.png',mimeType:'image/png',buffer:Buffer.from(base64,'base64')});
    await frame.waitForFunction(()=>window.fx().chatMetadata.storyleaf.mapBoard?.image?.startsWith('data:image/'),null,{timeout:6000});
    await frame.waitForFunction(()=>document.querySelector('#tw-atlas img')?.src.startsWith('data:image/'),null,{timeout:6000});
    assert.equal(await panel.locator('.tw-map-pin').count(),0,'A different image inherited the previous background coordinates');
    await panel.screenshot({path:path.join(outputDir,'uploaded-map.png')});
    await panel.locator('.tw-map-tools > summary').click();
    await panel.getByRole('button',{name:'移除自选底图'}).click();
    await frame.waitForFunction(p=>[...document.querySelectorAll('#tw-memory img')].some(i=>i.src.endsWith(p)),mapPath);
    assert.equal(await panel.locator('.tw-map-pin').count(),1);
    result.checks.push('Scene and map show known locations, a named local chat attachment appears automatically and the panel fits the viewport.');
    result.checks.push('Direct map entry, expanded source, manual background selection, independent pin sets and restoration checked.');
};
