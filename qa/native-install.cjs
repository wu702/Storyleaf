// Inspect the dedicated, hash-verified portable instance started by qa/start-native.ps1.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
    const root=path.resolve(process.argv[2]);
    assert.equal(path.basename(root),'storyleaf-release-hosts');
    const browser=await chromium.connectOverCDP('http://127.0.0.1:19841');
    const page=browser.contexts()[0].pages().find(p=>p.url()==='http://tauri.localhost/');
    await page.reload({waitUntil:'domcontentloaded'});
    const welcome=page.locator('dialog[open]').filter({has:page.locator('.open_characters_library')});
    await Promise.race([welcome.waitFor({state:'visible',timeout:45000}),page.waitForFunction(()=>typeof window.storyleafPerspectiveGuard==='function',null,{timeout:45000})]);
    if (await welcome.isVisible()) {
        await welcome.locator('textarea.popup-input').fill('小禾');
        await welcome.locator('button.popup-button-ok').click();
    }
    await page.waitForFunction(()=>typeof window.storyleafPerspectiveGuard==='function',null,{timeout:45000});
    const evidence=await page.evaluate(async()=>{
        const hashes={};
        for(const name of ['/script.js','/scripts/world-info.js']){
            const file=await (await fetch(name)).arrayBuffer();
            hashes[name]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',file)),x=>x.toString(16).padStart(2,'0')).join('');
        }
        const discovered=await (await fetch('/api/extensions/discover')).json();
        const thirdParty=discovered.map(x=>typeof x==='string'?x:x.name).filter(x=>x.startsWith('third-party/'));
        const manifest=await (await fetch('/scripts/extensions/third-party/Storyleaf/manifest.json')).json();
        return {identity:window.__TAURITAVERN_HOST__,hashes,thirdParty,drawer:!!document.querySelector('#tw-drawer'),version:manifest.version};
    });
    assert.deepEqual(evidence.thirdParty,['third-party/Storyleaf']);
    assert.ok(evidence.drawer);
    assert.equal(evidence.version,JSON.parse(fs.readFileSync(path.join(__dirname,'../manifest.json'),'utf8')).version);
    assert.equal(evidence.hashes['/script.js'],'5bb5c211333b2be32b532e08186421b7b543152e04372b1d3e3e36fd3b290803');
    assert.equal(evidence.hashes['/scripts/world-info.js'],'a288af109bd1ed729ebf1e20ddf84c6d7a45e2df1a631ea8267af7be5571c869');
    fs.writeFileSync(path.join(root,'native-install.json'),JSON.stringify(evidence,null,2));
    await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
