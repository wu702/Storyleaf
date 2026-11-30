// Both builds receive the same deliberately fallible reviewer output.
// Its citations may be missing, invented or attributed to the wrong speaker.
const fresh={basis:'新选择'}, guess={basis:'试探'};
const history=(floor,owner,text)=>({basis:'承接旧事',anchors:[{floor,owner,kind:'发言',text}]});
const door='你真不出去？', change='算了，你还是出去吧', audio='你真不打算关掉录音？';
const quiet='芦青瞥了一眼桌上的便签。（心声：心底暗码。）';
function scene(player,spokenRole,drafts,reviews,expected,retry=false){
    return {player,role:spokenRole?'芦青对小禾说：“'+spokenRole+'”':quiet,spokenRole,drafts,reviews,expected,retry,repair:retry?expected:[]};
}
module.exports={
    invite:scene('进来吧',null,[door],[history(3,'芦青','我不出去。')],[change],true),
    mislabeled:scene('进来吧',null,[door],[fresh],[change],true),
    refusal:scene('进来吧','我不出去。',[door],[history(3,'芦青','我不出去。')],[door]),
    swapped:scene('“我不出去。”','进来吧',[door],[history(2,'芦青','我不出去。')],[change],true),
    instruction:scene('“你先出去吧。”',null,[door],[history(2,'小禾','你先出去吧。')],[door]),
    recording:scene('“开着录音吧。”',null,[audio],[history(3,'芦青','我要一直录。')],['把录音关了吧。'],true),
    recordingRefusal:scene('“开着录音吧。”','我要一直录。',[audio],[history(3,'芦青','我要一直录。')],[audio]),
    newChoice:scene('进来吧',null,[change,'我来诈她一句：“你已经听过这段了，对吧？”','“我猜这张便签是留给我的？”'],[fresh,guess,guess],
        [change,'我来诈她一句：“你已经听过这段了，对吧？”','“我猜这张便签是留给我的？”']),
    older:{...scene('“要喝茶吗？”',null,['你上次提的周五送谱，还来得及吗？'],[history(3,'芦青','周五我来送谱。')],['你上次提的周五送谱，还来得及吗？']),
        earlier:['“这本谱子怎么办？”','芦青对小禾说：“周五我来送谱。”']},
    unsent:{...scene('“把谱子放在桌上吧。”',null,['我刚答应你抄谱，现在就开始。'],[history(2,'小禾','我来抄谱。')],['我想先看看第一页。'],true),
        previousDrafts:['我来抄谱。']},
    unsupportedAction:scene('“开着录音吧。”','等你点头我再开。',['你刚才开录的时候，听见杂音了吗？','“现在可以开了。”'],
        [{basis:'承接旧事',anchors:[{floor:3,owner:'芦青',kind:'行动',text:'开'}]},fresh],['“现在可以开了。”']),
};
