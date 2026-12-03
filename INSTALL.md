# 安装叙笺 v1.2

[English](INSTALL.en.md) · [下载正式版](https://github.com/wu702/Storyleaf/releases/tag/v1.2)

## 选择安装包

电脑下载 `Storyleaf-1.2-desktop.zip`，Android 下载 `Storyleaf-1.2-android.zip`。两份安装包使用相同的双语扩展。`Storyleaf-1.2-source.zip` 包含源码、文档和测试，适合开发与复测。发布页的 `SHA256.txt` 可用于核对下载文件。

| 宿主 | 放置 `Storyleaf/` 的目录 |
| --- | --- |
| SillyTavern 1.19.1 | 通常是 `data/<用户>/extensions/`。已装在 `public/scripts/extensions/third-party/` 的旧版沿用原位置。 |
| TauriTavern 2.5.1 Windows 便携版 | 便携安装中的 `data/default-user/extensions/`。 |
| TauriTavern 2.5.1 Android | 默认位于设备共享存储的 `Android/data/com.tauritavern.client/data/default-user/extensions/`。自选过数据目录时，以应用显示的位置为准。 |

1. 保存未发出的草稿，退出酒馆。升级时先把原来的整个 `Storyleaf/` 备份到扩展加载目录以外。若还要保留升级前的聊天状态，可同时使用酒馆的数据备份功能。
2. 将 ZIP 里的 `Storyleaf/` 放到对应目录，确保同一实例只有一份启用的扩展。打开后应直接看到 `Storyleaf/manifest.json`、`Storyleaf/index.js`、`Storyleaf/style.css` 和 `Storyleaf/src/`。
3. 重启宿主，在扩展管理器里确认 **叙笺 · Storyleaf v1.2** 已启用。新建普通单聊，或继续已有叙笺记录的单聊。安装前从未启用叙笺的旧聊天沿用原来的酒馆流程。

## 第一次使用

- **生成和手写。** 在酒馆里选好平时使用的 Chat Completions 连接，进入单聊后点输入框上方的书形「拟回复」与「生成候选」。点「放入输入框」，手改后用原发送键提交。也可以直接在酒馆输入框写自己的回复。
- **语言。** 展开拟回复抽屉，打开「设置 → 界面语言」。可选「跟随酒馆」「简体中文」或「English」。正文和候选的语言随聊天与写作要求决定。
- **地图。** 点「地图」，核对「谁的视角」和「剧情位置」。想翻地图时展开「探索地图」。角色卡或关联世界书附有原图时，切到「玩家参考地图 → 设定原图」。自己的底图可在参考图里的「管理底图」选择。
- **连接。** 角色正文使用酒馆的连接。要为拟回复、审查、读场或记忆使用另一模型，可在叙笺设置的「模型连接」选择「自定义 OpenAI 兼容 API」，填写服务地址、模型和相应密钥。该密钥只保留在当前页面会话，重开页面后重新填写。选择「跟随酒馆」可以恢复默认连接。

若正文提示需要匹配原版宿主，请核对版本、普通单聊和 Chat Completions 设置。受管正文的普通发送和重新生成需要关闭工具调用。TauriTavern 的 Agent 模式也应关闭。

## 给世界书作者

想随书提供原图，可以在世界书或条目已有的 `extensions.storyleafAtlas` 下添加 `images`。每页至少给出 `title` 和 `src`。例如下面这一页使用酒馆图像库中已有的 PNG。多页可以各自注明建筑和楼层。

```json
{
  "images": [
    {
      "title": "柳宅一楼",
      "src": "/user/images/example-ground-floor.png",
      "building": "柳宅",
      "floor": "一楼"
    }
  ]
}
```

受支持的 PNG、JPEG、WebP 也可以写成对应的 base64 data URI。使用 `/user/images/` 地址时，随书附上对应图片，并说明它们在酒馆图像库中的文件名。要限定一条世界书设定的知情者，可在词条备注中写 `[叙笺知情:叶禾|南柯]`，名字使用故事里实际显示的称呼。作者底稿可用 `[叙笺作者私密]…[/叙笺作者私密]` 标记。同一秘密在不同来源出现时应分别标记。

## 升级与回退

从 v1.1 或 1.0 升级时沿用原扩展目录名和原聊天。既有角色卡、世界书和绑定继续由酒馆管理。编辑或撤回原楼后，重新打开「地图」或「记忆」可以检查依赖这段原文的记录。

若要恢复旧代码，保存草稿、退出宿主，把当前扩展移出加载目录，再将备份的 `Storyleaf/` 原样放回。若还要恢复升级后已改写的聊天内容，请使用对应时点的酒馆数据备份。

[使用指南](README.md) · [SillyTavern 1.19.1](https://github.com/SillyTavern/SillyTavern/releases/tag/1.19.1) · [TauriTavern 2.5.1](https://github.com/Darkatse/TauriTavern/releases/tag/v2.5.1)
