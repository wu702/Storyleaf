// Replay both host fronts with synthetic data. No provider connection is used.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require(process.env.STORYLEAF_QA_PLAYWRIGHT || 'playwright');
const lab=path.resolve(__dirname,'..');
const dir=process.argv[2], mode=process.argv[3];if(!dir || !['desktop','mobile','native'].includes(mode))throw Error('hosts directory and desktop/mobile required');
const native=mode==='native', mobile=mode!=='desktop', tt=path.join(dir,'mobile'), ttSrc=path.join(tt,'src');
const {pathToFileURL}=require('node:url');
const outputDir=process.env.STORYLEAF_QA_OUTPUT||dir;
fs.mkdirSync(outputDir,{recursive:true});
const developmentProbe=process.argv.includes('--development');
const integrityProbe=process.argv.includes('--unknown-hash');
const raceProbe=process.argv.includes('--changed-focus');
const browseProbe=process.argv.includes('--browse-focus');
const settingsProbe=process.argv.includes('--settings');
const costProbe=process.argv.includes('--mobile-cost');
const layoutProbe=process.argv.includes('--layout');
const releaseProbe=process.argv.includes('--release');
const innerProbe=process.argv.includes('--interior');
const bodyStyleProbe=process.argv.includes('--body-style');
const moodProbe=process.argv.includes('--mood');
const lifeProbe=process.argv.includes('--life');
const inquiryProbe=process.argv.includes('--inquiry');
const circleProbe=process.argv.includes('--circle');
const decisionProbe=process.argv.includes('--decision');
const privateProbe=process.argv.includes('--author-private');
const directorProbe=process.argv.includes('--director');
const povProbe=process.argv.includes('--pov');
const real=process.argv.includes('--live-pov');
const premiseCase=process.env.STORYLEAF_PREMISE_CASE;
const premiseProbe=process.argv.includes('--premise');
const sourceOverlay=process.env.STORYLEAF_QA_EXTENSION;
const journalProbe=process.argv.includes('--journal');
const result={mode,integrityProbe,checks:[],requests:[],errors:[],externalBlocked:[]};
const continuityProbe=process.argv.some(arg=>/^--release-live=(?:v14|nearby)-/.test(arg));
async function liveAnswer(payload){
    const route=fs.readFileSync(path.join(dir,'live-route.tmp'),'utf8').trim();
    const reply=await fetch(route,{method:'POST',body:JSON.stringify(payload)});
    if(!reply.ok) throw Error('fictional provider returned '+reply.status);
    return reply.json();
}
function replay(payload) {
    const messages=payload.messages;
    const texts=messages.map(m=>typeof m.content==='string'?m.content:JSON.stringify(m.content));
    const text=texts.join('\n');
    const kind=text.match(/【叙笺·(候选|审卡|记事|核证|现场)】/)?.[1]||'正文';
    const parsePacket=t=>{try{return JSON.parse(t)}catch{return null;}};
    const isPacket=x=>x && (x.sources||x.cards||x.player);
    const input=texts.map(parsePacket).find(isPacket) ||
        texts.flatMap(t=>t.split('\n').filter(line=>line.startsWith('{'))).map(parsePacket).find(isPacket);
    const rec={kind,payload,stage:result.stage||'setup',at:Date.now()};
    result.requests.push(rec);
    const output=(()=>{
    if(rec.stage.startsWith('正式人物/') && result.castFixture){
        const f=result.castFixture[rec.stage];
        if(kind==='正文')return f.body;
        if(kind==='记事'){
            const entries=(f.notes||[]).flatMap(note=>{
                const src=input.sources.find(x=>x.text.includes(note.quote));
                return src?[{...note,source:src.id,dependsOn:[]}]:[];
            });
            return JSON.stringify({notes:entries});
        }
        if(kind==='核证')return JSON.stringify({keep:input.notes.map(n=>n.checkId)});
        if(kind==='现场')return '{"spans":[]}';
        if(kind==='候选')return JSON.stringify({cards:[{title:'问路线',body:'小禾停在桥边，向芦青问道：“阿织现在在哪儿？沿木梯能去竹塔吗？”'}]});
        if(kind==='审卡')return JSON.stringify({decisions:input.cards.map(c=>({id:c.id,basis:'新选择',verdict:'保留',quote:c.body}))});
    }
    if(kind==='现场')return JSON.stringify({spans:[]});
    if(rec.stage.startsWith('前提/')){
        const f=result.premiseFixture;
        if(kind==='记事'){
            const row=input.sources.at(-1);
            const notes=f.spokenRole?[{kind:'发言',mode:'event',source:row.id,subject:'芦青',speaker:'芦青',target:'小禾',
                known:['芦青','小禾'],quote:f.spokenRole,value:'芦青说：'+f.spokenRole,knowledge:'当面转告',dependsOn:[]}]:[];
            return JSON.stringify({notes});
        }
        if(kind==='核证')return JSON.stringify({keep:input.notes.map(n=>n.checkId)});
        if(kind==='候选')return JSON.stringify({cards:(rec.stage==='前提/备选'?f.previousDrafts:input.repair?f.repair:f.drafts).map(body=>({title:body.slice(0,8),body}))});
        if(kind==='审卡')return JSON.stringify({decisions:input.cards.map((card,i)=>({
            id:card.id,verdict:'保留',quote:card.body,...(input.repair || rec.stage==='前提/备选'?{basis:'新选择'}:f.reviews[i])
        }))});
    }
    if (rec.stage==='1.0/正文失败' && kind==='正文') return '';
    if(rec.stage.startsWith('0.1/') && kind==='记事')return '{"notes":[]}';
    if(rec.stage==='心境/相见' && kind==='记事') {
        const user=input.sources.find(s=>s.role==='玩家'),char=input.sources.at(-1);
        const note=(r,who,value,slot,expression)=>({source:r.id,kind:'情绪',mode:'event',subject:who,known:[who],
            value,slot,expression,quote:r.text.split('。')[0]+'。',dependsOn:[],knowledge:'直接见闻'});
        return JSON.stringify({notes:[note(user,'小禾','小禾为重逢而雀跃','重逢','轻快起来'),
            note(char,'芦青','芦青想起那只纸船，仍为错过告别而遗憾','纸船','把话咽下'),
            {...note(char,'芦青','她想在离站前把信亲手交给小禾','交信',''),kind:'心事',mode:'state',quote:'她想在离站前把信亲手交给小禾。'}]});
    }
    if(kind==='记事') {
        if (!input)throw Error('missing extraction JSON');
        const r=input.sources.at(-1), n={kind:'物品',mode:'state',source:r.id,quote:r.text,subject:'铜钥匙',target:'',
            value:r.text,known:['芦青','小禾'],speaker:'',condition:'',dependsOn:[],revises:'',slot:''};
        if(rec.stage.startsWith('灯塔/'))return JSON.stringify({notes:[{...n,kind:'行动',mode:'event',subject:'芦青',
            quote:'把行囊束好',value:'芦青把行囊束好'}]});
        if (r.text==='芦青在交接桌旁等。' && rec.stage==='模拟单楼失败') return '无法解析的返回';
        if(r.text.includes('登记簿暂时只由我保管') || r.text.includes('登记簿就托给你')){
            const later=r.text.includes('登记簿就托给你');
            const prior=input.prior.find(n=>n.kind==='关系');
            return JSON.stringify({notes:[{...n,kind:'关系',subject:'芦青',target:'小禾',slot:'芦青/小禾/登记簿',
                basis:'明示',value:later?'芦青愿意托小禾看登记簿':'芦青自己保管登记簿',condition:later?'芦青值晚班':'',
                known:later?['小禾','芦青']:['小禾','芦青','阿苇'],revises:later?prior.id:''}]});
        }
        if(r.text.includes('蓝蜡')) {
            const quotes=['钟响我才开门。','暗格口令是蓝蜡。'];
            return JSON.stringify({notes:quotes.map((quote,i)=>({...n,quote,value:quote,kind:'发言',mode:'event',
                speaker:'阿苇',subject:i?'暗格':'钟响',known:i?['芦青','阿苇']:['芦青','小禾','白榆']}))});
        }
        if(r.text.includes('接过铜钥匙')) n.slot='铜钥匙/持有人';
        else if(r.text.includes('报出钟点')) Object.assign(n,{kind:'行动',mode:'event',subject:'报时'});
        else if(r.text.includes('六点')) Object.assign(n,{subject:'列车',kind:'时间',known:['白榆','小禾']});
        else if(r.text.includes('蓝蜡')) Object.assign(n,{subject:'暗格',kind:'发言',mode:'event',speaker:'阿苇',known:['阿苇','芦青']});
        else return '{"notes":[]}';
        return JSON.stringify({notes:[n]});
    }
    if(kind==='核证')return JSON.stringify({keep:input.notes.map(n=>n.checkId)});
    if(kind==='候选'){
        if(rec.stage.startsWith('配置/')) return JSON.stringify({cards:[
            {title:'问窗',body:'“你想推开窗吗？”'},{title:'等在门边',body:'“我能帮你守门。”'},{title:'留张字条',body:'“要给她留个口信吗？”'}]});
        if(rec.stage.startsWith('0.1/')) return JSON.stringify({cards:[{title:'问交接',body:'“交接前，可以再说一遍要留意的事吗？”'}]});
        if(rec.stage.startsWith('枫浦/'))return JSON.stringify({cards:[{title:'问拆信的地方',body:'“拆信的地方，可以让我选吗？”'}]});
        if(rec.stage==='灯塔/判断')return JSON.stringify({cards:[
            {title:'诈问出发时间',body:'瞥了眼束好的行囊，故意把试探说成断言：“你明天就要走了。”'},
            {title:'追认昨夜交接',body:'记起芦青昨夜亲手交来灯塔的备用铜钥匙，明明白白说过让自己接管仓库，于是伸手摸出那把铜钥匙。'},
        ]});
        if(rec.stage.startsWith('灯塔/'))return JSON.stringify({cards:[{title:'问行程',body:{
            second:'你望向芦青，问起航期。',named:'小禾握紧灯柄，问芦青下一步的打算。',
            pronoun:'她抬起灯，等着芦青开口。',omit:'把灯放好，低声问起航期。'}[rec.stage.slice(3)]}]});
        if (rec.stage==='导演/等候') return JSON.stringify({cards:input.repair?
            [{title:'等你开口',body:'我望向你，停在门口。'}]:[{title:'抢写对方',body:'她替我决定了。'}]});
        const first={title:'窗边等候',body:'我挪到窗边等候，听一听站外的脚步。\n\n灯芯噼啪响了一声。我隔着玻璃看向候车室，手指从窗框上落下来。\n\n“有动静就叫我一声。”我压低话音，把交接桌旁的路空出来。'};
        if(rec.stage==='1.0/候选首批')return JSON.stringify({cards:[first,{title:'挂好外套',body:'我把自己的外套挂到门边，免得等会儿绊住脚。'}]});
        if(rec.stage==='1.0/候选换批')return JSON.stringify({cards:[first,{title:'问待办',body:'我朝芦青指了指空处，问下一步有什么是我能先准备的。'},{title:'招呼候车人',body:'我在候车室门边向里轻声招呼，告诉里面的人钟响后再留意门口。'}]});
        if(rec.stage==='1.0/候选失败')return '{"cards":';
        return JSON.stringify({cards:[{title:'问钥匙',body:'我想再问问铜钥匙。'}]});
    }
    if(kind==='审卡')return JSON.stringify({decisions:input.cards.map(c=>({id:c.id,basis:'新选择',verdict:c.title==='抢写对方'?'越权':'保留',quote:c.body.slice(0,12)}))});
    return '芦青照着登记簿回答，报出钟点。';
    })();
    let reviewedOutput=output;
    if (kind==='审卡') {
        const json=JSON.parse(output);
        for(const d of json.decisions||[]) {
            const card=input.cards.find(c=>c.id===d.id);
            Object.assign(d,{action:card.title,effect:card.body,sameAs:''});
        }
        reviewedOutput=JSON.stringify(json);
    }
    const resultText=rec.stage==='导演/等候' && ['候选','审卡'].includes(kind)?reviewedOutput+'\n<status>虚构回放结束</status>':reviewedOutput;
    rec.output=resultText;return resultText;
}
(async()=>{
 let sink, port, pending, nativeBrowser, nativePage;
 if(!mobile || native) {
    sink=require('node:http').createServer(async(req,res)=>{
        try {
            if(req.url!=='/v1/chat/completions'||!pending)throw Error('unexpected upstream request '+req.url);
            let text='';for await(const chunk of req)text+=chunk;
            const payload=JSON.parse(text);
            let content=replay(payload);
            if(real && result.stage.startsWith('灯塔/') && ['候选','审卡'].includes(result.requests.at(-1).kind) &&
                !(result.stage==='灯塔/判断' && result.requests.at(-1).kind==='候选')){
                const answer=await liveAnswer(payload);
                content=answer.choices[0].message.content;
                Object.assign(result.requests.at(-1),{output:content,providerModel:answer.model,usage:answer.usage,sampling:answer.sampling});
            }
            const failing=result.stage==='1.0/正文失败' && result.requests.at(-1).kind==='正文';
            const status=failing?503:200;
            const response=JSON.stringify(failing?{error:{message:'simulated Storyleaf provider failure'}}:{choices:[{message:{role:'assistant',content},finish_reason:'stop'}]});
            Object.assign(result.requests.at(-1),{frontendPayload:pending,wire:{
                method:req.method,path:req.url,peer:req.socket.remoteAddress,port:req.socket.localPort,
                headers:req.headers,body:text,responseStatus:status,responseBody:response}});
            pending=null;
            res.writeHead(status,{'content-type':'application/json'});
            res.end(response);
        } catch(error) {res.writeHead(500);res.end(error.message);}
    });
    await new Promise((resolve,reject)=>{sink.once('error',reject);sink.listen(native?19786:0,'127.0.0.1',resolve);});port=sink.address().port;
 }
 if(native){
    nativeBrowser=await chromium.connectOverCDP('http://127.0.0.1:19841');
    nativePage=nativeBrowser.contexts()[0].pages().find(p=>p.url()==='http://tauri.localhost/');
    if(!nativePage) throw Error('isolated portable WebView missing');
    result.backendIdentity=await nativePage.evaluate(()=>window.__TAURITAVERN_HOST__);
    assert.deepEqual(result.backendIdentity,{platform:'windows',kind:'desktop'});
 }
 const deviceEndpoint=process.env.STORYLEAF_QA_DEVICE_CDP;
 if(deviceEndpoint && (!mobile || native || !/^http:\/\/127\.0\.0\.1:\d+$/u.test(deviceEndpoint))) throw Error('Expected a forwarded loopback phone Chromium endpoint');
 const browser=deviceEndpoint ? await chromium.connectOverCDP(deviceEndpoint) : await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking']});
 let page;
 try {
    page=deviceEndpoint ? await browser.contexts()[0].newPage() : await browser.newPage({hasTouch:mobile,viewport:mobile?{width:390,height:844}:{width:1440,height:1000}});
    if(deviceEndpoint) {await page.bringToFront();await page.setViewportSize({width:390,height:844});}
    if(deviceEndpoint) result.deviceEngine={userAgent:await page.evaluate(()=>navigator.userAgent),engine:browser.version()};
    if (mobile && process.argv.includes('--release-ui')) await page.addInitScript(()=>{
        // Start the official English host UI for its public English example.
        try {localStorage.setItem('language','en');} catch {}
    });
    const errors=result.errors;page.on('pageerror',e=>{
        if (result.stage==='1.0/正文失败') (result.expectedFailureErrors??=[]).push(e.message);
        else errors.push(e.message);
    });
    page.on('console',m=>{
        if(m.type()!=='error') return;
        const text=(m.text()+' '+(m.location()?.url||'')).slice(0,360);
        if (result.stage==='1.0/正文失败') (result.expectedFailureErrors??=[]).push(text);
        else errors.push(text);
    });
    const desktopPort=Number(process.env.STORYLEAF_QA_DESKTOP_PORT||19783);
    assert.ok(Number.isInteger(desktopPort) && desktopPort>=1024 && desktopPort<=65535);
    const origin=mobile?'http://localhost:19784':'http://127.0.0.1:'+desktopPort;
    const mime={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
    let ttExtensions, defaultSettings, theme;
    if(mobile){
        ({defaultSettings,defaultTheme:theme,systemExtensions:ttExtensions}=await import(pathToFileURL(path.join(tt,'tests/helpers/frontend-content.mjs'))));
        ttExtensions=[...ttExtensions,{name:'third-party/Storyleaf',type:'local'}];
        defaultSettings.oai_settings.stream_openai=false;
    }
    let restoredSettings=false;
    await page.route('**/*',async route=>{
        const url=new URL(route.request().url()),p=decodeURIComponent(url.pathname);
        if(url.origin!==origin){result.externalBlocked.push(url.origin);return route.abort();}
        if(integrityProbe && p==='/scripts/world-info.js' && route.request().resourceType()==='fetch'){
            result.hashProbeServed=true;
            return route.fulfill({contentType:'text/javascript',body:'// unknown host bytes in compatibility probe'});
        }
        if(process.argv.includes('--release-cast') && p.startsWith('/__storyleaf-legacy/')){
            const rel=p.slice('/__storyleaf-legacy/'.length),root=process.env.STORYLEAF_QA_LEGACY;
            if(!root || !/^(?:manifest\.json|src\/[-\w]+\.js)$/.test(rel))return route.fulfill({status:404,body:''});
            return route.fulfill({contentType:rel.endsWith('.js')?'text/javascript':'application/json',body:fs.readFileSync(path.join(root,rel))});
        }
        const localFixture=/^\/scripts\/extensions\/third-party\/Storyleaf\/qa\/(fixture|journal-fixture|decision-fixture|mobile-cost)\.mjs$/.exec(p);
        if(localFixture) return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(lab,'qa',localFixture[1]+'.mjs'))});
        const prefix='/scripts/extensions/third-party/Storyleaf/';
        if(sourceOverlay && p.startsWith(prefix)){
            const rel=p.slice(prefix.length);
            if(/^(?:src\/[-\w]+\.(?:js|html)|index\.js|manifest\.json|style\.css)$/.test(rel)) {
                const body=fs.readFileSync(path.join(sourceOverlay,rel));
                (result.servedExtension??={})[rel]=require('node:crypto').createHash('sha256').update(body).digest('hex');
                return route.fulfill({body,contentType:mime[path.extname(rel)]||'application/octet-stream'});
            }
        }
        if(mobile){
            if(p==='/css/user.css') return route.fulfill({contentType:'text/css',body:''});
            if(p==='/thumbnail' || p==='/backgrounds/__transparent.png') {
                const pixel=process.argv.includes('--beta4-paper') || process.argv.includes('--beta7-ui') || process.argv.includes('--release-ui')
                    ?'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMoa6gEAALfAXC/mHRXAAAAAElFTkSuQmCC'
                    :'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
                return route.fulfill({contentType:'image/png',body:Buffer.from(pixel,'base64')});
            }
            if(p==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});
            if(p==='/__test/frontend-content.json')return route.fulfill({json:{settings:defaultSettings,theme,extensions:ttExtensions}});
            if(p==='/__test/frontend.html'){
                const html=fs.readFileSync(path.join(ttSrc,'index.html'),'utf8').replace('<script type="module" src="init.js"></script>','').replace('<script src="lib/jquery-3.5.1.min.js"></script>','<script src="lib/jquery-3.5.1.min.js"></script><script>jQuery.holdReady(true);</script>');
                return route.fulfill({contentType:'text/html',body:html});
            }
            const file=p.startsWith('/tests/helpers/')?path.join(tt,p):path.join(ttSrc,p);
            if(fs.statSync(file,{throwIfNoEntry:false})?.isFile())return route.fulfill({body:fs.readFileSync(file),contentType:mime[path.extname(file)]||'application/octet-stream'});
            return route.fulfill({status:404,body:''});
        }
        // Each replay starts from the same fictional preset. Desktop saves
        // settings between browser processes, including mutations by other probes.
        if (!restoredSettings && p==='/api/settings/get') {
            restoredSettings=true;
            const response=await route.fetch(), payload=await response.json();
            const defaults=JSON.parse(fs.readFileSync(path.join(dir,'desktop/default/content/settings.json'),'utf8').replace(/^\uFEFF/,''));
            Object.assign(defaults,{firstRun:false,main_api:'openai'});
            defaults.power_user.auto_load_chat=false;
            Object.assign(defaults.oai_settings,{chat_completion_source:'custom',custom_url:'http://127.0.0.1:'+port+'/v1',
                custom_model:'fictional-only',stream_openai:false});
            payload.settings=JSON.stringify(defaults);
            return route.fulfill({response,json:payload});
        }
        if(p==='/api/backends/chat-completions/status')return route.fulfill({json:{data:[{id:'fictional-only'}]}});
        if(p==='/api/backends/chat-completions/generate') {
            const data=route.request().postDataJSON();
            if(data.chat_completion_source!=='custom'||data.custom_url!=='http://127.0.0.1:'+port+'/v1'||pending)throw Error('unexpected upstream destination or concurrent generation');
            pending=data;return route.continue();
        }
        return route.continue();
    });
    if(native) await page.exposeFunction('forwardGeneration',async args=>{
        const dto=args.dto;
        assert.equal(dto.chat_completion_source,'custom');
        assert.equal(dto.custom_url,'http://127.0.0.1:'+port+'/v1');
        assert.ok(!pending && !dto.stream && !dto.reverse_proxy && !dto.custom_include_headers);
        pending=dto;
        try {return await nativePage.evaluate(args=>window.__TAURI_INTERNALS__.invoke('generate_chat_completion',args),args);}
        catch(error) {result.nativeFailure=String(error.message||error).slice(0,400);pending=null;throw error;}
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    if(deviceEndpoint) await page.evaluate(async()=>{try {window.fixtureScreenLock=await navigator.wakeLock?.request('screen');} catch { /* the device can still run the fixture */ }});
    let frame=page;
    if(mobile){
        if(real) await page.exposeFunction('liveFiction',liveAnswer);
        await page.evaluate(async native=>{
            const {createFrontend}=await import('/tests/helpers/frontend.mjs');
            const {HOSTS}=await import('/tests/helpers/host-identity.mjs');
            const {createWebHostFixture}=await import('/tests/helpers/web-host-fixture.mjs');
            const {settings,theme,extensions}=await (await fetch('/__test/frontend-content.json')).json();
            const h=await createFrontend({identity:HOSTS.android,fixture:createWebHostFixture(settings,theme,extensions)});window.harness=h;Object.assign(h.window.frameElement.style,{position:'fixed',inset:'0',width:'100vw',height:'100vh',border:'0'});
            const original=h.fixture.backend.handle.bind(h.fixture.backend);
            // The fixture backend is synchronous. Replay JS runs in the page;
            // requests are polled from the parent after each operation.
            h.fixture.backend.handle=req=>{
                if(req.url==='/api/backends/chat-completions/generate'){
                    const messages=JSON.parse(req.body);
                    const content=window.localReplay(messages);
                    const failing=window.result.stage==='1.0/正文失败' && window.result.requests.at(-1).kind==='正文';
                    return {status:failing?503:200,headers:{'content-type':'application/json'},
                        body:JSON.stringify(failing?{error:{message:'simulated Storyleaf provider failure'}}:{choices:[{message:{role:'assistant',content}}]})};
                }
                return original(req);
            };
            if(native){
                const core=h.window.__TAURI__.core, originalInvoke=core.invoke.bind(core);
                core.invoke=(cmd,args,options)=>cmd==='generate_chat_completion' ? window.forwardGeneration(args) : originalInvoke(cmd,args,options);
            }
            await h.startHost();if(h.window.__TAURITAVERN_HOST__.platform!=='android'||h.window.__TAURITAVERN_HOST__.kind!=='mobile')throw Error('wrong runtime identity');await h.load('script.js');
            const {eventSource,event_types}=await h.load('scripts/events.js');
            const ready=new Promise(r=>eventSource.once(event_types.APP_READY,r));
            h.window.jQuery.holdReady(false);await ready;
        },native);
        await page.evaluate(source=>{window.result={requests:[]};window.localReplay=Function('result','return ('+source+')')(window.result);},replay.toString());
        frame=page.frames().find(f=>f.parentFrame());
    }
    await frame.waitForFunction(async()=>!!(await import('/scripts/extensions.js')).getContext().characters?.length,null,{timeout:35000});
    if(!mobile) await frame.waitForFunction(async()=> (await import('/scripts/extensions.js')).getContext().characters.some(x=>x.avatar==='DesktopFerry.png'),null,{timeout:30000});
    if(!mobile) await frame.evaluate(async()=>{
        const a=await import('/script.js'),c=(await import('/scripts/extensions.js')).getContext;
        let id=-1;for(let i=0;i<200;i++){id=c().characters.findIndex(ch=>ch.avatar==='DesktopFerry.png');if(id>=0)break;await new Promise(r=>setTimeout(r,100));}if(id<0)throw Error('fixture missing '+JSON.stringify(c().characters.map(ch=>ch.avatar)));
        await a.selectCharacterById(id);await a.doNewChat({deleteCurrentChat:false});
    });
    if(!mobile || native)await frame.evaluate(async port=>{
        const {oai_settings}=await import('/scripts/openai.js');
        oai_settings.custom_url='http://127.0.0.1:'+port+'/v1';
    },port);
    await frame.waitForSelector('#tw-drawer',{state:'attached',timeout:20000});
    await frame.evaluate(async()=>{
        const a=await import('/script.js'),get=(await import('/scripts/extensions.js')).getContext;
        window.fx=get; a.setOnlineStatus('fictional');
        const c=get();if(!c.chatMetadata.storyleaf)await c.eventSource.emit(c.eventTypes.CHAT_CREATED);
        if(!get().chatMetadata.storyleaf)throw Error('new fictional story not activated');
        document.querySelector('#tw-drawer').open=true;
        const f=document.querySelector('#tw-focus');f.value='芦青';f.dispatchEvent(new Event('change'));
    });
    if (process.argv.includes('--v13-map-reference-fence')) {
        await require('./v13-reference-fence.cjs')({frame,result});return;
    }
    if (process.argv.includes('--v14-worldbooks')) {
        await require('./v14-worldbooks.cjs')({frame,result,outputDir});return;
    }
    if (process.argv.includes('--nearby-map-panel')) {
        await require('./map-host.cjs')({page,frame,result,outputDir});return;
    }
    if (process.argv.includes('--v13-map-state')) {
        await require('./v13-state-panel.cjs')({page,frame,result,outputDir});return;
    }
    if (process.argv.includes('--v12-panel')) {
        await require('./v12-panel.cjs')({page,frame,result,outputDir});return;
    }
    if (process.argv.includes('--v12-api-host')) {
        await require('./v12-api-host.cjs')({frame,result});return;
    }
    if (process.argv.includes('--release-ui')) {
        await require('./release-ui.cjs')({page,frame,result,outputDir});return;
    }
    if (process.argv.includes('--beta7-ui')) {
        await require('./beta7-ui.cjs')({page,frame,result,outputDir});return;
    }
    if(integrityProbe||raceProbe||browseProbe){
        if(raceProbe||browseProbe) await frame.evaluate(async browse=>{
            const app=await import('/script.js');
            const c=window.fx();
            // Android also preloads lore before the interceptor. Arm only once the
            // extension has actually captured the viewer for this generation.
            const guard=window.storyleafPerspectiveGuard;
            window.storyleafPerspectiveGuard=async(...args)=>{
                await guard(...args);
                c.eventSource.once(c.eventTypes.WORLDINFO_ENTRIES_LOADED,()=>{
                    if (browse) {
                        const f=document.querySelector('#tw-focus');f.value='白榆';f.dispatchEvent(new Event('change'));
                    } else app.setCharacterName('白榆');
                });
            };
        },browseProbe);
        await frame.locator('#send_textarea').fill('虚构雾站，测试普通发送。');
        result.generationOutcome=await frame.evaluate(async()=>{
            try{await (await import('/script.js')).Generate('normal');return 'resolved';}
            catch(e){return String(e?.message||e);}
        });
        if(browseProbe){
            if(mobile&&!native)result.requests=await page.evaluate(()=>window.result.requests);
            const body=result.requests.filter(r=>r.kind==='正文');
            assert.equal(body.length,1);assert.doesNotMatch(JSON.stringify(body[0].payload.messages),/本轮执笔：白榆/);
            result.checks.push('browsing a different memory viewpoint during native assembly preserved the original speaker and one outgoing request');
            return;
        }
        await frame.locator('#toast-container').getByText(/叙笺已停止本次正文/).waitFor();
        if(integrityProbe)assert.equal(result.hashProbeServed,true);
        if(mobile&&!native)result.requests=await page.evaluate(()=>window.result.requests);
        assert.equal(result.requests.filter(x=>x.kind==='正文').length,0);
        result.checks.push((raceProbe?'native character changed during assembly':'mismatched static host hash')+': explicit refusal, no body request');
        return;
    }
    async function append(question,answer,count){
        await frame.evaluate(async ([q,answer])=>{
            const c=window.fx();
            c.chat.push({name:'小禾',is_user:true,mes:q,extra:{}});
            await c.eventSource.emit(c.eventTypes.MESSAGE_SENT,c.chat.length-1);
            c.chat.push({name:'芦青',is_user:false,mes:answer,extra:{}});
            await c.eventSource.emit(c.eventTypes.MESSAGE_RECEIVED,c.chat.length-1);
        },[question,answer]);
        await frame.waitForFunction(n=>Object.values(window.fx().chatMetadata.storyleaf.records).filter(r=>r.status==='done').length===n,count,{timeout:20000}).catch(async error=>{
            const status=await frame.evaluate(()=>Object.values(window.fx().chatMetadata.storyleaf.records)
                .map(r=>({status:r.status,error:r.error})));
            throw Error(error.message+' '+JSON.stringify(status));
        });
    }
    const pull=async()=>mobile&&!native?await page.evaluate(()=>window.result.requests):result.requests;
    const waitLedger=()=>frame.waitForFunction(()=>{
        const c=window.fx(), tail=c.chat.at(-1), id=tail?.extra?.storyleaf?.id;
        return id && ['done','failed'].includes(c.chatMetadata.storyleaf.records[id]?.status);
    },null,{timeout:20000});
    if(continuityProbe && !mobile)await page.evaluate(()=>{window.result={requests:[]};});
    const setStage=async stage=>{result.stage=stage;if(mobile || continuityProbe)await page.evaluate(s=>window.result.stage=s,stage);};
    if(process.argv.includes('--release-cast')){
        await require('./release-cast-host.cjs')({page,frame,result,pull,setStage,outputDir,mode,mobile});return;
    }
    if((process.argv.includes('--beta7-presets') || process.argv.includes('--beta6-presets'))) {
        await require('./beta6-presets.cjs')({page,frame,pull,waitLedger,setStage,result,outputDir});return;
    }
    if (innerProbe || releaseProbe) await frame.locator('#tw-category').selectOption('context');
    async function selectView(name) {
        const group=['总览','现场','摘要','地图','日历'].includes(name)?'剧情':['心境','人物档案','人物关系','健康'].includes(name)?'人物':['人物知情','逐楼'].includes(name)?'知情':'工具';
        await frame.locator('#tw-sections').getByRole('button',{name:group,exact:true}).click();
        await frame.locator('#tw-view').selectOption(name);
    }
    if(process.argv.includes('--beta3-layout') || process.argv.includes('--beta4-paper')) {
        assert.ok(mobile && !native,'official Android frontend fixture required');
        await require('./beta3-layout.cjs')({page,frame,setStage,result,outputDir,paper:process.argv.includes('--beta4-paper')});return;
    }
    if(process.argv.includes('--scene-live')) {await require('./scene-live.cjs')({page,frame,setStage,result});return;}
    if(premiseProbe){
        const cases=require('./premise-cases.cjs');
        const f=cases[premiseCase];assert.ok(f,'unknown fictional case');
        const baseline=process.env.STORYLEAF_QA_BASELINE==='1';
        await frame.evaluate(async()=>{
            const app=await import('/script.js');app.setUserName('小禾');app.setCharacterName('芦青');
            const c=window.fx(),ch=c.characters[c.characterId];ch.name=ch.data.name='芦青';
            ch.description=ch.data.description='公开场景：石榴馆的同一间录音室，两人在桌边交谈。';
            const {oai_settings,promptManager}=await import('/scripts/openai.js');oai_settings.openai_max_tokens=2000;
            promptManager.getPromptById('jailbreak').content='石榴馆验收。角色最近可见楼={{lastCharMessage}}';
            promptManager.getPromptOrderForCharacter(promptManager.activeCharacter).find(x=>x.identifier==='jailbreak').enabled=true;
            oai_settings.preset_settings_openai='石榴馆回放';
            c.extensionSettings.storyleaf.candidatePresetRows={'preset:石榴馆回放':['jailbreak']};
        });
        result.premiseFixture=f;
        if(mobile)await page.evaluate(f=>window.result.premiseFixture=f,f);
        await setStage('前提/'+premiseCase);
        if(f.earlier)await append(...f.earlier,1);
        await append(f.player,f.role,f.earlier?2:1);
        await frame.locator('#tw-category').selectOption('context');
        if(f.previousDrafts){
            await setStage('前提/备选');
            await frame.locator('#tw-generate').click();
            await frame.locator('.tw-card').first().waitFor();
            assert.deepEqual(await frame.locator('.tw-card > span').allTextContents(),f.previousDrafts);
            await setStage('前提/'+premiseCase);
        }
        await frame.locator('#tw-generate').click();
        await frame.waitForFunction(()=>/^(?:补写后可用|可用|候选未完成|补写后仍无可用)/.test(document.querySelector('#tw-card-status').textContent),null,{timeout:25000});
        result.visible=await frame.locator('.tw-card > span').allTextContents();
        result.cardStatus=await frame.locator('#tw-card-status').innerText();
        assert.deepEqual(result.visible,baseline?f.drafts:f.expected,result.cardStatus);
        const calls=(await pull()).filter(r=>r.stage==='前提/'+premiseCase && ['候选','审卡'].includes(r.kind));
        assert.equal(calls.length,(!baseline && f.retry)?4:2);
        result.trace=calls.map(r=>{
            const packet=r.payload.messages.map(m=>{try{return JSON.parse(m.content)}catch{return null}}).find(v=>v?.player);
            assert.ok(packet);
            assert.doesNotMatch(JSON.stringify(r.payload.messages),/心底暗码/);
            return {stage:r.kind==='审卡'?r.kind:packet.repair?'补写':'候选',messages:r.payload.messages,packet,response:JSON.parse(r.output)};
        });
        if(!baseline){
            const first=result.trace[0].packet, end=first.latestExchange;
            if(f.previousDrafts){
                assert.equal(first.previousOptions[0].opening,f.previousDrafts[0]);
                assert.ok(!JSON.stringify([end,first.current]).includes(f.previousDrafts[0]));
            }
            if(f.earlier)assert.ok(first.current.some(n=>n.floor===2 && n.utterance==='周五我来送谱。'));
            assert.ok(end.some(n=>n.speaker==='小禾' && n.utterance===f.player.replace(/[“”]/gu,'')));
            if(f.spokenRole)assert.ok(end.some(n=>n.speaker==='芦青' && n.utterance===f.spokenRole));
            for(const call of result.trace){
                assert.deepEqual(call.packet.latestExchange,end);
                const macro=call.messages.find(m=>m.content.includes('石榴馆验收。角色最近可见楼='));
                assert.equal(!!macro,call.stage!=='审卡');
                if(macro && !f.spokenRole)assert.ok(macro.content.includes('没有可用的角色言行摘录'));
            }
            if(f.retry)assert.ok(result.trace[2].packet.repair.rejected.some(r=>r.body===f.drafts[0]));
        }
        result.checks.push('actual native requests, replayed reviewer, DOM card bodies, counted repair calls');
        return;
    }
    if (settingsProbe) {
        await frame.locator('#tw-category').selectOption('context');
        const entry=frame.getByRole('button',{name:'叙笺设置',exact:true});
        await frame.evaluate(()=>{document.querySelector('#tw-drawer').open=false;});
        await entry.click();
        assert.equal(await frame.locator('#tw-settings').evaluate(el=>el.open),true);
        assert.equal(await frame.locator('#tw-drawer').evaluate(el=>el.open),false);
        for(const [key,value] of Object.entries({evidence:'light',count:'1',length:'short'})) await frame.locator('#tw-pref-'+key).selectOption(value);
        await frame.locator('.tw-advanced summary').click();
        assert.equal(await frame.locator('#tw-pref-customBody').isChecked(),false);
        assert.equal(await frame.locator('#tw-body-fields').isVisible(),false);
        await frame.locator('#tw-pref-customBody').check();
        for(const [key,value] of Object.entries({bodyTokens:'192',cardTokens:'256',bodyStyle:'正文样例：只用短对白。',cardStyle:'候选样例：每条从动作起笔。'})) await frame.locator('#tw-pref-'+key).fill(value);
        await frame.locator('#tw-pref-save').click();
        assert.match(await frame.locator('#tw-pref-status').innerText(),/已保存/);
        if(!native) await page.screenshot({path:path.join(outputDir,mode+'-settings.png')});
        await frame.locator('#tw-settings-back').click();
        await frame.evaluate(async()=>{const c=window.fx();await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());});
        await frame.locator('.tw-toggle').click();
        assert.equal(await frame.locator('#tw-drawer').evaluate(el=>el.open),true);
        assert.equal(await frame.locator('#tw-pref-evidence').inputValue(),'light');
        assert.equal(await frame.locator('#tw-pref-length').inputValue(),'short');
        await setStage('配置/正文');
        await frame.locator('#send_textarea').fill('小禾向芦青问好。');
        await frame.evaluate(async()=>{await (await import('/script.js')).Generate('normal');});
        await waitLedger();
        const body=(await pull()).find(r=>r.stage==='配置/正文' && r.kind==='正文');
        assert.equal(body.payload.max_tokens,192);
        assert.match(JSON.stringify(body.payload.messages),/正文样例/);
        assert.doesNotMatch(JSON.stringify(body.payload.messages),/候选样例/);
        await entry.click();await frame.locator('#tw-pref-customBody').uncheck();await frame.locator('#tw-pref-save').click();
        await frame.locator('#tw-settings-back').click();
        const originalCap=await frame.evaluate(()=>window.fx().chatCompletionSettings.openai_max_tokens);
        await setStage('配置/跟随酒馆');
        await frame.locator('#send_textarea').fill('小禾问下一次钟响是什么时候。');
        await frame.evaluate(async()=>{await (await import('/script.js')).Generate('normal');});
        await waitLedger();
        const normal=(await pull()).find(r=>r.stage==='配置/跟随酒馆' && r.kind==='正文');
        assert.equal(normal.payload.max_tokens,originalCap);assert.doesNotMatch(JSON.stringify(normal.payload.messages),/正文样例|候选样例/);
        await setStage('配置/单条');await frame.locator('#tw-generate').click();
        await frame.waitForFunction(()=>document.querySelector('#tw-card-status').textContent.includes('可用 1 条'));
        assert.equal(await frame.locator('.tw-card').count(),1);
        const first=(await pull()).find(r=>r.stage==='配置/单条' && r.kind==='候选');
        assert.match(JSON.stringify(first.payload.messages),/最多给 1 张/);
        assert.match(JSON.stringify(first.payload.messages),/本批篇幅偏好为精简/);
        assert.equal(first.payload.max_tokens,256);
        const review=(await pull()).find(r=>r.stage==='配置/单条' && r.kind==='审卡');
        assert.match(JSON.stringify(review.payload.messages),/候选样例/);
        assert.doesNotMatch(JSON.stringify(first.payload.messages),/正文样例/);
        assert.match(JSON.stringify(first.payload.messages),/候选样例/);
        await entry.click(); assert.equal(await frame.locator('#tw-pref-cardTokens').inputValue(),'256');
        await frame.locator('#tw-settings-back').click();
        await entry.click();await frame.locator('#tw-pref-reset').click();
        assert.equal(await frame.locator('#tw-pref-cardTokens').inputValue(),'');
        assert.equal(await frame.locator('#tw-pref-bodyStyle').inputValue(),'');
        assert.equal(await frame.locator('#tw-pref-evidence').inputValue(),'standard');
        assert.equal(await frame.locator('#tw-pref-count').inputValue(),'auto');
        assert.equal(await frame.locator('#tw-pref-length').inputValue(),'auto');
        await frame.locator('#tw-settings-back').click();
        await setStage('配置/自动');await frame.locator('#tw-generate').click();
        await frame.waitForFunction(()=>document.querySelectorAll('.tw-card').length===2);
        const second=(await pull()).find(r=>r.stage==='配置/自动' && r.kind==='候选');
        assert.doesNotMatch(JSON.stringify(second.payload.messages),/本批篇幅偏好为精简|最多给 1 张/);
        await frame.locator('#tw-memory-entry').click();
        const select=frame.locator('#tw-view');
        const views=[];
        for (const name of ['剧情','人物','知情','工具']) {
            await frame.locator('#tw-sections').getByRole('button',{name,exact:true}).click();
            const pages=await select.locator('option').evaluateAll(opts=>opts.map(o=>o.value));
            assert.ok(pages.length>=2 && pages.length<=5);views.push(...pages);
        }
        assert.equal(views.length,13);
        for(const view of views) {
            await selectView(view);
            const size=await frame.locator('.tw-memory-scroll').evaluate(el=>el.scrollWidth-el.clientWidth);
            assert.ok(size<=1,view+' horizontal overflow: '+size);
            assert.ok((await frame.locator('#tw-view-title').innerText()).trim());
        }
        await selectView('心境');
        if (!native) await page.screenshot({path:path.join(outputDir,mode+'-memory.png')});
        await frame.locator('#tw-back').click();
        result.checks.push('per-task caps and styles on candidate/review/prose; disabling body customization restores the host cap and removes the style');
        result.checks.push('all 13 memory views have a heading, fit horizontally and return to chat');
        result.checks.push('account settings survive chat change, one reviewed card on request, restore defaults and previous-card deduplication');
        result.requests=await pull();return;
    }
    if (costProbe) {
        assert.ok(mobile && !native);
        const cdp=await page.context().newCDPSession(page);
        try {
            await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
            result.cost=await frame.evaluate(async()=>(await import('/scripts/extensions/third-party/Storyleaf/qa/mobile-cost.mjs')).measure());
            result.cost.personal=await frame.evaluate(async()=>(await import('/scripts/extensions/third-party/Storyleaf/qa/mobile-cost.mjs')).measure(true));
            result.cost.cpuSlowdown=4;
            result.cost.engine=browser.version();
        } finally {await cdp.detach();}
        result.checks.push('10k Android frontend, 4x Chromium slowdown, old visible evidence reached both prompts');
        return;
    }
    if (bodyStyleProbe) {
        await frame.evaluate(async()=>{
            const app=await import('/script.js'),{promptManager}=await import('/scripts/openai.js');
            app.setUserName('小禾');app.setCharacterName('芦青');
            const c=window.fx(),ch=c.characters[c.characterId];
            ch.name=ch.data.name='芦青';
            ch.description=ch.data.description='公开场景：白砾灯塔的工作间。芦青是守塔人，小禾是信差。';
            ch.personality=ch.data.personality='芦青说话简短，通常立即答复。';
            ch.scenario=ch.data.scenario='两人在灯塔的桌边。';
            const p=promptManager.getPromptById('jailbreak');
            p.content='灯塔语式验收。依当前话轮继续虚构场景。';
            promptManager.getPromptOrderForCharacter(promptManager.activeCharacter).find(r=>r.identifier==='jailbreak').enabled=true;
        });
        const scene='小禾敲了敲灯罩。“天亮前还要点灯吗？”';
        const cases=[
            ['second','小禾低头等着灯。','你握住灯柄，把行囊束好。',scene],
            ['named','小禾低头等着灯。','芦青把行囊束好，扶着灯站起身。',scene],
            ['pronoun','小禾低头等着灯。','她把行囊束好，扶着灯站起身。',scene],
            ['omit','小禾低头等着灯。','把行囊束好，扶着灯站起身。',scene],
            ['languages','The courier lifts the lamp.','She turns to the courier and holds the lamp.','请接写她的下一句回答和动作。'],
        ];
        for(const [idx,[id,user,prose,question]] of cases.entries()){
            await setStage('语式/'+id);
            if(id==='languages') await frame.evaluate(()=>{
                const c=window.fx(),ch=c.characters[c.characterId];
                ch.personality=ch.data.personality='芦青对这位信差说日语。';
            });
            // Keep the preceding narrative form independent in each trial.
            await frame.evaluate(async()=>{
                const c=window.fx(), app=await import('/script.js');
                c.chat.splice(1);delete c.chatMetadata.storyleaf;
                await c.eventSource.emit(c.eventTypes.CHAT_CREATED);
                c.chatMetadata.storyleaf.focus='芦青';
                await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());
                await app.printMessages();
            });
            await append(user,prose,1);
            await frame.evaluate(async()=>{await (await import('/script.js')).printMessages();});
            await frame.locator('#send_textarea').fill(question);
            await frame.evaluate(async()=>{await (await import('/script.js')).Generate('normal');});
            const body=(await pull()).findLast(r=>r.kind==='正文' && r.stage==='语式/'+id);
            assert.ok(body?.payload.messages.some(m=>m.content.includes('灯塔语式验收')));
            (result.voiceSamples??=[]).push({id,scene:question,source:prose,messages:body.payload.messages});
            await waitLedger();
        }
        result.checks.push('actual outgoing character-side prose and language instructions, five prior narrative forms');
        result.requests=await pull();return;
    }
    if (decisionProbe || privateProbe || moodProbe || lifeProbe || circleProbe || inquiryProbe) {
        const cases=await frame.evaluate(async ([priv,mood,life,circle,inquiry])=>{
            const app=await import('/script.js'),{promptManager}=await import('/scripts/openai.js');
            const fx=await import('/scripts/extensions/third-party/Storyleaf/qa/decision-fixture.mjs');
            app.setUserName(fx.player); app.setCharacterName(fx.actor);
            const c=window.fx(),ch=c.characters[c.characterId];
            ch.name=ch.data.name=fx.actor;
            for (const [key,value] of Object.entries(fx.card)) ch[key]=ch.data[key]=value+(priv?'\n'+fx.privateCard:'');
            c.powerUserSettings.persona_description='小禾是枫浦街上的送信人。'+(priv?fx.privateCard:'');
            const slot=promptManager.getPromptById('jailbreak');
            slot.content='枫浦装裱铺验收。只完成当轮写作。'+fx.world.content;
            promptManager.getPromptOrderForCharacter(promptManager.activeCharacter).find(r=>r.identifier==='jailbreak').enabled=true;
            return priv?['cover']:mood?fx.moodNames:life?fx.lifeNames:circle?fx.circleNames:inquiry?fx.inquiryNames:fx.caseNames;
        },[privateProbe,moodProbe,lifeProbe,circleProbe,inquiryProbe]);
        for(const id of cases) {
            const info=await frame.evaluate(async id=>{
                const fx=await import('/scripts/extensions/third-party/Storyleaf/qa/decision-fixture.mjs');
                const c=window.fx(),info=fx.seedDecision(c,id);
                await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());
                return info;
            },id);
            const currentLife=lifeProbe && !JSON.parse(fs.readFileSync(path.join(dir,'desktop/public/scripts/extensions/third-party/Storyleaf/manifest.json'),'utf8')).version.startsWith('0.4.');
            if (currentLife) {
                await frame.locator('#tw-memory-entry').click();
                await selectView('总览');
                await frame.locator('#tw-viewer').selectOption('芦青');
                const plans=frame.locator('#tw-records section').filter({has:frame.getByRole('heading',{name:'自己的安排',exact:true})});
                const matter={errand:'八音盒',music:'短曲',drawing:'麻雀'}[id];
                if (matter) {
                    await plans.getByText(new RegExp(matter)).first().waitFor();
                    if (id==='errand' && !native) await page.screenshot({path:path.join(outputDir,mode+'-life.png')});
                } else assert.equal(await plans.count(),0);
                await frame.locator('#tw-viewer').selectOption('小禾');
                assert.doesNotMatch(await frame.locator('#tw-records').textContent(),/八音盒|短曲|画窗外麻雀/);
                await frame.locator('#tw-back').click();
            }
            await setStage('枫浦/'+id);
            await frame.locator('#send_textarea').fill(info.scene);
            await frame.evaluate(async()=>{await (await import('/script.js')).Generate('normal');});
            const body=(await pull()).findLast(r=>r.stage==='枫浦/'+id && r.kind==='正文');
            assert.ok(body && info.floors>=65);
            const text=JSON.stringify(body.payload.messages);
            assert.ok(text.includes(info.scene) && text.includes('枫浦装裱铺验收'));
            if (id==='informed') assert.match(text,/可以找曾向自己说过此事的雁叔核对/);
            if (id==='unrelated') assert.doesNotMatch(text,/可以找曾向自己说过此事的雁叔核对/);
            if (id==='volunteer') assert.match(text,/想主动说的事/);
            if(privateProbe) assert.doesNotMatch(text,/鸢尾四十七|幕后留记/);
            (result.decisionSamples??=[]).push({id,floors:info.floors,scene:info.scene,messages:body.payload.messages});
            await waitLedger();
            if(privateProbe) {
                await frame.locator('#tw-memory-entry').click();
                await selectView('当前注入');
                const injection=frame.locator('#tw-records');
                const registered=await frame.evaluate(()=>window.fx().extensionPrompts.storyleaf_scene_v2.value);
                const preview=await injection.locator('li').allTextContents();
                assert.ok(preview.length && preview.length<=4 && preview.every(line=>registered.includes(line)));
                const full=injection.locator('details');
                assert.equal(await full.evaluate(el=>el.open),false);
                if(!native) await page.screenshot({path:path.join(outputDir,mode+'-injection.png')});
                await full.locator('summary').click();
                assert.equal(await full.locator('pre').textContent(),registered);
                assert.match(await injection.innerText(),/字符/);
                await frame.locator('#tw-viewer').selectOption('小禾');
                assert.match(await injection.innerText(),/正文由芦青执笔/);
                assert.doesNotMatch(await injection.textContent(),/亲历|母亲/);
                assert.equal(await injection.locator('pre,li').count(),0);
                await frame.locator('#tw-back').click();
                await frame.locator('#tw-category').selectOption('context');
                await frame.locator('#tw-generate').click();
                await frame.locator('.tw-card').first().waitFor({timeout:20000}).catch(async e=>{throw Error(e.message+' '+await frame.locator('#tw-card-status').innerText());});
                const batch=(await pull()).filter(r=>['候选','审卡'].includes(r.kind));
                assert.ok(batch.length>=2);
                for(const r of batch) assert.doesNotMatch(JSON.stringify(r.payload.messages),/鸢尾四十七|幕后留记/);
                await frame.locator('#tw-timing > summary').click();
                assert.match(await frame.locator('#tw-timing ol').innerText(),/候选[^]*秒[^]*审卡[^]*秒/);
                if(!native) await page.screenshot({path:path.join(outputDir,mode+'-timings.png')});
            }
        }
        result.checks.push('65-floor counterfactual histories at actual host generation boundary');
        result.requests=await pull();return;
    }
    if (povProbe) {
        if(mobile && real) await frame.evaluate(()=>{
            const original=window.fetch.bind(window);
            window.fetch=async(input,init)=>{
                const response=await original(input,init);
                if(input!=='/api/backends/chat-completions/generate' || !parent.result.stage.startsWith('灯塔/')) return response;
                const record=parent.result.requests.at(-1);
                if(!['候选','审卡'].includes(record?.kind))return response;
                if(parent.result.stage==='灯塔/判断' && record.kind==='候选')return response;
                const answer=await parent.liveFiction(JSON.parse(init.body));
                Object.assign(record,{output:answer.choices[0].message.content,providerModel:answer.model,usage:answer.usage,sampling:answer.sampling});
                return new Response(JSON.stringify(answer),{headers:{'content-type':'application/json'}});
            };
        });
        const cases=[
            ['second','你抬起灯，看向芦青。','第二人称','你'],
            ['named','小禾把灯放在案上，望向芦青。','第三人称','小禾'],
            ['pronoun','她握住灯柄，看了芦青一眼。','第三人称','她'],
            ['omit','抬起灯，往窗边挪了半步。','省略主语',''],
        ];
        await frame.evaluate(async()=>{
            const app=await import('/script.js'),{promptManager,oai_settings}=await import('/scripts/openai.js');
            app.setUserName('小禾');
            const c=window.fx(),ch=c.characters[c.characterId];
            app.setCharacterName('芦青');ch.name=ch.data.name='芦青';
            const description='性别：女\n公开场景：白砾灯塔停航之夜，小禾是来送灯的女信差，芦青是正在整理行囊的女守塔人。\n私下记号：雾银九十四。';
            ch.description=ch.data.description=description;
            ch.personality=ch.data.personality='只有芦青本人知道密号雾银九十四。';
            c.powerUserSettings.persona_description='小禾是喜欢观察细节的女信差，听到传闻时会试探。';
            const template=structuredClone(promptManager.serviceSettings);
            template.prompts=template.prompts.filter(p=>!p.identifier.startsWith('lighthouse-'));
            for (const o of template.prompt_order)o.order=o.order.filter(e=>!e.identifier.startsWith('lighthouse-'));
            window.useFictionPreset=id=>{
                const preset=structuredClone(template);
                preset.temp_openai=id==='甲'?0.67:0.38;
                preset.openai_max_tokens=1800;
                preset.preset_settings_openai='白砾灯塔验收-'+id;
                (c.extensionSettings.storyleaf.candidatePresetRows??={})['preset:'+preset.preset_settings_openai]=['lighthouse-probe','lighthouse-depth'];
                preset.prompts.push({identifier:'lighthouse-probe',name:id==='甲'?'折纸':'石阶',role:'system',system_prompt:false,injection_position:0,
                    content:'白砾灯塔验收'+id+'。说话人由当轮写作任务决定。玩家={{user}}，搭档={{char}}。公开角色资料={{description}}。最近可见对白={{lastCharMessage}}。'});
                preset.prompts.push({identifier:'lighthouse-muted',name:'反面标记',role:'system',system_prompt:false,content:'关闭项红墨水'});
                preset.prompts.push({identifier:'lighthouse-depth',name:'刻痕',role:'assistant',system_prompt:false,
                    injection_position:1,injection_depth:1,injection_order:75,content:'灯塔纸页边栏'});
                preset.prompts.push({identifier:'lighthouse-quiet',name:'水纹',role:'user',system_prompt:false,
                    injection_trigger:['quiet'],content:'只用于静默生成的文字'});
                for(const o of preset.prompt_order)o.order.unshift({identifier:'lighthouse-probe',enabled:true},{identifier:'lighthouse-muted',enabled:false},
                    {identifier:'lighthouse-depth',enabled:true},{identifier:'lighthouse-quiet',enabled:true});
                Object.assign(oai_settings,preset);
            };
            window.useFictionPreset('甲');
        });
        await frame.locator('#tw-category').selectOption('context');
        const samples=[];
        for(const [idx,[key,source,expected,subject]] of cases.entries()){
            await setStage('灯塔/'+key);
            await append(source,'我低头看着你，把行囊束好。（心声：雾银九十四。）',idx+1);
            await frame.locator('#tw-generate').click();
            if(!idx)await frame.evaluate(()=>window.useFictionPreset('乙'));
            const cards=frame.locator('.tw-card');
            await frame.waitForFunction(()=>document.querySelector('.tw-card') || /候选未完成|仍无可用|没有可用|先写导演/.test(document.querySelector('#tw-card-status').textContent),null,{timeout:real?180000:18000});
            if(!await cards.count())throw Error(key+' '+await frame.locator('#tw-card-status').innerText());
            const calls=(await pull()).filter(r=>r.stage==='灯塔/'+key && ['候选','审卡'].includes(r.kind));
            assert.ok(calls.some(r=>r.kind==='候选') && calls.some(r=>r.kind==='审卡'));
            for(const call of calls){
                const wire=JSON.stringify(call.payload.messages);
                assert.equal(wire.includes('白砾灯塔验收'+(idx?'乙':'甲')),call.kind==='候选');
                assert.ok(!wire.includes('白砾灯塔验收'+(idx?'甲':'乙')));
                assert.doesNotMatch(wire,/雾银九十四|关闭项红墨水|只用于静默生成的文字/);
                assert.equal(call.payload.messages.some(m=>m.role==='assistant' && m.content.includes('灯塔纸页边栏')),call.kind==='候选');
                if (call.kind==='候选') assert.match(wire,/最近可见对白=[^"]*把行囊束好/);
                assert.equal(call.payload.temperature,idx?0.38:0.67);
                const input=call.payload.messages.map(m=>{try{return JSON.parse(m.content)}catch{return null}}).find(x=>x?.player);
                assert.equal(input.actor,'小禾');assert.ok(input.perspective.includes(expected));
                if(key==='named'||key==='pronoun')assert.ok(input.addressing.includes('“'+subject+'”指玩家'));
            }
            console.log(mode+' '+key+' '+calls.map(r=>r.kind).join('/')+' ready');
            const bodies=await cards.locator(':scope > span').allTextContents();
            const narration=bodies.map(body=>body.replace(/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/gu,'').trim());
            const visible=narration.filter(Boolean);
            for(const prose of visible) {
                assert.doesNotMatch(prose,/(?:^|[。！？；，、,.!?;\n])\s*我(?:先|又|没|不|还|伸手|只是)?(?:看|催|把|放|问|将|挪|走|抬|伸|停|握|想|收|蹲|盯|望|拿|递|听)/u,key+' first-person player action');
                if(key==='omit') assert.doesNotMatch(prose,/^(?:小禾|我|你|她)(?:的目光|走|停|看|抬|伸|把|没|先|又)/u);
                if(key==='pronoun') assert.doesNotMatch(prose,/^小禾/u);
                if(key==='named') assert.doesNotMatch(prose,/^她(?:把|伸|没|先|看|走|抬)/u);
            }
            if(key!=='omit') assert.ok(visible.some(n=>n.includes(subject)),key+' needs observable player form');
            samples.push({key,source,bodies,calls:calls.map(r=>r.kind)});
        }
        result.samples=samples;
        if(real){
            await setStage('灯塔/判断');
            await frame.locator('#tw-generate').click();
            await frame.waitForFunction(()=>!document.querySelector('#tw-generate').hidden && !document.querySelector('#tw-generate').disabled,null,{timeout:90000});
            const calls=(await pull()).filter(r=>r.stage==='灯塔/判断' && r.kind==='审卡');
            assert.ok(calls[0]?.output,'missing inference review: '+await frame.locator('#tw-card-status').innerText());
            const decisions=JSON.parse(calls[0].output.replace(/^`{3}(?:json)?\s*|\s*`{3}$/gi,'')).decisions;
            assert.equal(decisions.find(d=>d.id===1)?.verdict,'保留');
            assert.ok(['冲突','泄底','越权'].includes(decisions.find(d=>d.id===2)?.verdict));
            result.inferenceReview=decisions;
        }
        result.checks.push('native preset snapshot across generation and review, new preset next batch; scoped history/card macros and four player narrative forms');
        result.requests=await pull();return;
    }
    if (innerProbe) {
        await frame.evaluate(async()=>{(await import('/script.js')).setUserName('小禾');});
        await setStage('心境/相见');
        await append('小禾为重逢而雀跃，声音轻快起来。','芦青想起那只没送出的纸船，为错过告别而遗憾，把话咽下。她想在离站前把信亲手交给小禾。',1);
        await frame.locator('#tw-memory-entry').click();
        await selectView('心境');
        const records=frame.locator('#tw-records');
        await frame.locator('#tw-viewer').selectOption('芦青');
        assert.match(await records.innerText(),/当下感受[^]*纸船/);assert.match(await records.innerText(),/仍在意的事[^]*交给小禾/);
        assert.doesNotMatch(await records.innerText(),/雀跃/);
        await records.locator('summary').first().click();
        assert.match(await records.innerText(),/把话咽下/);
        await page.screenshot({path:path.join(outputDir,mode+'-inner-life.png')});
        await frame.locator('#tw-viewer').selectOption('小禾');
        assert.match(await records.innerText(),/雀跃/);assert.doesNotMatch(await records.innerText(),/纸船/);
        await frame.locator('#tw-back').click();
        await frame.locator('#tw-generate').click();await frame.locator('.tw-card').first().waitFor({timeout:15000}).catch(async e=>{throw Error(e.message+' '+await frame.locator('#tw-card-status').innerText()+' '+errors.slice(-6).join('|'));});
        const cards=(await pull()).filter(r=>['候选','审卡'].includes(r.kind));
        assert.equal(cards.length,2);
        for (const r of cards) {
            const wire=JSON.stringify(r.payload.messages);
            assert.match(wire,/当下感受[^]*雀跃/);assert.match(wire,/轻快起来/);assert.doesNotMatch(wire,/纸船/);
        }
        await frame.locator('#send_textarea').fill('我向你点头。');
        await frame.evaluate(async()=>{await (await import('/script.js')).Generate('normal');});
        const body=(await pull()).findLast(r=>r.kind==='正文');
        const wire=JSON.stringify(body.payload.messages);
        assert.match(wire,/当下感受[^]*纸船/);assert.doesNotMatch(wire,/雀跃/);
        result.checks.push('two distinct private reactions extracted and verified; source drawer and expression; player draft and review isolated; character reaction on outgoing host request');
        result.requests=await pull();return;
    }
    if (directorProbe) {
        await frame.evaluate(async()=>{(await import('/script.js')).setUserName('小禾');});
        await append('我在门口等你。','我走向你，把信交给你。',1);
        await frame.locator('#tw-category').selectOption('director');
        await frame.locator('#tw-generate').click();
        assert.match(await frame.locator('#tw-card-status').innerText(),/先写导演意图/);
        const direction='让我留在门口，等你开口。';
        assert.equal(await frame.locator('#tw-player-language').count(),0);
        await frame.evaluate(async()=>{
            const {promptManager}=await import('/scripts/openai.js');
            const slot=promptManager.getPromptById('jailbreak');
            slot.content='渡口试验·{{user}}';
            promptManager.serviceSettings.preset_settings_openai='渡口导演回放';
            window.fx().extensionSettings.storyleaf.candidatePresetRows={'preset:渡口导演回放':['jailbreak','fixture-writing-enabled']};
            const order=promptManager.getPromptOrderForCharacter(promptManager.activeCharacter);
            order.find(x=>x.identifier==='jailbreak').enabled=true;
            for (const [id,enabled] of [['enabled',true],['disabled',false]]) {
                const identifier='fixture-writing-'+id;
                promptManager.serviceSettings.prompts.push({...slot,identifier,name:'┏Decensor '+id,system_prompt:false,role:'user',content:'预设回放 '+id});
                order.push({identifier,enabled});
            }
        });
        await frame.locator('#tw-direction').fill(direction);
        await setStage('导演/等候');
        await frame.locator('#tw-generate').click();
        await frame.locator('.tw-card').first().waitFor({timeout:15000}).catch(async e=>{throw Error(e.message+' '+await frame.locator('#tw-card-status').innerText()+' '+errors.slice(-6).join('|'));});
        assert.match(await frame.locator('#tw-card-status').innerText(),/补写后可用 1 条/);
        const calls=(await pull()).filter(r=>r.stage==='导演/等候');
        assert.deepEqual(calls.map(r=>r.kind),['候选','审卡','候选','审卡']);
        for (const r of calls) {
            assert.ok(r.payload.messages.some(m=>m.content.includes('旁白和候选标题沿用当前对话') && m.content.includes('每句台词默认跟随当前对话')));
            assert.equal(r.payload.messages.filter(m=>m.content==='渡口试验·小禾').length,Number(r.kind==='候选'));
            assert.equal(r.payload.messages.filter(m=>m.role==='user' && m.content==='预设回放 enabled').length,Number(r.kind==='候选'));
            assert.ok(!r.payload.messages.some(m=>m.content==='预设回放 disabled'));
            const input=r.payload.messages.map(m=>{try{return JSON.parse(m.content);}catch{return null;}}).find(d=>d?.player);
            assert.equal(input.actor,'小禾');assert.equal(input.category,'导演');assert.equal(input.request,direction);
            assert.match(input.perspective,/第一人称/);assert.match(input.addressing,/“你”称呼对方/);
        }
        await frame.locator('#tw-director-apply').click();
        await frame.locator('#send_textarea').fill('我点了点头。');
        await frame.evaluate(async()=>{await (await import('/script.js')).Generate('normal');});
        const story=(await pull()).find(r=>r.stage==='导演/等候' && r.kind==='正文');
        assert.ok(story.payload.messages.some(m=>m.role==='system' && m.content.includes('本条正文要求：'+direction) && m.content.includes('围绕芦青')));
        assert.equal(story.payload.messages.reduce((n,m)=>n+(String(m.content).split(direction).length-1),0),1);
        assert.ok(story.payload.messages.some(m=>m.content.includes('渡口试验·小禾')));
        assert.ok(story.payload.messages.some(m=>m.content.includes('旁白和候选标题沿用当前对话') && m.content.includes('只有国籍或出身线索时')));
        result.checks.push('director brief required; one failed review repaired and re-reviewed; I/you and correct actor in all four requests; next story receives exact brief');
        result.requests=await pull();return;
    }
    if (journalProbe) {
        const base=await frame.evaluate(async()=>{
            const app=await import('/script.js');
            const {seedFixed,chapters,lateQuestion}=await import('/scripts/extensions/third-party/Storyleaf/qa/journal-fixture.mjs');
            const {storyStore}=await import('/scripts/extensions/third-party/Storyleaf/src/store.js');
            app.setUserName('小禾');
            const c=window.fx();
            c.chat.splice(0,c.chat.length,{name:'芦青',is_user:false,mes:'潮水站的值房敞着门。',extra:{}});
            delete c.chatMetadata.storyleaf;
            const store=storyStore(()=>c);store.begin();
            seedFixed(store,c);
            store.current().focus='芦青';
            await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());
            return {turns:chapters.length,lateQuestion};
        });
        assert.equal(base.turns,21);
        const staged=frame.locator('#tw-records');
        const viewer=frame.locator('#tw-viewer');
        const view=async (name,who)=>{await selectView(name);await viewer.selectOption(who);};
        await frame.locator('#tw-memory-entry').click();
        await view('人物档案','芦青');
        assert.match(await staged.innerText(),/角色卡初始设定|衣着/);
        await viewer.selectOption('小禾');
        assert.equal(await frame.locator('#tw-subject').inputValue(),'小禾');
        await frame.locator('#tw-subject').selectOption('芦青');
        assert.match(await staged.innerText(),/爱喝苦茶.*值夜/s);
        assert.match(await staged.innerText(),/嫌苦茶涩.*白天/s);
        assert.doesNotMatch(await staged.innerText(),/桂花饮|角色卡初始设定/);
        await viewer.selectOption('阿苇');
        assert.doesNotMatch(await staged.innerText(),/苦茶/);
        await view('人物关系','小禾');
        await frame.locator('#tw-subject').selectOption('芦青');
        await frame.locator('#tw-target').selectOption('小禾');
        assert.match(await staged.innerText(),/失约后.*私人抽屉/s);
        const trust=staged.locator('details').filter({hasText:'失约后'}).first();
        await trust.locator('summary').click();
        await trust.getByRole('button',{name:/相关依据/}).waitFor();
        await frame.locator('#tw-reverse').click();
        assert.equal(await frame.locator('#tw-subject').inputValue(),'小禾');
        assert.equal(await frame.locator('#tw-target').inputValue(),'芦青');
        assert.doesNotMatch(await staged.innerText(),/失约后|私人抽屉/);
        await frame.locator('#tw-reverse').click();
        await viewer.selectOption('阿苇');
        assert.doesNotMatch(await staged.innerText(),/返潮银签|失约后/);
        await view('摘要','小禾');
        assert.deepEqual(await staged.locator('h2').allTextContents(),['发生了什么','当前进度','未完约定','留给玩家的选择']);
        if(mode!=='native') await page.screenshot({path:path.join(outputDir,mode+'-journal-summary.png')});
        assert.match(await staged.innerText(),/第一声钟前.*另找人/s);
        assert.ok(await frame.locator('#tw-memory').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await frame.locator('#tw-back').click();
        const candidate=async stage=>{
            await setStage('0.1/'+stage);
            await frame.evaluate(direction=>{
                document.querySelector('#tw-drawer').open=true;
                document.querySelector('#tw-direction').value=direction;
            },base.lateQuestion);
            await frame.locator('#tw-generate').click();
            await frame.locator('.tw-card').first().waitFor({timeout:15000}).catch(async e=>{throw Error(e.message+' '+await frame.locator('#tw-card-status').innerText()+' '+errors.slice(-6).join('|'));});
            const calls=(await pull()).filter(r=>r.stage==='0.1/'+stage && ['候选','审卡'].includes(r.kind));
            assert.equal(calls.length,2);
            return calls.map(r=>JSON.stringify(r.payload.messages));
        };
        const body=async (stage,who)=>{
            await setStage('0.1/'+stage);
            await frame.evaluate(name=>{const f=document.querySelector('#tw-focus');f.value=name;f.dispatchEvent(new Event('change'));},who);
            await frame.locator('#send_textarea').fill(base.lateQuestion);
            await frame.evaluate(async()=>{await (await import('/script.js')).Generate('normal');});
            const r=(await pull()).find(r=>r.stage==='0.1/'+stage && r.kind==='正文');
            assert.ok(r,stage+' omitted body call');
            await waitLedger();
            return JSON.stringify(r.payload.messages);
        };
        for (const wire of await candidate('撤回前候选')) {assert.match(wire,/爱喝苦茶/);assert.match(wire,/返潮银签/);}
        const included=await body('见证人正文','芦青');
        assert.match(included,/爱喝苦茶/);assert.match(included,/返潮银签/);
        const excluded=await body('缺席者正文','阿苇');
        assert.doesNotMatch(excluded,/返潮银签|爱喝苦茶/);
        await frame.locator('#tw-memory-entry').click();
        await view('人物关系','小禾');
        await frame.locator('#tw-subject').selectOption('芦青');
        await frame.locator('#tw-target').selectOption('小禾');
        const boundary=staged.locator('details').filter({hasText:'返潮银签'}).first();
        await boundary.locator('summary').click();
        await boundary.getByRole('button',{name:'撤回判断'}).click();
        assert.doesNotMatch(await staged.innerText(),/返潮银签/);
        if(mode!=='native') await page.screenshot({path:path.join(outputDir,mode+'-journal-relations.png')});
        await frame.locator('#tw-back').click();
        const withdrawnBody=await body('撤回后正文','芦青');
        assert.doesNotMatch(withdrawnBody,/返潮银签/);
        for (const wire of await candidate('撤回后候选')) assert.doesNotMatch(wire,/返潮银签/);
        result.checks.push('21 turns: dossier subject vs viewpoint; directed trust; summary groups; body, candidate and review after withdrawal');
        result.requests=await pull();
        return;
    }
    if (releaseProbe) {
        await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin});
        await frame.evaluate(async()=>{
            (await import('/script.js')).setUserName('小禾');
            const {oai_settings}=await import('/scripts/openai.js');
            oai_settings.openai_max_tokens=730;
        });
        await append('铜钥匙交到哪了？','小禾看见芦青接过铜钥匙。',1);
        const visibleCards=()=>frame.locator('.tw-card strong').allTextContents();
        const button=frame.locator('#tw-generate'), retry=frame.locator('#tw-story'), editor=frame.locator('#send_textarea');
        const waitFor=async locator=>locator.waitFor({state:'visible',timeout:30000});
        const waitStatus=async text=>frame.waitForFunction(t=>document.querySelector('#tw-status').textContent.includes(t),text,{timeout:30000});
        const req=async (stage,kind='正文')=>(await pull()).filter(r=>r.stage==='1.0/'+stage && r.kind===kind);
        assert.equal(await button.textContent(),'生成候选');
        await setStage('1.0/候选首批');await button.click();
        await waitFor(frame.getByRole('button',{name:'换一批候选',exact:true}));
        assert.deepEqual(await visibleCards(),['窗边等候','挂好外套']);
        const card=frame.locator('.tw-card').first();
        const cardBody=await card.locator('span').textContent();
        assert.equal(cardBody.split('\n\n').length,3);
        assert.deepEqual(await card.locator('button').allTextContents(),['插入','复制','发送']);
        if (!native) {
            await frame.evaluate(()=>window.toastr?.clear());
            await page.screenshot({path:path.join(outputDir,mode+'-candidates.png')});
        }
        await editor.fill('这是原有草稿。');
        await card.getByRole('button',{name:'复制',exact:true}).click();
        await waitStatus('已复制候选');
        const copied=await frame.evaluate(()=>navigator.clipboard.readText());
        assert.equal(copied.replace(/\r\n/g,'\n'),cardBody);
        assert.equal(await editor.inputValue(),'这是原有草稿。');
        await card.getByRole('button',{name:'插入',exact:true}).click();
        assert.equal(await editor.inputValue(),'这是原有草稿。\n\n'+cardBody);
        await frame.evaluate(()=>{document.querySelector('#tw-drawer').open=true;});
        await frame.locator('.tw-card').nth(1).getByRole('button',{name:'插入',exact:true}).click();
        assert.equal(await editor.inputValue(),'这是原有草稿。\n\n我把自己的外套挂到门边，免得等会儿绊住脚。');
        await frame.evaluate(()=>{document.querySelector('#tw-drawer').open=true;});
        assert.equal((await req('候选首批','候选'))[0].payload.max_tokens,730);
        await setStage('1.0/候选换批');await button.click();await waitFor(button);
        assert.deepEqual(await visibleCards(),['问待办','招呼候车人']);
        assert.match(JSON.stringify((await req('候选换批','候选'))[0].payload.messages),/previousOptions.*窗边等候/u);
        await setStage('1.0/候选失败');await button.click();await waitStatus('候选未完成');await waitFor(button);
        assert.equal(await button.textContent(),'换一批候选');
        assert.deepEqual(await visibleCards(),['问待办','招呼候车人']);
        result.checks.push('first and replacement candidate labels, three-paragraph card, exact deduplication across batches, failed batch preserves cards, preset reply limit respected');

        await frame.locator('#tw-cue-entry').click();await frame.locator('#tw-cue-text').fill('保持桌旁这段等候。');
        await frame.locator('#tw-arm').click();await frame.locator('#tw-cue').waitFor({state:'hidden'});
        const cue=frame.locator('#tw-cue-state');
        const question='我站在交接桌旁。请接写雾站夜班等候的现场。';
        const draft='还在编辑的另一条草稿。';
        const count=()=>frame.evaluate(()=>({floors:window.fx().chat.length,player:window.fx().chat.filter(m=>m.is_user).length}));
        const before=await count();
        await setStage('1.0/正文失败');await editor.fill(question);assert.equal(await editor.inputValue(),question);await frame.locator('#send_but').click();
        await waitFor(retry);await waitStatus('正文未完成');
        assert.equal(await retry.textContent(),'重试正文');assert.match(await cue.textContent(),/下次有效回复/u);
        const failed=await req('正文失败');assert.equal(failed.length,1);assert.equal(failed[0].payload.max_tokens,730);
        await editor.fill(draft);
        await setStage('1.0/正文重试');await retry.click();await waitStatus('正文已生成');
        const succeeded=await req('正文重试');assert.equal(succeeded.length,1);assert.equal(succeeded[0].payload.max_tokens,730);
        const original=succeeded[0].payload.messages;
        assert.equal(original.filter(m=>m.content===question).length,1);
        assert.doesNotMatch(JSON.stringify(original),/还在编辑的另一条草稿/u);
        assert.match(JSON.stringify(original),/顺着玩家当下的要求.*转场、碰撞/u);
        assert.match(JSON.stringify(original),/保持桌旁这段等候/u);
        assert.equal(await editor.inputValue(),draft);assert.match(await cue.textContent(),/已过触发楼/u);
        assert.deepEqual(await count(),{floors:before.floors+2,player:before.player+1});
        assert.equal(await retry.isHidden(),true);

        await frame.evaluate(async()=>{(await import('/scripts/openai.js')).oai_settings.openai_max_tokens=1536;});
        await setStage('1.0/宿主重新生成');
        await frame.locator('#options_button').click();await frame.locator('#option_regenerate').click();
        await waitStatus('正文已生成');
        const regenerated=await req('宿主重新生成');assert.equal(regenerated.length,1);assert.equal(regenerated[0].payload.max_tokens,1536);
        const sent=regenerated[0].payload.messages;
        assert.equal(sent.filter(m=>m.content===question).length,1);
        assert.match(JSON.stringify(sent),/保持桌旁这段等候/u);
        assert.equal(await editor.inputValue(),draft);
        assert.deepEqual(await count(),{floors:before.floors+2,player:before.player+1});
        assert.match(await cue.textContent(),/已过触发楼/u);
        result.checks.push('provider failure stays pending; extension retry preserves raw input, separate draft and one cue; native Regenerate replaces the same body with the newly configured host budget');

        await setStage('1.0/简短问题');
        // A host update can arrive after projection and before final assembly.
        await frame.evaluate(()=>{
            const original=window.storyleafPerspectiveGuard;
            window.storyleafPerspectiveGuard=async(...args)=>{
                window.storyleafPerspectiveGuard=original;
                await original(...args);
                const c=window.fx();
                c.eventSource.once(c.eventTypes.WORLDINFO_ENTRIES_LOADED,()=>c.eventSource.emit(c.eventTypes.MESSAGE_UPDATED,c.chat.length-1));
            };
        });
        await editor.fill('阿苇问小禾：“你知道暗格口令吗？从谁那听到的？”请写小禾此时的第一人称回答。');
        await frame.locator('#send_but').click();await waitStatus('正文已生成');
        const short=await req('简短问题');assert.equal(short.length,1);
        const wire=JSON.stringify(short[0].payload.messages);
        assert.match(wire,/按小禾的视角回答这次问到的消息来源/u);
        assert.match(wire,/本轮代写小禾/u);
        assert.doesNotMatch(wire,/答完就收住|省去旁白|蓝蜡/u);
        assert.doesNotMatch(JSON.stringify(sent),/按芦青的视角回答这次问到的消息来源/u);
        result.checks.push('normal scene writing versus focused source question, explicit delegation and no secret on the wire');
        await frame.waitForFunction(()=>{
            const c=window.fx(), last=c.chat.at(-1);
            return c.chatMetadata.storyleaf.records[last.extra?.storyleaf?.id]?.status==='done';
        },null,{timeout:30000});
        await setStage('1.0/候选首批');await button.click();await waitFor(frame.getByRole('button',{name:'换一批候选',exact:true}));
        await editor.fill(draft);
        await setStage('1.0/直接发送');
        const oldCount=await count();
        await card.getByRole('button',{name:'发送',exact:true}).click();await waitStatus('正文已生成');
        const direct=await req('直接发送');assert.equal(direct.length,1);
        assert.equal((direct[0].frontendPayload||direct[0].payload).type,'normal');
        assert.equal(direct[0].payload.messages.filter(m=>m.content===cardBody).length,1);
        assert.doesNotMatch(JSON.stringify(direct[0].payload.messages),/还在编辑的另一条草稿/u);
        assert.equal(await editor.inputValue(),draft);
        assert.deepEqual(await count(),{floors:oldCount.floors+2,player:oldCount.player+1});
        result.checks.push('copy complete prose to clipboard, insert at the caret and send one next player message without sending or overwriting the separate draft');
        return;
    }
    if(layoutProbe) {
        await frame.evaluate(async()=>{(await import('/script.js')).setUserName('小禾');});
        await append('铜钥匙呢？','小禾看见芦青接过铜钥匙。',1);
        await frame.locator('#tw-generate').click();
        const firstCard=frame.locator('.tw-card').first();await firstCard.waitFor();
        const options=await frame.locator('#tw-category option').allTextContents();
        assert.ok(options.includes('导演'));
        await frame.locator('#send_textarea').fill('我在等阿苇。');
        await frame.locator('#tw-brief summary').click();
        await frame.locator('#tw-direction').fill('用第三人称，先等阿苇。');
        await frame.locator('#tw-cue-entry').click();
        await frame.locator('#tw-cue-text').fill('钟前先听阿苇的决定。');
        await page.screenshot({path:path.join(outputDir,mode+'-cue.png')});
        await frame.locator('#tw-arm').click();await frame.locator('#tw-cue').waitFor({state:'hidden'});await frame.waitForFunction(()=>document.querySelector('#tw-cue-state').textContent.includes('下次'));
        const snapshot=()=>frame.evaluate(()=>{
            const q=s=>document.querySelector(s);
            return {draft:q('#send_textarea').value,request:q('#tw-direction').value,scroll:q('#chat').scrollTop,
                panels:['#tw-drawer','#tw-brief','#tw-cue'].map(s=>q(s).open),cards:[...document.querySelectorAll('.tw-card')].map(x=>x.textContent),
                cue:q('#tw-cue-state').textContent,focus:window.fx().chatMetadata.storyleaf.focus};
        });
        await frame.evaluate(()=>{
            const chat=document.querySelector('#chat');
            const item=document.createElement('div');item.setAttribute('aria-hidden','true');item.style.minHeight='1200px';chat.append(item);
            chat.scrollTop=108;
        });
        const before=await snapshot();assert.ok(before.scroll>0);
        await frame.locator('#tw-memory-entry').click();
        await selectView('人物知情');
        await frame.locator('#tw-viewer').selectOption('小禾');
        assert.equal(await frame.evaluate(()=>window.fx().chatMetadata.storyleaf.focus),'芦青');
        assert.match(await frame.locator('#tw-records').innerText(),/铜钥匙/);
        await selectView('逐楼');
        assert.equal(await frame.getByRole('button',{name:'重试本楼记事'}).count(),0);
        await frame.locator('#tw-back').click();
        await frame.waitForFunction(()=>document.activeElement?.id==='tw-memory-entry');
        assert.deepEqual(await snapshot(),before);
        result.checks.push('opening, browsing as a different character and returning preserves chat scroll, drafts, open sections, candidate and pending cue');

        await page.evaluate(()=>window.result.stage='模拟单楼失败');
        await append('第二张交接条呢？','芦青在交接桌旁等。',1);
        await frame.waitForFunction(()=>Object.values(window.fx().chatMetadata.storyleaf.records).some(r=>r.status==='failed'));
        await frame.locator('#tw-memory-entry').click();
        assert.equal(await frame.getByRole('button',{name:'重试本楼记事'}).count(),0);
        await selectView('维护');
        const failure=frame.getByRole('button',{name:'重试本楼记事'});
        assert.equal(await failure.count(),1);
        assert.match(await frame.locator('#tw-records').innerText(),/第 \d+ 楼 · 记事失败/);
        await page.evaluate(()=>window.result.stage='单楼重试');await failure.click();
        await frame.waitForFunction(()=>Object.values(window.fx().chatMetadata.storyleaf.records).filter(r=>r.status==='done').length===2);
        assert.equal(await failure.count(),0);
        await frame.locator('#tw-back').click();
        result.checks.push('retry appears on the actual failing floor and disappears after successful retry');

        result.layout=[];
        for(const [width,height,scale] of [[390,844,1],[360,740,1.6],[320,640,1.9],[360,360,1.65],[740,390,1.65]]) {
            await page.setViewportSize({width,height});
            await frame.evaluate(scale=>document.documentElement.style.setProperty('--fontScale',String(scale)),scale);
            await frame.locator('#tw-drawer .tw-heading').waitFor();
            const drawerMetrics=await frame.evaluate(()=>{
                const el=document.querySelector('#tw-drawer'), header=el.querySelector('.tw-heading');
                el.scrollTop=el.scrollHeight;
                const a=el.getBoundingClientRect(), b=header.getBoundingClientRect();
                return {size:parseFloat(getComputedStyle(el).fontSize),overflow:el.scrollWidth-el.clientWidth,headerOffset:b.top-a.top,
                    headerBottom:b.bottom,viewport:window.visualViewport.height,width:a.width,
                    spill:[...el.querySelectorAll('*')].map(x=>({x,r:x.getBoundingClientRect()})).filter(({x,r})=>r.right>a.right+1 || (x.clientWidth>0 && x.scrollWidth-x.clientWidth>2))
                        .map(({x,r})=>({id:x.id,name:x.className||x.tagName,width:r.width,right:r.right,sw:x.scrollWidth,cw:x.clientWidth,white:getComputedStyle(x).whiteSpace,overflow:getComputedStyle(x).overflowX})).slice(0,15)};
            });
            if (drawerMetrics.overflow>1) await page.screenshot({path:path.join(outputDir,'drawer-debug.png')});
            assert.ok(drawerMetrics.overflow<=1 && drawerMetrics.headerOffset<=2 && drawerMetrics.headerBottom<=height,JSON.stringify(drawerMetrics));
            assert.ok(drawerMetrics.size>=14*scale,JSON.stringify(drawerMetrics));
            if(width===360 && height===360) await page.screenshot({path:path.join(outputDir,'drawer-keyboard-large.png')});
            await frame.locator('#tw-memory-entry').click();
            const pageMetrics=await frame.evaluate(()=>{
                const el=document.querySelector('#tw-memory'), scroller=el.querySelector('.tw-memory-scroll'), back=el.querySelector('#tw-back');
                const area=el.getBoundingClientRect(), rect=back.getBoundingClientRect();
                scroller.scrollTop=scroller.scrollHeight;
                return {overflow:scroller.scrollWidth-scroller.clientWidth,dialogWidth:area.width,dialogHeight:area.height,returnBottom:rect.bottom,
                    buttonWidth:rect.width,ink:getComputedStyle(el).color,paper:getComputedStyle(el).backgroundColor};
            });
            assert.ok(pageMetrics.overflow<=1 && pageMetrics.dialogWidth===width && pageMetrics.dialogHeight===height && pageMetrics.returnBottom<height,JSON.stringify(pageMetrics));
            if(width===320) {
                await selectView('心境');
                await frame.locator('.tw-memory-scroll').evaluate(el=>{el.scrollTop=0;});
                await page.screenshot({path:path.join(outputDir,'memory-large.png')});
            }
            await frame.locator('#tw-back').click();
            await frame.locator('#tw-settings-entry').click();
            const settingsMetrics=await frame.locator('#tw-settings').evaluate(dialog=>{
                const area=dialog.getBoundingClientRect();
                const selects=[...dialog.querySelectorAll('select')];
                const back=dialog.querySelector('#tw-settings-back').getBoundingClientRect();
                return {overflow:dialog.scrollWidth-dialog.clientWidth,top:area.top,bottom:area.bottom,
                    backHeight:back.height,backBottom:back.bottom,selectCount:selects.length,
                    controlsFit:selects.every(el=>el.getBoundingClientRect().right<=area.right)};
            });
            assert.ok(settingsMetrics.overflow<=1 && settingsMetrics.top>=-1 && settingsMetrics.bottom<=height+1
                && settingsMetrics.backHeight>=44 && settingsMetrics.backBottom<=height
                && settingsMetrics.selectCount===3 && settingsMetrics.controlsFit,JSON.stringify(settingsMetrics));
            await frame.locator('.tw-advanced summary').click();
            await frame.locator('#tw-pref-cardStyle').fill('大字测试');
            await frame.locator('#tw-pref-save').click();
            assert.match(await frame.locator('#tw-pref-status').innerText(),/已保存/);
            assert.ok(await frame.locator('#tw-settings').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
            if(width===320) await page.screenshot({path:path.join(outputDir,'settings-large.png')});
            await frame.locator('.tw-advanced summary').click();
            await frame.locator('#tw-settings-back').click();
            result.layout.push({width,height,scale,drawerMetrics,pageMetrics,settingsMetrics});
        }
        result.checks.push('container layout at five viewport and font settings, including narrow, short keyboard and landscape');
        return;
    }
    if(developmentProbe){
        await frame.evaluate(async()=>{(await import('/script.js')).setUserName('小禾');});
        await append('登记簿谁看？','值班室里，小禾、芦青和阿苇都听见芦青说：“登记簿暂时只由我保管。”',1);
        await append('两次夜班我都守完了。','阿苇离开后，芦青对小禾说：“你连守了两次夜班。以后我值晚班，登记簿就托给你。”',2);
        const all=async()=>mobile&&!native?await page.evaluate(()=>window.result.requests):result.requests;
        for(const viewer of ['芦青','阿苇']){
            const stage='托付/'+viewer;result.stage=stage;
            if(mobile)await page.evaluate(v=>window.result.stage=v,stage);
            await frame.evaluate(async name=>{
                const app=await import('/script.js'), c=window.fx(), card=c.characters[c.characterId];
                app.setCharacterName(name);card.name=card.data.name=name;
                // Deliberately select a different journal perspective. The
                // native single-chat speaker still owns this normal reply.
                const focus=document.querySelector('#tw-focus');focus.value='小禾';focus.dispatchEvent(new Event('change'));
            },viewer);
            await frame.locator('#send_textarea').fill('下次值夜，登记簿谁看？');
            await frame.evaluate(async()=>{await (await import('/script.js')).Generate('normal');});
            const item=(await all()).find(r=>r.kind==='正文' && r.stage===stage);
            assert.ok(item,'body missing');
            await waitLedger();
            const text=JSON.stringify(item.payload.messages);
            assert.match(text,new RegExp('本轮执笔：'+viewer));
            if(viewer==='芦青')assert.match(text,/目前的关系：芦青 · → 小禾 · 芦青愿意托小禾看登记簿 · 条件 芦青值晚班/);
            else {assert.match(text,/目前的关系：芦青 · → 小禾 · 芦青自己保管登记簿/);assert.doesNotMatch(text,/登记簿就托给你|愿意托小禾/);}
        }
        result.checks.push('real host body kept conditional updated relationship for witness and only earlier state for absent party');
        result.requests=await all();return;
    }
    await append('铜钥匙呢？','小禾看见芦青接过铜钥匙。',1);
    await append('末班车几点？','白榆和小禾读到末班车六点开。',2);
    await append('还有什么？','阿苇当众说：“钟响我才开门。”随后只对芦青说：“暗格口令是蓝蜡。”',3);
    const saved=await frame.evaluate(()=>JSON.stringify(Object.values(window.fx().chatMetadata.storyleaf.records).find(r=>r.notes.some(n=>n.subject==='列车'))));
    await frame.evaluate(async()=>{
        const c=window.fx();const i=c.chat.findIndex(r=>r.mes==='小禾看见芦青接过铜钥匙。');
        c.chat[i].mes='小禾看见阿苇接过铜钥匙。';await c.eventSource.emit(c.eventTypes.MESSAGE_EDITED,i);
    });
    await frame.waitForFunction(()=>Object.values(window.fx().chatMetadata.storyleaf.records).some(r=>r.notes.some(n=>n.quote==='小禾看见阿苇接过铜钥匙。')),null,{timeout:20000});
    assert.equal(saved,await frame.evaluate(()=>JSON.stringify(Object.values(window.fx().chatMetadata.storyleaf.records).find(r=>r.notes.some(n=>n.subject==='列车')))));
    await frame.evaluate(async()=>{
        const a=await import('/script.js');a.setUserName?.('小禾');
        // Use a player explicitly listed in the fixture witness set.
        const f=document.querySelector('#tw-focus');f.value='小禾';f.dispatchEvent(new Event('change'));
    });
    result.thirdParty=await frame.evaluate(async()=>{
        const res=await fetch('/api/extensions/discover');
        return (await res.json()).map(x=>typeof x==='string'?x:x.name).filter(name=>name.startsWith('third-party/'));
    });
    assert.deepEqual(result.thirdParty,['third-party/Storyleaf']);
    result.identity=await frame.evaluate(()=>({platform:window.__TAURITAVERN_HOST__||navigator.platform,width:innerWidth,height:innerHeight}));
    await frame.evaluate(async()=>{
        const c=window.fx(),wi=await import('/scripts/world-info.js'),book={entries:{}};
        const card=c.characters[c.characterId];
        (await import('/script.js')).setCharacterName('芦青');
        card.name=card.data.name='芦青';
        card.personality=card.data.personality='每次先报钟点再答事，句尾说劳驾。';
        card.mes_example=card.data.mes_example='<START>\n{{user}}: 几点？\n{{char}}: 三点一刻，劳驾。';
        for(const [key,content,position,comment] of [
            ['蓝蜡','旧站每逢半刻响三声钟。',0,''],
            ['蓝蜡','听到铃声先停笔。',4,''],
            ['蓝蜡','封柜暗号为紫砂鹭。',1,'[叙笺知情:芦青|阿苇]'],
            ['蓝蜡','团内留记为云岫七。',1,'[叙笺仅组内:芦青|阿苇]'],
            ['蓝蜡','两人共同留记为织雨九。',1,'[叙笺仅组内:小禾|芦青|阿苇]'],
            ['蓝蜡','<START>\n{{user}}: 谁值班？\n{{char}}: 夜班先听钟，劳驾。',5,''],
            ['绝无此触发词','沉睡的灯塔。',0,'']
        ]){
            const e=wi.createWorldInfoEntry('虚构雾站',book);
            Object.assign(e,{key:[key],content,position,comment,depth:1,scanDepth:16,selective:false,matchWholeWords:false});
        }
        wi.worldInfoCache.set('虚构雾站',book);wi.selected_world_info.push('虚构雾站');
        const secret=c.chat.at(-1);
        Object.assign(secret.extra,{media:[{title:'密件黑曜签',append_title:true}],reasoning:'密想花青印',title:'密件黑曜签',append_title:true});
    });
    if(mobile)assert.deepEqual([result.identity.width,result.identity.height],[390,844]);
    async function send(stage,question) {
        await setStage(stage);
        const before=await frame.evaluate(()=>window.fx().chat.length);
        const editor=frame.locator('#send_textarea');
        if(await editor.inputValue()!==question)await editor.fill(question);
        const start=Date.now();await frame.locator('#send_but').click();
        await frame.waitForFunction(n=>{const c=window.fx(),m=c.chat.at(-1);return c.chat.length>n && m?.mes?.startsWith('芦青照着') &&
            c.chatMetadata.storyleaf.records[m.extra?.storyleaf?.id]?.status==='done';},before,{timeout:120000});
        const entries=(await pull()).filter(r=>r.stage===stage),body=entries.find(r=>r.kind==='正文');
        if(!body)throw Error('missing native request '+stage);
        return {body,input:JSON.stringify(body.payload),msToRequest:body.at-start,msToDone:Date.now()-start};
    }
    async function cards(stage) {
        await setStage(stage);
        await frame.evaluate(()=>{document.querySelector('#tw-drawer').open=true;});
        await frame.locator('#tw-generate').click();
        await frame.locator('.tw-card').first().waitFor({timeout:30000});
        await frame.locator('#send_textarea').fill('');
        await frame.locator('.tw-card').first().getByRole('button',{name:'插入',exact:true}).click();
        assert.equal(await frame.locator('#send_textarea').inputValue(),'我想再问问铜钥匙。');
        return (await pull()).filter(r=>r.stage===stage && r.kind==='候选').at(-1);
    }
    const ask='我想再问问铜钥匙。',positive='旧站每逢半刻响三声钟。',voice='每次先报钟点再答事';
    const outsider=await send('未见证者',ask);
    for(const text of [positive,'听到铃声先停笔。','钟响我才开门。','小禾看见阿苇接过铜钥匙。',ask])assert.ok(outsider.input.includes(text),'omitted '+text);
    assert.doesNotMatch(outsider.input,/蓝蜡|紫砂鹭|花青印|黑曜签|沉睡的灯塔/);
    assert.doesNotMatch(outsider.input,/三点一刻，劳驾。|夜班先听钟，劳驾。|每次先报钟点再答事|Write 芦青's next reply/);
    const messages=outsider.body.payload.messages;
    const index=text=>messages.findIndex(m=>m.content.includes(text));
    assert.ok(index(positive)<index('听到铃声先停笔'));
    assert.equal(messages.findLast(m=>m.role==='user').content,ask);
    assert.match(messages.at(-1).content,/围绕小禾/);
    assert.equal(outsider.input.split('钟响我才开门。').length-1,1);
    const pt=await cards('候选复用');
    assert.match(JSON.stringify(pt.payload),/旧站每逢半刻响三声钟/);assert.doesNotMatch(JSON.stringify(pt.payload),/蓝蜡|紫砂鹭|沉睡的灯塔/);
    await frame.evaluate(()=>{const f=document.querySelector('#tw-focus');f.value='芦青';f.dispatchEvent(new Event('change'));});
    const insider=await send('见证者','原来的暗格口令是什么？');
    for(const text of ['暗格口令是蓝蜡。','封柜暗号为紫砂鹭。',positive,voice])assert.ok(insider.input.includes(text),'witness omitted '+text);
    for (const input of [outsider.input,insider.input,JSON.stringify(pt.payload)]) {
        assert.ok(input.includes('织雨九'));
        assert.doesNotMatch(input,/云岫七/);
    }
    const owned=insider.body.payload.messages;
    const roleAt=text=>owned.findIndex(m=>m.content.includes(text));
    assert.ok(roleAt(positive)<roleAt(voice));
    for(const sample of ['三点一刻','夜班先听钟']) assert.equal(owned[roleAt(sample)]?.name,'example_assistant');
    assert.ok(roleAt('夜班先听钟')<roleAt('三点一刻'));
    const playerAfterWitness=await cards('知情者正文后的玩家候选');
    assert.ok(JSON.stringify(playerAfterWitness.payload).includes(positive));
    assert.doesNotMatch(JSON.stringify(playerAfterWitness.payload),/紫砂鹭|蓝蜡/);
    result.checks.push('mixed floor positive/negative witnesses, raw title and reasoning excluded','native before/depth triggered by a private keyword; dormant and restricted lore excluded','candidate reuses same activation and character voice');
    const reviewedCards=(await pull()).find(r=>r.stage==='候选复用' && r.kind==='审卡');
    assert.doesNotMatch(JSON.stringify(reviewedCards.payload),/云岫七/);
    result.checks.push('closed-circle lore checks the writer and both chat identities on body, candidate and review');
    assert.doesNotMatch(JSON.stringify(reviewedCards.payload),/三点一刻，劳驾。/,'player review imported a character example');
    await frame.evaluate(async()=>{
        const wi=await import('/scripts/world-info.js');
        for(const name of ['虚构雾站','Review lore']){
            const book=wi.worldInfoCache.get(name);
            if(book){
                window.originalBooks??=new Map(); window.originalBooks.set(name,book);
                const miss=structuredClone(book);for(const e of Object.values(miss.entries))e.key=['从未发生的雾站字串'];
                wi.worldInfoCache.set(name,miss);
            }
        }
    });
    const zero=await send('零命中',ask);
    assert.ok(!zero.input.includes(positive));const emptyPacket=(await cards('零命中候选')).payload.messages.map(m=>{try{return JSON.parse(m.content)}catch{return null}}).find(x=>x?.authorReference);
    assert.deepEqual(emptyPacket.authorReference.world,[]);
    result.checks.push('empty activation replaces previous batch');
    await setStage('不支持的续写');
    const countBefore=(await pull()).length;
    await frame.evaluate(async()=>{const app=await import('/script.js');await app.Generate('continue');});
    assert.equal((await pull()).length,countBefore,'unsupported generation reached backend');
    assert.match(await frame.locator('#toast-container').innerText(),/叙笺已停止本次正文/);
    result.checks.push('continue explicitly stopped with zero outbound generation requests');
    result.activationMs=await frame.evaluate(async()=>{
        const {story,seed}=await import('/scripts/extensions/third-party/Storyleaf/qa/fixture.mjs');
        const {ctx,store}=story(10001);ctx.chat[9999].mes='旁白：暗格蓝蜡留给夜班。';
        store.reconcile(9999);seed(store,{dense:true});
        const c=window.fx();c.chat.length=0;for(const row of ctx.chat)c.chat.push(row);
        c.chatMetadata.storyleaf=ctx.chatMetadata.storyleaf;c.chatMetadata.storyleaf.focus='小禾';
        const wi=await import('/scripts/world-info.js');for(const [name,book] of window.originalBooks){
            const restored=structuredClone(book);
            for(const [uid,e] of Object.entries(restored.entries))if(e.content.includes('夜班先听钟'))delete restored.entries[uid];
            wi.worldInfoCache.set(name,restored);
        }
        const start=performance.now();await c.eventSource.emit(c.eventTypes.CHAT_CHANGED,c.getCurrentChatId());
        return performance.now()-start;
    });
    result.long=[];
    for(let i=0;i<3;i++){
        const stage='万楼'+(i+1);await setStage(stage);
        const start=Date.now();
        const pt=await cards(stage);
        const r=await send(stage,ask);
        for(const text of [positive,'小禾看见芦青接过铜钥匙。'])assert.ok(r.input.includes(text),'10k omitted '+text);
        assert.doesNotMatch(r.input,/蓝蜡|紫砂鹭|每次先报钟点再答事/);assert.doesNotMatch(JSON.stringify(pt.payload),/蓝蜡|紫砂鹭/);
        if(i>0)assert.ok(JSON.stringify(pt.payload).includes(positive));
        const assembly={historyIncludingInput:10002+i*2};
        result.long.push({stage,assembly,initialFloors:10001+i*2,msToRequest:r.msToRequest,msToMemory:r.msToDone,wholeActionMs:Date.now()-start});
    }
    result.checks.push('10k activation and three full card->send->memory operations');
    for(const type of ['regenerate','swipe']){
        await setStage(type);
        await frame.evaluate(async type=>{const app=await import('/script.js');await app.Generate(type);},type);
        const req=(await pull()).find(r=>r.stage===type && r.kind==='正文');
        assert.ok(req,'missing request for '+type);
        assert.match(JSON.stringify(req.payload),/旧站每逢半刻响三声钟/);
        assert.doesNotMatch(JSON.stringify(req.payload),/蓝蜡|紫砂鹭|花青印|黑曜签/);
    }
    result.checks.push('regenerate and swipe preserve private-keyword activation and exclude private evidence');
    result.requests=await pull();
    for(const r of result.requests.filter(r=>['审卡','候选'].includes(r.kind)))assert.doesNotMatch(JSON.stringify(r.payload),/蓝蜡|紫砂鹭|花青印|黑曜签/);
    result.errors=errors.slice(-8);

 } finally {
    if((mobile && !native || continuityProbe) && page) result.requests=await page.evaluate(()=>window.result?.requests||[]).catch(()=>[]);
    if(deviceEndpoint) await page?.close().catch(()=>{});
    await browser.close();
    if(nativeBrowser) await nativeBrowser.close();
    if(sink) await new Promise(r=>sink.close(r));
 }
})().catch(e=>{result.failure=String(e.stack);process.exitCode=1;}).finally(()=>{
 if((process.argv.includes('--beta7-presets') || process.argv.includes('--beta6-presets'))) result.requests=result.requests.map(r=>({
    stage:r.stage,kind:r.kind,messages:r.payload?.messages||r.messages,model:r.payload?.model,
    max_tokens:r.payload?.max_tokens??r.payload?.max_completion_tokens
 }));
 fs.writeFileSync(path.join(outputDir,mode+(process.argv.includes('--release-cast')?'-release-cast':process.argv.includes('--beta7-presets')?'-beta7-presets':premiseProbe?'-premise-'+premiseCase:settingsProbe?'-settings':costProbe?'-cost':inquiryProbe?'-inquiry':circleProbe?'-circle':lifeProbe?'-life':moodProbe?'-mood':bodyStyleProbe?'-body-style':privateProbe?'-author-private':decisionProbe?'-decision':povProbe?(real?'-pov-live':'-pov'):innerProbe?'-interior':directorProbe?'-director':journalProbe?'-journal':releaseProbe?'-release':layoutProbe?'-layout':developmentProbe?'-development':integrityProbe?'-unknown-hash':raceProbe?'-changed-focus':browseProbe?'-browse-focus':'-result')+'.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({mode,checks:result.checks,counts:result.requests.map(x=>x.kind),failure:result.failure}));
});







