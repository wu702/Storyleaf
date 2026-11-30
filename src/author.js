// A card author may reserve a passage even from the character described by
// the card. An unclosed block reserves the rest of that text field.
const start='[叙笺作者私密]';
const end='[/叙笺作者私密]';

export function readerText(value) {
    if (typeof value!=='string' || !value.includes(start)) return value;
    let visible='',offset=0,depth=0;
    while (offset<value.length) {
        const opening=value.indexOf(start,offset),closing=value.indexOf(end,offset);
        if (opening<0 && closing<0) {
            if (!depth) visible+=value.slice(offset);
            break;
        }
        if (opening>=0 && (closing<0 || opening<closing)) {
            if (!depth) visible+=value.slice(offset,opening);
            depth++;offset=opening+start.length;
        } else {
            if (!depth) visible+=value.slice(offset,closing);
            else depth--;
            offset=closing+end.length;
        }
    }
    return visible;
}

export function readerMessages(messages) {
    return messages.map(message=>{
        if (typeof message.content==='string') return {...message,content:readerText(message.content)};
        if (!Array.isArray(message.content)) return message;
        return {...message,content:message.content.map(part=>
            typeof part.text==='string'?{...part,text:readerText(part.text)}:part)};
    });
}
