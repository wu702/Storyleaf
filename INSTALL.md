# 安装叙笺 v1.1.0

[English](INSTALL.en.md) · [GitHub 正式版下载](https://github.com/wu702/Storyleaf/releases/tag/v1.1.0)

电脑下载 `Storyleaf-1.1.0-desktop.zip`，Android 下载 `Storyleaf-1.1.0-android.zip`。两个文件内是相同的中英双语扩展。解压后应看到一层 `Storyleaf/`，里面有 `manifest.json`、`index.js`、`style.css` 和 `src/`。从 beta 版或 1.0 升级时保留原扩展目录名，勿将新目录套入旧目录。

| 宿主 | 把 `Storyleaf/` 放在哪里 |
| --- | --- |
| SillyTavern 1.19.1 | 用户扩展目录通常是 `data/<用户>/extensions/`。已有安装如在 `public/scripts/extensions/third-party/`，沿用原位置。 |
| TauriTavern 2.5.1 Windows 便携版 | 数据目录下的 `data/default-user/extensions/`。 |
| TauriTavern 2.5.1 Android | 默认 `/storage/emulated/0/Android/data/com.tauritavern.client/data/default-user/extensions/`。自选过数据目录时使用应用实际显示的位置。Android ZIP 里的内容直接放到此处。 |

1. 保存正在编辑的草稿，退出宿主，将现有的整个 `Storyleaf/` 备份到扩展加载目录之外。
2. 把新 `Storyleaf/` 放到原位。只留一个加载位置。重新载入桌面酒馆或重开手机应用，打开「扩展 → 管理扩展」，确认 **叙笺 · Storyleaf v1.1.0**。
3. 在酒馆内先配置平时使用的 Chat Completions 连接。新建一个普通单聊，或继续已有叙笺记录的聊天。输入框上方出现书形入口，点「拟回复 → 生成候选」。选择「放入输入框」后可手改，再按原发送键。
4. 从候选抽屉打开设置，选择界面语言、候选数量及长度。候选也可以指定人称或只为这一批写一句要求。要查谁知道某条消息，在「记忆」中选人物与记录，展开引文后点楼号。
5. 如果要回退，先保存草稿并退出。把当前扩展移到加载目录外，放回升级前的备份后重开。角色卡、聊天和宿主设置保存在宿主自己的数据目录。

下载文件的 SHA-256 可与同一发布页的 `SHA256.txt` 比对。Windows PowerShell 示例：

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Storyleaf-1.1.0-android.zip
```

[使用指南](README.md) · [SillyTavern 1.19.1](https://github.com/SillyTavern/SillyTavern/releases/tag/1.19.1) · [TauriTavern 2.5.1](https://github.com/Darkatse/TauriTavern/releases/tag/v2.5.1)
