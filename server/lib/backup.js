// Automatic backups.
// Every day (after 2 AM, or on first start of the day after that) the store saves:
//   <folder>/db/store-YYYY-MM-DD_HHMM.db   a safe copy of the database (orders, products, templates, users, settings)
//   <folder>/files/uploads/…               product & template photos   (new files are added, nothing is deleted)
//   <folder>/files/private/…               customer designs & proofs
// The newest 14 database copies are kept. Pick a Google Drive / OneDrive folder to also keep a copy off this PC.
import fs from 'node:fs';
import path from 'node:path';
import { getSettings, saveSetting } from './db.js';

const KEEP = 14;
const pad = (n) => String(n).padStart(2, '0');
const stampOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;

function mirror(from, to) {
  if (!fs.existsSync(from)) return 0;
  fs.mkdirSync(to, { recursive: true });
  let copied = 0;
  for (const name of fs.readdirSync(from)) {
    const src = path.join(from, name);
    const dst = path.join(to, name);
    const st = fs.statSync(src);
    if (!st.isFile()) continue;
    if (fs.existsSync(dst) && fs.statSync(dst).size === st.size) continue;
    fs.copyFileSync(src, dst);
    copied++;
  }
  return copied;
}

export function createBackup({ db, dirs, dataDir, defaultFolder, log = console.log }) {
  let running = false;
  // a folder saved on another computer (e.g. a Windows "D:\\..." path on a Linux VPS) is ignored -> default folder
  const folder = () => {
    const f = getSettings(db).backup?.folder;
    return f && path.isAbsolute(f) ? f : defaultFolder;
  };

  function snapshots() {
    const dir = path.join(folder(), 'db');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter((f) => /^store-.*\.db$/.test(f))
      .sort()
      .reverse()
      .map((f) => ({ name: f, size: fs.statSync(path.join(dir, f)).size, at: fs.statSync(path.join(dir, f)).mtime.toISOString() }));
  }

  function run(reason = 'manual') {
    if (running) throw new Error('A backup is already running');
    running = true;
    const started = Date.now();
    try {
      const root = folder();
      const dbDir = path.join(root, 'db');
      fs.mkdirSync(dbDir, { recursive: true });
      const dest = path.join(dbDir, `store-${stampOf(new Date())}.db`);
      if (fs.existsSync(dest)) fs.unlinkSync(dest);
      db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`); // consistent copy while the store keeps running
      const secret = path.join(dataDir, '.secret');
      if (fs.existsSync(secret)) fs.copyFileSync(secret, path.join(dbDir, 'secret.key'));
      const files = mirror(dirs.publicUploads, path.join(root, 'files', 'uploads')) + mirror(dirs.privateUploads, path.join(root, 'files', 'private'));
      // keep the newest copies only
      const all = fs.readdirSync(dbDir).filter((f) => /^store-.*\.db$/.test(f)).sort();
      for (const old of all.slice(0, Math.max(0, all.length - KEEP))) fs.unlinkSync(path.join(dbDir, old));
      const result = { ok: true, at: new Date().toISOString(), reason, file: path.basename(dest), size: fs.statSync(dest).size, files_copied: files, seconds: Math.round((Date.now() - started) / 100) / 10, folder: root };
      saveSetting(db, 'backup_last', result);
      log(`Backup done (${reason}): ${dest} · ${files} new file(s)`);
      return result;
    } catch (e) {
      const result = { ok: false, at: new Date().toISOString(), reason, error: e.message, folder: folder() };
      saveSetting(db, 'backup_last', result);
      log(`Backup FAILED (${reason}): ${e.message}`);
      throw e;
    } finally {
      running = false;
    }
  }

  // Daily: after 2 AM, if there is no copy from today yet (also catches up if the PC was off at 2 AM)
  function tick() {
    try {
      const now = new Date();
      if (now.getHours() < 2) return;
      const today = stampOf(now).slice(0, 10);
      if (!snapshots().some((s) => s.name.startsWith(`store-${today}`))) run('daily');
    } catch {
      /* logged in run() */
    }
  }
  setTimeout(tick, 60e3);
  setInterval(tick, 30 * 60e3).unref();

  return {
    run,
    status: () => ({ folder: folder(), default_folder: defaultFolder, last: getSettings(db).backup_last || null, snapshots: snapshots() }),
    setFolder(f) {
      const p = String(f || '').trim();
      if (!p) {
        saveSetting(db, 'backup', { folder: '' });
        return;
      }
      if (!path.isAbsolute(p)) throw new Error('Enter the full folder path, e.g. C:\\Users\\YourName\\OneDrive\\YES Print Backups');
      fs.mkdirSync(p, { recursive: true });
      const test = path.join(p, '.yesprint-write-test');
      fs.writeFileSync(test, 'ok');
      fs.unlinkSync(test);
      saveSetting(db, 'backup', { folder: p });
    },
  };
}
