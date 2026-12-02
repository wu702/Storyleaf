// Connect only to the temporary portable instance started by qa/start-native.ps1.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
    const out=path.resolve(process.argv[2]);
    const browser=await chromium.connectOverCDP('http://127.0.0.1:19841');
    const page=browser.contexts()[0].pages().find(p=>p.url()==='http://tauri.localhost/');
    if (!page) throw Error('isolated desktop WebView absent');
    const result={checks:[]};
    try{
        await page.reload({waitUntil:'domcontentloaded'});
        const welcome=page.locator('dialog[open]').filter({has:page.locator('.open_characters_library')});
        await Promise.race([welcome.waitFor({timeout:45000}),page.waitForFunction(()=>typeof window.storyleafPerspectiveGuard==='function',null,{timeout:45000})]);
        if(await welcome.isVisible()) {await welcome.locator('textarea.popup-input').fill('小禾');await welcome.locator('button.popup-button-ok').click();}
        await page.waitForFunction(()=>typeof window.storyleafPerspectiveGuard==='function' && document.querySelector('#tw-drawer'),null,{timeout:35000});
        result.host=await page.evaluate(async()=>{
            const c=(await import('/scripts/extensions.js')).getContext,app=await import('/script.js'),openai=await import('/scripts/openai.js');
            if(window.__TAURITAVERN_HOST__?.platform!=='windows'||window.__TAURITAVERN_HOST__.kind!=='desktop')throw Error('wrong native source');
            const ver=await(await fetch('/scripts/extensions/third-party/Storyleaf/manifest.json')).json();
            if(ver.version!=='1.1.0-beta.6')throw Error('unexpected version '+ver.version);
            const s=openai.oai_settings;s.chat_completion_source='custom';s.custom_model='local-screen-only';
            s.custom_url='http://127.0.0.1:1/v1';s.stream_openai=false;s.function_calling=false;s.openai_max_context=8192;
            if(c().mainApi!=='openai')app.changeMainAPI('openai');
            const chars=c().characters;const index=chars.findIndex(ch=>ch.avatar==='default_Seraphina.png');
            if(index<0)throw Error('missing bundled fictional character');
            await app.selectCharacterById(index);await app.doNewChat({deleteCurrentChat:false});
            if(!c().chatMetadata.storyleaf)await c().eventSource.emit(c().eventTypes.CHAT_CREATED);
            app.setOnlineStatus('fictional');window.fx=c;window.result={requests:[],stage:''};
            return {identity:window.__TAURITAVERN_HOST__,version:ver.version,viewport:[innerWidth,innerHeight],fine:matchMedia('(pointer:fine)').matches};
        });
        await require('./beta3-layout.cjs')({page,frame:page,outputDir:out,result,paper:false,
            setStage:s=>page.evaluate(s=>window.result.stage=s,s)});
        result.requests=await page.evaluate(()=>window.result.requests);
        assert.ok(result.requests.some(r=>r.kind==='正文'));
    }catch(error){result.failure=error.message;throw error;}
    finally{
        fs.writeFileSync(path.join(out,'native-result.json'),JSON.stringify(result,null,2));
        await browser.close();
    }
})().catch(e=>{console.error(e);process.exitCode=1});
