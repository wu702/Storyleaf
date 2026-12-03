const settingsKey='storyleafTaskApi';
const passwords=new WeakMap();

const messages={
    address:['请填写 OpenAI 兼容的 HTTPS 地址。本机服务可用 HTTP。','Enter an OpenAI-compatible HTTPS URL. Loopback servers can use HTTP.'],
    model:['请填写模型 ID。','Enter the model ID.'],
    secret:['请在叙笺设置中重新输入 API Key，或明确选择无需 Key。','Re-enter the API key in Storyleaf settings, or explicitly select No key required.'],
    changed:['模型连接已更改，请重新生成。','The model connection changed. Start a new generation.'],
    network:['自定义 API 连接失败。检查地址、网络、浏览器跨域许可或宿主端点许可。','Custom API connection failed. Check the endpoint, network, CORS, or host endpoint permission.'],
    response:['自定义 API 返回了无效的 Chat Completions 响应。','The custom API returned an invalid Chat Completions response.'],
};
function problem(c,name) {
    const language=c?.extensionSettings?.storyleaf?.uiLanguage;
    const english=language==='en' || language!=='zh' && !/^zh/i.test(globalThis.document?.documentElement?.lang||globalThis.navigator?.language||'zh');
    return Error(messages[name][english?1:0]);
}

export function taskApiSettings(c) {
    const value=c.extensionSettings?.[settingsKey];
    return {mode:value?.mode==='custom'?'custom':'host',url:value?.url||'',model:value?.model||'',anonymous:value?.anonymous===true};
}
export function apiEndpoint(value,c) {
    let url;
    try {url=new URL(String(value).trim());} catch {throw problem(c,'address');}
    const local=url.hostname==='localhost' || url.hostname==='[::1]' || /^127\.\d+\.\d+\.\d+$/.test(url.hostname);
    if (!(url.protocol==='https:' || url.protocol==='http:' && local) ||
        url.username || url.password || url.search || url.hash) throw problem(c,'address');
    url.pathname=url.pathname.replace(/\/+$/,'');
    if (!url.pathname.endsWith('/chat/completions')) url.pathname=url.pathname.replace(/\/$/,'')+'/chat/completions';
    return url.href;
}
export function saveTaskApi(c,input) {
    const owner=c.extensionSettings;
    const prior=taskApiSettings(c);
    if (input.mode!=='custom') {
        owner[settingsKey]={...prior,mode:'host'};
        passwords.delete(owner);
    } else {
        const url=apiEndpoint(input.url,c),model=String(input.model||'').trim();
        if (!model || /[\x00-\x1f\x7f]/.test(model)) throw problem(c,'model');
        const anonymous=input.anonymous===true;
        const value=String(input.key||'').trim();
        const old=passwords.get(owner);
        const key=anonymous?'':value || (old?.url===url?old.value:'');
        if (!anonymous && (!key || /[\x00-\x1f\x7f]/.test(key))) throw problem(c,'secret');
        owner[settingsKey]={mode:'custom',url,model,anonymous};
        if (key) passwords.set(owner,{url,value:key});
        else passwords.delete(owner);
    }
    c.saveSettingsDebounced?.();
}
export function hasTaskApiKey(c) {return passwords.has(c.extensionSettings);}
export function taskApiConnection(c) {
    const current=taskApiSettings(c);
    if (current.mode==='host') return null;
    const url=apiEndpoint(current.url,c);
    if (!current.model || /[\x00-\x1f\x7f]/.test(current.model)) throw problem(c,'model');
    const password=passwords.get(c.extensionSettings);
    if (!current.anonymous && (!password?.value || password.url!==url)) throw problem(c,'secret');
    // This reference identifies an approved configuration. Only the sender can obtain its key.
    return c.extensionSettings[settingsKey];
}

let checkedBridge;
async function verifiedAndroidBridge() {
    const app=globalThis.__TAURI__;
    if (globalThis.__TAURITAVERN_HOST__?.platform!=='android' || !app?.core?.invoke) return false;
    // This native release restricts user-provided endpoint redirects to their approved origin.
    // Desktop SillyTavern and unknown native hosts use browser Fetch with redirects disabled.
    checkedBridge??=Promise.all([app.core.invoke('plugin:app|name'),app.core.invoke('plugin:app|version')])
        .then(([name,version])=>name==='TauriTavern' && version==='2.5.1').catch(()=>false);
    return checkedBridge;
}

export async function requestCustomCompletion(c,connection,messages,budget,signal,options={}) {
    const native=await (options.native??verifiedAndroidBridge());
    signal?.throwIfAborted();
    if (!connection || taskApiConnection(c)!==connection) throw problem(c,'changed');
    const url=apiEndpoint(connection.url,c),key=connection.anonymous?'':passwords.get(c.extensionSettings).value;
    const body={model:connection.model,messages,stream:false,max_tokens:budget};
    if (new URL(url).origin==='https://api.deepseek.com' && /^deepseek-(?:flash|v4-(?:flash|pro))$/u.test(connection.model))
        body.thinking={type:'disabled'};
    if (Number.isFinite(options.temperature)) body.temperature=options.temperature;
    let destination=url;
    let headers={'Content-Type':'application/json'};
    if (native) {
        destination='/api/backends/chat-completions/generate';
        headers=c.getRequestHeaders();
        Object.assign(body,{chat_completion_source:body.thinking?'deepseek':'openai',reverse_proxy:url.slice(0,-'/chat/completions'.length),proxy_password:key});
        if (body.thinking) body.include_reasoning=false;
    } else if (key) headers.Authorization='Bearer '+key;
    let response;
    try {
        response=await (options.send??fetch)(destination,{method:'POST',headers,body:JSON.stringify(body),signal,
            credentials:native?'same-origin':'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'});
    } catch {
        signal?.throwIfAborted();
        throw problem(c,'network');
    }
    if (!response.ok) throw Error(problem(c,'network').message+' (HTTP '+response.status+')');
    let payload;
    try {payload=await response.json();} catch {signal?.throwIfAborted();throw problem(c,'response');}
    if (payload?.error || (native && String(payload?.id||'').startsWith('tauritavern-error-')) ||
        !Array.isArray(payload?.choices) || !payload.choices.length) throw problem(c,'response');
    const usage={};
    for (const name of ['prompt_tokens','completion_tokens','total_tokens']) {
        if (Number.isFinite(payload.usage?.[name])) usage[name]=payload.usage[name];
    }
    return {choices:payload.choices,usage};
}
