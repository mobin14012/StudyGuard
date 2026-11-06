const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, execFile } = require('node:child_process');

class Bridge {
  constructor({ dir, native, ids, reports, changed, approve }) {
    Object.assign(this, { dir, native, ids, reports, changed, approve });
    fs.mkdirSync(dir, { recursive: true });
    execFileSync(native, ['--secure', dir], { windowsHide: true });
    this.pipe = 'StudyGuard-' + crypto.randomBytes(16).toString('hex');
    this.token = crypto.randomBytes(32).toString('hex');
    this.sockets = new Set();
    this.server = net.createServer(socket => this.client(socket));
    this.server.on('error', error => this.log('Bridge server error: ' + error.message));
    this.server.listen('\\\\.\\pipe\\' + this.pipe);
    this.register();
    this.log('Bridge ready: ' + this.pipe);
  }
  register() {
    for (const browser of ['chrome', 'edge']) {
      if (!/^[a-p]{32}$/.test(this.ids[browser])) throw new Error('Invalid ' + browser + ' extension ID');
      const file = path.join(this.dir, browser + '-host.json');
      fs.writeFileSync(file, JSON.stringify({
        name: 'com.studyguard.bridge',
        description: 'StudyGuard secure local browser bridge',
        path: this.native,
        type: 'stdio',
        allowed_origins: ['chrome-extension://' + this.ids[browser] + '/']
      }, null, 2));
      const key = browser === 'chrome'
        ? 'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.studyguard.bridge'
        : 'HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\com.studyguard.bridge';
      execFileSync('reg.exe', ['ADD', key, '/ve', '/t', 'REG_SZ', '/d', file, '/f'], { windowsHide: true, stdio: 'pipe' });
    }
    fs.writeFileSync(path.join(this.dir, 'bridge.cfg'), [
      this.pipe, this.token,
      ...['chrome', 'edge'].map(b => 'chrome-extension://' + this.ids[b] + '/')
    ].join('\n'));
  }
  log(message) {
    try {
      const file = path.join(this.dir, 'bridge.log');
      if (fs.existsSync(file) && fs.statSync(file).size > 1024 * 1024) fs.renameSync(file, file + '.old');
      fs.appendFileSync(file, new Date().toISOString() + ' ' + message + '\n');
    } catch {}
  }
  client(socket) {
    const id = crypto.randomUUID();
    this.sockets.add(socket);
    let buffer = '';
    let peer = null;
    let authenticating = false;
    let closed = false;
    let lastReport = 0;
    const pending = [];

    const send = value => {
      if (closed || socket.destroyed) return;
      try { socket.write(JSON.stringify(value) + '\n'); } catch {}
    };
    const reject = message => {
      if (message) this.log(message);
      closed = true;
      socket.destroy();
    };
    const handle = msg => {
      if (!peer) return reject('Message received before authentication');
      if (msg.type === 'activity') {
        const now = performance.now();
        if (now - lastReport < 20) return;
        lastReport = now;
        if (typeof msg.focused !== 'boolean' || typeof msg.incognito !== 'boolean' || typeof msg.url !== 'string' || msg.url.length > 4096 || (typeof msg.pdf !== 'undefined' && typeof msg.pdf !== 'boolean') || !Number.isInteger(msg.windowId) || !Number.isInteger(msg.tabId)) return reject('Invalid activity message');
        let url = '';
        if (!msg.incognito && msg.focused) {
          try {
            const parsed = new URL(msg.url);
            if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) url = parsed.origin + parsed.pathname;
          } catch {}
        }
        this.reports.set(id, {
          ...peer, focused: msg.focused && !msg.incognito, incognito: msg.incognito,
          pdf: msg.pdf === true && msg.focused && !msg.incognito,
          url, windowId: msg.windowId, received: now
        });
        let status;
        try { status = this.changed() || { approved: false, reason: 'Desktop unavailable' }; }
        catch (error) { status = { approved: false, reason: 'Desktop unavailable: ' + error.message }; }
        send(status);
      } else if (msg.type === 'approve') {
        const report = this.reports.get(id);
        const result = report && performance.now() - report.received < 2000
          ? this.approve(report)
          : { approved: false, reason: 'No current website. Focus a normal browser page first.' };
        send(result);
      } else {
        reject('Unknown message type');
      }
    };

    socket.setTimeout(15000, () => reject('Bridge client timed out'));
    socket.on('error', error => this.log('Bridge socket error: ' + error.message));
    socket.on('close', () => {
      closed = true;
      this.sockets.delete(socket);
      this.reports.delete(id);
      try { this.changed(); } catch {}
    });
    socket.on('data', data => {
      if (closed) return;
      buffer += data.toString('utf8');
      if (buffer.length > 65536) return reject('Oversized bridge message');
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        let msg;
        try { msg = JSON.parse(line); } catch { return reject('Malformed bridge JSON'); }

        if (!peer) {
          // The browser posts its first activity immediately after opening the
          // native port. Queue it while the asynchronous browser-identity check
          // is running instead of tearing down a valid connection.
          if (authenticating) {
            if (msg.type !== 'activity' && msg.type !== 'approve') return reject('Invalid message during authentication');
            pending.push(msg);
            if (pending.length > 100) return reject('Too many pending bridge messages');
            continue;
          }
          if (msg.type !== 'hello' || typeof msg.token !== 'string' || msg.token.length !== this.token.length || !crypto.timingSafeEqual(Buffer.from(msg.token), Buffer.from(this.token)) || !Number.isInteger(msg.pid) || msg.pid <= 0) {
            return reject('Bridge authentication rejected');
          }
          const reportedOrigin = String(msg.origin || '').replace(/\/$/, '');
          const browser = ['chrome', 'edge'].find(b => reportedOrigin === 'chrome-extension://' + this.ids[b]);
          if (!browser) return reject('Rejected origin: ' + reportedOrigin);
          authenticating = true;
          execFile(this.native, ['--identity', String(msg.pid)], { windowsHide: true, timeout: 3000 }, (error, stdout) => {
            if (closed || socket.destroyed) return;
            let identity;
            try { identity = JSON.parse(stdout); } catch {
              return reject('Invalid identity response: ' + String(stdout || '').slice(0, 300) + ' error=' + (error?.message || 'none'));
            }
            const exe = path.win32.basename(identity.path || '').toLowerCase();
            this.log('Handshake origin=' + reportedOrigin + ' browser=' + browser + ' pid=' + msg.pid + ' exe=' + exe + ' error=' + (error?.message || 'none'));
            if (error || exe !== (browser === 'chrome' ? 'chrome.exe' : 'msedge.exe')) return reject('Rejected browser identity');
            peer = { pid: msg.pid, browser };
            authenticating = false;
            send({ approved: false, reason: 'Connected. Checking active website.' });
            for (const queued of pending.splice(0)) handle(queued);
          });
          continue;
        }
        handle(msg);
      }
    });
  }
  close() {
    for (const s of this.sockets) s.destroy();
    this.server.close();
  }
}
module.exports = { Bridge };
