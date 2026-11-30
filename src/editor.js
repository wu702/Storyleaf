export function protectEditor(input, current, signal) {
    let session = '', composing = false, lastValue = '', picked = null, sending = false, direct = null;
    let inserted=null;
    function trackEdit(value) {
        if (!inserted || lastValue===value) return;
        let left=0,tail=0;
        while (left<Math.min(lastValue.length,value.length) && lastValue[left]===value[left]) left++;
        while (tail<Math.min(lastValue.length,value.length)-left && lastValue.at(-1-tail)===value.at(-1-tail)) tail++;
        if (lastValue.length-tail<=inserted.start) inserted.start+=value.length-lastValue.length;
        else if (left<inserted.start+inserted.body.length) inserted=null;
    }
    const opts = {signal};
    const key = id => 'storyleaf.draft.'+id;
    function paragraphGap(edge, adjacent) {
        if (!edge || edge==='\n\n') return '';
        return adjacent==='\n'?'\n':'\n\n';
    }
    function remember() {
        if (!session || session !== current() || composing || direct) return;
        if (sending && !input.value) return;
        trackEdit(input.value);
        lastValue = input.value;
        if (picked && picked.text !== lastValue) picked = null;
        try {
            if (lastValue) localStorage.setItem(key(session),JSON.stringify({text:lastValue,picked,inserted}));
            else localStorage.removeItem(key(session));
        } catch { /* A full WebView store must never prevent typing. */ }
    }
    function switchTo(next) {
        if (next === session) return;
        const inherited = session && (input.value===lastValue || (direct && input.value===direct.body));
        session = next; inserted=null; sending=false; picked = null; composing = false;direct=null;
        let saved = null;
        try { if (next) saved = JSON.parse(localStorage.getItem(key(next))); } catch {}
        if (inherited || !input.value || saved?.text===input.value) {
            input.value = saved?.text || '';
            lastValue=input.value;
            if (typeof saved?.inserted?.body==='string' && Number.isInteger(saved.inserted.start) &&
                saved.inserted.start>=0 && input.value.startsWith(saved.inserted.body,saved.inserted.start)) inserted=saved.inserted;
            if (saved?.picked?.text === input.value) picked = saved.picked;
            input.dispatchEvent(new Event('input',{bubbles:true}));
        }
        trackEdit(input.value);
        lastValue = input.value;
    }
    input.addEventListener('compositionstart',() => {composing=true;},opts);
    input.addEventListener('compositionend',() => {composing=false;remember();},opts);
    input.addEventListener('input',remember,opts);
    document.addEventListener('visibilitychange',() => {if (document.hidden) remember();},opts);
    document.addEventListener('keydown',e => {
        if (session && e.target === input && (composing || e.isComposing || e.keyCode===229) && e.key==='Enter') e.stopImmediatePropagation();
    },{capture:true,signal});
    function restoreDirect(ticket) {
        if (!ticket || ticket!==direct) return;
        direct=null;sending=false;
        if (session!==current()) return;
        if (!input.value || input.value===ticket.body) {
            input.value=ticket.draft;
            picked=ticket.picked;
            input.setSelectionRange(ticket.start,ticket.end);
            input.dispatchEvent(new Event('input',{bubbles:true}));
        } else {
            picked=null;remember();
        }
    }
    return {switchTo,remember,
        beforeSend() { remember(); sending=true; },
        afterSend() {
            if (direct) return;
            if (sending && !input.value && lastValue) {
                input.value=lastValue; input.dispatchEvent(new Event('input',{bubbles:true}));
            }
            sending=false;
        },get picked(){return picked;},get composing(){return composing;},
        insert(card,pov) {
            if (composing || !session || current() !== session) return false;
            remember();
            const replacing=inserted && input.value.startsWith(inserted.body,inserted.start);
            const position=replacing?inserted.start:input.selectionEnd??input.value.length;
            const before=input.value.slice(0,position), after=input.value.slice(replacing?position+inserted.body.length:position);
            const prefix=replacing?'':paragraphGap(before.slice(-2),before.at(-1));
            const suffix=replacing?'':paragraphGap(after.slice(0,2),after[0]);
            picked = before || after ? null : {session,pov,text:card.body};
            input.value = before+prefix+card.body+suffix+after;
            inserted={start:position+prefix.length,body:card.body};
            lastValue=input.value;
            const end=position+prefix.length+card.body.length;
            input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();
            input.setSelectionRange(end,end);
            return true;
        },
        stageDirect(card,pov) {
            if (composing || direct || !session || current()!==session) return null;
            remember();
            direct={draft:input.value,picked,start:input.selectionStart,end:input.selectionEnd,body:card.body};
            input.value=card.body;picked={session,pov,text:card.body};
            input.dispatchEvent(new Event('input',{bubbles:true}));
            return direct;
        },restoreDirect,
        sent(sentText) {
            if (direct) {direct.sent=true;restoreDirect(direct);return;}
            sending=false;
            // The host can clear the input before emitting MESSAGE_SENT.
            if (!input.value || input.value === sentText) {
                try { localStorage.removeItem(key(session)); } catch {}
                lastValue = ''; picked = null; inserted=null;
            }
        }};
}
