import assert from 'node:assert/strict';
import test from 'node:test';
import {protectEditor} from '../src/editor.js';

function composer() {
    const input=new EventTarget(), documentEvents=new EventTarget(), storage=new Map();
    const originalDoc=Object.getOwnPropertyDescriptor(globalThis,'document');
    const originalStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
    Object.defineProperty(globalThis,'document',{configurable:true,value:documentEvents});
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
        setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k),removeItem:k=>storage.delete(k)
    }});
    Object.assign(input,{value:'',selectionStart:0,selectionEnd:0,focus(){},
        setRangeText(value,start,end) {
            this.value=this.value.slice(0,start)+value+this.value.slice(end);
            this.setSelectionRange(start+value.length,start+value.length);
        },
        setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}
    });
    const life=new AbortController();let id='alpha';
    const editor=protectEditor(input,()=>id,life.signal);
    editor.switchTo(id);
    return {input,editor,
        type(start,end,text) {
            input.setSelectionRange(start,end);input.dispatchEvent(new Event('beforeinput'));
            input.setRangeText(text,start,end);input.dispatchEvent(new Event('input'));
        },
        switchTo(next){id=next;editor.switchTo(next);},
        close() {
            life.abort();
            for(const [key,old] of [['document',originalDoc],['localStorage',originalStorage]]) {
                if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];
            }
        }};
}
test('insertion replaces only untouched model span; prefix/suffix, hand edits, and chat-local ranges survive',()=>{
    const h=composer(),{editor,input}=h;
    try {
        h.type(0,0,'AB');input.setSelectionRange(1,1);
        editor.insert({body:'案一'},'first');assert.equal(input.value,'A案一B');assert.equal(editor.picked.pov,'follow');
        h.type(0,0,'甲');editor.insert({body:'案二'},'second');assert.equal(input.value,'甲A案二B');
        h.switchTo('beta');assert.equal(input.value,'');h.type(0,0,'另稿');
        h.switchTo('alpha');assert.equal(input.value,'甲A案二B');editor.insert({body:'草木'},'third');assert.equal(input.value,'甲A草木B');
        h.type(3,3,'间');input.setSelectionRange(5,5);editor.insert({body:'河'},'first');assert.equal(input.value,'甲A草间木河B');
        assert.equal(editor.picked.text,'甲A草间木河B');
        h.type(2,6,'');assert.equal(input.value,'甲AB');assert.equal(editor.picked,null);
        h.switchTo('beta');assert.equal(input.value,'另稿');assert.equal(editor.picked,null);
    } finally {h.close();}
});
test('direct send and its failure both restore prior draft, caret and selected card provenance',()=>{
    const h=composer(),{editor,input}=h;
    try {
        editor.insert({body:'original'},'first');input.setSelectionRange(1,3);
        const ticket=editor.stageDirect({body:'different'},'third');
        assert.deepEqual(editor.picked,{session:'alpha',text:'different',pov:'third'});
        editor.restoreDirect(ticket);assert.equal(input.value,'original');assert.equal(editor.picked.pov,'first');
        assert.deepEqual([input.selectionStart,input.selectionEnd],[1,3]);
        const sent=editor.stageDirect({body:'new'},'second');
        input.value='';editor.sent('new');assert.ok(sent.sent);assert.equal(input.value,'original');assert.equal(editor.picked.pov,'first');
        editor.beforeSend();input.value='';input.dispatchEvent(new Event('input'));
        assert.equal(editor.picked.text,'original');editor.sent('original');editor.afterSend();assert.equal(input.value,'');assert.equal(editor.picked,null);
    } finally {h.close();}
});
test('host impersonation is excluded as an independent style sample while surviving generated characters remain',()=>{
    const h=composer(),{editor,input}=h;
    try {
        h.type(0,0,'old');editor.hostDraft('different');assert.equal(editor.picked,null);
        h.type(0,3,'生成');editor.hostDraft('生成');assert.equal(editor.picked.text,'生成');
        h.type(1,1,'手改');assert.equal(editor.picked.text,'生手改成');
        h.type(3,4,'');h.type(0,1,'');assert.equal(input.value,'手改');assert.equal(editor.picked,null);
    } finally {h.close();}
});
