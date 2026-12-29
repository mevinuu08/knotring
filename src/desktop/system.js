// The few things that differ between Windows, Mac and Linux.
import { spawn } from 'node:child_process';
import { mkdir, writeFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { NAME, COMMAND } from '../name.js';

const run = (command, args, options = {}) => new Promise((resolve) => {
  let child;
  try { child = spawn(command, args, { stdio: 'ignore', detached: true, windowsHide: true, ...options }); } catch { resolve(false); return; }
  child.once('error', () => resolve(false));
  child.once('spawn', () => { child.unref(); resolve(true); });
});

export function openInBrowser(address, { platform = process.platform, start = run } = {}) {
  if (!/^(http:\/\/127\.0\.0\.1:\d+\/|file:\/\/\/)/.test(address)) return Promise.resolve(false);
  if (platform === 'win32') return start('rundll32.exe', ['url.dll,FileProtocolHandler', address]);
  return start(platform === 'darwin' ? 'open' : 'xdg-open', [address]);
}

/** Extension names come from strangers, so they are passed as data, never as part of a command. */
export function notify(title, body, { platform = process.platform, start = run } = {}) {
  const clean = (t) => String(t).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').slice(0, 200);
  [title, body] = [clean(title), clean(body)];
  if (platform === 'darwin') return start('osascript', ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv)', '-e', 'end run', title, body]);
  if (platform === 'win32') {
    const script = `Add-Type -AssemblyName System.Windows.Forms; $n = New-Object System.Windows.Forms.NotifyIcon; $n.Icon = [System.Drawing.SystemIcons]::Information; $n.Visible = $true; $n.ShowBalloonTip(10000, $env:UW_TITLE, $env:UW_BODY, 'Info'); Start-Sleep 12; $n.Dispose()`;
    return start('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], { env: { ...process.env, UW_TITLE: title, UW_BODY: body } });
  }
  const escape = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return start('notify-send', [`--app-name=${NAME}`, '--', title, escape(body)]);
}

/** The file that starts the watcher when the user signs in. */
export function startupFile({ platform = process.platform, home = os.homedir(), env = process.env, program = ownProgram() } = {}) {
  if (platform === 'win32') {
    const quote = (t) => `""${t}""`;
    return { path: path.win32.join(env.APPDATA || path.win32.join(home, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', `${NAME}.vbs`),
      text: `' Starts ${NAME} quietly when you sign in. Delete this file to stop that.\r\nCreateObject("WScript.Shell").Run "${[...program, 'watch', '--quiet'].map(quote).join(' ')}", 0, False\r\n` };
  }
  if (platform === 'darwin') {
    const xml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const label = `local.${COMMAND}`;
    return { path: path.posix.join(home, 'Library', 'LaunchAgents', `${label}.plist`),
      text: `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n<key>Label</key><string>${label}</string>\n<key>ProgramArguments</key><array>${[...program, 'watch', '--quiet'].map((a) => `<string>${xml(a)}</string>`).join('')}</array>\n<key>RunAtLoad</key><true/>\n<key>ProcessType</key><string>Background</string>\n</dict></plist>\n` };
  }
  const quote = (t) => `"${t.replace(/(["`$\\])/g, '\\$1').replace(/%/g, '%%')}"`;
  return { path: path.posix.join(env.XDG_CONFIG_HOME || path.posix.join(home, '.config'), 'autostart', `${COMMAND}.desktop`),
    text: `[Desktop Entry]\nType=Application\nName=${NAME}\nComment=Notices when your browser extensions change\nExec=${[...program, 'watch', '--quiet'].map(quote).join(' ')}\nTerminal=false\nX-GNOME-Autostart-enabled=true\n` };
}
const ownProgram = () => (globalThis.__STANDALONE__ ? [process.execPath] : [process.execPath, path.resolve(process.argv[1])]);

export async function setStartup(on, options) {
  const file = startupFile(options);
  if (on) { await mkdir(path.dirname(file.path), { recursive: true }); await writeFile(file.path, file.text); } else await rm(file.path, { force: true });
  return file.path;
}
export const startsUp = (options) => stat(startupFile(options).path).then(() => true, () => false);
