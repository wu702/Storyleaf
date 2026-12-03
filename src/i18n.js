// UI strings only. Story text, character names, source quotations, drafts and
// author notes are passed as values and never looked up in this catalogue.
const english={
    '叙笺':'Storyleaf','拟回复':'Draft replies','收起候选':'Hide drafts','正文提示':'Reply cue','记忆':'Memory','现场与记忆':'Story memory','设置':'Settings',
    '为玩家拟回复':'Draft player replies','为{name}拟回复':'Draft replies for {name}','玩家':'Player','角色':'Character',
    '本批要求':'Draft options','导演意图':'Direction','候选方向':'Direction','玩家旁白':'Player narration','本线玩家旁白人称':'Player narration in this chat',
    '跟随原文':'Follow your writing','第一人称':'First person','第二人称':'Second person','第三人称':'Third person','省略主语':'Leave the subject implicit',
    '顺势':'Follow the scene','转折':'Take a turn','新人物':'Introduce someone','成人':'Adult','导演':'Direct the scene',
    '写下想推进的事。候选供玩家选择；正文提示由角色在指定的回复中使用。':'Describe what you want to happen. Drafts suggest choices for the player. A reply cue guides the character on the turn you choose.',
    '例如用第三人称，接着问下一班':'For example, use third person and ask about the next ferry.',
    '例如，我想问起昨晚的误会，但让她自己决定说多少。':'For example, ask about last night and let her decide how much to say.',
    '本批要求或导演意图':'Instructions for these drafts','设为下一条正文提示':'Use as next reply cue','生成候选':'Generate drafts','换一批':'New drafts','停止':'Stop','补卡':'Refill',
    '玩家候选':'Player drafts','重试正文':'Retry character reply','沿用上一条玩家消息，重试未完成的正文':'Retry the incomplete character reply to your last message',
    '保留截停正文并记事':'Keep interrupted reply and record it','叙笺设置':'Storyleaf settings','返回聊天':'Back to chat','‹ 返回':'‹ Back',
    '界面语言':'Interface language','跟随酒馆':'Follow the host','简体中文':'简体中文','English':'English',
    '本轮人物依据':'Character evidence','轻量 · 最多 2 条':'Light · up to 2 records','标准 · 最多 5 条':'Standard · up to 5','丰富 · 最多 7 条':'Rich · up to 7',
    '候选条数':'Number of drafts','自动（至少 1 张）':'Automatic (at least one)','固定 1 张':'One','固定 2 张':'Two','固定 3 张':'Three','固定 4 张':'Four',
    '候选篇幅':'Draft length','随场景':'Fit the scene','精简':'Brief','展开':'Detailed','输出上限与长期文风':'Token limits and writing style',
    'Token 是模型计量文本的单位。可填 128–32768，留空沿用默认；宿主预设较小时取较小值。修改后点下方「保存输出与文风」。':'Enter 128–32768 tokens or leave blank for the default. A lower host preset limit takes precedence. Save your changes below.',
    '自定义正文回复':'Customize character replies','默认跟随酒馆。打开并保存后，才使用下方的正文设置。':'The host controls character replies by default. Enable and save to use these settings.',
    '角色正文':'Character reply','每次回复最多多少 token':'Maximum tokens per reply','跟随宿主':'Host default','正文文风':'Character writing style','例如，多用对白，让情绪从动作里显出来。':'For example, use more dialogue and let actions show emotion.',
    '整批草稿最多多少 token':'Maximum tokens per batch','默认 2400':'Default 2400','候选文风':'Player writing style','例如，每个选项都从玩家能做的一件事起笔。':'For example, start each option with something the player can do.',
    '候选上限也用于补写。审卡和记事各有独立预算。长期文风适用于本账号的受管单聊，本轮写作要求优先。':'Refills use the draft limit. Review and memory use separate budgets. Your style applies to managed one-on-one chats in this account. Instructions for the current turn come first.',
    '保存输出与文风':'Save limits and style','最近一次运行':'Last run','前三项选好即保存。恢复默认会清空自定义上限和文风。':'Selections save immediately. Resetting clears custom token limits and writing styles.',
    '恢复默认':'Reset writing settings','全文':'Full text','放入输入框':'Insert','复制':'Copy','直接发送这条':'Send this reply','已复制全文':'Copied full text','可选中全文，使用系统复制。':'Select the text and use your system copy command.',
    '让正文留意什么':'What should the character keep in mind?','例如，等交接完成再问她的打算':'For example, wait until after the handover to ask about her plans.',
    '第几条有效正文回复':'Character reply number','用于第几条正文回复':'Apply to character reply number',
    '填 1 用于下一条。候选和失败回复不计，同一条重新生成沿用原提示。':'Use 1 for the next reply. Drafts and failed replies do not count. Regenerating a reply reuses its cue.',
    '设定提示':'Save cue','撤下提示':'Remove cue','开场就能生成候选。你发言、角色回复后，才开始从你亲写的旁白判断人称。也可在「本批要求」里手选。':'You can draft immediately. After you send a message and the character replies, Storyleaf can infer person from narration you wrote. You can also choose it in Draft options.',
    '尚无可判断人称的玩家旁白。可以照常生成，或在「本批要求」里手选。':'Your sent messages do not yet contain narration that establishes grammatical person. Generate now or choose a person in Draft options.',
    '记忆分区':'Memory sections','栏目':'View','记忆视图':'Memory view','谁的视角':'Viewpoint','知情视角':'Whose knowledge to show','档案人物':'Person','对谁':'Toward','交换方向':'Swap direction',
    '自定义记忆查看人物':'Custom viewpoint','默认查看人物':'Default viewpoint','留空查看当前角色的记忆':'Leave blank for the current character','较新页':'Newer','较早页':'Older','重试记事存盘':'Retry saving memory',
    '现场':'Scene','人物':'People','地点与路线':'Places & routes','约定与日程':'Plans & dates','维护':'Maintenance','作者记事维护':'Memory maintenance','返回记忆':'Back to memory',
    '总览':'Scene','摘要':'Recent events','人物档案':'Profile','人物关系':'Relationships','心境':'Thoughts & feelings','健康':'Health','人物知情':'Sources of knowledge','逐楼':'Source messages','地图':'Map','日历':'Plans & dates',
    '从谁出发':'From','维护与来源':'Maintenance and sources','返回栏目':'Return to section',
    '下次有效回复':'On the next reply','待触发':'Scheduled','已过触发楼':'Already applied','来源已改变':'Source changed','状态':'Status','首条候选可用':'First draft ready','整批耗时':'Total batch time','补写次数':'Refills','尚未生成':'No run yet',
    '起草':'Draft','审卡':'Review','补写':'Refill','现场取材':'Scene evidence','等待返回':'Waiting','生成中':'Generating','待补写':'Awaiting refill','未完成':'Incomplete','已停止本批':'Batch stopped',
    '请先写导演意图':'Enter a direction first','请填写 1–500 字导演意图':'Enter a direction of 1–500 characters','正在补卡':'Refilling drafts','正在生成候选':'Generating drafts','已复制候选':'Draft copied','已插入草稿':'Inserted in the composer',
    '导演意图已设为下一条正文提示':'Direction saved for the next character reply','正在重新生成正文':'Regenerating character reply','正在生成正文':'Generating character reply','正文未完成':'Character reply incomplete','发送未完成':'Send incomplete',
    '正文已截停':'Character reply stopped','正文已生成':'Character reply generated','记事已重新存盘':'Memory saved','本线记事尚未确认存盘':'Memory save could not be confirmed','存盘或记事失败':'Memory write failed','截停标记存盘失败':'Could not save interruption marker',
    '候选未完成':'Drafting incomplete','本轮未收到更多有效草稿':'No more usable drafts returned','上批已保留':'Previous drafts retained','未通过审卡':'Review declined drafts','重合':'duplicate','重复':'duplicate','越权':'wrong actor','冲突':'conflict','分类':'wrong category','核证不足':'insufficient evidence',
    '上限可留空，或填 128–32768 的整数。':'Leave the limit blank or enter a whole number from 128 to 32768.','已保存，下次生成生效。':'Saved for the next run.','已恢复默认。':'Default writing settings restored.',
    '已有待用提示。点「设定提示」会替换为这条导演意图。':'A cue is pending. Save this cue to replace it with this direction.','请填写 1–500 字，回复序号为 1–20。':'Enter 1–500 characters and a reply number from 1 to 20.',
    '第 {n} 楼':'Message {n}','相关依据 · 第 {n} 楼':'Related source · message {n}','记事失败':'Memory extraction failed','重试本楼记事':'Retry this message','恢复判断':'Restore record','撤回判断':'Withdraw record',
    '已撤回':'Withdrawn','重新核证本轮':'Verify this turn again','历史':'Historical','已结束':'Ended','余项 {value}':'Remaining: {value}','待答提议「{value}」':'Pending proposal: “{value}”','对 {value}':'Toward {value}',
    '楼作者 {name}':'Message author: {name}','实际说者 {name}':'Speaker: {name}','听者未明':'Audience unknown','登记知情 {name}':'Known to: {name}','知情未明':'Witnesses unknown','当前知情视角 {name}':'Viewpoint: {name}','当时的表达「{value}」':'Expression at the time: “{value}”',
    '此页暂无记事任务。':'No memory records on this page.','当前视角在这一栏还没有可核实的记录。':'No verified records in this section for this viewpoint.',
    '别名 {names}':'Aliases: {names}','{name}可核对的原楼依据':'Source messages available to {name}.','{name}亲历、听说或推测的记录':'Firsthand, reported and inferred knowledge of {name}.','未完约定':'Open agreements','地点原楼':'Location source','人物来源':'Character source','角色描述':'Character description','角色性格':'Character personality','玩家设定':'Player persona',
    '当前位置':'Current location','曾到地点':'Previously visited','路线与通行':'Routes & access','地点记录':'Place records','听说与设想':'Reports & possibilities','当前所在':'Currently here','曾经到访':'Previously visited','已通行':'Open route','已封闭':'Closed route','有条件通行':'Conditional access','通行待确认':'Access unconfirmed','地点依据':'Place evidence','仅为说法':'Reported only','尚未发生':'Has not occurred',
    '眼前':'In this scene','所在与在场':'Whereabouts & presence','人物近况':'Recent character developments','关系变化':'Relationship changes','未完的事':'Open commitments','远期约定':'Future commitments','本轮变化':'Changes this turn','最近发生':'Recent events','发生了什么':'What happened','当前进度':'Current progress','事项沿革':'Commitment history','留给玩家的选择':'Player decisions','可以去核实':'Leads to check','自己的安排':'Personal plans','影响此刻选择':'What shapes this choice',
    '玩家初始设定':'Starting persona','角色卡初始设定':'Starting character card','当前打算':'Current plans','持有与保管':'Possessions & custody','行动与近况':'Actions & updates','其他记录':'Other records','其他心境记录':'Other reflections','当下感受':'Present feelings','仍在意的事':'Lingering concerns','被提起的往事':'Recalled events','影响表达的经历':'Experiences shaping expression',
    '事项':'Commitment','约定':'Agreement','时间':'Time','地点':'Place','在场':'Presence','行动':'Action','发言':'Speech','意图':'Intent','物品':'Item','职责':'Responsibility','能力':'Ability','姿态':'Posture','衣着':'Clothing','关系':'Relationship','态度':'Attitude','习惯':'Habit','性格':'Trait','原则':'Principle','经历':'Experience','判断':'Judgment','情绪':'Emotion','心事':'Concern','喜好':'Preference','厌恶':'Dislike','禁忌':'Boundary','抉择':'Choice','未知':'Unknown',
    '信任':'Trust','好感':'Affection','亲密':'Closeness','戒备':'Caution','边界':'Boundaries','托付':'Entrusted tasks','直接见闻':'Direct observation','世界事实':'World fact','当面转告':'Told directly','说者声称':'Speaker’s claim','猜测':'Conjecture','明确表达或叙述':'Explicit statement or narration','累积变化':'Accumulated change','单次行为':'Single action','本人表明':'Self-reported','当楼记录':'Recorded in this message','待核依据':'Needs verification','人工撤回':'Withdrawn by author',
    '请求':'Requested','答应':'Agreed','许可':'Permitted','拒绝':'Declined','执行':'In progress','结果':'Outcome','改口':'Revised','撤回':'Withdrawn','兑现':'Fulfilled','失效':'Expired','改期请求':'Reschedule requested','改期':'Rescheduled','拒绝改期':'Reschedule declined','部分履行':'Partly fulfilled','完成':'Completed','再次发起':'Reopened','补充条件':'Conditions added','待办':'Pending',
    '时间与约定':'Dates and agreements','当前可核对的现场与最近进展':'The current scene and recent developments visible to {name}.','{name}掌握的现场与最近进展':'The current scene and recent developments visible to {name}.',
    '{name}了解的人物记录与变化':'Character history and changes known to {name}.','{name}有依据了解的单向关系':'Relationships known to {name}, shown in one direction.',
    '{name}最近的感受、心事与打算':'Recent feelings, concerns and plans from the viewpoint of {name}.','{name}已知的位置、旧地与通行条件':'Places visited, reported locations and route conditions known to {name}.',
    '{name}已知的约定、进展与时间':'Commitments, progress and dates known to {name}.','按所选人物核对本线记事、撤回或恢复判断。':'Check, withdraw or restore records for this viewpoint.',
    '已核实身份':'Confirmed identity','已离开':'Departed','上次见过':'Last seen','听说过':'Heard of','有记录':'Recorded','提及与转述':'Mentions and reports','称呼与身份':'Names and identity','上次相见':'Last encounter','初次发现':'First encountered','上次见面':'Last seen','称呼与身份依据':'Names and identity','别名与身份':'Aliases and identity','线索来源':'Source of lead','身份与别名':'Identity and aliases','地点状态':'Place status','身份依据':'Identity evidence','称呼与别名':'Names and aliases',
    '询问消息来处':'Ask the source','用自己的本领核实':'Check through an established skill','复查亲历线索':'Revisit a firsthand lead','取舍依据':'Guiding principles','当下偏好':'Current preference','处事习惯':'Usual approach','眼下打算':'Present intention','尚待兑现':'Commitments to fulfill','对眼前的人':'Attitude toward others','亲身经历':'Personal experience','尚待证实':'Unconfirmed','后来得知':'Learned later','近期亲历':'Recent experience',
    '在场人物':'People present','转述线索':'Reported lead','目击线索':'Witnessed lead','现场待查':'To investigate','提议':'Proposal','收到':'Received',
    '当前上下文预算过小，放不下候选的基本视角材料。':'The context budget is too small for the minimum viewpoint evidence.',
    '现场已改变':'Scene changed','发送前故事或视角已改变，请重试。':'The story or viewpoint changed before sending. Try again.','世界书扫描期间故事或视角已改变，请重试。':'The story or viewpoint changed while scanning world info. Try again.','正文组装期间故事或视角已改变，请重试。':'The story or viewpoint changed during reply assembly. Try again.',
    '候选格式不完整':'Incomplete draft response','审查格式不完整':'Incomplete review format','审查卡号不匹配':'Draft IDs do not match the review','审查未完成':'Review incomplete','现场摘录格式不完整':'Invalid scene extract','核证结果格式不完整':'Invalid evidence review','记事格式不完整':'Incomplete memory response','记录字段超长或缺失':'A record field is missing or too long',
    '记录缺少来源或类型':'Record is missing its source or type','记事引文与来源楼不符':'Quotation does not match the source message','写作指令不能作为现场证据':'A writing instruction cannot serve as scene evidence',
    '缺少知情范围':'Knowledge scope is missing','需要具体知情者':'Identify who knows this','事项缺少稳定名称或当前阶段':'Commitment needs a stable topic and current stage','被修订记录无效':'Invalid record to revise',
    '发言缺少说话人':'Speaker is missing','代写者的自述归错人物':'A delegated speaker was attributed to the wrong person','依赖缺少证据':'Dependency has no supporting evidence',
    '判断需要本人的推断或改口依据':'Judgment lacks the person’s own inference or revision','判断的修订必须来自同一人物和事项':'A revised judgment must refer to the same person and matter',
    '经历需要本人亲历的事件':'An experience needs a firsthand event','内心缺少本人的直接依据':'An inner state lacks firsthand evidence','情绪按发生的时刻记录':'Emotions belong to the moment they occurred',
    '心事需要明确事项':'The concern needs a specific subject','心事的修订对象不一致':'The revised concern does not match','事项、关系维度或许可范围无效':'Invalid matter, relationship dimension or permission scope',
    '缺少具体事项':'No specific matter supplied','原文没有可选的决定':'The source does not offer a decision','关系缺少方向':'Relationship direction is missing','持续判断缺少本人知情':'A lasting judgment lacks evidence known to the person',
    '长期变化缺少具体事项或依据':'A lasting change lacks a specific matter or evidence','旁人的主张或猜测不能替本人定性':'Another person’s claim or guess cannot establish a trait','本次例外只记当楼行为':'A one-off exception establishes only this action',
    '累积变化缺少其他楼的依据':'Accumulated change lacks support from another message','替换改变了人物、事项或条件':'Replacement changed the person, matter or condition','猜测不能改变持续状态':'A guess cannot change an established state',
    '事项阶段无效':'Invalid commitment stage','修订对象不属于同一事项':'The revised record belongs to a different commitment','完成阶段的原句仍是疑问、否定或未来计划':'The source describes a question, denial or future plan',
    '连接到代理':'Connect to proxy','本批将通过酒馆预设的反向代理发送请求：{url}':'This batch will use the reverse proxy in your host preset: {url}','代理连接已取消':'Proxy connection cancelled',
    '叙笺已停止本次正文。':'Storyleaf stopped this character reply. ','请求失败':'Request failed','模型返回错误':'The model returned an error','无法核对宿主文件':'Could not verify host files',
    '需要匹配的原版宿主、普通单聊 Chat Completions 和本次明确发送的文字；请关闭工具调用。':'Use a supported host, a one-on-one Chat Completions connection and a message sent this turn. Turn off tool calling.',
    '本轮会继承旧消息的提示偏置。':'This turn would inherit prompt bias from an older message.','请关闭 Agent 模式。':'Turn off Agent mode.','故事或人物视角已切换。':'The chat or viewpoint changed.','故事或视角已改变':'The chat or viewpoint changed.',
    '世界书组装顺序变化。':'The host changed world-info assembly order.','现场已更新':'Scene changed','取材依据已改变，请重新生成':'Evidence changed. Generate a new batch.',
    '宿主暂时无法发送':'Host is not ready to send','输入框有待发送附件，请先处理附件':'Handle the pending attachment before sending a draft','桌面预设组装器加载失败':'Desktop preset assembler failed to load','桌面预设组装器未就绪':'Desktop preset assembler is not ready',
    '宿主计数失败':'Host token count failed','原生预设组装需要 Chat Completions 连接':'Native preset assembly requires a Chat Completions connection','原生预设组装时缺少素材，请检查预设及上下文预算':'Preset assembly omitted the material. Check the preset and context budget.','原生预设组装时缺少任务提示，请检查预设及上下文预算':'Preset assembly omitted task instructions. Check the preset and context budget.','原生预设组装时缺少素材和任务提示，请检查预设及上下文预算':'Preset assembly omitted task instructions and material. Check the preset and context budget.'
};

Object.assign(english,{
    "如何称呼对方": "How to address the other character",
    "本线玩家对另一角色的称呼": "Player address for the other character in this chat",
    "对方用“你”": "Address them as “you”",
    "对方用姓名或第三人称": "Use their name or third person",
    "意外转折": "Unexpected twist",
    "本批使用的预设条款": "Preset wording used for these drafts",
    "本批暂无匹配条款。": "No matching preset wording for this batch.",
    "现场要点": "Scene at a glance",
    "在场人物": "People present",
    "刚刚发生": "What just changed",
    "待处理": "Still open",
    "暂无已知记录": "No confirmed record yet",
    "核对记录": "Inspect record",
    "故事底图": "Story map",
    "地点关系图": "Place connections",
    "查看地点": "Explore a place",
    "查看 {name}": "View {name}",
    "底图过大，请缩小图片后再试。": "This image is too large. Resize it and try again.",
    "请选择 16 MB 以内的 PNG、JPEG 或 WebP 图片。": "Choose a PNG, JPEG or WebP image of up to 16 MB.",
    "无法读取这张底图。": "The map image could not be opened.",
    "底图保存失败。": "The map could not be saved.",
    "在底图上标出 {name}": "Pin {name} on the map",
    "取消标点": "Cancel pin",
    "保存坐标": "Save position",
    "点选底图中的位置，或填写百分比坐标。": "Tap a spot on the map or enter its coordinates as percentages.",
    "这个地点尚未标在底图上。": "This place has no pin on the map yet.",
    "连线表示已知路线，未记载的方位留空。": "Lines show known routes. Bearings appear when documented.",
    "当前视角尚无可定位的地点。": "This viewpoint has no known place to position yet.",
    "管理底图": "Manage base map",
    "选择自己的地图图片": "Choose your map image",
    "移除自选底图": "Remove selected map",
    "西北": "NW",
    "北": "N",
    "东北": "NE",
    "西": "W",
    "东": "E",
    "西南": "SW",
    "南": "S",
    "东南": "SE"
});

Object.assign(english,{'双向通路':'Two-way route','单向通路':'One-way route','方位未明':'Bearing unknown','路线':'Route'});

Object.assign(english,{'搜索已知地点':'Search known places','上一页路线':'Previous routes','下一页路线':'Next routes'});

Object.assign(english,{'本轮使用已有依据':'Used existing evidence for this turn','故事已切换':'The active chat changed'});
Object.assign(english,{'图层':'Map layer','全部地点':'All places','原图连线':'Source map connection'});
Object.assign(english,{'熟悉地点':'Familiar place','平常走法':'Usual route','听说的地点':'Reported place'});
Object.assign(english,{'剧情现场':'Current story'});
Object.assign(english,{'未注明子区':'Unspecified subarea'});
Object.assign(english,{'地图视角':'Map viewpoint','{name}所知':'Known to {name}','玩家参考地图':'Player reference map',
    '参考图供玩家查阅，每位人物按自己见过或获知的路线行动。':'A reference for the player. Each character acts on the routes they have learned.'});
Object.assign(english,{'这里仅有已知地点，尚未记载相连的路线。图上位置仅作示意。':'These places have no recorded connection here. The arrangement is schematic.',
    '相连地点与依据':'Connections and sources','底图供玩家定位，图上标点依本视角的剧情记录显示。':'The image is a player reference. Markers follow the selected viewpoint.'});
Object.assign(english,{'地点连线图':'Connected places','连线表示地点关系，图上位置与距离仅作示意。':'Lines show known connections. The layout does not indicate direction or distance.',
    '已显示 {shown}／{all} 个地点，可切换查看。':'Showing {shown} of {all} places. Select another to explore.',
    '从地点连线图选择标点':'Choose a place to pin from the diagram','图示路线':'Mapped route','规划路线':'Planned route','转述路线':'Reported route',
    '玩家地图与设定图例':'Map and setting sources','设定原文':'Setting excerpt','图示地点':'Mapped place','区域归属':'Area membership','相对方位':'Relative bearing'});
Object.assign(english,{
    '近期约定':'Upcoming commitments','已约定':'Confirmed plans','待回应':'Awaiting a reply','时间未定':'Time unspecified',
    '周日':'Sun','周一':'Mon','周二':'Tue','周三':'Wed','周四':'Thu','周五':'Fri','周六':'Sat','故事第 {n} 天':'Story day {n}',
    '没有已核实的相连路线。':'No connecting route is established.',
    '阶段与请求明细':'Stages and requests','首张 {first} · {cards} 张 · {requests} 次请求':'First ready {first} · Drafts {cards} · Requests {requests}',
    '可用候选':'Drafts ready','模型请求次数':'Model requests','起草返回':'Drafts returned','可解析':'Parsed','已保留':'Kept','重复':'Duplicates',
    '内容错误':'Content errors','格式错误':'Format errors','超出张数':'Over requested count','本地核对':'Local checks','模型复核':'Model reviews','第 {n} 批 · 候选 {i}':'Batch {n} · Draft {i}'
});
Object.assign(english,{
    '剧情位置':'Story position','位置待确认':'Location unconfirmed','回到剧情位置':'Return to story position',
    '浏览范围':'Explore','眼前出口':'Nearby exits','整层':'Floor','全屋':'Building','全镇':'Town',
    '查看楼层':'Browse floor','选择楼层':'Select a floor','浏览地图':'Explore map','上次确认':'Last confirmed',
    '上北下南，左西右东':'North up, east right','门的位置':'Door position','未定位在本图的地点（{n}）':'Places without a position on this plan ({n})',
    '亲历走法':'Personally travelled','只闻其名':'Known by name','听人提及':'Heard about','亲眼所见':'Seen in person',
    '日常熟悉':'Familiar','图上所见':'Seen on a map','相通的出口':'Connections','接在{part}':'Joins at {part}',
    '东端':'east end','西端':'west end','北端':'north end','南端':'south end','中段':'middle','起点':'start','尽头':'end',
    '{side}侧':'{side} side','楼梯':'Stairs','东西延伸':'Runs east–west','南北延伸':'Runs north–south',
    '仅从对端到达':'Incoming only','路线依据':'Route source','地理关系与规划':'Geography and plans',
    '相邻':'Adjacent','房内物品':'Room contents','收在{container}':'In {container}','乘车路线':'Transit routes',
    '查看上次所在地':'Show last confirmed place','缩小地图':'Zoom out','放大地图':'Zoom in','走廊接点未注明':'Position along the corridor unspecified',
    '走法待确认':'Route not established','准入待确认':'Entry unconfirmed',
    '浏览位置':'Viewing','上一处':'Previous place','探索地图':'Explore map','知情依据':'Knowledge source','从此处可见':'Visible from','设定通路':'Mapped connections',
    '周围的出口':'Nearby exits','已知通路':'Known connections','其他已知通路':'Other known routes','看得见':'In sight','眼前物品':'In sight','已知物品':'Known objects',
    '地图资料':'Map source','设定依据':'Setting source','世界书':'Worldbook','角色卡':'Character card','玩家设定':'Player profile',
    '门后去向待确认':'Destination beyond this door unknown','观察':'Look','靠近':'Approach','敲门':'Knock','试着开门':'Try opening','通过':'Pass through','触碰':'Touch',
    '隐蔽':'Concealed','其他设定状态':'Other map states','搜索其他状态':'Search other states','已停用':'Disabled','备选状态':'Alternative','当前不适用':'Currently inapplicable','没有匹配的设定。':'No matching setting.',
    '设定原图':'Original maps','选择设定原图':'Select original map','原图 {n}':'Original map {n}','上一张原图':'Previous original map','下一张原图':'Next original map',
    '平移查看原图':'Pan original map','缩小原图':'Zoom out original map','放大原图':'Zoom in original map','适合宽度':'Fit width','原始尺寸':'Actual size','原图范围':'Map area','全部原图':'All originals','这张设定原图未能载入。':'This original map could not be loaded.'
});
export function uiLocale(preference,hostLanguage=globalThis.document?.documentElement?.lang || globalThis.navigator?.language || 'zh') {
    if (preference==='zh' || preference==='en') return preference;
    return /^zh(?:[-_]|$)/i.test(hostLanguage)?'zh':'en';
}
export function uiText(locale,key,values={}) {
    let template=locale==='en' && Object.hasOwn(english,key)?english[key]:key;
    if (locale==='en' && typeof key==='string' && key.startsWith('按原楼推算 周')) {
        const match=/^按原楼推算 周([日一二三四五六]) · (约定|时间)$/.exec(key);
        if(match) template='From source: '+['Sun','Mon','Tue','Wed','Thu','Fri','Sat']['日一二三四五六'.indexOf(match[1])]+' · '+english[match[2]];
    }
    return String(template??'').replace(/\{(\w+)\}/g,(token,name)=>Object.hasOwn(values,name)?String(values[name]):token);
}
export function hostUI(context) {
    return uiLocale(context?.extensionSettings?.storyleaf?.uiLanguage);
}

// Only messages produced by the runtime go through this formatter. External
// provider details and model-supplied rejection reasons use their original text.
export function uiStatus(locale,raw) {
    if (locale!=='en' || !raw) return raw;
    const t=key=>uiText('en',key);
    function part(text) {
        if (Object.hasOwn(english,text)) return english[text];
        const patterns=[
            [/^已出 (\d+)\/(\d+) 张，正在补 (\d+) 张$/,'$1/$2 ready · refilling $3'],
            [/^已出 (\d+)\/(\d+) 张$/,'$1/$2 ready'],[/^可用 (\d+) 张$/,'Drafts ready: $1'],[/^补 (\d+) 张$/,'Refill $1'],
            [/^已完成$/,'Complete'],[/^(\d+) 张$/,'Drafts: $1'],[/^已停止$/,'Stopped'],[/^(\d+) 张可用$/,'Drafts ready: $1'],
            [/^正在记第 (\d+) 楼$/,'Recording message $1'],[/^第 (\d+) 楼记事失败，可在作者记事维护中重试$/,'Memory extraction failed for message $1. Retry in Memory maintenance.'],
            [/^记事 ([\d.]+) 秒$/,'Memory: $1 s'],[/^未采信 (\d+) 条$/,'Rejected: $1'],[/^后台第 (\d+) 楼$/,'Background message $1'],
            [/^([\d.]+) 秒$/,'$1 s'],[/^首段 ([\d.]+) 秒$/,'First text: $1 s'],[/^正文取材 ([\d.]+) 秒$/,'Reply evidence: $1 s'],
            [/^本批 (\d+) 次模型请求$/,'Model requests: $1'],[/^无模型调用$/,'No model requests'],
            [/^(?:候选模型请求失败|叙笺任务请求失败)（HTTP (\d+)）$/,'Model request failed (HTTP $1)']
        ];
        if (/^(?:正文 )?输入 .+ \/ 输出 .+ token$/.test(text)) return text.replace(/^正文 /,'Character reply: ').replace('输入 ','Input ').replace(' / 输出 ',' / output ').replace(/无回执/g,'unreported').replace(/（另有 (\d+) 次unreported）/g,' (+$1 unreported)');
        for (const [pattern,replacement] of patterns) if(pattern.test(text)) return text.replace(pattern,replacement);
        for (const p of ['存盘或记事失败','截停标记存盘失败']) if(text.startsWith(p+' ')) return t(p)+': '+part(text.slice(p.length+1));
        if (text.endsWith('，上批已保留')) return part(text.slice(0,-6))+', previous drafts retained';
        if (/^(?:起草|审卡|补写)格式重试$/.test(text)) return t(text.slice(0,2))+' format retry';
        if (/^酒馆接口返回了无效的 JSON 响应（(.+)）$/.test(text)) return 'Host returned invalid JSON ('+t(text.match(/（(.+)）$/)[1])+')';
        if (/^(?:重复|重合|冲突|越权|分类|核证不足) \d+/.test(text)) return text.split('、').map(reason=>{const i=reason.lastIndexOf(' ');return t(reason.slice(0,i))+' '+reason.slice(i+1);}).join(', ');
        return text;
    }
    return raw.split(' · ').map(part).join(' · ');
}
