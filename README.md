# Koi Pond New Tab

A calm new tab: a clock, a greeting and a todo list over a pond of koi that swim through a field of code.

![The new tab page: clock, greeting, quote and todo list over the koi pond](store/screenshots/1-everyday.png)

## Try it

https://harshaannihal.github.io/koi-pond-new-tab/

This web page keeps your name and todos in that browser only. There is no Chrome sync.

## What it does

- Shows the time, the date and a greeting by name.
- Keeps a todo list: add, tick off, edit, reorder, delete and undo.
- Shows a quote for the day. Pin one to keep it.
- Draws one small fish for each open task. Click the water to feed the koi.
- Opens a lotus when every task is done.
- Has a focus mode (press `f`) and keyboard shortcuts (press `?`).
- Pauses the pond after 90 seconds of inactivity. It stays still if you ask for reduced motion.

## Install in Chrome

1. Download the zip from the [latest release](https://github.com/harshaanNihal/koi-pond-new-tab/releases/latest) and unzip it into a folder you will keep.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and pick that folder.

Keep the folder where it is, and unzip updates into the same folder. Chrome ties your saved name and todos to the folder's location, so moving it starts an empty list.

## Privacy

The extension makes no network requests and has no analytics.
What you type stays in Chrome storage and Chrome sync. The web page keeps it in that browser only. See [PRIVACY.md](PRIVACY.md).

## Develop

You need Node 21 or later. `npm test` also needs Google Chrome installed.

```sh
npm install
npm test
npm run build
npm run package
```

## Credits and licence

- The code-lettering technique is adapted from [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Fonts are [IBM Plex](fonts/OFL.txt), under the SIL Open Font License 1.1.
- The rest of the code is under the [MIT licence](LICENSE). The quotes belong to their authors.
