[中文上手](https://github.com/wu702/Storyleaf/blob/v1.1.0/INSTALL.md) · [English setup](https://github.com/wu702/Storyleaf/blob/v1.1.0/INSTALL.en.md)

**从 Assets 下载。** 电脑选 `Storyleaf-1.1.0-desktop.zip`，Android 选 `Storyleaf-1.1.0-android.zip`。两份安装包都含中英文界面。解压后将 Storyleaf 文件夹放入酒馆扩展目录。升级前保存草稿并备份旧扩展。SHA256.txt 提供校验值。

- 单聊开场即可拟回复。把候选插到光标处，在酒馆原输入框编辑后发送。
- 记忆现在分为现场、人物、地点与路线、约定与日程。配角的相遇、听说、上次见面以及通路变化，都可以回到有依据的原楼。
- 角色折返时参考自己走过的路线，区分去程与当前门况。候选、角色正文和后台记事分别取材。
- 在设置里跟随酒馆语言或手选中文、English。故事语言独立于界面语言。

**Download from Assets below.** Choose the desktop or Android ZIP. Both include English and Simplified Chinese. Save drafts and back up the previous extension folder before upgrading. Use SHA256.txt to check the download.

- Draft from the first message, insert a reviewed card at the cursor, edit it and send it with the original composer.
- Browse the scene, people, places and routes, and plans and dates. Check the source message for a meeting, a report, a promise or a change to a passage.
- Returning characters distinguish a route they traveled from its current condition. Private information stays tied to its witnesses.
- Follow the host language or choose English or Simplified Chinese in Settings. The story keeps its own language.

Tested with SillyTavern 1.19.1 and TauriTavern 2.5.1. Designed for solo chats with a supporting cast. Model suggestions may still need editing.

### 普通角色正文也会读取记忆 · Memory in normal character replies

在受管单聊中，直接手写玩家消息并点酒馆原发送键，叙笺会按当前角色的知情范围，把与本轮有关的原楼、经历和最近变化送入普通角色正文请求。无需先点「拟回复」。在虚构实测里，槐青记得自己从药铺后门走过，同时能回应玩家刚报告的封门情况。[中文例子](https://github.com/wu702/Storyleaf/blob/main/README.md)

Even when you write your own turn and use the host’s original Send button, Storyleaf selects relevant memories for the normal character reply according to what that character could know. Draft suggestions are optional. In a fictional test, Wren remembered the East Gallery they had walked through, acknowledged the newly bolted gate and suggested asking Mara for directions. [English example](https://github.com/wu702/Storyleaf/blob/main/README.en.md)