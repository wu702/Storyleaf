const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
    const out=path.resolve(process.argv[2]);fs.mkdirSync(out,{recursive:true});
    const browser=await chromium.connectOverCDP('http://127.0.0.1:19841');
    const page=browser.contexts()[0].pages().find(p=>p.url()==='http://tauri.localhost/');
    const result={checks:[]};
    try {
        assert.ok(page,'Start the disposable portable profile with qa/start-native.ps1.');
        await page.reload({waitUntil:'domcontentloaded'});
        const welcome=page.locator('dialog[open]').filter({has:page.locator('.open_characters_library')});
        await Promise.race([welcome.waitFor({timeout:45000}),page.waitForFunction(()=>typeof window.storyleafPerspectiveGuard==='function',null,{timeout:45000})]);
        if (await welcome.isVisible()) {await welcome.locator('textarea.popup-input').fill('小禾');await welcome.locator('button.popup-button-ok').click();}
        await page.waitForFunction(()=>typeof window.storyleafPerspectiveGuard==='function' && document.querySelector('#tw-drawer'),null,{timeout:35000});
        result.host=await page.evaluate(async()=>{
            const c=(await import('/scripts/extensions.js')).getContext,app=await import('/script.js');
            const s=(await import('/scripts/openai.js')).oai_settings;
            if (window.__TAURITAVERN_HOST__?.platform!=='windows') throw Error('Expected dedicated native desktop host.');
            const version=(await(await fetch('/scripts/extensions/third-party/Storyleaf/manifest.json')).json()).version;
            if(!['1.3','1.2','1.1.0','1.1.0-beta.7'].includes(version)) throw Error('Unexpected version '+version);
            Object.assign(s,{chat_completion_source:'custom',custom_model:'synthetic-input-replay',custom_url:'http://127.0.0.1:1/v1',stream_openai:false,function_calling:false,openai_max_context:8192});
            if(c().mainApi!=='openai')app.changeMainAPI('openai');
            const index=c().characters.findIndex(ch=>ch.avatar==='default_Seraphina.png');
            if(index<0)throw Error('Bundled fictional character missing.');
            await app.selectCharacterById(index);await app.doNewChat({deleteCurrentChat:false});
            if(!c().chatMetadata.storyleaf)await c().eventSource.emit(c().eventTypes.CHAT_CREATED);
            app.setOnlineStatus('fictional');window.fx=c;
            const hashes={};
            for (const file of ['/script.js','/scripts/world-info.js']) {
                const bytes=await(await fetch(file)).arrayBuffer();
                hashes[file]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
            }
            const manifest=await window.__TAURI_INTERNALS__.invoke('plugin:app|version');
            return {identity:window.__TAURITAVERN_HOST__,extension:version,TauriTavern:manifest,hashes,browser:navigator.userAgent};
        });
        await require(process.argv.includes('--release-ui')?'./release-ui.cjs':'./beta7-ui.cjs')({page,frame:page,result,outputDir:out});
    } catch(e) {result.failure=String(e.stack);throw e;}
    finally {fs.writeFileSync(path.join(out,'native-ui.json'),JSON.stringify(result,null,2));await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
