# Storyleaf · 叙笺

[简体中文](README.md)

Storyleaf is a roleplay extension for one-on-one chats in SillyTavern and TauriTavern. When you want help writing your next turn, it suggests actions or dialogue for your player character. Insert one into the chat box, edit it, and send it when you are ready. As the story grows, you can look up who knows what, who promised what, and where they said it.

**[Download 1.0](https://github.com/wu702/Storyleaf/releases/tag/1.0) · [Install and write your first draft](INSTALL.en.md)**

Storyleaf 1.0 supports SillyTavern 1.18.0 and TauriTavern 2.5.0. In a new one-on-one chat, **click 「叙笺」 on the left above the chat box to open settings, or click the arrow on the far right to expand reply suggestions**.

### Draft a reply

Expand the panel, choose 「顺势」 (Follow the scene), and click 「生成候选」 (Generate suggestions). Click 「插入」 (Insert) on a card you like. The card text appears in the chat box, ready to edit. Open 「叙笺」 to change how many suggestions you see or how long they are.

![Two suggestions for continuing the scene, with the first inserted in the chat box. The settings entry is at the upper left of the panel.](docs/images/01-candidates.png)

### Direct the next turn

Set 「候选方向」 (Suggestion direction) to 「导演」 (Director). Under 「你想让这幕往哪里走？」 (Where should this scene go?), describe what you want to do. Then click 「生成候选」 or 「换一批候选」 (Generate another batch). In this scene, Xiaohe wants to ask Luqing about last night. The suggestion gives Luqing room to decide when to answer.

![The Director field with a short request and the reply suggestion based on it.](docs/images/02-director.png)

### Look up a memory and its source

Click 「记忆」 (Memory), open 「人物」 (Characters), and choose 「心境与打算」 (Feelings and plans). Set 「谁的视角」 (Whose perspective) to 「芦青」 (Luqing). Expand the promise under 「尚待兑现」 (Still to fulfill), then use 「第 2 楼」 (Message 2) to jump to the original.

![Luqing's concern and unfulfilled promise, each expanded to show the original wording from message 2.](docs/images/03-memory.png)

The screenshots show the Storyleaf 1.0.0 interface using a fictional lighthouse chat and locally simulated model replies. The Chinese labels above match the shipped interface.

[Changelog](CHANGELOG.md) · [Testing and reproduction](QA.md) · [Versioning](RELEASES.md) (in Chinese)

## Using Storyleaf in chat

- Start a new one-on-one chat after enabling the extension. You can also continue a chat already managed by Storyleaf. Older chats outside Storyleaf retain their existing behavior.
- A suggestion card offers 「插入」 (Insert), 「复制」 (Copy), and 「发送」 (Send). Insert places the suggestion at the cursor. Inserting another card replaces the previously inserted suggestion and keeps the surrounding text. Once you edit inside an inserted suggestion, it becomes part of your own draft. The card's Send button submits that card and preserves any existing draft in the chat box.
- If a story reply fails or is stopped, use 「重试正文」 (Retry reply) in Storyleaf. To regenerate the last completed reply, use the host's Regenerate command. Both keep the unsent draft.
- Use 「正文提示」 (Story reply cue) to give the host character an instruction for a specific upcoming reply. Enter 1 for the next successful story reply. Suggestions, failed replies, and stopped replies you discard do not count. Regenerating a reply reuses its cue.
- A Director brief can generate player suggestions or become a cue for the next story reply. Click 「设为下一条正文提示」 (Use for the next story reply) and send your next message normally. If a cue is already waiting, you can review it before replacing it.

## Settings

Click **「叙笺」 on the left above the chat box**, even with suggestions collapsed. Settings apply across chats for the current host account. A batch uses the values in effect when you start it.

| UI label | What it controls |
| --- | --- |
| 「本轮人物依据」 (Character evidence) | Light, Standard, and Rich use up to 2, 5, or 7 entries from the current character's perspective. |
| 「候选条数」 (Suggestion count) | Automatic, or up to 1–4 suggestions. Review can leave fewer cards. |
| 「候选篇幅」 (Suggestion length) | Follow the scene, concise, or expanded. |
| 「输出上限与长期文风」 (Output limits and ongoing style) | Set limits and style separately for player suggestions and story replies. Story replies follow the host defaults until you enable and save 「自定义正文回复」. |

Output limits accept 128–32768 tokens, subject to the host cap. Suggestion batches default to 2400 tokens. Each style field accepts up to 500 characters. Click 「保存输出与文风」 to save them. 「恢复默认」 resets these settings and keeps the memories already recorded.

## Perspective and continuity

Open 「记忆」 to see the current scene, what each character knows, profiles, directional relationships, plot progress, or the original message behind a record. Choose the perspective first. A character profile and the subject of a relationship can be selected separately. Use 「交换方向」 to reverse a relationship. Expand a record for its source or use 「撤回判断」 (Withdraw interpretation) if the record is wrong. The original conversation remains available, and withdrawn records can be restored through 「工具 → 作者记事维护」.

「心境与打算」 shows feelings, concerns, plans, promises, and experiences relevant to the selected character. 「剧情进展」 (Plot progress) shows supported events, current progress, open commitments, and choices left to the player. The health view is limited to the selected character's own knowledge. Existing stories can still draw on earlier supported material. The 「发给模型的材料」 view shows the prompt material registered by Storyleaf for the current writer. The host can also include its preset and other materials.

By default story replies follow the host character, and suggestions are written for the player. Setting a separate story perspective changes the evidence used for those replies. If the protagonist is not in a scene, Storyleaf leaves their unseen experiences for the story to reveal. It does not fill in events based on real-world time.

## Character cards, lorebooks, and model calls

Storyleaf uses your host's Chat Completions connection for candidate generation, review, and memory work. A batch captures the preset, character prompt order, model, and connection when you click Generate. The host assembles prompts for the original run, review, and any retry. A private variable scope for suggestions can affect presets that depend on variables or macros from other extensions.

- To keep author-only notes in a character-card field, wrap them in `[叙笺作者私密]…[/叙笺作者私密]`. Storyleaf filters the marked text when assembling story replies and suggestions.
- For lorebook entries, add `[叙笺知情:芦青|阿苇]` to the entry comment to filter triggered material by character knowledge. Use `[叙笺仅组内:雁叔|芦青|白榆]` when both chat participants and the actual writer must be in the specified group. Use the exact names in the host and apply the rule wherever the same information appears.
- 「本批调用」 (Batch calls) shows requests and timings for the batch. A candidate can propose a new action or a guess. When it relies on something that already happened, the review checks the source, the speaker, and the known facts.

## Compatibility

Storyleaf 1.0 was verified with ordinary one-on-one Chat Completions in SillyTavern 1.18.0 and TauriTavern 2.5.0, including non-streaming replies, regeneration, and swipes. In managed chats, it checks the host's prompt assembly files and blocks unknown versions, tool calls, continuation, and TauriTavern Agent mode. Group chats and standalone agents are outside this release's supported scope.

[Upstream research](RESEARCH.md) · [Third-party attribution](THIRD_PARTY.md) (in Chinese)
