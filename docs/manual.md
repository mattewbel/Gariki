# Gariki in detail

[Back](../README.md) · [한국어](manual.ko.md)

## Shortcuts

| | |
| --- | --- |
| Ctrl+Alt+D | pen on and off |
| Ctrl+Alt+M | microphone on and off |
| Ctrl+Alt+Z | undo |
| Ctrl+Alt+X | clear all marks |
| Ctrl+Alt+B | fold and unfold the toolbar |
| Ctrl+Alt+S | my turn is over (when you talk by turns) |
| Ctrl (hold) | pen while held |
| Esc | pen off |

On a Mac, Alt is Option, and the key to hold for the pen is Option too. All but Esc can be changed in Settings > Shortcuts. While a program that runs as administrator is in front, Windows hides the keyboard from other programs, so use the toolbar there.

## Good to know

- Wrong word in the list? Press the pencil next to an entry and correct it before you approve.
- When the AI asks "1 or 2?", you can say it, type it, or click the number on the screen.
- When the AI framed the wrong place, drag the number to move the frame, or a corner to change its size, and go on talking. The AI takes the new place as if you had pointed at it.
- The screens button in the toolbar switches to another monitor or window while you talk, or shows several at once. Every one of them is one more picture each time you speak, so it uses more of your plan. The video for Antigravity shows only the first one.
- Approved work runs in the original session, in the app it belongs to, with that session's own model and permissions. For Codex the list is put into the chat for you; for Claude Code it is copied and the session is opened, so you paste it with Ctrl+V. If the session is open as a chat in [Orca](https://github.com/stablyai/orca), the list goes straight into that chat instead. Orca's terminal tabs are not supported. For a conversation of the Antigravity app the list is copied and the app is opened; choose the conversation there and paste. Without such an app (a session of `agy`, or only the CLI installed), or when you choose "this program" under "Where to work", the work runs here. While it works on the approved list, the AI may change files in the project folder, even if that session was read-only before. Anything beyond that asks you, or follows what you allowed that session yourself.
- "End feedback" closes the microphone, the voice and screen sharing. They stay off until you start or continue a conversation yourself. If words of yours are not sent yet, you are asked: sending them also sends the screens you had marked for them. Locking the PC turns the microphone and screen sharing off too.
- Saying that you are done works too. The app then asks whether to show the list or to start at once, and starts only on a clear answer to that question, with the agreed entries only. If your last sentence was cut off, you see the list first. Settings can skip the question and always show the list.
- Settings > Per AI has the model and the thinking level for the talk and for the work, for each AI.
- The talk with an existing Codex session runs in a temporary copy of it, so the session itself is not touched before you approve. The approved list and its pictures go to the original.
- In a folder that Codex does not trust yet, Codex asks for permission before it writes. Trust the folder in Codex to stop that.
- When you do not draw, the picture shows where your mouse was while you spoke. Settings can turn that off, or send a picture only when you draw or move a frame of the AI. Only pictures with your marks go along with the approved work, and none of a screen you stopped showing.
- Antigravity can also get the last 6 to 12 seconds as a video, with Gemini models only (Settings). The video is only in memory and is never written to a file. Codex and Claude Code cannot take video.
- Before a conversation starts you see the model of the session and can choose another one, or another reasoning level, for that conversation. The standard is the model of the session at the level “Low”, so that answers come quickly. Approved work is not affected.
- When a conversation gets very long, the AI has to compact it (replace its earlier part by a summary), which can stop the answers for 1 to 2 minutes. Gariki puts that off for the talk as far as each AI allows: about 870,000 tokens for Claude Code, 830,000 for Codex and 780,000 for Antigravity, less for smaller models. A very long conversation uses more of your plan with every answer. If a session of Claude Code or Antigravity is nearly full when you start, Gariki asks whether to compact it first; that changes the session itself, except for Antigravity chats of Orca and of the Antigravity app, where only the temporary copy changes. If it still happens during the talk, Gariki says which AI does it and keeps what you say meanwhile. After "End feedback" the list waits for your last words; you can go on without them.
- Conversations of the Antigravity app are in the session list too, marked "Antigravity app". Gariki reads the app's own list on this PC and talks to a temporary copy, so the conversation itself is never changed. `agy` has to be installed for that. A new version of the app may change that list; then they are missing until Gariki is updated.
- Chats of [Orca](https://github.com/stablyai/orca) are in the session list too. Orca's Antigravity chats exist only in Orca, so Gariki talks to a temporary copy and sends the approved list to the chat itself; Orca has to be open for that. A chat that another Orca chat opened for a task is not listed by itself: while its tab is open in Orca, you choose it ("AI of this session") after picking the session it belongs to. It has a conversation of its own and does not know the main one. The list is read from Orca's own data on this PC, which may change with a new version of Orca; then these chats are missing until Gariki is updated.
- Before approval, Codex runs read-only, Claude Code has reading and web tools only, and Antigravity runs with settings that forbid commands and changes, or in plan mode if it does not take them. MCP tools, plugins and connectors you set up in Codex are switched off for the talk. Those of Antigravity are limited by instructions, not blocked.
- Voice on a ChatGPT plan shares the Codex limit. At 10% or less Gariki says so before you start or while you talk. When it is used up you see why the voice stopped, with a button to go on with the free voice of this PC for that conversation, or to download it right there. In a talk with Codex, whose answers use the same limit, the button shows the list made so far. What is left of the limits of Claude Code and Antigravity is not known beforehand.
- A voice call that breaks comes back by itself (one call on a ChatGPT plan lasts two hours at most). Only when it breaks more than three times in a minute are you asked to press the microphone again.
- Voice on a ChatGPT plan uses `thread/realtime` in `codex app-server`, which OpenAI marks experimental. It can change with a Codex update.
- Allowing by voice, and "keep allowing", work only for looking around, for the project's own checks and builds and, once you approved the list, for edits inside the project folder. Anything else needs a click.
- You can cut in while the AI speaks, with every voice. If the speakers are so loud that the free voice hears itself twice, it stops listening while the AI speaks for the rest of that conversation and says so; with earphones that does not happen.
- The screen, the voice and the answers come in Korean, English, Japanese, Spanish, French, German and Brazilian Portuguese. The first start takes the language of Windows, or English.
- The free voice writes down words without knowing your project, so it mixes up similar sounds more often than the OpenAI voices. A question that only your tone marks may be missed; the AI is told to allow for both.
- Past conversations are kept as text on this PC (`%APPDATA%\Gariki\history`, the last 100). Settings can keep the pictures too, or nothing; with "nothing", the last session and screen are not remembered either. Uninstalling removes them.
- Every AI gets a picture each time you finish speaking. Its long edge is 2000 pixels at most (Settings can make it 1200 or 1600), as PNG, or as JPEG when it would be larger than 1.5 MB.
- If Codex or Claude Code is signed in with an API key, or does not say how, the app asks before it starts, because every answer may cost money. Antigravity has no way to ask for that.
- A list you have not approved yet cannot be approved any more after you close the app; it asks first. If the history is on, the list can still be read there.
- API keys in environment variables are removed before an agent starts, so agents use their own sign-in.
- After work inside this program you can compare the screen before and after. The picture is taken only when you press the button, stays in memory and is not sent to the AI.
- Screenshots of a conversation are stored in `%APPDATA%\Gariki\shots` and deleted when it ends. One exception: when you hand the list to the Claude app, the Antigravity app or Orca, the pictures it names stay until this app starts again, because that session has to read them.

## Development

npm install
    npm start
    npm test
    npm run dist    # dist/Gariki-Setup-<version>.exe
    npm run dist:mac    # on a Mac, for that kind of Mac
    python build/mac.py <rcodesign.exe>    # both Mac zips on Windows, after npm run dist; build/mac_check.py checks them

Build from a folder with a short path: the installer tool (NSIS) cannot open files whose full path is longer than about 260 characters.

Updates on Windows: the app reads `latest.yml` of the newest GitHub release (`build.publish` in package.json). Every release therefore needs three files from `dist`: the installer, its `.blockmap` and `latest.yml`. Without `latest.yml` nobody is told about the new version.
