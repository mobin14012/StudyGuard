const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
if (process.platform !== 'win32' || !fs.existsSync(csc)) throw new Error('Windows .NET Framework 4 compiler is required. Install .NET Framework 4.8 and build on Windows.');
fs.mkdirSync(path.join(root, 'native', 'bin'), { recursive: true });
execFileSync(csc, ['/nologo', '/target:exe', '/optimize+', '/platform:anycpu', '/r:System.Web.Extensions.dll', '/r:System.Management.dll', '/out:' + path.join(root, 'native', 'bin', 'StudyGuardNative.exe'), path.join(root, 'native', 'StudyGuardNative.cs')], { stdio: 'inherit' });
// Stable unpacked IDs from public keys. Store publishing can assign different IDs;
// setup accepts each browser's real extension ID and never uses wildcard origins.
const { generateKeyPairSync, createHash } = require('node:crypto');
const base = path.join(root, 'extensions');
const template = JSON.parse(fs.readFileSync(path.join(base, 'manifest.template.json'), 'utf8'));
const ids = {};
for (const browser of ['chrome', 'edge']) {
  const dir = path.join(base, browser); fs.mkdirSync(dir, { recursive: true });
  const keyFile = path.join(dir, 'manifest.json');
  let key;
  if (fs.existsSync(keyFile)) key = JSON.parse(fs.readFileSync(keyFile, 'utf8')).key;
  if (!key) key = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const hash = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  ids[browser] = [...hash].map(x => String.fromCharCode(97 + parseInt(x, 16))).join('');
  fs.writeFileSync(keyFile, JSON.stringify({ ...template, name: `StudyGuard for ${browser === 'chrome' ? 'Chrome' : 'Edge'}`, key }, null, 2));
  for (const file of ['worker.js', 'logic.js', 'popup.html', 'popup.js', 'popup.css']) fs.copyFileSync(path.join(base, 'shared', file), path.join(dir, file));
}
fs.writeFileSync(path.join(base, 'ids.json'), JSON.stringify(ids, null, 2));
console.log('Native Windows helper compiled. Browser extensions generated:', ids);
