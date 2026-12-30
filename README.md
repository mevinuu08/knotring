# Knotring

**What did that browser extension update really change?** This tool tells you in plain words.

**[See the website](https://mevinuu08.github.io/knotring/)**

Browser extensions update themselves silently. Most updates are fine. But some extensions were sold or stolen, and the next update quietly turned them against the people using them. The browser only asks you when an extension wants certain new permissions. It says nothing about new code.

Knotring compares the old and the new version and shows what matters:

- new permissions and new websites it can reach
- new internet addresses it connects to, including hidden ones
- code loaded from the internet, or text turned into running code
- new reading of cookies, forms, passwords, clipboard or history
- safety settings that were loosened, for itself or for websites
- newly scrambled code, or code tucked inside pictures
- a changed author or update address

Every finding shows the file, the place in it, and what was there before.

**It never says an extension is safe or dangerous.** It says "worth a look", "good to know" or "routine", and why. The decision is yours.

## Two ways to use it

### 1. The page: phones, tablets and computers

Open **[the page](https://mevinuu08.github.io/knotring/check/)** and choose two versions of an extension (`.crx`, `.xpi`, `.zip`; on a computer also an unpacked folder). The files never leave your device: the comparing happens in your browser. You can also [download the page](https://github.com/mevinuu08/knotring/releases/latest/download/knotring.html) and use it without internet.

No files at hand? Press **See an example**.

### 2. The program: Windows, Mac and Linux

It finds the extensions in Chrome, Edge, Brave, Firefox and their relatives, keeps a private copy of each version, and tells you when an update is worth a look.

**The first time is only a starting point.** There is nothing to compare with yet. From the next update on, you see what changed.

Phones do not let one app look at another app's extensions, so watching works on computers only.

## Start it

Nothing needs to be installed. Download the file for your device:

| Your device | Download | Then |
| --- | --- | --- |
| Windows | [knotring-windows-x64.exe](https://github.com/mevinuu08/knotring/releases/latest/download/knotring-windows-x64.exe) | Double-click it |
| Mac, 2020 or newer (Apple chip) | [knotring-mac-arm64.zip](https://github.com/mevinuu08/knotring/releases/latest/download/knotring-mac-arm64.zip) | Double-click it, then double-click `knotring` |
| Mac, older (Intel chip) | [knotring-mac-x64.zip](https://github.com/mevinuu08/knotring/releases/latest/download/knotring-mac-x64.zip) | Double-click it, then double-click `knotring` |
| Linux | [knotring-linux-x64.tar.gz](https://github.com/mevinuu08/knotring/releases/latest/download/knotring-linux-x64.tar.gz) | Unpack it, then run `./knotring` |
| Linux on ARM (such as Raspberry Pi, 64-bit) | [knotring-linux-arm64.tar.gz](https://github.com/mevinuu08/knotring/releases/latest/download/knotring-linux-arm64.tar.gz) | Unpack it, then run `./knotring` |
| Phone or tablet | Nothing to download | Open [the page](https://mevinuu08.github.io/knotring/check/) |

On a computer, your browser opens with the list of your extensions. A small text window stays open while the program is watching; close it to stop.

**Windows and Mac will probably warn you** that the developer is unknown. The files are not signed, because a certificate costs money every year. If you want to go on: on Windows choose **More info**, then **Run anyway**. On a Mac open **System Settings**, **Privacy & Security**, and choose **Open Anyway**. If you would rather not, start it from the source code as described below. `SHA256SUMS.txt` in the [release](https://github.com/mevinuu08/knotring/releases/latest) lets you check that a file arrived unchanged.

### From the source code

You need [Node.js](https://nodejs.org) 20 or newer. Get this project (the green **Code** button, then **Download ZIP**, and unpack it). Then, in its folder:

```
npm install
npm run build
node bin/knotring.js
```

The page for phones is then `dist/page.html`. `node scripts/build.js --program` (Node.js 26 or newer) makes the one-file program for the system you build it on.

## Commands

Type these after the name of the program: `./knotring` on Mac and Linux, `.\knotring-windows-x64.exe` on Windows, or `node bin/knotring.js` from the source code.

| Command | What it does |
| --- | --- |
| (nothing) | Opens the page and keeps watching |
| `compare old.crx new.crx` | Compares two versions |
| `check` | Looks at your extensions once |
| `watch` | Keeps looking, without a page |
| `list` and `show 1` | Lists updates, shows one again |
| `copy "Name" 1.2.3 folder` | Saves an older version it kept |
| `startup on` or `off` | Starts with your computer, or not |
| `forget --yes` | Deletes all its copies and reports |

For other programs: add `--json`. For automatic checks: `--fail-on look` ends with code 3 if something is worth a look. `--html report.html` saves a report you can send to someone.

## Your privacy

- No account, no tracking, no server of ours. The online page is hosted by GitHub, which sees that someone visits it, like any website. It does not see your files.
- It reads only the folders where browsers keep extensions. Never your history, passwords or cookies.
- It asks no store about your extensions. What you have installed stays on your computer.
- **One exception, off by default:** "Ask Mozilla who publishes my Firefox add-ons". If you turn it on, Mozilla is asked for the developer's name when a Firefox add-on updates. Mozilla then learns that someone at your internet address asked about it.
- Its own page is reachable from your computer only, at a secret address that changes at each start.

Extension files are treated as hostile: their code is never run, damaged or oversized files are refused, and names and code are shown as plain text only.

## How well does it work?

Measured on December 29, 2026. Everything can be repeated with the scripts in this folder.

**Does it raise false alarms?** We compared 167 real, ordinary updates of 56 well-known open-source extensions.

| Result | Updates |
| --- | --- |
| Worth a look | 6 (3.6%) |
| Good to know | 30 (18%) |
| Routine or nothing notable | 131 (78%) |

Five of the six showed a real change of the kind it should report, such as starting to run on every website. One was debatable: code inside a well-known library. The rules were adjusted while looking at one half of these updates (4 of 84 worth a look). The other half was measured afterwards, without changing the rules (2 of 83).

**Does it find bad changes?** We wrote 15 harmless example pairs that imitate documented incidents, with 51 planted changes. All 51 are found. Then we hid six kinds of tricks inside the code of real extensions, during a real update, 301 times in total. 299 were marked "worth a look". The other two were shown at a lower level.

**Is it fast?** On a shared computer with four processor cores: 2 to 5 seconds for most comparisons, 11 seconds for a very large ad blocker (32 MB). First look at 15 real extensions: 30 seconds. After that, a quick look every minute takes a few thousandths of a second. Comparing the largest extensions can use about 1 GB of memory for a moment, so an old phone may fail on those.

## What it cannot do

- **It tells you after an update, not before.** The new version is already installed. It cannot stop an update.
- It reads code without running it. Addresses and actions that are only decided while running can stay unseen. It says so when it could not read a file properly.
- If an extension already loaded instructions from the internet before, those can change without any update.
- It does not look inside WebAssembly or other machine code. It only tells you when some appears.
- Chrome, Edge and Brave do not store who owns an extension. A sale is visible only if the name in the files, the key or the addresses change.
- The attack examples were written by the same people as the tool. Real attackers will think of other tricks.
- It works with English texts only.

**Where it was tested:** GitHub runs every test on Windows, Mac and Linux after each change, including the finished program and the page in the engines of Chrome, Firefox and Safari. Those tests use pretend browser profiles.

**Not tested yet:** browsers that people really use every day, real phones (only phone-sized windows), and by hand on Windows and Mac: the messages it shows and starting with the computer. The page needs a browser from 2023 or later. Browsers installed on Linux through Snap or Flatpak are searched for in their usual places, but that is also untested.

## Other tools

Other people work on this too, and some of it is good:

- [crxdiff](https://github.com/yahyakhalid/crxdiff) is a Chrome extension that also compares code. It downloads both versions from Google.
- [extwatch](https://github.com/abhishekascodes/extwatch) is a command-line tool that also compares code offline.
- [Under New Management](https://github.com/classvsoftware/under-new-management) tells you when an extension changes owner.

What this one adds: it asks no store, covers Chrome-like browsers and Firefox, works on a phone, shows the exact place in the code, sees through renamed code and hidden addresses, keeps the old versions, and has a measured rate of false alarms.

## The incidents behind the examples

The test examples are harmless and self-written. They imitate cases reported in the press, among them:

- [QuickLens](https://www.bleepingcomputer.com/news/security/quicklens-chrome-extension-steals-crypto-shows-clickfix-attack/) (reported by BleepingComputer, 2026): according to the report it was sold, then an update removed the safety settings of websites and ran code from a server.
- ["Save image as Type"](https://cybernews.com/security/popular-chrome-extension-stealing-affiliate-commissions/) (reported by Cybernews): according to the report it changed owner, then opened invisible pages to collect shop commissions.

## For developers

`npm test` builds the page and runs every check, with the page tested in each browser engine it finds (`npx playwright-core install chromium firefox webkit`). `npm run shots` takes pictures of all screens. The website is in `site/`; `node scripts/site.js` puts it together in `dist/site`, and `scripts/wood.js` paints its tree. `scripts/false-alarms.js FOLDER` measures false alarms on your own collection: one folder per extension, files named `date__version.crx`.

The comparing part is in `src/engine` and has one dependency, [acorn](https://github.com/acornjs/acorn). It works in Node.js and in browsers.

MIT licence. The fonts [Young Serif](https://github.com/noirblancrouge/YoungSerif) and [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) are included under the SIL Open Font License (`src/ui/fonts/OFL.txt`).

## Team

Built with [Webbinger Team](https://github.com/webbingerteam-design).
