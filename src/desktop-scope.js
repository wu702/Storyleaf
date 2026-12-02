import * as app from '/script.js';
import * as completion from '/scripts/openai.js';
import {PromptManager} from '/scripts/PromptManager.js';
import {power_user} from '/scripts/power-user.js';
import {initMacros} from '/scripts/macros.js';
import {cancelDebounce,getStringHash} from '/scripts/utils.js';
import {accountStorage} from '/scripts/util/AccountStorage.js';
import {extension_settings} from '/scripts/extensions.js';

// This module lives in the batch's own document. The native manager needs
// its configuration and token handler, but has no preset editor to render.
PromptManager.prototype.init=function(config,settings) {
    Object.assign(this.configuration,config);
    this.serviceSettings=settings;
    this.activeCharacter={id:config.promptOrder.dummyId};
    this.sanitizeServiceSettings();
};
PromptManager.prototype.render=function(){};
initMacros();

export async function assemble(spec) {
    const {settings,inputs,history,player,character,persona,model,formatting}=structuredClone(spec);
    const approvals={__migrated:'1'};
    // The parent has checked this exact frozen URL in the visible host.
    if(settings.reverse_proxy) approvals['Proxy_SkipConfirm_'+getStringHash(settings.reverse_proxy)]='true';
    accountStorage.init(approvals);
    Object.assign(completion.oai_settings,settings);
    if (!completion.promptManager) completion.setupChatCompletionPromptManager(completion.oai_settings);
    Object.assign(power_user,formatting,{persona_description:persona});
    app.chat_metadata.variables={};
    (extension_settings.variables??={}).global={};
    const actor={name:character,avatar:'storyleaf.png',description:inputs.charDescription,personality:'',scenario:'',mes_example:'',
        first_mes:'',data:{name:character,description:inputs.charDescription,extensions:{},system_prompt:inputs.systemPromptOverride,post_history_instructions:inputs.jailbreakPromptOverride}};
    app.characters.splice(0,app.characters.length,actor);
    app.setCharacterId(0);app.setCharacterName(character);app.setUserName(player,{toastPersonaNameChange:false});
    cancelDebounce(app.saveSettingsDebounced);
    app.chat.splice(0,app.chat.length,...history.map(r=>({is_user:r.role==='user',name:r.name,mes:r.content,extra:{}})));
    // The upstream desktop assembler reads at-depth extensions from its own
    // document. Replace this private iframe's previous task data on every ask.
    for (const key of Object.keys(app.extension_prompts)) delete app.extension_prompts[key];
    for (const [key,prompt] of Object.entries(inputs.extensionPrompts)) {
        app.setExtensionPrompt(key,prompt.value,prompt.position,prompt.depth,false,prompt.role);
    }
    const [messages]=await completion.prepareOpenAIMessages(inputs,true);
    const {generate_data}=await completion.createGenerationParameters(settings,model,'normal',messages);
    return generate_data;
}

export function setCountTokens(count) {
    jQuery.ajaxTransport('+json',options=>{
        const url=new URL(options.url,location.origin);
        if (url.origin!==location.origin || url.pathname!=='/api/tokenizers/openai/count') return;
        return {send(_headers,finish){
            count(url.pathname+url.search,options.data).then(json=>finish(200,'OK',{json}),()=>finish(503,'token count failed'));
        },abort(){}};
    });
}
