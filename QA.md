# 本地测试与复现

源码附带雾站、装裱铺、灯塔、石榴馆等虚构语料。普通单测使用 Node.js 内置运行器。

```powershell
node --test
python qa/package.py ./dist --deliver
Get-FileHash -Algorithm SHA256 -LiteralPath ./dist/Storyleaf-0.5.0-rc.3-desktop.zip
```

测试版 0.2 的新回归覆盖玩家和角色人称、明确标记的心声、旧记录可见性、无据设施、离场者和整批补写。宿主的 --director 核对最终请求中的执笔者和指定正文提示，--release 核对连续插入后草稿前缀仍在，--layout 核对五种视口和字号。本轮实际执行范围见交付目录的《验收与发布判断》。

0.3 新增 --interior，比较同一场景里两个人物的心境页、候选、审卡和角色正文最终请求。源码单测另验情绪转变、过场、压住的心事、撤回、改楼边界和简短核实问题。运行 node qa/material-bench.mjs <源码目录> 可以用同一个万楼夹具比较不同版本的本地耗时。

## 固定宿主回放

整机回放需要 Windows、Edge / WebView2、Node.js、Python 3.11+、PowerShell 7 和 Playwright。将 SillyTavern 1.18.0 与 Playwright 的依赖目录分别填入下方两个环境变量。宿主复现输入 ZIP 包含固定版本的桌面和移动原版、虚构角色卡及便携程序。输入条目和 SHA-256 见 `qa/create-lab.py`。复现输入独立保存。

```powershell
$root = Join-Path (Split-Path -Parent $PWD.Path) 'storyleaf-release-hosts'
python qa/create-lab.py ./宿主复现输入.zip $root
New-Item -ItemType Junction -Path "$root/desktop/node_modules" -Target $env:ST_QA_NODE_MODULES
$env:NODE_PATH = $env:PLAYWRIGHT_QA_NODE_MODULES
pwsh -File qa/start-native.ps1 -Root $root
node qa/native-install.cjs $root
```

在隔离副本的 `desktop/` 中另开终端，启动仅监听回环地址的桌面宿主。

```powershell
node server.js --port 19783 --browserLaunchEnabled false --dataRoot qa-data --configPath config.yaml
```

在源码目录运行已安装包的固定回放。Native 模式使用 Android 官方 Web Host 并将生成 DTO 原样交给隔离的 Windows TauriTavern 后端。

```powershell
foreach ($mode in 'desktop','mobile','native') {
    node qa/host-tests.cjs $root $mode
    foreach ($probe in '--release','--development','--journal','--director','--pov','--interior','--author-private','--settings','--unknown-hash','--changed-focus','--life') {
        node qa/host-tests.cjs $root $mode $probe
        if ($LASTEXITCODE -ne 0) { throw "Host replay failed $mode $probe" }
    }
}
node qa/host-tests.cjs $root mobile --layout
node qa/host-tests.cjs $root mobile --mobile-cost
node qa/host-tests.cjs $root native --director
```

测试版 0.1 的 `--journal` 在 21 轮虚构潮水站里加载固定事实。核对看谁与谁知情、值夜条件、单次行为、关系方向、失约、更换视角、摘要和撤回。桌面与 Native 查看回环供应商实际收到的请求，官方移动前端测试查看其生成 DTO。固定回放中的答话由测试夹具提供。

典型回归涵盖世界书扫描与知情过滤、视角切换、定向托付、万楼持续写作、首批和换批、模型失败重试、同楼替换、正文提示计数、草稿保留和五组移动布局。固定回放确认实际请求和宿主行为。模型对剧情、文笔和角色口吻的表现由独立的真实模型样本核对。

## DeepSeek 真实样本

须持有获准的官方 API 凭据。从空目录运行源码中的 `qa/journal-relay.py`，把凭据经标准输入传给该进程。中继仅监听本机回环，仅把虚构语料提交给官方 Chat Completions 的 `deepseek-flash`，限制调用次数与请求尺寸。9 个关键交换跑真实记事／核证，其余交换为预写过场。第 21 轮后用实际扩展模块组装真实续写、候选和审卡。该样本用途是观察输出与证据命中，固定的宿主协议和界面结果另见宿主回放。另可设置进程环境变量 `STORYLEAF_LIVE_CASE=preference`，仅对第一轮执行真实抽取，再独立试写第 21 轮后的夜班和白天。


## 0.4 原生预设与非第一人称

在隔离宿主用 `node qa/host-tests.cjs <宿主目录> desktop --pov` 运行虚构灯塔回放，替换 desktop 为 mobile 验证移动前端。本轮包括任意命名的甲乙预设，切换发生在第一批点击之后。验证角色卡及历史宏、关闭项、触发类型、深度项、消息角色、温度及实际候选。源码内单测另含男性代词、英文第二和第三人称、日文姓名。

使用真实模型时，在独立终端执行 `python qa/deepseek-fiction.py <宿主目录>/live-route.tmp` 并通过隐藏输入提供专用密钥。随后给上面任一宿主回放命令加 `--live-pov`。该入口只接受带虚构灯塔标记的候选或审卡。它在可用的 DeepSeek 模型中选择一个，将宿主出站消息送入模型，密钥仅用于向官方端点鉴权。完成后结束该临时进程。默认回放无需密钥。


## 0.5 人物对白与长聊

在同一台机器上分别安装 0.4.1 与本候选到两个新隔离宿主。两次回放均使用本版的虚构夹具和脚本。桌面默认端口 19783，可在当前进程设置 `STORYLEAF_QA_DESKTOP_PORT` 指向另一份宿主。每次从同一宿主默认预设开始。QA 目录独立于日常聊天、预设和密钥。

- `--decision` 导出实际宿主组装的六份正文请求，每个场景有 65 条历史消息，长聊使用两版均可读取的记录类型。 `--mood` 另测庆祝与哀伤下的纸鸟。固定预设参数的真实模型追问分别用 `python qa/decision-live.py <回放.json> <新结果.json> --repeat 3` 和 `--suite mood`，终端隐藏输入凭据。输出含逐条正文、Token 和耗时。
- `--body-style` 生成五份正文请求。用 `--suite voice --repeat 2` 复验第二人称、姓名、代词、省略主语，以及英文旁白配日语对白。`--author-private` 检查作者标记在正文、候选和审卡三个出口的过滤。
- 在空目录运行 `qa/journal-relay.py --character`（凭据经标准输入），用真实记事、核证与角色回答检验“红蜡／白缎”的认知更新。两次回答作为探针，各自采样后移除提问，避免第一次即兴回答决定第二次的已知事实。
- `node --expose-gc qa/bench.mjs 10001` 测本地冷建索引、编辑和追加。`--mobile-cost` 在 Android 身份的官方前端里以 Chromium 4 倍 CPU 降速测同一万楼夹具；真机的 WebView、存储、输入法和设备温控另行评估。
- `--life` 读取四份各 65 楼的历史。前两份同一收市邀约，严师傅的八音盒分别处于待送与已交状态；另两份只给一刻钟空闲，人物之前想试曲或画麻雀。用 `python qa/decision-live.py <回放.json> <新结果.json> --suite life --repeat 2` 检查真实对白及动作。
- `--circle` 在同一提问前分别设置对方完全保密、只准确认收件、获准透露存放地点。用 `--suite circle --repeat 2` 采样角色实际说了什么。普通宿主回放另验证严格组内世界书名单在角色已知、玩家不在名单时仍不进入请求；`qa/circle.test.mjs` 核对两位听者、仅半句的转述和撤回。
- `--inquiry` 在相同查问下核对已知消息来源与无关发言，并另测重逢时主动告知。宿主真实组装的三份消息可用 `--suite inquiry --repeat 2` 复验。空目录运行 `qa/journal-relay.py --social` 则串起离场、部分转述、主动询问、角色自行开口、保密与亲验。新写出的两次答复经过实际记事和核证，供同一段后续剧情使用。无宿主分词器时，候选预算可能只容得下原始线索，压缩时会舍去追查提示。
- `--settings` 验证点击左侧「叙笺」进入设置、跨聊保留、默认恢复和全部 13 个记忆栏目。`--layout` 另在五种视口和字号打开设置，验证可滚动、返回可见及三个常用选项可用。RC2 另检查四组导航、前后端实际收到的正文与候选输出上限、文风分流和清空恢复。
- 真机离线页的生成命令为 `node qa/make-offline.cjs <本版源码> <0.4.1源码> <隔离宿主目录> <临时输出目录>`。构建使用隔离宿主已具备的 webpack；离线 HTML 自带两套取材模块、同一夹具和计时器。打开即可测试，页面禁用网络请求。交付物同时保留实际上机的版本和最终源码生成的版本，两者随附的验证记录分别列出。
- Windows 便携后端回放将本机虚构供应商固定在 `127.0.0.1:19786`，由隔离宿主处理端点确认。请勿在日常宿主上跑这些回放。一次验收用的真实模型请求、散列及实际执行边界见发布候选包旁的验收报告。


## 0.5 RC3 候选前提复验

在独立 QA 宿主使用上面的 Playwright 环境。把 Android 或桌面安装 ZIP 解压到独立目录，将进程变量 `STORYLEAF_QA_EXTENSION` 指向解出的 `Storyleaf`，`STORYLEAF_QA_OUTPUT` 指向新验收目录。宿主测试会从该扩展目录提供运行文件。选用 `qa/premise-cases.cjs` 中的用例名设置 `STORYLEAF_PREMISE_CASE`，运行 `node qa/host-tests.cjs <隔离宿主目录> mobile --premise`。桌面使用 `desktop`。复现旧版时把扩展目录切为 RC2，并设置 `STORYLEAF_QA_BASELINE=1`。测新版时清除此变量。

每次重放从独立的虚构聊天开始，保存已组装的请求、固定供应商的回答以及实际显示的卡片。固定审卡器故意对虚构或张冠李戴的引据给出保留，两版接收相同草稿和判词。此对照检验材料与程序判断。模型能否理解省略、反讽和弦外之音，须另用真实模型采样。
