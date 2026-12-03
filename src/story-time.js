// Numbers on different story clocks are not comparable. Only a date stated
// inside this character's evidence can anchor a relative appointment.
const dayMs=86400000;
const weekWords=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const weekZh='日一二三四五六';
function clock(text='') {
    const iso=/(?:^|[^\d])(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})(?:日|号)?(?!\d)/u.exec(text);
    if (iso) {
        const [year,month,day]=iso.slice(1).map(Number), stamp=new Date(0);
        stamp.setUTCFullYear(year,month-1,day);
        if (stamp.getUTCMonth()===month-1 && stamp.getUTCDate()===day) return {axis:'date',day:stamp.getTime()/dayMs};
    }
    const numbered=/(?:第\s*(\d+)\s*天|\bday\s+(\d+)\b)/iu.exec(text);
    if (numbered) return {axis:'day',day:Number(numbered[1] || numbered[2])};
    const week=/(?:星期|周)([一二三四五六日天])|\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/iu.exec(text);
    if (week) return {axis:'week',day:week[1]?weekZh.indexOf(week[1].replace('天','日')):weekWords.indexOf(week[2].toLowerCase())};
}
function relative(text) {
    if (/大后天|three days (?:from now|later)/iu.test(text)) return 3;
    if (/后天|day after tomorrow/iu.test(text)) return 2;
    if (/明天|明早|明晚|次日|翌日|tomorrow|next morning/iu.test(text)) return 1;
    if (/今天|今日|今晚|今早|现在|today|tonight|right now/iu.test(text)) return 0;
    const n=/(\d+)\s*天后|\bin\s+(\d+)\s+days?\b/iu.exec(text);
    return n?Number(n[1] || n[2]):undefined;
}
const remote=/来年|明年|下个?月|来春|多年后|next (?:month|year)|years? from now/iu;
function timeOrder(text) {
    const digits=/(?:^|[^\d])(\d{1,2})[:：](\d{2})(?:\s*(am|pm))?\b/iu.exec(text);
    if (digits) {
        let h=Number(digits[1]),m=Number(digits[2]);
        if (m<60 && (digits[3]?h>=1 && h<=12:h<24)) {
            if (digits[3]) h=h%12+(digits[3].toLowerCase()==='pm'?12:0);
            return h*60+m;
        }
    }
    if (/凌晨|dawn/iu.test(text)) return 180;
    if (/早上|清晨|明早|今早|上午|morning/iu.test(text)) return 480;
    if (/中午|正午|noon/iu.test(text)) return 720;
    if (/下午|afternoon/iu.test(text)) return 900;
    if (/今晚|明晚|傍晚|晚上|tonight|evening/iu.test(text)) return 1140;
    return Infinity;
}
export function compareStoryDates(a,b) {
    if (a.distant!==b.distant) return Number(a.distant)-Number(b.distant);
    if (a.axis && a.axis===b.axis && ['date','day'].includes(a.axis)) return a.point-b.point || a.time-b.time || 0;
    if (Number.isFinite(a.order) || Number.isFinite(b.order)) return a.order-b.order || a.time-b.time || 0;
    if (a.axis && !b.axis) return -1;
    if (b.axis && !a.axis) return 1;
    return 0;
}
function storyClock(note) {
    const text=note.value || note.quote || '';
    const present=/(?:今天(?:是|为)|现在是|当前日期(?:为|是)?|today is|the current date is)\s*([^。；;!?！？]{1,35})/iu.exec(text);
    if (present) return clock(present[1]);
    if (/预约|约定|截止|期限|due|deadline|appointment/iu.test(note.slot || '') ||
        /约在|安排在|明天|明早|昨晚|昨天|后天|下周|tomorrow|yesterday|next |will |meet on/iu.test(text)) return;
    return clock(text);
}
export function storyAgenda(notes) {
    const floors=new Map(notes.filter(n=>Number.isInteger(n.sourceFloor)).map(n=>[n.source,n.sourceFloor]));
    const anchors=notes.filter(n=>n.kind==='时间' && !n.withdrawn && !['猜测','说者声称','当面转告'].includes(n.knowledge))
        .map(note=>({note,clock:storyClock(note)})).filter(a=>a.clock)
        .sort((a,b)=>(a.note.sourceFloor??0)-(b.note.sourceFloor??0));
    const now=anchors.filter(a=>a.note.current!==false).at(-1)?.clock;
    return function dueOf(note) {
        const wording=note.condition || note.value || '', source=note.conditionSource || note.source;
        const anchor=anchors.findLast(a=>a.note.source===source || (floors.has(source) && Number.isInteger(a.note.sourceFloor) && a.note.sourceFloor<=floors.get(source)))?.clock;
        const delta=relative(wording);
        let target=clock(wording);
        if (!target && Number.isFinite(delta) && anchor) target={axis:anchor.axis,day:anchor.day+delta};
        let resolved;
        if (target?.axis==='date') resolved=new Date(target.day*dayMs).toISOString().slice(0,10);
        else if (target?.axis==='day') resolved={key:'故事第 {n} 天',values:{n:target.day}};
        else if (target?.axis==='week') resolved={key:'周'+weekZh[(target.day+7)%7]};
        const distant=remote.test(wording);
        let order=Number.isFinite(delta)?delta:Infinity;
        if (now?.axis===target?.axis && now && target && now.axis!=='week') order=target.day-now.day;
        return {order,distant:distant || (Number.isFinite(order) && order>30),resolved,axis:target?.axis,point:target?.day,time:timeOrder(wording)};
    };
}
