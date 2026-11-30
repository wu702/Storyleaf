# 人物如何作决定

2026-11-30，叙笺 0.5 发布候选 1。以下链接固定到本轮核读的提交。上游测试用来理解原设计的约束，叙笺的运行成绩来自本项目的虚构场景、隔离宿主及模型回放。

### Concordia

行动前从近期记忆和组件状态回答一个具体问题，结果可回写。测试覆盖快照在重试时保持上下文顺序。叙笺把问题收窄到“这件事上，她在意什么、知道什么”，在最终执笔位置放一次有据材料。直接从已核证记录计算，避免每回合反思造成额外等待及未经核实的回写。 [实现](https://github.com/google-deepmind/concordia/blob/b79e63bdde0cce2bc67430a54f25822217abd5ce/concordia/components/agent/question_of_recent_memories.py#L120) · [上游测试](https://github.com/google-deepmind/concordia/blob/b79e63bdde0cce2bc67430a54f25822217abd5ce/concordia/components/agent/context_order_test.py#L93) · [Apache-2.0 许可证](https://github.com/google-deepmind/concordia/blob/b79e63bdde0cce2bc67430a54f25822217abd5ce/LICENSE)

### Generative Agents

检索综合相关性、近期性和重要度；反思模块用累积事件触发归纳。比较后保留按话题找回远期承诺和亲历的思路。手机端沿用分词索引，情绪有短期有效性，原则与关系须有明示或跨楼依据。没有引入向量服务或定时生成想法。该项目本轮核读了检索、反思与许可证，未用其自动测试作为验收依据。 [实现](https://github.com/joonspk-research/generative_agents/blob/fe05a71d3e4ed7d10bf68aa4eda6dd995ec070f4/reverie/backend_server/persona/cognitive_modules/retrieve.py#L132) · [反思实现](https://github.com/joonspk-research/generative_agents/blob/fe05a71d3e4ed7d10bf68aa4eda6dd995ec070f4/reverie/backend_server/persona/cognitive_modules/reflect.py) · [Apache-2.0 许可证](https://github.com/joonspk-research/generative_agents/blob/fe05a71d3e4ed7d10bf68aa4eda6dd995ec070f4/LICENSE)

### Yarn Spinner

策略先排除条件未满足的内容，再考虑访问次数和匹配条件；测试逐项断言条件是否通过。对应到叙笺，先按人物、来源、楼次、撤回和事项条件筛选，再比较本轮相关性。换一批只排除重复走法，角色不会因为最近用过某项原则就忘记它。 [实现](https://github.com/YarnSpinnerTool/YarnSpinner/blob/96a0e53835d6224cedeacb29f893fc9f8c293138/YarnSpinner/Saliency/BestLeastRecentlyViewedSaliencyStrategy.cs#L61) · [上游测试](https://github.com/YarnSpinnerTool/YarnSpinner/blob/96a0e53835d6224cedeacb29f893fc9f8c293138/YarnSpinner.Tests/SaliencyTests.cs#L215) · [MIT 许可证](https://github.com/YarnSpinnerTool/YarnSpinner/blob/96a0e53835d6224cedeacb29f893fc9f8c293138/LICENSE.md)

### ink

ProcessChoice 结合条件和 onceOnly 判断当前选项是否可给玩家，条件编织测试核对实际可选分支。对应到叙笺，玩家候选只写玩家此刻能采取的动作，关键决定留到发送之后。开放式对白继续在已有叙事中生成；没有引入分支树或要求玩家切换聊天分支。 [实现](https://github.com/inkle/ink/blob/4011b8c0a01828c61dd2331613c1038a3a5f294b/ink-engine-runtime/Story.cs#L1052) · [上游测试](https://github.com/inkle/ink/blob/4011b8c0a01828c61dd2331613c1038a3a5f294b/tests/Tests.cs#L393) · [MIT 许可证](https://github.com/inkle/ink/blob/4011b8c0a01828c61dd2331613c1038a3a5f294b/LICENSE.txt)

### Mem0

存储按 session_scope 取近期话语，测试专门验证含分隔符的不同身份组合不会折叠成同一作用域。它提示了会话隔离与知情隔离的区别。叙笺沿用宿主聊天内的账本，以结构化复合键索引人物和事项，再独立验证见闻与依赖。一个房间里的人仍可能各自只听到半句话。 [实现](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/mem0/memory/storage.py#L257) · [上游测试](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/tests/memory/test_session_scope.py#L46) · [Apache-2.0 许可证](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/LICENSE)

### SillyTavern

预设管理按 API 选取管理器；转换测试覆盖消息角色和前缀等发送细节。继续调用宿主原生组装器，以实际请求体检查角色、顺序、采样参数、后置指令及正文。扩展自带的最终执笔说明位于 assistant prefill 之前。 [实现](https://github.com/SillyTavern/SillyTavern/blob/51ad27fb86d39a3daca3adaa970375c9670c12df/public/scripts/preset-manager.js#L83) · [上游测试](https://github.com/SillyTavern/SillyTavern/blob/51ad27fb86d39a3daca3adaa970375c9670c12df/tests/prompt-converters.test.js) · [AGPL-3.0 许可证](https://github.com/SillyTavern/SillyTavern/blob/51ad27fb86d39a3daca3adaa970375c9670c12df/LICENSE)

### TauriTavern

排序工具明确区分提示定义和顺序引用，按标识符还原顺序。测试包含空引用及顺序契约。因此保存本批的活动角色顺序，候选、补写与审卡按同一快照组装；同批途中更换预设从下一批起生效。移动端复用宿主组装 API。 [实现](https://github.com/Darkatse/TauriTavern/blob/342b44824e89cf56e46690b04a6d973db1b014ab/src/scripts/prompt-manager-order-utils.js#L64) · [上游测试](https://github.com/Darkatse/TauriTavern/blob/342b44824e89cf56e46690b04a6d973db1b014ab/tests/prompt-manager-order-contract.test.mjs) · [AGPL-3.0 许可证](https://github.com/Darkatse/TauriTavern/blob/342b44824e89cf56e46690b04a6d973db1b014ab/LICENSE)

### Pathweaver

另外核读了 Pathweaver 的设置面板和取材代码。它把最近消息深度与候选描述长度交给用户，读取深度时限制到 2–10 条。叙笺借鉴了把这些选择放在生成入口附近的做法，同时把“深度”定义为本人物本轮可用的表达依据条数，避免为了增加深度直接扩大原始历史和知情范围。设置项包括人物取材、候选条数及篇幅。此仓本轮阅读设置、实现及 MIT 许可，未运行其测试。[设置面板](https://github.com/mattjaybe/SillyTavern-Pathweaver/blob/f8eadedb124d41a54d84a40d1f84d1332ec4d2f0/settings.html#L148) · [取材实现](https://github.com/mattjaybe/SillyTavern-Pathweaver/blob/f8eadedb124d41a54d84a40d1f84d1332ec4d2f0/index.js#L443) · [MIT 许可证](https://github.com/mattjaybe/SillyTavern-Pathweaver/blob/f8eadedb124d41a54d84a40d1f84d1332ec4d2f0/LICENSE)

### Ensemble

Ensemble 查发起人想做什么之后，倒转双方顺序，查询回应者是否接受这次社会行为。它的测试专门让回应者的负权重导致拒绝。叙笺据此把“我有一条可以追问的线索”和“对方会不会回答”分开：询问方只从自己已知的人和线索中选行动；回应方依自己的证据、关系与保密约定执笔。叙笺没有采用无人反对就默认接受的规则，也不每轮枚举全体角色组合。上游采用 BSD 四条款，本轮未引入其代码。 [实现](https://github.com/ensemble-engine/ensemble/blob/8b74bdec4ba2ef4e14795b7591df3b5d73f283e3/ensemble/Volition.js#L111) · [反向意愿的测试](https://github.com/ensemble-engine/ensemble/blob/8b74bdec4ba2ef4e14795b7591df3b5d73f283e3/tests/js/VolitionUnitTests.js#L52) · [许可证](https://github.com/ensemble-engine/ensemble/blob/8b74bdec4ba2ef4e14795b7591df3b5d73f283e3/LICENSE.md)

## 与本版代码对照

- `src/memory.js` 记录可回到原楼的引文、实际知情者、判断依据及被修订记录。独立核实的行动可独立留存。累计推断保留其依赖；撤回依据会影响相应推断。
- `src/ledger.js` 从聊天元数据重建人物/事项索引。取历史楼次时先按该楼以前的状态筛选，之后才排序。每个表达维度最多探查最近八条，另纳入眼前问题命中的旧证据。取样有上限，仍有漏取可能。
- `src/situation.js` 共用带人物和历史楼次的取材入口。正文、玩家候选及记忆页从同一账本得出表达依据、自己的安排及有来源的求证路径。每次转告仍是一段新发言，新增的听者只得到当场说出的部分。
- `src/decision.js`、`src/interior.js` 选择直接关系、心事、意图、切身经历与猜测。选出的条目回到该人物的对白或行为，冲突时允许改变主意，也允许保留秘密。正文与玩家候选各有视角。
- `src/release-host.js`、`src/native-batch.js` 保留宿主预设、当前说话人及最终消息顺序。核验只在支持的宿主版本开展。打包条目由 `qa/package.py` 明列。

本轮对照九个项目，新增的取材与设置代码由叙笺独立实现。既有 Pathweaver 分类标识和保留的署名见 [THIRD_PARTY.md](THIRD_PARTY.md)。
