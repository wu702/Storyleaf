/* Offline Edge mobile viewport. Run with NODE_PATH pointing to Playwright. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'), out=path.resolve(process.argv[2]||path.join(root,'../acceptance/mobile'));
fs.mkdirSync(out,{recursive:true});
const origin='http://127.0.0.1:54328';
const pageHtml='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><style>*{box-sizing:border-box}body{margin:0;font:16px/1.55 "Microsoft YaHei",sans-serif;color:#333c39;background:#fbfaf6}#sheld{height:100dvh;display:flex;flex-direction:column;min-width:0}header{padding:10px 16px;color:#475d52;border-bottom:1px solid #d4d8cf;font-weight:bold}#chat{flex:1 1 auto;min-height:0;overflow:auto;padding:0 17px}#chat p{max-width:33em;margin:14px 0}#chat strong{display:block;font-size:.86em;color:#425b51}#send_form{padding:6px;color:#353c38;background:#eeeee8;display:flex}#send_textarea{width:100%;padding:.6em;font:inherit;border:1px solid #b5bcb2;border-radius:.4em;resize:none}</style><div id="sheld"><header>渡口 · 芦青</header><main id="chat"></main><div id="send_form"><textarea aria-label="聊天草稿" placeholder="写下小禾的回应…" id="send_textarea" rows="1"></textarea></div></div><script type="module" src="/qa/beta3-mobile-fixture.mjs"></script></html>';
const cards=[{title:'留在岸上',body:'“我在岸上等，退潮时再来。”'},{title:'问清去向',body:'望向船尾。“这班船往哪儿去？”'},{title:'察看石阶',body:'俯身看看石阶上有没有湿滑的水痕。'}];
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking']});
 const report={surface:'Edge / Chromium mobile emulation, local fictional host, production drawer and controller, scripted model',browser:browser.version(),widths:[],screens:[]};
 try {
  for(const width of [320,390,430]) {
   const context=await browser.newContext({hasTouch:true,isMobile:true,deviceScaleFactor:1,viewport:{width,height:844},locale:'zh-CN',permissions:['clipboard-read','clipboard-write']});
   const page=await context.newPage(), errors=[]; page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)throw Error('Unexpected outbound request '+url.origin);
    if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:pageHtml});
    if(!/^\/(?:src\/[\w-]+\.js|qa\/beta3-mobile-fixture\.mjs|style\.css)$/.test(url.pathname))return route.fulfill({status:404});
    await route.fulfill({contentType:url.pathname.endsWith('.css')?'text/css':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,url.pathname.slice(1)))});
   });
   const wait=fn=>page.waitForFunction(fn,null,{timeout:8000});
   const calls=()=>wait(()=>window.testFerry?.queued.length);
   const reply=r=>page.evaluate(x=>testFerry.reply(x),r);
   const detail=page.locator('#tw-timing'), status=page.locator('#tw-card-status');
   const screen=async name=>{if(width===390) {const f=name+'.png';await page.screenshot({path:path.join(out,f)});report.screens.push(f);}};
   const geometry=async active=>{
    const m=await page.evaluate(()=>{
     const root=document.querySelector('#tw-drawer'), text=document.querySelector('#tw-card-status');
     const range=document.createRange();range.selectNodeContents(text);
     return {viewport:innerWidth,bodyContent:document.documentElement.scrollWidth,drawerWidth:root.clientWidth,drawerContent:root.scrollWidth,
      messageHeight:range.getBoundingClientRect().height,line:parseFloat(getComputedStyle(text).lineHeight),
      cardBottom:root.querySelector('.tw-card:last-child')?.getBoundingClientRect().bottom,
      statusTop:root.querySelector('#tw-status').getBoundingClientRect().top,statusBottom:root.querySelector('#tw-status').getBoundingClientRect().bottom,
      controlsTop:root.querySelector('.tw-workbench').getBoundingClientRect().top,buttons:[...root.querySelectorAll('.tw-card-actions button')].map(b=>Math.round(b.getBoundingClientRect().height))};
    });
    assert.ok(m.bodyContent<=width && m.drawerContent<=m.drawerWidth+1,JSON.stringify(m));
    if(m.buttons.length) assert.ok(m.cardBottom<=m.statusTop+1 && m.statusBottom<=m.controlsTop+1,JSON.stringify(m));
    if(active)assert.ok(m.messageHeight<=m.line*1.4,JSON.stringify(m));
    assert.ok(m.buttons.every(n=>n>=44),JSON.stringify(m));return m;
   };
   await page.goto(origin);await wait(()=>document.querySelector('#tw-memory-status')?.textContent.includes('后台第'));
   assert.match(await page.locator('#tw-story-status').textContent(),/正文已生成.*无回执/);
   assert.match(await page.locator('#tw-memory-status').textContent(),/后台第 2 楼.*token/);
   await page.locator('#tw-generate').click();await calls();
   assert.match(await status.innerText(),/正在生成候选/);
   assert.equal(await detail.evaluate(n=>n.open),false);
   assert.equal(await page.locator('#tw-story-status').isVisible(),false);
   assert.equal(await page.locator('#tw-memory-status').isVisible(),false);
   const generating=await geometry(true);await screen('01-generating');
   await reply({cards:cards.slice(0,2)});await calls();
   assert.equal(await page.locator('.tw-card').count(),2);assert.match(await status.innerText(),/已出 2\/3 张，正在补 1 张/);
   await page.evaluate(()=>window.firstCard=document.querySelector('.tw-card'));
   assert.equal(await page.locator('.tw-card [data-action="send"]').first().isEnabled(),true);
   const partial=await geometry(true);await screen('02-refilling');
   await reply({error:'候选模型请求失败（HTTP 503）'});await wait(()=>!document.querySelector('#tw-refill').hidden);
   assert.equal(await page.locator('.tw-card').count(),2);assert.match(await page.locator('#tw-run-error').innerText(),/503/);
   await geometry(true);await screen('03-failed');
   await page.locator('#tw-refill').click();await calls();
   assert.equal(await page.evaluate(()=>testFerry.requests.at(-1).missing),1);
   await reply({cards:[cards[2]]});await wait(()=>document.querySelectorAll('.tw-card').length===3 && document.querySelector('#tw-cancel').hidden);
   assert.equal(await page.evaluate(()=>window.firstCard===document.querySelector('.tw-card')),true);
   assert.equal(await page.locator('#tw-run-error').innerText(),'');assert.match(await status.innerText(),/可用 3 张/);
   await geometry(true);assert.ok(await page.locator('#tw-cards').evaluate(n=>n.nextElementSibling.id==='tw-status' && n.nextElementSibling.nextElementSibling.matches('.tw-workbench')));await screen('04-completed');
   await detail.locator('summary').click();await wait(()=>document.querySelector('#tw-story-status').checkVisibility());
   assert.match(await detail.innerText(),/首卡可用/);assert.match(await detail.innerText(),/补写/);
   await detail.locator('.tw-run-body').evaluate(n=>n.scrollIntoView({block:'end'}));await screen('05-details');await detail.locator('summary').click();
   const first=page.locator('.tw-card').first();
   await first.locator('[data-action="copy"]').click();
   assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),cards[0].body);
   await first.locator('[data-action="insert"]').click();assert.equal(await page.locator('#send_textarea').inputValue(),cards[0].body);
   assert.equal(await page.evaluate(()=>testFerry.ctx.chat.length),3);
   await page.locator('#tw-drawer > summary').click();
   await page.locator('.tw-card [data-action="send"]').nth(1).click();
   assert.equal(await page.evaluate(()=>testFerry.ctx.chat[3].mes),cards[1].body);
   assert.equal(await page.evaluate(()=>testFerry.ctx.chat.some(m=>m.mes===window.firstCard.querySelector('span').textContent)),false);
   assert.equal(await page.locator('#send_textarea').inputValue(),cards[0].body);
   await page.evaluate(()=>testFerry.dispose());await context.close();
   assert.deepEqual(errors,[]);
   report.widths.push({width,height:844,generating,partial,checks:['three simultaneous statuses','one line of progress','no overflow','actions >=44px','partial cards usable','same DOM node survives refill','failed refill + retry only missing','collapsed and expanded receipts','copy / insert / send','only sent draft enters story','preserved composer']});
  }
  fs.writeFileSync(path.join(out,'验收.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report.widths.map(w=>w.width)));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
