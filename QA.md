# 验收与复现 · Testing v1.1.0

## Offline regression

Run from the source tree with Node.js 24 and Python 3.

```text
node --test
node qa/bench.mjs 10001
python qa/package.py <output-directory> --deliver
```

The Node suite checks evidence validation, edits and regeneration, viewpoint boundaries, changed decisions, NPC discovery, locations, routes, presets, input handling and localization. The long-chat benchmark uses fictional messages and tests retrieval while appending turns and editing old floors. Its timings cover local JavaScript only.

## Host integration

Use disposable, unmodified host copies with fictional data. The fixtures for SillyTavern 1.19.1 and TauriTavern 2.5.1 use stock release assets. Set `STORYLEAF_QA_EXTENSION` to the extension tree and `STORYLEAF_QA_OUTPUT` to a fresh output folder. The desktop fixture requires an isolated local server. The TauriTavern portable test runs in a separate local profile. Browser tests use Playwright with Edge.

```text
node qa/host-tests.cjs <hosts-root> mobile --beta7-presets
node qa/host-tests.cjs <hosts-root> desktop --beta7-presets
node qa/host-tests.cjs <hosts-root> mobile --beta7-ui
node qa/host-tests.cjs <hosts-root> mobile --release-ui
node qa/host-tests.cjs <hosts-root> desktop --release-ui
node qa/host-tests.cjs <hosts-root> mobile --release-cast
```

Some QA switches retain their original names so earlier local test setups keep working. For the upgrade case, set `STORYLEAF_QA_LEGACY` to an extracted Storyleaf 1.0 source tree. The Android frontend fixture runs the official Web assets in a touch viewport; Windows portable tests run native WebView2. IME checks exercise composition and Enter events on the original composer.

## Real-model fictional demonstrations

The following checks incur model usage. Supply the authorized DeepSeek credential to the process on standard input. Use an isolated test profile. The extension runs its normal host assembly, candidate generation, review, memory and character-reply paths. The test adapter sends the resulting messages to the official DeepSeek chat-completion endpoint and records its returned model identifier, usage, text and latency. The product itself uses the host's configured chat-completion connection.

```text
node qa/host-tests.cjs <hosts-root> mobile --scene-live --release-live=quay
node qa/host-tests.cjs <hosts-root> mobile --scene-live --release-live=atlas
```

The first story returns to a pharmacy by way of a quay. The second uses different people, an archive, an English-speaking cast and ASCII dialogue. The player first receives a suggested route, then edits the text before sending to establish that a passage is blocked. The subsequent draft and review must see the new condition. A privately spoken marker must stay out of the player writing paths.

## 中文说明

离线回归检查人物登场、来源归属、连续移动、路线变化、人称、预设和草稿保护。正式宿主测试检查真实输入框、角色正文组装、原楼跳转、双语界面及不同屏宽。万楼基准只计本地索引与取材，不含模型等待。

真实模型示例使用独立虚构聊天。起草、审卡及正文的实发消息均可与返回的模型、用量和耗时核对。接口有时仍会生成缺少依据的细节；通过构建或回归不能保证任意故事写法都准确。
