// Track the current host textarea by chat. Each range refers to JavaScript
// string offsets, the same units selectionStart and setRangeText use.
export function protectEditor(input, current, signal) {
    let session='', lastValue='', inserted=null, modelRanges=[], sending=false, direct=null;
    let composing=false, compositionEnter=false, beforeEdit=null;
    const opts={signal}, key=id=>'storyleaf.draft.'+id;

    function editBounds(value) {
        // Native beforeinput resolves edits inside repeated text (e.g. 'aaa').
        const edit=beforeEdit;beforeEdit=null;
        if (edit && lastValue===edit.value && value.startsWith(lastValue.slice(0,edit.start)) &&
            value.endsWith(lastValue.slice(edit.end)) && value.length>=edit.start+lastValue.length-edit.end) return edit;
        let start=0,end=lastValue.length,tail=value.length;
        while (start<end && start<tail && lastValue[start]===value[start]) start++;
        while (end>start && tail>start && lastValue[end-1]===value[tail-1]) {end--;tail--;}
        return {start,end};
    }
    function trackEdit(value) {
        if (lastValue===value) {beforeEdit=null;return;}
        const {start,end}=editBounds(value), shift=value.length-lastValue.length;
        if (inserted) {
            if (end<=inserted.start) inserted.start+=shift;
            else if (start<inserted.start+inserted.body.length) inserted=null;
        }
        modelRanges=modelRanges.flatMap(([left,right])=>{
            const ranges=[];
            if (left<start) ranges.push([left,Math.min(start,right)]);
            if (right>end) ranges.push([Math.max(left,end)+shift,right+shift]);
            return ranges;
        });
    }
    function picked() {
        if (direct) return {session,pov:direct.pov,text:direct.body};
        if (!modelRanges.length) return null;
        return {session,pov:inserted?.body===lastValue?inserted.pov:'follow',text:lastValue};
    }
    function remember() {
        if (!session || session!==current() || direct || sending && !input.value) return;
        trackEdit(input.value);lastValue=input.value;
        try {
            if (lastValue) localStorage.setItem(key(session),JSON.stringify({text:lastValue,inserted,modelRanges}));
            else localStorage.removeItem(key(session));
        } catch { /* A full WebView store must never prevent typing. */ }
    }
    function switchTo(next) {
        if (next===session) return;
        const inherited=session && (input.value===lastValue || input.value===direct?.body);
        session=next;inserted=null;modelRanges=[];sending=false;composing=false;compositionEnter=false;
        beforeEdit=null;direct=null;
        let saved;
        try {if (next) saved=JSON.parse(localStorage.getItem(key(next)));} catch {}
        if (inherited || !input.value || saved?.text===input.value) {
            input.value=typeof saved?.text==='string'?saved.text:'';
            if (saved?.inserted?.body && Number.isInteger(saved.inserted.start) && saved.inserted.start>=0 &&
                input.value.startsWith(saved.inserted.body,saved.inserted.start)) {
                inserted={...saved.inserted,pov:saved.inserted.pov||saved.picked?.pov||'follow'};
            }
            modelRanges=Array.isArray(saved?.modelRanges)?saved.modelRanges.filter(range=>Array.isArray(range) &&
                range.length===2 && range.every(Number.isInteger) && range[0]>=0 && range[0]<range[1] && range[1]<=input.value.length):
                inserted?[[inserted.start,inserted.start+inserted.body.length]]:[];
            lastValue=input.value;
            input.dispatchEvent(new Event('input',{bubbles:true}));
        }
        lastValue=input.value;
    }
    input.addEventListener('beforeinput',()=>{
        beforeEdit={value:input.value,start:input.selectionStart,end:input.selectionEnd};
    },opts);
    input.addEventListener('compositionstart',()=>{composing=true;compositionEnter=false;},opts);
    input.addEventListener('compositionend',()=>{composing=false;remember();},opts);
    input.addEventListener('input',remember,opts);
    document.addEventListener('visibilitychange',()=>{if(document.hidden) remember();},opts);
    // The IME still receives its default selection action. Keep the host's
    // Enter handlers out of that key sequence, including keyup after commit.
    for (const type of ['keydown','keypress','keyup']) document.addEventListener(type,event=>{
        if (!session || event.target!==input || !(event.key==='Enter' || event.code==='Enter' || event.code==='NumpadEnter')) return;
        if (type==='keydown') compositionEnter=composing || event.isComposing || event.keyCode===229;
        if (compositionEnter || composing || event.isComposing || event.keyCode===229) event.stopImmediatePropagation();
        if (type==='keyup') compositionEnter=false;
    },{capture:true,signal});
    function restoreDirect(ticket) {
        if (!ticket || ticket!==direct) return;
        direct=null;sending=false;
        if (session!==current()) return;
        if (!input.value || input.value===ticket.body) {
            input.value=ticket.draft;input.setSelectionRange(ticket.start,ticket.end);
            input.dispatchEvent(new Event('input',{bubbles:true}));
        } else remember();
    }
    return {switchTo,remember,
        hostDraft(text) {
            if (!session || current()!==session || direct || !text || text!==input.value) return;
            lastValue=text;inserted=null;modelRanges=[[0,text.length]];remember();
        },
        beforeSend() {remember();sending=true;},
        afterSend() {
            if (direct) return;
            if (sending && !input.value && lastValue) {
                input.value=lastValue;input.dispatchEvent(new Event('input',{bubbles:true}));
            }
            sending=false;
        },get picked(){return picked();},get composing(){return composing;},
        insert(card,pov) {
            if (composing || direct || !session || current()!==session) return false;
            remember();
            // Preserve selections in hand-written content; insert immediately
            // after them. Only an intact, previously inserted card is replaced.
            const start=inserted?.start??input.selectionEnd??input.value.length;
            const end=inserted?start+inserted.body.length:start;
            beforeEdit={value:lastValue,start,end};
            input.setRangeText(card.body,start,end,'end');
            trackEdit(input.value);lastValue=input.value;
            inserted={start,body:card.body,pov};
            modelRanges.push([start,start+card.body.length]);
            input.dispatchEvent(new Event('input',{bubbles:true}));input.focus({preventScroll:true});
            return true;
        },
        stageDirect(card,pov) {
            if (composing || direct || !session || current()!==session) return null;
            remember();
            direct={draft:input.value,pov,start:input.selectionStart,end:input.selectionEnd,body:card.body};
            input.value=card.body;input.dispatchEvent(new Event('input',{bubbles:true}));
            return direct;
        },restoreDirect,
        sent(sentText) {
            if (direct) {direct.sent=true;restoreDirect(direct);return;}
            sending=false;
            if (!input.value || input.value===sentText) {
                try {localStorage.removeItem(key(session));} catch {}
                lastValue='';inserted=null;modelRanges=[];beforeEdit=null;
            }
        }};
}
