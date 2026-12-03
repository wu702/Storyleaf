import {taskApiSettings,saveTaskApi,hasTaskApiKey} from './custom-api.js';

const copy={
    title:['模型连接','Model connection'],
    scope:['候选、补写、审卡、现场取材和记忆','Candidates, review, scene extraction, and memory'],
    host:['跟随酒馆','Use the host connection'],
    custom:['自定义 OpenAI 兼容 API','Custom OpenAI-compatible API'],
    url:['API 地址','API endpoint'],
    model:['模型 ID','Model ID'],
    key:['API Key（仅保存在本次页面内）','API key (this page session only)'],
    savedKey:['已填写，可留空保留当前地址的 Key','Key set for this endpoint. Leave blank to keep it.'],
    anonymous:['此端点无需 API Key','This endpoint needs no API key'],
    notice:['启用后，本轮候选与记忆任务所需的故事材料会发送到所填地址。','When enabled, the story material needed for candidate and memory tasks goes to this endpoint.'],
    body:['角色正文使用酒馆当前的 API 连接、预设、流式和停止控制。','Story replies use the host API connection, preset, streaming, and stop control.'],
    open:['打开酒馆 API 连接','Open host API connections'],
    save:['保存模型连接','Save model connection'],
    success:['连接已保存','Connection saved'],
};

export function mountTaskApi(container,context) {
    if (!container) return ()=>{};
    const box=document.createElement('details');
    box.className='tw-advanced';box.id='tw-api-settings';
    const fields=document.createElement('fieldset');
    const labels=[];
    function words(key) {
        const node=document.createTextNode('');
        labels.push({node,key});
        return node;
    }
    const summary=document.createElement('summary');
    summary.append(words('title'));
    box.append(summary);
    function field(parent,caption,type) {
        const label=document.createElement('label');
        const control=document.createElement(type==='select'?'select':'input');
        control.id='tw-api-'+caption;
        if (type!=='select') control.type=type;
        if (type==='checkbox') label.append(control,words(caption));
        else label.append(words(caption),control);
        parent.append(label);
        return control;
    }
    const mode=field(box,'scope','select');
    for (const value of ['host','custom']) {
        const option=document.createElement('option');
        option.value=value;option.append(words(value));mode.append(option);
    }
    const endpoint=field(fields,'url','url');
    endpoint.placeholder='https://api.example.com/v1';
    const model=field(fields,'model','text');
    const key=field(fields,'key','password');
    key.autocomplete='off';
    for (const input of [model,endpoint,key]) {input.spellcheck=false;input.autocapitalize='none';}
    const anonymous=field(fields,'anonymous','checkbox');
    const notice=document.createElement('small');
    notice.append(words('notice'));fields.append(notice);box.append(fields);
    const save=document.createElement('button');save.type='button';save.id='tw-api-save';save.append(words('save'));
    const status=document.createElement('span');status.id='tw-api-status';status.setAttribute('role','status');
    box.append(save,status);
    const body=document.createElement('p');
    body.append(words('body'));box.append(body);
    const open=document.createElement('button');open.type='button';open.id='tw-api-host';open.append(words('open'));
    const hostButton=document.querySelector('#sys-settings-button .drawer-toggle');
    open.hidden=!hostButton;
    open.onclick=()=>{
        const dialog=container.closest('dialog');
        dialog?.close();
        if (!document.querySelector('#rm_api_block.openDrawer')) hostButton?.click();
    };
    box.append(open);container.append(box);
    const dialog=container.closest('dialog');
    const locale=()=>(dialog?.lang || document.documentElement.lang || 'zh').startsWith('zh')?0:1;
    function translate() {
        const i=locale();
        for (const {node,key} of labels) node.data=copy[key][i];
        key.placeholder=hasTaskApiKey(context())?copy.savedKey[i]:'';
    }
    function visibility() {fields.hidden=mode.value!=='custom';fields.disabled=fields.hidden;key.disabled=anonymous.checked;}
    function read() {
        const saved=taskApiSettings(context());
        mode.value=saved.mode;endpoint.value=saved.url;model.value=saved.model;
        anonymous.checked=saved.anonymous;key.value='';status.textContent='';
        visibility();translate();
    }
    mode.onchange=visibility;
    anonymous.onchange=()=>{if(anonymous.checked) key.value='';visibility();};
    box.addEventListener('toggle',()=>{if(box.open) read();});
    function close() {key.value='';box.open=false;}
    dialog?.addEventListener('close',close);
    save.onclick=()=>{
        try {
            saveTaskApi(context(),{mode:mode.value,url:endpoint.value,model:model.value,key:key.value,anonymous:anonymous.checked});
            read();status.textContent=copy.success[locale()];
        } catch(error) {status.textContent=error.message;}
    };
    const observer=new MutationObserver(translate);
    if (dialog) observer.observe(dialog,{attributes:true,attributeFilter:['lang']});
    read();
    return ()=>{observer.disconnect();dialog?.removeEventListener('close',close);key.value='';box.remove();};
}
