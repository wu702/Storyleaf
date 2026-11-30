import {tavernHost} from './src/host.js';
import {drawer} from './src/ui.js';
import {connect} from './src/controller.js';

function install() {
    const anchor=document.querySelector('#send_form'), input=document.querySelector('#send_textarea');
    if (!anchor || !input || document.getElementById('tw-drawer')) return;
    const dispose=connect(tavernHost(),drawer(anchor),input);
    window.addEventListener('pagehide',event => {if (!event.persisted) dispose();},{once:true});
}
if (document.querySelector('#send_form')) install();
else jQuery(install);
