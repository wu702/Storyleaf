# 安装叙笺 0.5 发布候选 3

电脑使用 `Storyleaf-0.5.0-rc.3-desktop.zip`，Android 手机使用 `Storyleaf-0.5.0-rc.3-android.zip`。两份 ZIP 的扩展内容一致。先比对随附的 `SHA256.txt`，再解压得到 `Storyleaf/`。目录内应直接有 `manifest.json`、`index.js`、`style.css` 和 `src/`。

Windows 可用 `Get-FileHash -Algorithm SHA256 -LiteralPath .\Storyleaf-0.5.0-rc.3-desktop.zip` 核对。升级前，使用宿主导出或备份将要试用的聊天及其元数据，再把旧的 `Storyleaf/` 整个备份到扩展加载路径以外。同一宿主保留一个加载位置。

## 电脑

| 宿主 | 本地安装位置 |
| --- | --- |
| SillyTavern 1.18.0 | 在宿主数据目录的 `data/<用户>/extensions/` 下放入 `Storyleaf/`。默认用户为 `default-user`。原版的全局扩展位置是 `public/scripts/extensions/third-party/`。 |
| TauriTavern 2.5.0 Windows 便携版 | 在当前便携数据目录的 `data/default-user/extensions/` 下放入 `Storyleaf/`。 |

重新载入宿主，打开扩展管理，确认「叙笺 · Storyleaf 0.5 发布候选 3」已启用，技术版本为 `0.5.0-rc.3`。在叙笺管理的普通单聊里，输入框上方会出现「叙笺」入口。[SillyTavern 扩展说明](https://docs.sillytavern.app/for-contributors/writing-extensions/)

## Android 手机

在 TauriTavern 2.5.0 的数据目录中，将 `Storyleaf/` 放到 `default-user/extensions/` 下。官方版默认路径如下。修改过数据目录或采用其他构建时，以该应用实际的数据目录为准。[TauriTavern 2.5.0 发布页](https://github.com/Darkatse/TauriTavern/releases/tag/v2.5.0)

```text
/sdcard/Android/data/com.tauritavern.client/data/default-user/extensions/Storyleaf/manifest.json
```

用能够写入该应用数据目录的文件管理方式复制。已连通 ADB 时，可先用 `adb devices` 和 `adb shell ls` 核对目标，再复制已经解压的 `Storyleaf/` 目录。完成后彻底退出及重开应用，在扩展管理和普通单聊确认版本与入口。

本次 GitHub 预发布提供 RC3 安装包。可在虚构单聊试用，回退时使用实际安装前备份的扩展。

## 手机大字号

进入受管的单聊，收起时在输入框上方看到「叙笺」「正文提示」「记忆」。点左侧「叙笺」进入设置，点右侧箭头展开候选。点「记忆」后先选剧情、人物、知情或工具，再用「栏目」选择这一组的页面。例如「人物 → 心境与打算」或「知情 → 消息与来源」。顶部的「返回」回到此前聊天位置。字号较大且屏幕很窄时，草稿与宿主工具各占一行。

## 恢复旧版

关闭宿主，从加载目录移出测试版的扩展文件夹，将升级前备份的 `Storyleaf/` 放回，重启并检查版本。如需还原升级前的记事状态，一并恢复当时导出的聊天和元数据。旧版可能无法完整解释新版新增的原则、经历与判断。恢复旧聊天会回到备份时点，先另存想保留的新对话。
