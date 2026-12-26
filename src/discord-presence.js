import { execFile } from 'node:child_process';

export const DISCORD_PROCESS_NAMES = Object.freeze(['discord', 'discordptb', 'discordcanary', 'discorddevelopment']);

export function detectDiscordProcesses(output, platform = process.platform) {
  const allowed = new Set(DISCORD_PROCESS_NAMES);
  for (const line of String(output || '').split(/\r?\n/)) {
    const text = line.trim();
    if (!text) continue;
    let raw = '';
    if (platform === 'win32') {
      const quoted = text.match(/^"([^"]+)"/);
      raw = quoted ? quoted[1] : text.split(',')[0].replace(/^"|"$/g, '');
    } else {
      raw = text.split(/\s+/)[0] || '';
    }
    const base = raw.replace(/\\/g, '/').split('/').pop().replace(/\.exe$/i, '').toLowerCase();
    if (allowed.has(base)) return true;
  }
  return false;
}

export function createDiscordPresence(options = {}) {
  const platform = options.platform || process.platform;
  const execFileImpl = typeof options.execFileImpl === 'function' ? options.execFileImpl : execFile;
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 4000;
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const command = platform === 'win32' ? 'tasklist' : 'ps';
  const args = platform === 'win32' ? ['/FO', 'CSV', '/NH'] : ['-A', '-o', 'comm='];
  let inFlight = null;

  async function scan() {
    try {
      const output = await new Promise((resolve, reject) => {
        execFileImpl(command, args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 }, (error, stdout) => {
          if (error) reject(error);
          else resolve(String(stdout || ''));
        });
      });
      return { running: detectDiscordProcesses(output, platform), checked: true, checkedAt: now(), error: '' };
    } catch (error) {
      return {
        running: false,
        checked: false,
        checkedAt: now(),
        error: String(error?.code || error?.message || 'scan-failed').slice(0, 80)
      };
    }
  }

  async function check() {
    if (!inFlight) inFlight = scan().finally(() => { inFlight = null; });
    return inFlight;
  }

  return { check };
}
