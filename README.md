<p align="center"><a href="https://github.com/webbingerteam-design"><img src="docs/webbinger.webp" width="880" alt="Built with Webbinger Team"></a></p>

<p align="center"><a href="https://mevinuu08.github.io/knotring/"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/banner-still.webp"><img src="docs/banner.webp" width="880" alt="What did that update really change? A slice of a tree grows, and three knots in it light up: it runs text as code, the named author changed, it removes safety settings."></picture></a></p>

<p align="center">
<a href="https://mevinuu08.github.io/knotring/check/"><img src="docs/button-compare.webp" height="50" alt="Compare two versions"></a>&nbsp;
<a href="https://mevinuu08.github.io/knotring/"><img src="docs/button-website.webp" height="50" alt="See the website"></a>&nbsp;
<a href="#download"><img src="docs/button-download.webp" height="50" alt="Download"></a>
</p>

<p align="center">Free and open source. No account. Your files stay on your device.</p>

Browser extensions update themselves silently. Most updates are fine. But some extensions were sold or stolen, and the next update quietly turned them against the people using them. The browser only asks you when an extension wants certain new permissions. It says nothing about new code.

**Knotring compares the old version with the new one and tells you what matters, in plain words.** Every finding shows the file, the place in it, and what was there before.

<p align="center"><a href="https://mevinuu08.github.io/knotring/check/#example"><img src="docs/tool.webp" width="880" alt="Knotring on a computer, listing three updates worth a look, and on a phone, showing four changes in one update."></a></p>

**New extension, or first day?** Knotring also shows what a single extension can do, and gives you the big picture of all of yours: “4 of your 12 extensions can see every website you visit”.

It never says an extension is safe or dangerous. It says “worth a look”, “good to know” or “routine”, and why. The decision is yours.

<p align="center"><img src="docs/vine.webp" width="880" alt=""></p>

## What it looks for

<table>
<tr>
<td width="33%" valign="top"><h3>Access</h3>New permissions, and new websites it can reach.</td>
<td width="33%" valign="top"><h3>Your data</h3>New reading of cookies, forms, passwords, clipboard or history.</td>
<td width="33%" valign="top"><h3>Internet</h3>New addresses it connects to, including hidden ones.</td>
</tr>
<tr>
<td valign="top"><h3>Code</h3>Code loaded from the internet, text turned into running code, newly scrambled code, or code tucked inside pictures.</td>
<td valign="top"><h3>Settings</h3>Safety settings that were loosened, for itself or for websites.</td>
<td valign="top"><h3>Owner</h3>A changed author, key or update address.</td>
</tr>
</table>

## Two ways to use it

**On any phone, tablet or computer:** open [the page](https://mevinuu08.github.io/knotring/check/) and choose two versions of an extension to compare them, or just one to see what it can do (`.crx`, `.xpi`, `.zip`; on a computer also an unpacked folder). Everything happens in your browser, so the files never leave your device. No files at hand? [See an example](https://mevinuu08.github.io/knotring/check/#example).

**On Windows, Mac and Linux, always watching:** the program finds the extensions in Chrome, Edge, Brave, Firefox and their relatives, and on a Mac also in Safari. It keeps a private copy of each version, and tells you when an update is worth a look. On the first day you see what each of your extensions can do. From the next update on, you also see what changed.

<p align="center"><img src="docs/vine.webp" width="880" alt=""></p>

## Download

Nothing needs to be installed. Pick your device and open the file.

| Your device | Download | Then |
| --- | --- | --- |
| **Windows** | [knotring-windows-x64.exe](https://github.com/mevinuu08/knotring/releases/latest/download/knotring-windows-x64.exe) | Double-click it |
| **Mac**, 2020 or newer (Apple chip) | [knotring-mac-arm64.zip](https://github.com/mevinuu08/knotring/releases/latest/download/knotring-mac-arm64.zip) | Double-click it, then double-click `knotring` |
| **Mac**, older (Intel chip) | [knotring-mac-x64.zip](https://github.com/mevinuu08/knotring/releases/latest/download/knotring-mac-x64.zip) | Double-click it, then double-click `knotring` |
| **Linux** | [knotring-linux-x64.tar.gz](https://github.com/mevinuu08/knotring/releases/latest/download/knotring-linux-x64.tar.gz) | Unpack it, then run `./knotring` |
| **Linux on ARM**, such as Raspberry Pi, 64-bit | [knotring-linux-arm64.tar.gz](https://github.com/mevinuu08/knotring/releases/latest/download/knotring-linux-arm64.tar.gz) | Unpack it, then run `./knotring` |
| **Phone or tablet** | Nothing to download | Open [the page](https://mevinuu08.github.io/knotring/check/) |
| Any device, without internet | [knotring.html](https://github.com/mevinuu08/knotring/releases/latest/download/knotring.html) | Open it in your browser (not on iPhone or iPad) |

On a computer, your browser opens with the list of your extensions. A small text window stays open while the program is watching; close it to stop.

<details>
<summary><b>Windows or Mac says the developer is unknown?</b></summary>

**Windows and Mac will probably warn you** that the developer is unknown. The files are not signed, because a certificate costs money every year. If you want to go on: on Windows choose **More info**, then **Run anyway**. On a Mac open **System Settings**, **Privacy & Security**, and choose **Open Anyway**. If you would rather not, start it from the source code as described below. `SHA256SUMS.txt` in the [release](https://github.com/mevinuu08/knotring/releases/latest) lets you check that a file arrived unchanged.

</details>

<a name="from-the-source-code"></a>
<details>
<summary><b>Start it from the source code</b></summary>

You need [Node.js](https://nodejs.org) 20 or newer. Get this project (the green **Code** button, then **Download ZIP**, and unpack it). Then, in its folder:

```
npm install
npm run build
node bin/knotring.js
```

The page for phones is then `dist/page.html`. `node scripts/build.js --program` (Node.js 26 or newer) makes the one-file program for the system you build it on.

</details>

<details>
<summary><b>Commands, for people who like to type</b></summary>

Type these after the name of the program: `./knotring` on Mac and Linux, `.\knotring-windows-x64.exe` on Windows, or `node bin/knotring.js` from the source code.

| Command | What it does |
| --- | --- |
| (nothing) | Opens the page and keeps watching |
| `compare old.crx new.crx` | Compares two versions |
| `look extension.crx` | Shows what one extension can do. Also works with the name of a watched one |
| `check` | Looks at your extensions once |
| `watch` | Keeps looking, without a page |
| `list` and `show 1` | Lists updates, shows one again |
| `copy "Name" 1.2.3 folder` | Saves an older version it kept |
| `startup on` or `off` | Starts with your computer, or not |
| `forget --yes` | Deletes all its copies and reports |

For other programs: add `--json`. For automatic checks: `--fail-on look` ends with code 3 if something is worth a look. `--html report.html` saves a report you can send to someone.

</details>

<p align="center"><img src="docs/vine.webp" width="880" alt=""></p>

## Does it work?

<p align="center"><img src="docs/results.webp" width="880" alt="167 leaves, six of them amber. 6 of 167 ordinary updates were marked worth a look. 299 of 301 tricks hidden in real extensions were marked worth a look. 51 of 51 changes planted in imitated attacks were found."></p>

Five of those six were real changes you would want to hear about. We wrote the attacks ourselves, so real attackers may think of others.

<details>
<summary><b>How we measured it, and how fast it is</b></summary>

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

</details>

## Straight answers

**What stays private**

- No account, no tracking, no server of ours. The online page is hosted by GitHub, which sees that someone visits it, like any website. It does not see your files.
- It reads only the folders where browsers keep extensions. Never your history, passwords or cookies.
- It asks no store about your extensions. What you have installed stays on your computer.
- **Two exceptions, both off until you turn them on:**
  - "Ask Mozilla who publishes my Firefox add-ons". If you turn it on, Mozilla is asked for the developer's name when a Firefox add-on updates. Mozilla then learns that someone at your internet address asked about it.
  - "Tell me when a new Knotring is out". If you turn it on, GitHub is asked once a day for the newest version number. GitHub then learns that someone at your internet address asked, and nothing about your extensions. Nothing is downloaded by itself.
- Its own page is reachable from your computer only, at a secret address that changes at each start.

Extension files are treated as hostile: their code is never run, damaged or oversized files are refused, and names and code are shown as plain text only.

**What it cannot do**

- **It tells you after an update, not before.** The new version is already installed. It cannot stop an update.
- It reads code without running it. Addresses and actions that are only decided while running can stay unseen. It says so when it could not read a file properly.
- If an extension already loaded instructions from the internet before, those can change without any update.
- It does not look inside WebAssembly or other machine code. It only tells you when some appears.
- Chrome, Edge and Brave do not store who owns an extension. A sale is visible only if the name in the files, the key or the addresses change.
- The attack examples were written by the same people as the tool. Real attackers will think of other tricks.
- It works with English texts only.
- **Safari:** on a Mac it reads the newer kind of Safari extension, which holds the same files as one for Chrome. It does not read the Mac app around it. Extensions of the older kind, among them many ad blockers, are only listed by name. It also shows extensions you have not turned on in Safari. On iPhone and iPad, no app can look at Safari’s extensions.

<details>
<summary><b>Where it was tested, and where not yet</b></summary>

**Where it was tested:** GitHub runs every test on Windows, Mac and Linux after each change, including the finished program and the page in the engines of Chrome, Firefox and Safari. Those tests use pretend browser profiles. For Safari, Apple’s own tools build a real app with an extension on GitHub’s Mac, and the finished program has to find it and explain its update.

**Not tested yet:** browsers that people really use every day, real phones (only phone-sized windows), and by hand on Windows and Mac: the messages it shows and starting with the computer. The page needs a browser from 2023 or later. Browsers installed on Linux through Snap or Flatpak are searched for in their usual places, but that is also untested.

</details>

<details>
<summary><b>Other tools like this</b></summary>

Other people work on this too, and some of it is good:

- [crxdiff](https://github.com/yahyakhalid/crxdiff) is a Chrome extension that also compares code. It downloads both versions from Google.
- [extwatch](https://github.com/abhishekascodes/extwatch) is a command-line tool that also compares code offline.
- [Under New Management](https://github.com/classvsoftware/under-new-management) tells you when an extension changes owner.

What this one adds: it asks no store, covers Chrome-like browsers and Firefox, works on a phone, shows the exact place in the code, sees through renamed code and hidden addresses, keeps the old versions, and has a measured rate of false alarms.

</details>

<details>
<summary><b>The incidents behind the examples</b></summary>

The test examples are harmless and self-written. They imitate cases reported in the press, among them:

- [QuickLens](https://www.bleepingcomputer.com/news/security/quicklens-chrome-extension-steals-crypto-shows-clickfix-attack/) (reported by BleepingComputer, 2026): according to the report it was sold, then an update removed the safety settings of websites and ran code from a server.
- ["Save image as Type"](https://cybernews.com/security/popular-chrome-extension-stealing-affiliate-commissions/) (reported by Cybernews): according to the report it changed owner, then opened invisible pages to collect shop commissions.

</details>

<details>
<summary><b>For developers</b></summary>

`npm test` builds the page and runs every check, with the page tested in each browser engine it finds (`npx playwright-core install chromium firefox webkit`). `npm run shots` takes pictures of all screens. The website is in `site/`; `node scripts/site.js` puts it together in `dist/site`, and `scripts/wood.js` paints its tree. `scripts/false-alarms.js FOLDER` measures false alarms on your own collection: one folder per extension, files named `date__version.crx`.

The comparing part is in `src/engine` and has one dependency, [acorn](https://github.com/acornjs/acorn). It works in Node.js and in browsers.

MIT licence. The fonts [Young Serif](https://github.com/noirblancrouge/YoungSerif) and [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) are included under the SIL Open Font License (`src/ui/fonts/OFL.txt`).

</details>

<p align="center"><a href="https://github.com/webbingerteam-design"><img src="docs/webbinger-sign.webp" width="880" alt="Built with Webbinger Team. See their work."></a></p>
