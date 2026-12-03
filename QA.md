# 验收与复测 · Acceptance and reproduction

## 正式版记录 / Tagged-build results

<!-- STORYLEAF_RELEASE_ACCEPTANCE_BEGIN -->
334 项离线回归通过。三组中英文地图界面检查通过，覆盖 390 和 1440 像素视口。桌面 SillyTavern 1.19.1 完成六组同门视角、书卡及地图界面检查。

正式安装包在官方 DeepSeek `deepseek-flash` 留下四组完整的虚构剧情记录，共 36 次返回、25,508 输入 token、3,216 输出 token。Android 手机上的 TauriTavern 2.5.1 官方前端完成中文两种同门视角。另在隔离浏览器中用同一前端完成中文、英文的上楼与改稿连续剧情。两位角色的位置、现场名单、路线与知识在这两组通过了修订检查。

中文初访者的候选走到已知的西门，敲门框并询问用途，居民正文认出父母房并触碰东墙木凳。自动检查要求候选也提到另一件可触物，这一项未通过。终版其余五组真实模型检查在发布前停止。上一候选版曾跑完九组，发现的楼梯平台、未经证实的对话前提与木凳移动另有回归用例。上述两次构建的成绩独立记录。

The release build passed 334 offline tests and three map layout checks. Four completed fictional live scenarios produced 36 responses from the official DeepSeek service (25,508 input tokens and 3,216 output tokens). The Chinese visitor draft knocked on the visible door frame. The resident touched the documented bench. A check requiring the draft itself to mention a separate reachable object did not pass. The remaining five live scenarios were stopped before release. Earlier candidate results are recorded separately.
<!-- STORYLEAF_RELEASE_ACCEPTANCE_END -->

## 检查什么 / What to check

| 场景 / Scenario | 可核对的结果 / Expected observation |
| --- | --- |
| 两人同处，随后分开 / Two people separate | 一人穿过走廊上楼，另一人留在玄关。翻看二楼只改变浏览位置。 / One actor crosses the hall and goes upstairs. The other remains in the foyer. Browsing upstairs changes the view only. |
| 修订或删除原楼 / Edit or remove the move | 把“已上楼”改成“打算上楼”，再核对当前位置、同场人物、路线、可用候选和正文用到的事实。 / Change “went upstairs” to “plans to go upstairs” and inspect location, presence, routes, available drafts and the facts used in the character reply. |
| 居民与初访者 / Resident and visitor | 同一西侧门可有不同称呼。初访者能看门、敲门或试开，住户可以认出房间。封闭柜子内的具体物件需要另有依据。 / The same west door can have different names. A visitor may inspect, knock or try the handle. A resident may recognize the room. The contents of a closed cabinet require their own evidence. |
| 书卡与图册 / Books, cards and artwork | 分别用当前选中的全局书、角色附加书和内嵌书提供材料。核对别称、同名房间、其他设定状态，以及参考图的翻页、原始尺寸和平移。切回人物图后核对房名与知情范围。 / Exercise selected global, additional and embedded books. Check aliases, distinct rooms with the same name, alternative states and original map pages at native size. Then return to the character view and verify its names and knowledge. |
| 写作和用量 / Writing and usage | 中文、英文和中英混写分别检查实际可插入的候选及普通角色正文。记录返回的模型名、token 用量、候选可用时间与正文字首及完成时间，再核对动作是否符合当前现场。 / In Chinese, English and mixed-language stories, check a draft that can actually be inserted and the normal character reply. Record the returned model, token usage, draft availability, and first-token and completion times, then check the actions against the scene. |

## 在本地复测 / Run locally

从源码根目录运行离线测试。长聊天基准使用虚构消息，仅统计本地索引和检索的耗时。

Use Node.js 24 from the source root. The long-chat benchmark uses fictional messages and measures local indexing and retrieval.

```sh
node --test
node qa/bench.mjs 10001
```

**浏览器界面 / Browser UI.** 安装 Playwright 并提供 Microsoft Edge，用下列命令检查窄屏和桌面地图、匿名门、物品、视角切换以及图册。也可将 `STORYLEAF_QA_PLAYWRIGHT` 指向已有的 Playwright 模块。 / With Playwright and Microsoft Edge available, run the UI checks for narrow and desktop layouts, anonymous doors, room contents, viewpoint switching and map artwork. An existing Playwright module can be selected through `STORYLEAF_QA_PLAYWRIGHT`.

```sh
node qa/map-view-browser.cjs results/map-ui
```

**宿主与模型 / Hosts and models.** 以下命令使用 Python 3 和隔离的宿主测试环境。将 `./qa-hosts` 换成已准备的测试宿主目录，内有相应的桌面和 Android 前端测试资源。桌面驱动会查找虚构角色夹具 `DesktopFerry.png`。每次运行选用新的输出目录。 / These commands use Python 3 and a prepared host fixture. Replace `./qa-hosts` with the isolated host tree containing the desktop and Android frontend test assets. The desktop runner also needs its fictional `DesktopFerry.png` fixture. Choose a fresh output directory for each run.

```sh
python qa/map-desktop.py --host ./qa-hosts --out results/desktop --checks map-ui books reference
python qa/nearby-accept.py --host ./qa-hosts --out results/nearby
```

加上 `--live` 会使用官方 DeepSeek 服务并产生模型用量。回放使用受控虚构剧情，运行器通过无回显提示接收凭据。检查实际模型返回时，将可用候选和正文逐句对照现场。 / Adding `--live` uses the official DeepSeek service and incurs model usage. The replay uses controlled fictional scenes and reads the credential through a hidden prompt. Compare the accepted draft and the completed reply with the scene evidence.

```sh
python qa/nearby-accept.py --host ./qa-hosts --out results/nearby-live --case en-guest --live
```

图册作者也可用 `qa/map-originals.cjs` 核对自己的原图。它接受原图与索引目录、验收输出目录，以及可选的原生世界书 JSON。 / Map authors can also check their own plates with `qa/map-originals.cjs`. It accepts a directory of original images and their index, an output directory and an optional native worldbook JSON. [图册检查工具 / Original-map checker](qa/map-originals.cjs)

[使用指南](README.md) · [English guide](README.en.md) · [版本说明 / Release notes](RELEASES.md)
