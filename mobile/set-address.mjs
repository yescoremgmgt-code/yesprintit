// Point both Android apps at the store server.
//
//   node mobile/set-address.mjs http://192.168.1.50:8080      live mode (default): apps load screens from the server,
//                                                              so code updates need no new APK
//   node mobile/set-address.mjs https://www.yesprintit.com --packed
//                                                              packed mode: screens are built into the APK
//                                                              (use this for the Play Store release)
//
// After running it: npm run sync in mobile/customer and mobile/admin, then build new APKs once.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const packed = args.includes('--packed');
let url = (args.find((a) => !a.startsWith('--')) || '').trim().replace(/\/+$/, '');
if (!/^https?:\/\/[^\s/]+$/i.test(url)) {
  console.log('Give the store address, e.g.  node mobile/set-address.mjs http://192.168.1.50:8080');
  process.exit(1);
}

const apps = { customer: { start: '/?app=customer', env: '.env.app' }, admin: { start: '/admin?app=admin', env: '.env.admin' } };
for (const [name, a] of Object.entries(apps)) {
  const cfgPath = path.join(ROOT, 'mobile', name, 'capacitor.config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  cfg.server = { ...(cfg.server || {}), androidScheme: 'http', cleartext: url.startsWith('http://') };
  if (packed) {
    delete cfg.server.url;
    delete cfg.server.errorPath;
  } else {
    cfg.server.url = url + a.start;
    cfg.server.errorPath = 'offline.html';
  }
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'client', a.env),
    `# ${name === 'admin' ? 'Admin' : 'Customer'} Android app - address of the store server (set by mobile/set-address.mjs)\nVITE_API_URL=${url}\nVITE_APP_MODE=${name}\n`);
}

// Friendly page the apps show when the server can't be reached
const html = fs.readFileSync(path.join(ROOT, 'mobile', 'offline.template.html'), 'utf8').replaceAll('__SERVER__', url);
fs.writeFileSync(path.join(ROOT, 'client', 'public', 'offline.html'), html);

console.log(`Apps now use ${url} (${packed ? 'PACKED: screens inside the APK' : 'LIVE: screens load from the server'}).`);
console.log('Next: run "npm run sync" in mobile\\customer and mobile\\admin, then build new APKs once.');
