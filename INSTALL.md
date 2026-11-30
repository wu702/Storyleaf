# 安装与第一次使用

[English](INSTALL.en.md)

这份指南适用于叙笺 **1.0**（扩展版本 `1.0.0`）。请准备 SillyTavern 1.18.0 或 TauriTavern 2.5.0，以及在酒馆里能正常回复的 **Chat Completions** 模型连接。试用时关闭流式传输，开一条普通角色单聊。

## 1. 下载并解压

| 你的设备 | 安装包 |
| --- | --- |
| 电脑上的 SillyTavern 或 Windows 便携版 TauriTavern | [Storyleaf-1.0.0-desktop.zip](https://github.com/wu702/Storyleaf/releases/download/1.0/Storyleaf-1.0.0-desktop.zip) |
| Android 上的 TauriTavern | [Storyleaf-1.0.0-android.zip](https://github.com/wu702/Storyleaf/releases/download/1.0/Storyleaf-1.0.0-android.zip) |

解压后会得到 `Storyleaf/` 文件夹。打开它，应直接看到 `manifest.json`、`index.js`、`style.css` 和 `src/`。如果已经装过叙笺，请先关闭酒馆，导出或备份要试用的聊天及元数据，再将旧的 `Storyleaf/` 整个备份到扩展加载目录外。

## 2. 把扩展放进酒馆

将整个 `Storyleaf/` 复制到对应的扩展目录。一个酒馆只需一份。

| 宿主 | 把 `Storyleaf/` 放到这里 |
| --- | --- |
| SillyTavern 1.18.0 | 宿主的 `data/<用户>/extensions/`，默认用户为 `default-user`。管理员也可选用全局目录 `public/scripts/extensions/third-party/`。 [SillyTavern 扩展说明](https://docs.sillytavern.app/for-contributors/writing-extensions/) |
| TauriTavern 2.5.0 Windows 便携版 | 当前便携数据目录的 `data/default-user/extensions/`。 |
| TauriTavern 2.5.0 Android 版 | 应用数据目录中的 `default-user/extensions/`。如改过数据目录，以应用实际使用的位置为准。 [TauriTavern 2.5.0 发布页](https://github.com/Darkatse/TauriTavern/releases/tag/v2.5.0) |

Android 官方版的默认路径如下。用有权写入该应用数据目录的文件管理方式复制。已经连通 ADB 的玩家可先用 `adb devices` 和 `adb shell ls` 核对目标路径，再复制已解压的文件夹。

```text
/sdcard/Android/data/com.tauritavern.client/data/default-user/extensions/Storyleaf/manifest.json
```

重新打开酒馆，在扩展管理确认 **叙笺 · Storyleaf 1.0** 已启用。技术版本为 `1.0.0`。

## 3. 插入第一张候选

1. 选择一个角色，**开始新的单聊**。先发一句话，等角色正常回复。例如可以问「明早退潮后，我该去哪儿找你？」
2. 在聊天输入框上方找到叙笺栏，点**最右侧的小箭头**展开。将「候选方向」选为「顺势」，点「生成候选」。
3. 选中一张卡，点它下方的**「插入」**。看到「已插入草稿」，并在底部聊天输入框看到这张卡的正文，就成功了。可以改好后用酒馆的发送按钮发送。

![生成候选后，点第一张卡的插入按钮，底部输入框显示可编辑的草稿](docs/images/01-candidates.png)

已经由叙笺管理的单聊可以直接继续。旧的未受管单聊沿用原状。如果新单聊里找不到叙笺栏，先回扩展管理确认扩展启用，并核对 `Storyleaf/` 的位置和文件结构。如果「生成候选」没有给出卡片，先确认酒馆可以用当前 Chat Completions 连接正常生成一条角色回复，再查看候选面板里的提示。

## 4. 找到设置、导演和记忆

- **设置**在输入框上方的叙笺栏左侧。点**「叙笺」这两个字**即可打开，候选收起时也能进入。这里可以调候选条数、篇幅和人物取材。输出上限和长期文风在下方的「输出上限与长期文风」里。
- **导演**在展开后的「候选方向」里。选「导演」，写下这幕想往哪里走，再生成候选。
- **记忆**在同一栏右侧。进入后先选分区，再用「栏目」选择页面。例如选「人物 → 心境与打算」，切换「谁的视角」，展开记录能看原话和楼号。

![叙笺设置，包含本轮人物依据、候选条数、候选篇幅和输出上限与长期文风](docs/images/04-settings.png)

手机使用大字号时，「返回」会回到打开记忆前的聊天位置。屏幕较窄时，草稿和酒馆工具可能分两行显示。

想继续试用，可回到 [README 的导演和记忆截图](README.md#用导演告诉叙笺你想怎么接)。

## 恢复旧版

关闭酒馆，将现用的 `Storyleaf/` 移出加载目录，再放回升级前备份的文件夹。重启后核对版本。如需恢复升级前的记事状态，一并恢复当时备份的聊天及元数据。恢复聊天会回到备份时点，请先另存想保留的新对话。

## 可选校验下载文件

在 [1.0 发行页](https://github.com/wu702/Storyleaf/releases/tag/1.0) 可下载 [SHA256.txt](https://github.com/wu702/Storyleaf/releases/download/1.0/SHA256.txt)。把 ZIP 的 SHA-256 与清单里**同名文件**的一行比较，两者应完全一致。以下示例在 ZIP 所在目录运行，校验 Android 包时将文件名换成 `Storyleaf-1.0.0-android.zip`。

**Windows PowerShell**

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Storyleaf-1.0.0-desktop.zip
```

**macOS 或 Linux**

```sh
shasum -a 256 Storyleaf-1.0.0-desktop.zip
# Linux 也可以用 sha256sum Storyleaf-1.0.0-desktop.zip
```
