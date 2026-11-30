import {categories} from './genres.js';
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
    const root = document.createElement('details');
    const memory = document.createElement('dialog');
    const cuePage=document.createElement('dialog');
    const settingsPage=document.createElement('dialog');
    settingsPage.id='tw-settings';settingsPage.setAttribute('aria-labelledby','tw-settings-title');
    cuePage.id='tw-cue';cuePage.setAttribute('aria-labelledby','tw-cue-title');
    memory.id='tw-memory'; memory.setAttribute('aria-labelledby','tw-memory-title');
    root.id='tw-drawer'; root.hidden=true;
    root.innerHTML = `
        <summary class="tw-heading"><span class="tw-mark" aria-hidden="true"></span><button id="tw-settings-entry" aria-label="叙笺设置" aria-haspopup="dialog" aria-controls="tw-settings" title="叙笺设置"><strong>叙笺</strong></button><button id="tw-cue-entry" aria-haspopup="dialog" aria-controls="tw-cue">正文提示</button><button id="tw-memory-entry" aria-haspopup="dialog" aria-controls="tw-memory" aria-label="现场与记忆" title="现场与记忆">记忆</button><span class="tw-toggle" aria-label="展开或收起候选" title="展开或收起候选"><span class="tw-arrow" aria-hidden="true"></span></span></summary>
        <div class="tw-sheet">
            <div class="tw-workbench"><div class="tw-controls">
                <label>候选方向<select id="tw-category" aria-label="候选方向"></select></label>
                <div class="tw-generation-actions"><button id="tw-generate">生成候选</button><button id="tw-cancel" hidden>停止候选</button></div>
            </div>
            <details id="tw-brief"><summary id="tw-brief-label">本批要求</summary><p id="tw-direction-help" class="tw-field-help" hidden>写下你想推进的事。点「生成候选」会给出玩家的不同做法，选中并发送后才进入剧情。点「设为下一条正文提示」会登记这次要求，等你下次发送消息时由角色回应。</p><textarea id="tw-direction" aria-describedby="tw-direction-help" rows="2" placeholder="例如用第三人称，接着问下一班" aria-label="本批要求或导演意图"></textarea><button type="button" id="tw-director-apply" hidden>设为下一条正文提示</button>
            </details></div>
            <div id="tw-status" role="status"><span id="tw-card-status"></span><span id="tw-story-status"></span><span id="tw-memory-status"></span></div>
            <details id="tw-timing" hidden><summary></summary><ol></ol></details>
            <div class="tw-story-actions"><button id="tw-story" hidden title="沿用上一条玩家消息，重试未完成的正文">重试正文</button><button id="tw-keep" hidden>保留截停正文并记事</button></div>
            <div id="tw-cards" role="region" aria-label="玩家候选"></div>
        </div>`;
    settingsPage.innerHTML=`<header class="tw-cue-header"><h2 id="tw-settings-title">叙笺设置</h2><button id="tw-settings-back" aria-label="返回聊天">‹ 返回</button></header>
        <div class="tw-settings-form"><div class="tw-preference-fields">
                    <label>本轮人物依据<select id="tw-pref-evidence"><option value="light">轻量 · 最多 2 条</option><option value="standard">标准 · 最多 5 条</option><option value="rich">丰富 · 最多 7 条</option></select></label>
                    <label>候选条数<select id="tw-pref-count"><option value="auto">自动</option><option value="1">最多 1 条</option><option value="2">最多 2 条</option><option value="3">最多 3 条</option><option value="4">最多 4 条</option></select></label>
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
                <div class="tw-preference-footer"><small>前三项选好即保存。恢复默认会清空自定义上限和文风。</small><button id="tw-pref-reset">恢复默认</button></div></div>`;
    cuePage.innerHTML=`<header class="tw-cue-header"><h2 id="tw-cue-title">正文提示</h2><button id="tw-cue-back" aria-label="返回聊天">‹ 返回</button></header>
        <div class="tw-cue-form">
            <label for="tw-cue-text">让正文留意什么</label>
            <textarea id="tw-cue-text" rows="3" maxlength="500" placeholder="例如，等交接完成再问她的打算"></textarea>
            <label class="tw-cue-count">第 <input id="tw-cue-turn" aria-label="第几条有效正文回复" type="number" inputmode="numeric" min="1" max="20" value="1"> 条正文回复</label>
            <p>填 1 用于下一条。候选和失败回复不计，同一条重新生成沿用原提示。</p>
            <div id="tw-cue-state" role="status"></div><div id="tw-cue-error" role="alert"></div>
            <div class="tw-actions"><button id="tw-arm">设定提示</button><button id="tw-disarm">撤下提示</button></div>
        </div>`;
    memory.innerHTML=`<div class="tw-memory-layout">
        <header class="tw-memory-header"><button id="tw-back" aria-label="返回聊天">‹ 返回</button><h1 id="tw-memory-title">现场与记忆</h1></header>
        <div class="tw-memory-scroll">
            <aside class="tw-memory-options">
                <nav id="tw-sections" aria-label="记忆分区"></nav>
                <label>栏目<select id="tw-view" aria-label="记忆视图"></select></label>
                <label id="tw-viewer-field">谁的视角<select id="tw-viewer" aria-label="知情视角"></select></label>
                <label id="tw-subject-field" hidden><span id="tw-subject-label">档案人物</span><select id="tw-subject"></select></label>
                <div id="tw-target-field" class="tw-related-to" hidden><label>对谁<select id="tw-target"></select></label><button id="tw-reverse">交换方向</button></div>
                <details id="tw-focus-options"><summary>更改正文执笔人物</summary><label>正文视角人物<input id="tw-focus" maxlength="80" placeholder="留空跟随宿主角色"></label></details>
            </aside>
            <main class="tw-reading"><header class="tw-reading-heading"><h2 id="tw-view-title"></h2><p id="tw-view-description"></p></header><div id="tw-records"></div><div class="tw-actions"><button id="tw-newer">较新页</button><button id="tw-older">较早页</button><button id="tw-save-retry" hidden>重试记事存盘</button></div></main>
        </div></div>`;
    const el = id => id==='memory' ? memory : root.querySelector('#tw-'+id) || memory.querySelector('#tw-'+id) || cuePage.querySelector('#tw-'+id) || settingsPage.querySelector('#tw-'+id);
    for (const b of [...root.querySelectorAll('button'),...memory.querySelectorAll('button'),...cuePage.querySelectorAll('button'),...settingsPage.querySelectorAll('button')]) b.type='button';
    for (const [id,label] of Object.entries(categories)) el('category').add(new Option(label,id));
    const groups={'剧情':['总览','现场','摘要','地图','日历'],'人物':['心境','人物档案','人物关系','健康'],'知情':['人物知情','逐楼'],'工具':['当前注入','维护']};
    const labels={'现场':'眼前现场','摘要':'剧情进展','心境':'心境与打算','人物知情':'消息与来源','逐楼':'逐楼依据','当前注入':'发给模型的材料','维护':'作者记事维护'};
    const remembered=new Map();
    function openGroup(group,initial) {
        const menu=el('view'),previous=menu.dataset.group;
        if(previous) remembered.set(previous,menu.value);
        menu.dataset.group=group;
        menu.replaceChildren(...groups[group].map(view=>new Option(labels[view]||view,view)));
        menu.value=initial||remembered.get(group)||groups[group][0];
        for(const b of el('sections').children) b.setAttribute('aria-pressed',String(b.dataset.group===group));
    }
    for (const label of Object.keys(groups)) {
        const button=document.createElement('button');
        button.textContent=label;button.type='button';button.dataset.group=label;
        button.onclick=()=>{openGroup(label);el('view').dispatchEvent(new Event('change'));};
        el('sections').append(button);
    }
    function resetNavigation() {openGroup('剧情','总览');remembered.clear();}
    resetNavigation();
    anchor.before(root);
    document.body.append(memory,cuePage,settingsPage);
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
    entry.onclick=event=>{
        event.preventDefault();
        event.stopPropagation();
        if (memory.open) return;
        const chat=document.getElementById('chat');
        backState={chat,scroll:chat?.scrollTop,panel:root.scrollTop};
        memory.showModal();back.focus({preventScroll:true});
        memory.dispatchEvent(new Event('storyleaf-page'));
    };
    back.onclick=()=>memory.close();
    memory.addEventListener('close',()=>{
        if (!backState) return;
        const {chat,scroll,panel}=backState;backState=null;
        if (root.hidden || !root.isConnected) return;
        entry.focus({preventScroll:true});root.scrollTop=panel;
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
        memory.dataset.tone=tone;cuePage.dataset.tone=tone;settingsPage.dataset.tone=tone;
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
        const font=parseFloat(getComputedStyle(root).fontSize);
        const narrow=anchor.clientWidth>0 && anchor.clientWidth<17*font && matchMedia('(pointer: coarse)').matches;
        root.toggleAttribute('data-wide-input',narrow);
        if (narrow && document.activeElement?.id==='send_textarea' && height-composer<10*font) root.open=false;
        root.style.setProperty('--tw-height',height+'px');
        root.style.setProperty('--tw-composer',composer+'px');
        for (const dialog of [cuePage,settingsPage]) {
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
        if (width < 550 || height - root.getBoundingClientRect().height < 320) root.open = false;
    }
    function cards(list, actions) {
        const fragment = document.createDocumentFragment();
        for (const card of list) {
            const item=document.createElement('article'), title=document.createElement('strong'), body=document.createElement('span');
            const buttons=document.createElement('div');
            item.className='tw-card';title.textContent=card.title;body.textContent=card.body;buttons.className='tw-card-actions';
            for (const [key,label] of [['insert','插入'],['copy','复制'],['send','发送']]) {
                const b=document.createElement('button');
                b.type='button';b.textContent=label;b.dataset.action=key;
                b.title={copy:'复制此候选',insert:'插入到当前草稿',send:'将此候选作为下一条消息发送'}[key];
                if (key==='send' && card.body.trimStart().startsWith('/')) {
                    b.disabled=true;b.dataset.command='true';b.title='以斜杠开头的内容可先插入草稿';
                }
                b.onclick=()=>actions[key](card);
                buttons.append(b);
            }
            item.append(title,body,buttons);fragment.append(item);
        }
        el('cards').replaceChildren(fragment);
    }
    function revealCards() {
        if (!root.open || !el('cards').firstElementChild) return;
        const offset=el('cards').getBoundingClientRect().top-root.getBoundingClientRect().top;
        const header=root.querySelector('.tw-heading').getBoundingClientRect().height;
        if (offset>root.clientHeight*.45) root.scrollTop+=offset-header-6;
    }
    function setSendBusy(busy) {
        for (const button of el('cards').querySelectorAll('[data-action="send"]:not([data-command])')) button.disabled=busy;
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
        el('view-title').textContent=name;
        el('focus-options').hidden=el('view').dataset.group!=='工具';
        memory.dataset.view=view;
    }
    function injection(viewer,actor,text) {
        showSection();
        const box=el('records');
        if (!text) {
            box.textContent=actor && actor!==viewer?'正文由'+actor+'执笔。将知情视角切到该人物可查看材料。':'当前尚未登记正文材料。';
            return;
        }
        const section=document.createElement('section');
        section.className='tw-injection-card';
        const heading=document.createElement('h2');
        heading.textContent=actor+' · '+Array.from(text).length+' 字符';
        section.append(heading);
        // Preview complete lines from this exact registered value. Opening the
        // disclosure always exposes the original wording and order.
        const lines=text.split('\n');
        const drivers=lines.filter(line=>/^[^·]{1,16} · 第\d+楼/u.test(line));
        const observations=lines.filter(line=>/^第\d+楼(?:（|目前)/u.test(line));
        const evidence=[...drivers,...observations].slice(0,4);
        if (evidence.length) {
            const title=document.createElement('h3'), list=document.createElement('ul');
            title.textContent='本轮取材摘录';
            for (const line of evidence) {
                const item=document.createElement('li');item.textContent=line;list.append(item);
            }
            section.append(title,list);
        }
        const details=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('pre');
        summary.textContent='完整登记原文';
        body.className='tw-injection';body.textContent=text;
        details.open=!evidence.length;details.append(summary,body);
        section.append(details);box.replaceChildren(section);
    }
    function records(groups,rows,byId,toggle,recheck,retry,evidence=()=>undefined) {
        showSection();
        const box=el('records'), opened=new Set([...box.querySelectorAll('details[open]')].map(d=>d.dataset.note));
        const scroller=memory.querySelector('.tw-memory-scroll'), scroll=scroller.scrollTop;box.replaceChildren();
        const locate=index=>{
            memory.addEventListener('close',()=>requestAnimationFrame(()=>byId(index)),{once:true});memory.close();
        };
        function appendRecord(n,section) {
            if (n.key && n.text) {
                const card=document.createElement('details'), summary=document.createElement('summary'), body=document.createElement('p');
                card.dataset.note='card-'+n.key;card.open=opened.has(card.dataset.note);
                summary.textContent=n.label;body.className='tw-card-setting';body.textContent=n.text;
                card.append(summary,body);section.append(card);return;
            }
            if (n.failed) {
                const owner=rows(n.id);
                if (!owner) return;
                const block=document.createElement('article'), title=document.createElement('strong'), reason=document.createElement('p'), button=document.createElement('button');
                title.textContent='第 '+(owner.index+1)+' 楼 · 记事失败';reason.textContent=n.failed;
                button.type='button';button.textContent='重试本楼记事';button.onclick=()=>retry(n.id);
                block.append(title,reason,button);section.append(block);return;
            }
            const source=rows(n.source);
            if (!source || source.rev!==n.sourceRevision) return;
            const detail=document.createElement('details'), summary=document.createElement('summary'), jump=document.createElement('button');
            detail.dataset.note=n.id;detail.open=opened.has(n.id);
            const fact=n.value?.includes(n.subject)?n.value:[n.subject,n.value].filter(Boolean).join(' · ');
            const lead=document.createElement('span'), meta=document.createElement('small');
            lead.textContent=fact || journalLine(n);
            const history=n.mode==='state' && n.current===false?'历史':n.mode==='end'?'已结束':'';
            meta.textContent=[n.display||n.kind,el('view').value==='心境' && '第 '+(source.index+1)+' 楼',n.condition,n.target && '对 '+n.target,
                n.knowledge==='猜测' || n.knowledge==='说者声称'?n.knowledge:'',history].filter(Boolean).join(' · ');
            summary.append(lead,meta);
            jump.type='button'; jump.textContent='第 '+(source.index+1)+' 楼';
            jump.onclick=() => locate(source.index);
            const change=document.createElement('button'); change.type='button';
            change.textContent=n.withdrawn?'恢复判断':'撤回判断'; change.onclick=()=>toggle(n);
            if(n.withdrawn) lead.prepend('已撤回 · ');
            const origin=document.createElement('p');
            origin.textContent=[n.knowledge,evidenceDescription(n),n.matter,n.permission].filter(Boolean).join(' · ')+'　楼作者 '+source.name+(n.speaker?' · 实际说者 '+n.speaker:'')+
                (n.audienceStatus==='未明'?' · 听者未明':'')+' · '+(el('view').value==='维护'?(n.known.length?'登记知情 '+n.known.join('、'):'知情未明'):'当前知情视角 '+el('viewer').value);
            const quote=document.createElement('blockquote');quote.textContent=n.quote;
            if (n.expression) origin.textContent+=' · 当时的表达「'+n.expression+'」';
            detail.append(summary,origin,quote,jump,change);
            const floors=new Set([source.index]);
            for (const id of [n.revises,...(n.dependsOn||[])]) {
                const related=evidence(id), row=related && rows(related.source);
                if (!row || floors.has(row.index)) continue;
                floors.add(row.index);
                const button=document.createElement('button');
                button.type='button';button.textContent='相关依据 · 第 '+(row.index+1)+' 楼';
                button.onclick=()=>locate(row.index);detail.append(button);
            }
            if (n.display==='待核依据') {
                const repair=document.createElement('button');repair.type='button';repair.textContent='重新核证本轮';
                repair.onclick=()=>recheck(n);detail.append(repair);
            }
            section.append(detail);
        }
        for (const {title,items} of groups) {
            const section=title?document.createElement('section'):box;
            if (title) {section.dataset.group=title;const heading=document.createElement('h2');heading.textContent=title;section.append(heading);box.append(section);}
            for (const item of items) appendRecord(item,section);
        }
        if (!box.childNodes.length) box.textContent=el('view').value==='维护'?'此页暂无记事任务。':'当前视角在这一栏还没有可核实的记录。';
        scroller.scrollTop=scroll;
    }
    function timings(calls) {
        const detail=el('timing');
        detail.hidden=!calls.length;
        if (!calls.length) detail.open=false;
        detail.querySelector('summary').textContent='本批调用 · '+calls.length+' 次';
        detail.querySelector('ol').replaceChildren(...calls.map(call=>{
            const item=document.createElement('li');
            item.textContent=call.phase+' · '+(call.duration||'等待返回');
            return item;
        }));
    }
    function leaveMemory() {
        backState=null;
        if (memory.open) memory.close();
        closeCue();if (settingsPage.open) settingsPage.close();
    }
    function dispose() {
        composerObserver.disconnect();themeObserver.disconnect();
        window.visualViewport?.removeEventListener('resize',size);
        window.visualViewport?.removeEventListener('scroll',size);
        window.removeEventListener('resize',size);memory.remove();cuePage.remove();settingsPage.remove();
    }
    return {root,el,cards,records,resetNavigation,injection,timings,people,selectPeople,afterPick,revealCards,setSendBusy,leaveMemory,closeCue,dispose};
}
