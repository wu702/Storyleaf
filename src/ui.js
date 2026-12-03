import {createMapBoard} from './map-board.js';
import {overviewRows,uniqueNotes} from './map-projection.js';
import {uiLocale,uiText,uiStatus} from './i18n.js';
import {categories} from './genres.js';
import {duration,usageText} from './metrics.js';
import {evidenceDescription,journalLine} from './journal.js';

export async function copyText(text) {
    if (navigator.clipboard?.writeText) {
        try {await navigator.clipboard.writeText(text);return true;} catch {}
    }
    const focus=document.activeElement, field=document.createElement('textarea');
    field.value=text;field.readOnly=true;
    Object.assign(field.style,{position:'fixed',inset:'0 auto auto 0',opacity:0,pointerEvents:'none'});
    document.body.append(field);
    try {
        field.focus({preventScroll:true});field.select();
        return document.execCommand('copy');
    } catch {return false;}
    finally {field.remove();focus?.focus({preventScroll:true});}
}

export function drawer(anchor) {
    let languageMode='auto',locale=uiLocale('auto');
    const t=(key,values)=>uiText(locale,key,values);
    const root = document.createElement('details');
    const memory = document.createElement('dialog');
    const cuePage=document.createElement('dialog');
    const settingsPage=document.createElement('dialog');
    const fullPage=document.createElement('dialog');
    fullPage.id='tw-full';fullPage.setAttribute('aria-labelledby','tw-full-title');
    settingsPage.id='tw-settings';settingsPage.setAttribute('aria-labelledby','tw-settings-title');
    cuePage.id='tw-cue';cuePage.setAttribute('aria-labelledby','tw-cue-title');
    memory.id='tw-memory'; memory.setAttribute('aria-labelledby','tw-memory-title');
    root.id='tw-drawer'; root.hidden=true;
    root.innerHTML = `
        <summary class="tw-heading"><span class="tw-toggle"><i class="fa-solid fa-book-open" aria-hidden="true"></i><strong>叙笺</strong><span id="tw-toggle-label">拟回复</span></span><button id="tw-cue-entry" aria-haspopup="dialog" aria-controls="tw-cue">正文提示</button><button id="tw-map-entry" aria-haspopup="dialog" aria-controls="tw-memory">地图</button><button id="tw-memory-entry" aria-haspopup="dialog" aria-controls="tw-memory" aria-label="现场与记忆">记忆</button></summary>
        <div class="tw-sheet">
            <header class="tw-drawer-title"><h2 id="tw-player-heading">为玩家拟回复</h2><button id="tw-settings-entry" aria-haspopup="dialog" aria-controls="tw-settings">设置</button></header>
            <p id="tw-pov-note" class="tw-field-help"></p>
            <div class="tw-workbench">
                <details id="tw-brief"><summary id="tw-brief-label">本批要求</summary>
                    <label>候选方向<select id="tw-category" aria-label="候选方向"></select></label>
                    <label>玩家旁白<select id="tw-pov" aria-label="本线玩家旁白人称"><option value="follow">跟随原文</option><option value="first">第一人称</option><option value="second">第二人称</option><option value="third">第三人称</option><option value="omit">省略主语</option></select></label>
                    <label>如何称呼对方<select id="tw-player-address" aria-label="本线玩家对另一角色的称呼"><option value="auto">跟随原文</option><option value="you">对方用“你”</option><option value="third">对方用姓名或第三人称</option></select></label>
                    <p id="tw-direction-help" class="tw-field-help" hidden>写下想推进的事。候选供玩家选择；正文提示由角色在指定的回复中使用。</p>
                    <textarea id="tw-direction" aria-describedby="tw-direction-help" rows="2" placeholder="例如用第三人称，接着问下一班" aria-label="本批要求或导演意图"></textarea>
                    <button type="button" id="tw-director-apply" hidden>设为下一条正文提示</button>
                </details>
                <div class="tw-generation-actions"><button id="tw-generate">生成候选</button><button id="tw-cancel" hidden>停止</button></div>
            </div>
            <div id="tw-status"><div class="tw-card-progress"><span id="tw-card-status" role="status"></span><button id="tw-refill" hidden>补卡</button></div><p id="tw-run-error" role="alert"></p></div>
            <div id="tw-cards" role="region" aria-label="玩家候选"></div>
            <div class="tw-story-actions"><button id="tw-story" hidden title="沿用上一条玩家消息，重试未完成的正文">重试正文</button><button id="tw-keep" hidden>保留截停正文并记事</button></div>
        </div>`;
    settingsPage.innerHTML=`<header class="tw-cue-header"><h2 id="tw-settings-title">叙笺设置</h2><button id="tw-settings-back" aria-label="返回聊天">‹ 返回</button></header>
        <div class="tw-settings-form"><div class="tw-preference-fields">
                    <label>界面语言<select id="tw-language"><option value="auto">跟随酒馆</option><option value="zh">简体中文</option><option value="en">English</option></select></label>
                    <label>本轮人物依据<select id="tw-pref-evidence"><option value="light">轻量 · 最多 2 条</option><option value="standard">标准 · 最多 5 条</option><option value="rich">丰富 · 最多 7 条</option></select></label>
                    <label>候选条数<select id="tw-pref-count"><option value="auto">自动（至少 1 张）</option><option value="1">固定 1 张</option><option value="2">固定 2 张</option><option value="3">固定 3 张</option><option value="4">固定 4 张</option></select></label>
                    <label>候选篇幅<select id="tw-pref-length"><option value="auto">随场景</option><option value="short">精简</option><option value="expanded">展开</option></select></label>
                </div>
                <details class="tw-advanced"><summary>输出上限与长期文风</summary>
                    <p class="tw-field-help">Token 是模型计量文本的单位。可填 128–32768，留空沿用默认；宿主预设较小时取较小值。修改后点下方「保存输出与文风」。</p>
                    <label class="tw-body-switch"><input id="tw-pref-customBody" type="checkbox" aria-controls="tw-body-fields">自定义正文回复</label>
                    <small>默认跟随酒馆。打开并保存后，才使用下方的正文设置。</small>
                    <fieldset id="tw-body-fields" hidden disabled><legend>角色正文</legend><label>每次回复最多多少 token<input id="tw-pref-bodyTokens" type="number" inputmode="numeric" min="128" max="32768" step="1" placeholder="跟随宿主"></label>
                    <label>正文文风<textarea rows="2" maxlength="500" id="tw-pref-bodyStyle" placeholder="例如，多用对白，让情绪从动作里显出来。"></textarea></label></fieldset>
                    <fieldset><legend>玩家候选</legend><label>整批草稿最多多少 token<input id="tw-pref-cardTokens" type="number" inputmode="numeric" min="128" max="32768" step="1" placeholder="默认 2400"></label>
                    <label>候选文风<textarea rows="2" maxlength="500" id="tw-pref-cardStyle" placeholder="例如，每个选项都从玩家能做的一件事起笔。"></textarea></label></fieldset>
                    <small>候选上限也用于补写。审卡和记事各有独立预算。长期文风适用于本账号的受管单聊，本轮写作要求优先。</small>
                    <button id="tw-pref-save">保存输出与文风</button><span id="tw-pref-status" role="status"></span>
                </details>
                <details id="tw-timing" class="tw-advanced"><summary>最近一次运行 <span id="tw-run-brief"></span></summary><div class="tw-run-body">
                    <dl id="tw-batch-receipt"></dl><p id="tw-story-status"></p><p id="tw-memory-status"></p>
                    <details id="tw-phase-detail"><summary>阶段与请求明细</summary><ol></ol></details>
                    <details id="tw-preset-review"><summary>本批使用的预设条款</summary><div id="tw-preset-lines"></div></details>
                </div></details>
                <div class="tw-preference-footer"><small>前三项选好即保存。恢复默认会清空自定义上限和文风。</small><button id="tw-pref-reset">恢复默认</button></div><small id="tw-version" hidden></small></div>`;
    fullPage.innerHTML=`<header class="tw-cue-header"><h2 id="tw-full-title"></h2><button id="tw-full-back">返回聊天</button></header>
        <p id="tw-full-body"></p><div class="tw-full-actions"><button data-action="insert">放入输入框</button><button data-action="copy">复制</button><button data-action="send">直接发送这条</button></div><p id="tw-full-status" role="status"></p>`;
    cuePage.innerHTML=`<header class="tw-cue-header"><h2 id="tw-cue-title">正文提示</h2><button id="tw-cue-back" aria-label="返回聊天">‹ 返回</button></header>
        <div class="tw-cue-form">
            <label for="tw-cue-text">让正文留意什么</label>
            <textarea id="tw-cue-text" rows="3" maxlength="500" placeholder="例如，等交接完成再问她的打算"></textarea>
            <label class="tw-cue-count">用于第几条正文回复 <input id="tw-cue-turn" aria-label="第几条有效正文回复" type="number" inputmode="numeric" min="1" max="20" value="1"></label>
            <p>填 1 用于下一条。候选和失败回复不计，同一条重新生成沿用原提示。</p>
            <div id="tw-cue-state" role="status"></div><div id="tw-cue-error" role="alert"></div>
            <div class="tw-actions"><button id="tw-arm">设定提示</button><button id="tw-disarm">撤下提示</button></div>
        </div>`;
    memory.innerHTML=`<div class="tw-memory-layout">
        <header class="tw-memory-header"><h1 id="tw-memory-title">现场与记忆</h1><button id="tw-back" aria-label="返回聊天">‹ 返回</button></header>
        <div class="tw-memory-scroll">
            <aside class="tw-memory-options">
                <nav id="tw-sections" aria-label="记忆分区"></nav>
                <label id="tw-view-field">栏目<select id="tw-view" aria-label="记忆视图"></select></label>
                <label id="tw-viewer-field">谁的视角<select id="tw-viewer" aria-label="知情视角"></select></label>
                <label id="tw-subject-field" hidden><span id="tw-subject-label">档案人物</span><select id="tw-subject"></select></label>
                <div id="tw-target-field" class="tw-related-to" hidden><label>对谁<select id="tw-target"></select></label><button id="tw-reverse">交换方向</button></div>
                <button id="tw-maintain" type="button" aria-pressed="false">维护与来源</button>
                <details id="tw-focus-options"><summary>自定义记忆查看人物</summary><label>默认查看人物<input id="tw-focus" maxlength="80" placeholder="留空查看当前角色的记忆"></label></details>
            </aside>
            <main class="tw-reading"><header class="tw-reading-heading"><h2 id="tw-view-title"></h2><p id="tw-view-description"></p></header><p id="tw-person-summary" hidden></p><section id="tw-highlights" aria-label="现场要点" hidden></section><section id="tw-atlas" aria-label="地图" hidden></section><div id="tw-records"></div><div class="tw-actions"><button id="tw-newer">较新页</button><button id="tw-older">较早页</button><button id="tw-save-retry" hidden>重试记事存盘</button></div></main>
        </div></div>`;
    const el = id => id==='memory' ? memory : root.querySelector('#tw-'+id) || memory.querySelector('#tw-'+id) || cuePage.querySelector('#tw-'+id) || settingsPage.querySelector('#tw-'+id) || fullPage.querySelector('#tw-'+id);
    for (const b of [...root.querySelectorAll('button'),...memory.querySelectorAll('button'),...cuePage.querySelectorAll('button'),...settingsPage.querySelectorAll('button'),...fullPage.querySelectorAll('button')]) b.type='button';
    // Capture only the authored template before adding any chat text or names.
    // Replaying these bindings also updates native option labels and aria names.
    const panels=[root,memory,cuePage,settingsPage,fullPage],bindings=[];
    fetch(new URL('../manifest.json',import.meta.url)).then(r=>r.ok?r.json():null).then(manifest=>{
        if (manifest?.version) {el('version').textContent=manifest.display_name||'Storyleaf v'+manifest.version;el('version').hidden=false;}
    }).catch(()=>{});
    for (const panel of panels) {
        const walker=document.createTreeWalker(panel,NodeFilter.SHOW_TEXT);
        for (let node; (node=walker.nextNode());) {
            const key=node.data.trim();
            if (key) bindings.push({node,key});
        }
        for (const node of panel.querySelectorAll('[aria-label],[title],[placeholder]')) {
            for (const attr of ['aria-label','title','placeholder']) {
                if(node.hasAttribute(attr)) bindings.push({node,attr,key:node.getAttribute(attr)});
            }
        }
    }
    const groups={'现场':['总览'],'人物':['人物档案','人物关系','心境'],'地点与路线':['地图'],'约定与日程':['日历']};
    const labels={'总览':'现场','地图':'地图','日历':'约定与日程','维护':'作者记事维护','逐楼':'逐楼','人物知情':'人物知情'};
    const remembered=new Map();
    function openGroup(group,initial) {
        const menu=el('view'),previous=menu.dataset.group;
        if(previous) remembered.set(previous,menu.value);
        menu.dataset.group=group;
        const views=groups[group]||['维护','逐楼','人物知情'];
        menu.replaceChildren(...views.map(view=>new Option(t(labels[view]||view),view)));
        menu.value=initial||remembered.get(group)||views[0];
        el('view-field').hidden=views.length===1;
        for(const b of el('sections').children) b.setAttribute('aria-pressed',String(b.dataset.group===group));
        el('maintain').textContent=t(group==='维护'?'返回栏目':'维护与来源');
        el('maintain').setAttribute('aria-pressed',String(group==='维护'));
        el('focus-options').hidden=group!=='维护';
    }
    let previousSection='现场';
    for (const label of Object.keys(groups)) {
        const button=document.createElement('button');
        button.textContent=t(label==='地点与路线'?'地图':label);button.type='button';button.dataset.group=label;
        button.onclick=()=>{previousSection=label;openGroup(label);el('view').dispatchEvent(new Event('change'));};
        el('sections').append(button);
    }
    el('maintain').onclick=()=>{
        openGroup(el('view').dataset.group==='维护'?previousSection:'维护');el('view').dispatchEvent(new Event('change'));
    };
    function resetNavigation() {previousSection='现场';openGroup('现场','总览');remembered.clear();}
    function language(value) {
        languageMode=['zh','en'].includes(value)?value:'auto';
        const next=uiLocale(languageMode);
        if (next===locale && root.lang) return false;
        locale=next;
        const category=el('category').value;
        for (const panel of panels) panel.lang=locale==='zh'?'zh-CN':'en';
        for (const {node,attr,key} of bindings) {
            if (attr) node.setAttribute(attr,t(key));else node.data=t(key);
        }
        el('category').replaceChildren(...Object.entries(categories).map(([id,key])=>new Option(t(key),id)));
        el('category').value=category||'context';
        for(const button of el('sections').children) button.textContent=t(button.dataset.group==='地点与路线'?'地图':button.dataset.group);
        openGroup(el('view').dataset.group||'现场',el('view').value);
        el('toggle-label').textContent=t(root.open?'收起候选':'拟回复');
        for (const b of el('cards').querySelectorAll('[data-action]')) b.textContent=t(b.dataset.action==='full'?'全文':'放入输入框');
        for (const id of ['full-status','cue-error','pref-status']) el(id).textContent='';
        if (lastTiming) timings(...lastTiming);
        return true;
    }
    const localeObserver=new MutationObserver(()=>{
        if (languageMode==='auto') root.dispatchEvent(new Event('storyleaf-language'));
    });
    localeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
    let lastTiming;
    language('auto');resetNavigation();
    anchor.before(root);
    document.body.append(memory,cuePage,settingsPage,fullPage);
    root.addEventListener('toggle',()=>{el('toggle-label').textContent=t(root.open?'收起候选':'拟回复');});
    root.addEventListener('keydown',event=>{
        if (event.key==='Escape' && root.open) {
            root.open=false;root.querySelector('summary').focus({preventScroll:true});event.stopPropagation();
        }
    });
    el('full-back').onclick=()=>fullPage.close();
    el('settings-entry').onclick=event=>{
        event.preventDefault();event.stopPropagation();
        if (!settingsPage.open) {
            settingsPage.showModal();el('settings-back').focus({preventScroll:true});
        }
    };
    el('settings-back').onclick=()=>settingsPage.close();
    settingsPage.addEventListener('close',()=>{
        if (!root.hidden && root.isConnected && document.activeElement===document.body) el('settings-entry').focus({preventScroll:true});
    });
    el('cue-entry').onclick=event=>{
        event.preventDefault();event.stopPropagation();
        if (cuePage.open) return;
        el('cue-error').textContent='';
        cuePage.showModal();
        el('cue-back').focus({preventScroll:true});
    };
    const closeCue=()=>{if(cuePage.open) cuePage.close();};
    el('cue-back').onclick=closeCue;
    cuePage.addEventListener('close',()=>{if (!root.hidden && root.isConnected && document.activeElement===document.body) el('cue-entry').focus({preventScroll:true});});
    let backState;
    const entry=el('memory-entry'), back=el('back');
    function openMemory(event){
        event.preventDefault();
        event.stopPropagation();
        if (memory.open) return;
        const chat=document.getElementById('chat');
        backState={chat,scroll:chat?.scrollTop,panel:root.scrollTop,trigger:event.currentTarget};
        memory.showModal();back.focus({preventScroll:true});
        memory.dispatchEvent(new Event('storyleaf-page'));
    };
    entry.onclick=openMemory;
    el('map-entry').onclick=event=>{
        previousSection='地点与路线';openGroup(previousSection,'地图');
        el('view').dispatchEvent(new Event('change'));openMemory(event);
    };
    back.onclick=()=>memory.close();
    memory.addEventListener('close',()=>{
        // A close event is queued. Another shortcut may have reopened this dialog already.
        if (memory.open || !backState) return;
        atlasPanel.hide();
        const {chat,scroll,panel,trigger}=backState;backState=null;
        if (root.hidden || !root.isConnected) return;
        (trigger||entry).focus({preventScroll:true});root.scrollTop=panel;
        if (chat?.isConnected) chat.scrollTop=scroll;
    });
    // Match the host's readable foreground. Keep the journal surface opaque
    // so wallpaper, blur and text shadows cannot lower card contrast.
    function matchTheme() {
        const channels=getComputedStyle(anchor).color.match(/[\d.]+/g)?.slice(0,3).map(Number);
        if (!channels || channels.length!==3) return;
        const [r,g,b]=channels;
        const tone=.2126*r+.7152*g+.0722*b > 145 ? 'dark' : 'light';
        root.dataset.tone=tone;
        memory.dataset.tone=tone;cuePage.dataset.tone=tone;settingsPage.dataset.tone=tone;fullPage.dataset.tone=tone;
    }
    const themeObserver=new MutationObserver(matchTheme);
    for (const target of [document.body,document.documentElement]) {
        themeObserver.observe(target,{attributes:true,attributeFilter:['class','style']});
    }
    matchTheme();
    function size() {
        const viewport=window.visualViewport;
        const height=Math.floor(viewport?.height||window.innerHeight);
        const composer=Math.ceil(anchor.getBoundingClientRect().height);
        if (document.activeElement?.id==='send_textarea' && height-composer<155) root.open=false;
        root.style.setProperty('--tw-height',height+'px');
        root.style.setProperty('--tw-composer',composer+'px');
        for (const dialog of [cuePage,settingsPage,fullPage]) {
            dialog.style.setProperty('--tw-height',height+'px');
            dialog.style.setProperty('--tw-center',Math.floor((viewport?.offsetTop||0)+height/2)+'px');
        }
        memory.style.setProperty('--tw-height',height+'px');
        memory.style.setProperty('--tw-offset',Math.floor(viewport?.offsetTop||0)+'px');
    }
    const composerObserver=new ResizeObserver(size);
    composerObserver.observe(anchor);
    window.visualViewport?.addEventListener('resize',size);
    window.visualViewport?.addEventListener('scroll',size);
    window.addEventListener('resize',size);size();
    function afterPick() {
        const viewport = window.visualViewport;
        const width = Math.min(root.clientWidth, viewport?.width ?? window.innerWidth);
        const height = viewport?.height ?? window.innerHeight;
        if (matchMedia('(pointer: coarse)').matches || width < 620 || height - root.getBoundingClientRect().height < 280) root.open = false;
    }
    let fullCard=null, sendBusy=false;
    function openFull(card,actions) {
        fullCard=card;
        el('full-title').textContent=card.title;
        el('full-body').textContent=card.body;el('full-status').textContent='';
        for (const button of fullPage.querySelectorAll('[data-action]')) {
            const key=button.dataset.action;
            button.disabled=key==='send' && (sendBusy || card.body.trimStart().startsWith('/'));
            button.onclick=async()=>{
                if (key==='copy') {
                    const copied=await actions.copy(card);
                    if (fullPage.open && fullCard===card) el('full-status').textContent=t(copied?'已复制全文':'可选中全文，使用系统复制。');
                } else {fullPage.close();actions[key](card);}
            };
        }
        fullPage.showModal();el('full-back').focus({preventScroll:true});
    }
    function cards(list, actions) {
        const box=el('cards');
        if (fullPage.open && !list.includes(fullCard)) fullPage.close();
        const prefix=list.length>=box.children.length && [...box.children].every((node,i)=>node.storyleafCard===list[i]);
        if (!prefix) box.replaceChildren();
        for (const card of list.slice(box.children.length)) {
            const item=document.createElement('article'), title=document.createElement('h3'), body=document.createElement('p');
            const buttons=document.createElement('div');
            item.className='tw-card';item.storyleafCard=card;title.textContent=card.title;body.textContent=card.body;buttons.className='tw-card-actions';
            for (const [key,label] of [['full','全文'],['insert','放入输入框']]) {
                const button=document.createElement('button');
                button.type='button';button.textContent=t(label);button.dataset.action=key;
                button.onclick=()=>key==='full'?openFull(card,actions):actions.insert(card);
                buttons.append(button);
            }
            item.append(title,body,buttons);box.append(item);
        }
    }
    function setSendBusy(busy) {
        sendBusy=busy;
        if (fullPage.open) fullPage.querySelector('[data-action="send"]').disabled=busy || fullCard.body.trimStart().startsWith('/');
    }
    function selectPeople(field,names,fallback,requested=el(field).value) {
        const select=el(field);
        if ([...select.options].map(o=>o.value).join('\n')!==names.join('\n')) select.replaceChildren(...names.map(name=>new Option(name,name)));
        select.value=names.includes(requested)?requested:(fallback||'');
    }
    const people=(names,fallback)=>selectPeople('viewer',names,fallback);
    function showSection() {
        const view=el('view').value;
        const name=labels[view]||view;
        el('view-title').textContent=t(name);
        memory.dataset.view=view;
    }
    const atlasPanel=createMapBoard(el('atlas'),t);
    function records(groups,rows,byId,toggle,recheck,retry,evidence=()=>undefined,options={}) {
        showSection();
        const box=el('records'), opened=new Set([...box.querySelectorAll('details[open]')].map(d=>d.dataset.note));
        const scroller=memory.querySelector('.tw-memory-scroll'), scroll=scroller.scrollTop;box.replaceChildren();
        const locate=index=>{
            memory.addEventListener('close',()=>requestAnimationFrame(()=>byId(index)),{once:true});memory.close();
        };
        if (el('view').value==='地图') atlasPanel.update(options,rows,locate);
        else atlasPanel.hide();
        const highlights=el('highlights');highlights.replaceChildren();highlights.hidden=!options.overview;
        const frontIds=new Set();
        if(options.overview) {
            for(const {label,value,items} of overviewRows(groups,options.viewer,options.sceneFacts)) {
                const n=items[0],record=n && rows(n.source);
                const card=document.createElement(n && record?'details':'article');
                const line=document.createElement(n && record?'summary':'div');
                const head=document.createElement('small'),body=document.createElement('strong');
                head.textContent=t(label);body.textContent=value || n?.value || n?.quote || t('暂无已知记录');
                line.append(head,body);card.append(line);highlights.append(card);
                if(record) {
                    const quote=document.createElement('blockquote');quote.textContent=n.quote || n.value;
                    const jump=document.createElement('button');jump.type='button';jump.textContent=t('第 {n} 楼',{n:record.index});jump.onclick=()=>locate(record.index);
                    card.append(quote,jump);
                    if(n.id)frontIds.add(n.id);
                }
            }
        }
        function appendRecord(n,section) {
            if (n.key && n.text) {
                const card=document.createElement('details'), summary=document.createElement('summary'), body=document.createElement('p');
                card.dataset.note='card-'+n.key;card.open=opened.has(card.dataset.note);
                summary.textContent=t(n.label);body.className='tw-card-setting';body.textContent=n.text;
                card.append(summary,body);section.append(card);return;
            }
            if (n.failed) {
                const owner=rows(n.id);
                if (!owner) return;
                const block=document.createElement('article'), title=document.createElement('strong'), reason=document.createElement('p'), button=document.createElement('button');
                title.textContent=t('第 {n} 楼',{n:owner.index})+' · '+t('记事失败');reason.textContent=uiStatus(locale,n.failed);
                button.type='button';button.textContent=t('重试本楼记事');button.onclick=()=>retry(n.id);
                block.append(title,reason,button);section.append(block);return;
            }
            const source=rows(n.source);
            if (!source || source.rev!==n.sourceRevision) return;
            const detail=document.createElement('details'), summary=document.createElement('summary'), jump=document.createElement('button');
            detail.dataset.note=n.id;detail.open=opened.has(n.id);
            let fact=n.value?.includes(n.subject)?n.value:[n.subject,n.value].filter(Boolean).join(' · ');
            if (el('view').value==='地图' && n.spatial?.type==='position' && n.spatial.place) {
                fact=(n.colocated || [n.subject]).filter(Boolean).join(' · ')+' → '+n.spatial.place;
            }
            if (el('view').value==='地图' && n.spatial?.type==='route' && n.spatial.from && n.spatial.to) {
                const r=n.spatial, endpoints=r.from+(r.way==='both'?' ↔ ':' → ')+r.to;
                fact=r.via && r.via!==r.from && r.via!==r.to?r.via+' · '+endpoints:endpoints;
            }
            if (el('view').value==='日历' && n.agendaDue) {
                const when=n.condition || '';
                const resolved=n.agendaDue.resolved;
                const anchor=typeof resolved==='string'?resolved:resolved?t(resolved.key,resolved.values):'';
                const parties=[n.subject,n.target].filter(Boolean).join(' → ');
                fact=[when || (!anchor?t('时间未定'):''),anchor && anchor!==when?anchor:'',parties,n.topic || fact].filter(Boolean).join(' · ');
            }
            const lead=document.createElement('span'), meta=document.createElement('small'), floor=document.createElement('span');
            summary.className='tw-index-line';
            lead.className='tw-index-fact';
            meta.className='tw-index-meta';
            floor.className='tw-index-floor';
            floor.textContent=source.sourceType?source.name || t('设定原文'):t('第 {n} 楼',{n:source.index});
            lead.textContent=fact || journalLine(n);
            const history=n.mode==='state' && n.current===false?'历史':n.mode==='end'?'已结束':'';
            meta.textContent=[t(n.display||n.kind),n.topic,t(n.stageBefore),t(n.phase),n.condition,
                n.remaining && t('余项 {value}',{value:n.remaining}),n.pendingChange && t('待答提议「{value}」',{value:n.pendingChange.quote}),
                n.target && t('对 {value}',{value:n.target}),['猜测','说者声称'].includes(n.knowledge)?t(n.knowledge):'',t(history)].filter(Boolean).join(' · ');
            const route=n.spatial;
            if (route?.type==='route' && route.from && route.to) {
                meta.textContent+=' · '+route.from+(route.way==='both'?' ↔ ':' → ')+route.to+
                    (route.direction?' · '+route.direction:'');
            }
            summary.append(lead,floor);
            const fullMeta=meta.textContent;
            meta.textContent=n.agendaDue
                ?[t(n.stageBefore),t(n.phase || '已约定'),n.remaining && t('余项 {value}',{value:n.remaining}),
                    n.pendingChange && t('待答提议「{value}」',{value:n.pendingChange.condition || n.pendingChange.quote})].filter(Boolean).join(' · ')
                :[t(n.display || n.kind),t(history)].filter(Boolean).join(' · ');
            if (meta.textContent) summary.append(meta);
            jump.type='button'; jump.textContent=floor.textContent;
            if (source.sourceType) jump.hidden=true;
            else jump.onclick=() => locate(source.index);
            const change=document.createElement('button'); change.type='button';
            change.textContent=t(n.withdrawn?'恢复判断':'撤回判断'); change.onclick=()=>toggle(n);
            if(n.withdrawn) lead.prepend(t('已撤回')+' · ');
            const origin=document.createElement('p');
            origin.textContent=[t(n.knowledge),t(evidenceDescription(n)),n.matter,n.permission,
                source.sourceType?source.name:t('楼作者 {name}',{name:source.name}),n.speaker && t('实际说者 {name}',{name:n.speaker}),
                n.audienceStatus==='未明' && t('听者未明'),el('view').value==='维护'?
                (n.known.length?t('登记知情 {name}',{name:n.known.join(locale==='en'?', ':'、')}):t('知情未明')):
                    t('当前知情视角 {name}',{name:el('viewer').value}),
                n.expression && t('当时的表达「{value}」',{value:n.expression})].filter(Boolean).join(' · ');
            const quote=document.createElement('blockquote');quote.textContent=n.quote;
            const more=document.createElement('button');more.type='button';more.textContent=t('核对记录');
            const provenance=document.createElement('div');provenance.className='tw-provenance';
            const extra=document.createElement('p');extra.textContent=fullMeta;
            provenance.append(origin);if(fullMeta && fullMeta!==meta.textContent)provenance.append(extra);
            provenance.hidden=el('view').value!=='维护';more.setAttribute('aria-expanded',String(!provenance.hidden));
            more.onclick=()=>{provenance.hidden=!provenance.hidden;more.setAttribute('aria-expanded',String(!provenance.hidden));};
            detail.append(summary,quote,jump,more,provenance);
            if (!n.sceneOnly) provenance.append(change);
            const floors=new Set([source.index]);
            for (const id of [n.pendingChange?.id,n.linkedTo,n.revises,...(n.dependsOn||[])].filter(Boolean)) {
                const related=evidence(id), row=related && rows(related.source);
                if (!row || floors.has(row.index)) continue;
                floors.add(row.index);
                const button=document.createElement('button');
                button.type='button';button.textContent=t('相关依据 · 第 {n} 楼',{n:row.index});
                button.onclick=()=>locate(row.index);detail.append(button);
            }
            if (n.display==='待核依据') {
                const repair=document.createElement('button');repair.type='button';repair.textContent=t('重新核证本轮');
                repair.onclick=()=>recheck(n);detail.append(repair);
            }
            section.append(detail);
        }
        const listed=new Set();
        for (const {title,items:rawItems} of groups) {
            let items=uniqueNotes(rawItems || []);
            if(el('view').value==='地图' && title==='当前位置') {
                const shared=new Map();
                for(const n of items) {
                    const k=JSON.stringify([n.source,n.sourceRevision,n.quoteStart,n.quote,n.spatial?.place]);
                    const prior=shared.get(k);
                    if(prior) {if(!prior.colocated.includes(n.subject))prior.colocated.push(n.subject);}
                    else shared.set(k,{...n,colocated:[n.subject]});
                }
                items=[...shared.values()];
            }
            if(options.overview) items=items.filter(n=>{
                const key=JSON.stringify([n.source,n.subject,n.quote || n.value,n.target || '']);
                if(frontIds.has(n.id) || listed.has(key))return false;
                listed.add(key);return true;
            });
            if (!items.length)continue;
            const fold=title==='远期约定' || options.overview || (el('view').value==='地图' && title==='当前位置') ||
                (el('view').value==='日历' && title==='事项沿革');
            const section=title?document.createElement(fold?'details':'section'):box;
            if (title) {
                section.dataset.group=title;
                if (fold) {section.dataset.note='group-'+title;section.open=opened.has(section.dataset.note);}
                const heading=document.createElement(fold?'summary':'h2');
                const label=el('view').value==='日历' && title==='未完的事'?'已约定':title;
                heading.textContent=fold?t(label)+' · '+items.length:t(label);section.append(heading);box.append(section);
            }
            for (const item of items) appendRecord(item,section);
        }
        if (!box.childNodes.length && !options.overview && el('view').value!=='地图') box.textContent=t(el('view').value==='维护'?'此页暂无记事任务。':'当前视角在这一栏还没有可核实的记录。');
        scroller.scrollTop=scroll;
    }
    function timings(calls,summary) {
        // A language switch only needs display metrics. Do not keep the
        // candidate material or generation snapshot after its batch ends.
        const acceptedCount=summary?.accepted?.length ?? summary?.acceptedCount ?? summary?.diagnostics?.kept ?? 0;
        lastTiming=[calls,summary && {availableMs:summary.availableMs,elapsedMs:summary.elapsedMs,acceptedCount,
            status:summary.status,stages:summary.stages,presetRules:summary.presetRules,diagnostics:summary.diagnostics}];
        const detail=el('timing'), receipt=el('batch-receipt');
        receipt.replaceChildren();
        const linesBox=el('preset-lines');linesBox.replaceChildren();
        for(const rule of summary?.presetRules || []) {
            if(!rule?.text)continue;
            const origin=document.createElement('strong'),quote=document.createElement('blockquote');
            origin.textContent=rule.source || '';quote.textContent=rule.text;linesBox.append(origin,quote);
        }
        if(!linesBox.childNodes.length)linesBox.textContent=t('本批暂无匹配条款。');
        const first=summary?.availableMs==null?'—':uiStatus(locale,duration(summary.availableMs));
        el('run-brief').textContent=summary?t('首张 {first} · {cards} 张 · {requests} 次请求',{first,cards:acceptedCount,requests:calls.length}):'';
        for (const [label,value] of [
            ['首条候选可用',summary?.availableMs==null?'—':duration(summary.availableMs)],
            ['可用候选',summary?acceptedCount:'—'],
            ['模型请求次数',summary?calls.length:'—'],
            ['状态',summary?.status||'尚未生成']
        ]) {
            const term=document.createElement('dt'), description=document.createElement('dd');
            term.textContent=t(label);description.textContent=uiStatus(locale,String(value));receipt.append(term,description);
        }
        const lines=summary?[t('整批耗时')+' · '+uiStatus(locale,duration(summary.elapsedMs || 0)),...Object.entries(summary.stages||{}).map(([name,ms])=>name+' · '+duration(ms))]:[];
        if (summary) lines.push(t('补写次数')+' · '+calls.filter(c=>c.phase==='补写').length);
        if (summary) lines.push('本批 '+calls.length+' 次模型请求 · '+usageText(calls.map(c=>c.usage)));
        for (const call of calls) lines.push(call.phase+' · '+(call.duration||'等待返回')+' · '+usageText([call.usage]));
        const diag=summary?.diagnostics;
        if (diag) {
            for (const [field,label] of Object.entries({raw:'起草返回',parsed:'可解析',kept:'已保留',duplicates:'重复',contentErrors:'内容错误',formatErrors:'格式错误',overflow:'超出张数',local:'本地核对',independent:'模型复核'})) {
                if (Number.isFinite(diag[field])) lines.push(t(label)+' · '+diag[field]);
            }
            for (const card of diag.cards||[]) {
                if (card.reason) lines.push(t('第 {n} 批 · 候选 {i}',{n:card.attempt,i:card.index})+' · '+uiStatus(locale,card.reason));
            }
        }
        detail.querySelector('ol').replaceChildren(...lines.map(line=>{
            const li=document.createElement('li');li.textContent=uiStatus(locale,line);return li;
        }));
    }
    function leaveMemory() {
        backState=null;atlasPanel.hide();
        if (memory.open) memory.close();
        closeCue();if (settingsPage.open) settingsPage.close();if (fullPage.open) fullPage.close();
    }
    function dispose() {
        composerObserver.disconnect();themeObserver.disconnect();localeObserver.disconnect();
        window.visualViewport?.removeEventListener('resize',size);
        window.visualViewport?.removeEventListener('scroll',size);
        window.removeEventListener('resize',size);memory.remove();cuePage.remove();settingsPage.remove();fullPage.remove();
    }
    return {root,el,language,t,status:value=>uiStatus(locale,value),cards,records,resetNavigation,timings,people,selectPeople,afterPick,setSendBusy,leaveMemory,closeCue,dispose};
}
