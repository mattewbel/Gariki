<p align="center"><img src="docs/screenshots/icon.png" width="80" alt=""></p>
<h1 align="center">Gariki</h1>

<p align="center"><b>English</b> · <a href="README.ko.md">한국어</a></p>

**Point at your screen, say what to change, and the coding AI you already use does it.** Gariki is a free Windows app for Codex, Claude Code and Antigravity. Circle a spot and explain by voice or text; the AI asks back when something is unclear, and no file is changed before you approve the list.

**[Download 1.0.3 for Windows](../../releases/latest/download/Gariki-Setup-1.0.3.exe)** · [Latest release](../../releases/latest)<br>
[Mac beta](#mac-beta) · [User manual](docs/manual.md)

Windows 10 and 11 (64-bit) · macOS 13 or later (beta) · No account, ads or tracking

> **Keep passwords and private data off the screen you share.** While you talk, pictures of that screen go to the AI you connected, even before you approve the list.

![A blue circle marks the empty space next to a sample invite code. The user asks their coding AI to add a copy button there.](docs/screenshots/promo-en.gif)

<sub>An illustration of the workflow, shortened to 15 seconds.</sub>

## What changes?

Instead of typing “In the field that shows the invite code, add a copy button on the far right…”, circle the spot and say “Add a copy button right here.” When something is unclear, the AI puts numbers on the screen and asks back.

<p align="center"><img src="docs/screenshots/en/talk.png" width="720" alt="A shop page with one button circled in blue. The AI has numbered two other buttons and asks which color you mean, 1 or 2."></p>

## First install

1. Install at least one of [Codex](https://learn.chatgpt.com/docs/codex/cli), [Claude Code](https://code.claude.com/docs/en/setup) or [Antigravity](https://antigravity.google/download) and sign in.
2. Select **Download 1.0.3 for Windows** above, then open and install it. The app is not signed, so Windows may show “Windows protected your PC”. If you got the file here, choose **More info → Run anyway**.
3. The first start has a short practice where you try the buttons one by one. It calls no AI, so it uses none of your plan.
4. Pick the session you were working in and the screen to show, then start. When you are done, press **End feedback**, check the list and approve it.

## Features

- **Your own session** does the talking and the work. It already knows your project.
- **Pen and mouse** show the spot. Hold Ctrl (Option on a Mac) to draw only while you hold it.
- **Voice or text**, set separately for you and for the AI.
- **The change list** collects what to do. Fix a misheard word right there before you approve.
- **End feedback** turns off the microphone, the voice and screen sharing.
- **Seven languages:** English, Korean, Japanese, Spanish, French, German and Brazilian Portuguese.

## Screens

Select a screenshot to enlarge it.

| Pick a session | First practice | Approve the list |
|:---:|:---:|:---:|
| <a href="docs/screenshots/en/pick.png"><img src="docs/screenshots/en/pick.png" width="260" alt="The list of your AI sessions"></a> | <a href="docs/screenshots/en/practice.png"><img src="docs/screenshots/en/practice.png" width="260" alt="The practice screen where you try the buttons"></a> | <a href="docs/screenshots/en/approve.png"><img src="docs/screenshots/en/approve.png" width="260" alt="The list of changes to check and approve"></a> |

<sub>Version 1.0.0 with sample sessions.</sub>

## Supported AIs

| AI | Sessions you can talk to | Where the approved list goes |
|---|---|---|
| Codex | Sessions of the Codex app and CLI | Straight into the original chat. |
| Claude Code | Claude Code sessions | The list is copied and the session opens. Paste it with Ctrl+V (Cmd+V on a Mac). |
| Antigravity | `agy` sessions and chats of the app. `agy` has to be installed. | `agy` sessions work inside Gariki. For a chat of the app the list is copied, so paste it into that chat. |
| [Orca](https://github.com/stablyai/orca) | Chats of the AIs above, opened in Orca | Straight into that chat. |

Without that app, or if you choose so, the work runs inside Gariki. [How it works in detail](docs/manual.md#good-to-know)

## Cost and data

Gariki is free, also for work, and has no server of its own. The AI’s answers and work use your own plan of that AI. Your words, the pictures and what the AI reads in your project go to its maker. For the voice you can choose:

| Voice | Cost | What leaves your PC |
|---|---|---|
| ChatGPT plan | Uses your Codex allowance. | Your voice goes to OpenAI. The voice of this PC reads the answers. |
| Free, on this PC | None. About 1 GB for listening is downloaded once. | Your voice stays on the PC. |
| Your OpenAI API key | OpenAI bills what you use. | Your voice and the AI’s answers go to OpenAI. |

If you let the ChatGPT voice read the answers, they go to OpenAI too. If an AI is signed in with an API key, so that answers may cost money, Gariki asks before it starts. Antigravity does not say how it is signed in, so there it cannot ask.

## Mac beta

It is made on a Windows PC and **has not been started on a real Mac yet.** If you try it, please [tell us](../../issues) how it went.

[Apple silicon (M1 or later)](../../releases/latest/download/Gariki-1.0.3-mac-apple-silicon.zip) · [Intel Mac](../../releases/latest/download/Gariki-1.0.3-mac-intel.zip)

1. Unzip it, move Gariki to the **Applications** folder and open it.
2. If macOS blocks it, go to **System Settings → Privacy & Security**, scroll down and choose **Open Anyway**.
3. Allow **Screen Recording** as the app tells you, then open it again. `Read me first.html` in the zip has every step.

## FAQ

**Can files change before I approve?**<br>
While you talk, the AI is kept from changing files, and only what you approved is handed over. If a session is nearly full and you choose to compact it, your files stay as they are, but the earlier part of that session is summed up before any approval. Take care with external tools (MCP) you connected to Antigravity: those are held back by instructions, not blocked.

**What if my ChatGPT voice allowance runs out?**<br>
Gariki tells you why and shows a button to go on with the free voice. If its files are missing, you can download them right there. If you were talking to Codex, its answers use the same allowance, so you can look at the list made so far.

**Where are my conversations kept?**<br>
Only on this PC, as text, the last 100. You can turn that off in Settings.

**How do I update?**<br>
On Windows, Gariki asks GitHub for a new version each time it starts. If there is one, a line with an **Update** button appears at the top; nothing is downloaded before you press it. Gariki then closes for a moment and opens again in the new version. Versions 1.0.0 and 1.0.1 cannot do this yet, so install the new file over them once. On a Mac, download the new version yourself.

**How do I uninstall?**<br>
Use **Windows Settings → Apps → Gariki → Uninstall**. Gariki’s settings, history and voice files go with it. Your AI sessions and projects stay. On a Mac, move Gariki and the folder `~/Library/Application Support/Gariki` to the Trash.

## Help

[Report a problem or ask a question](../../issues)

GitHub issues are public. **Settings → General → Copy details for a problem report** copies versions and error messages. What you said and your screen are not added, but an error message may quote a part of them, so read it before you post.

## License

**The app is free for individuals and companies, also for paid work.** This license does not apply to what you make with it. As an individual you may also modify the source for your own noncommercial use. You may share the unchanged official installer or complete official source free of charge for noncommercial purposes. Keep the license and all notices intact.

We welcome bug fixes and translations through [issues](../../issues), [pull requests](../../pulls) and public forks needed for noncommercial contributions to this project.

**Commercial use such as selling the app or bundling it with a paid product, separate distribution of modified source and sharing unofficial installers require prior written permission.** This includes free and rebranded builds.

See [LICENSE](LICENSE) for details. [Third-party licenses and notices](THIRD-PARTY.txt) still apply.

Gariki is an independent project. It is not made or endorsed by OpenAI, Anthropic, Google or Orca. It runs their unmodified programs with your own sign-in, and does not read or store that sign-in. Your use of each of them stays under its own terms.

<details>
<summary>Verify a download and build from source</summary>

Compare the SHA-256 of your file with the one in the [latest release](../../releases/latest).

    certutil -hashfile Gariki-Setup-1.0.3.exe SHA256

[Build and test](docs/manual.md#development)

</details>
