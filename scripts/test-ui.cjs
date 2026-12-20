const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { _electron: electron } = require('playwright');
const { Store } = require('../desktop/storage.cjs');

const root = path.resolve(__dirname, '..');
const executablePath = process.env.STUDYGUARD_TEST_EXE || require('electron');
const output = path.join(root, 'test-results', 'studyguard' + (process.env.STUDYGUARD_TEST_SCALE || ''));

async function seedHistory(dir) {
  const store = await Store.open(dir);
  const today = new Date();
  for (let daysAgo = 5; daysAgo >= 0; daysAgo--) {
    const start = Math.min(Date.now() - 3600000, +new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, 9));
    const id = store.start(start);
    const ms = (daysAgo % 3 + 1) * 420000;
    store.interval({ session: id, start, end: start + ms, ms, key: 'app:10', label: 'Course Reader', kind: 'app' });
    store.interval({ session: id, start: start + 1500000, end: start + 1800000, ms: 300000, key: 'website:10', label: 'docs.example.org', kind: 'website' });
    store.finish(id, start + 1800000);
  }
  store.db.close();
}

async function launch(dir) {
  const args = process.env.STUDYGUARD_TEST_EXE ? [] : [root];
  if (process.env.STUDYGUARD_TEST_SCALE) args.push(`--force-device-scale-factor=${process.env.STUDYGUARD_TEST_SCALE}`);
  const app = await electron.launch({ executablePath, args: [...args, '--integration-test'],
    env: { ...process.env, STUDYGUARD_TEST_DIR: dir } });
  const page = await app.firstWindow();
  await page.getByText('Monitor online', { exact: true }).waitFor();
  return { app, page };
}

const snapshot = page => page.evaluate(() => window.studyguard.call('snapshot'));
async function waitForSnapshot(page, condition) {
  const deadline = Date.now() + 5000;
  do {
    const data = await snapshot(page);
    if (condition(data)) return data;
    await delay(100);
  } while (Date.now() < deadline);
  assert.fail('Timed out waiting for StudyGuard state');
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
const navigate = (page, name) => button(page.getByRole('navigation'), name).click();
const status = (page, name) => page.locator('.sg-focus-head').getByRole('status').getByText(name, { exact: true }).waitFor();

async function capture(page, name) {
  await page.evaluate(() => document.fonts.ready.then(() => null));
  await page.screenshot({ path: path.join(output, `${name}.png`), animations: 'disabled', fullPage: !page.url().endsWith('#mini') });
}

async function checkLayout(app, page) {
  for (const size of [[1240, 900], [850, 650]]) {
    await app.evaluate(({ BrowserWindow }, [width, height]) => BrowserWindow.getAllWindows()[0].setSize(width, height), size);
    for (const label of ['Overview', 'Focus Session', 'Analytics', 'Approved Resources', 'Sessions', 'Settings']) {
      await navigate(page, label);
      const { width, scroll } = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
      assert.equal(scroll, width, `${label} must fit at ${size.join('×')}`);
    }
  }
}

async function checkSettingsAndSession(app, page) {
  await button(page, 'Collapse sidebar').focus();
  await page.keyboard.press('Enter');
  await button(page, 'Expand sidebar').click();
  await button(page, 'Notification preferences').click();
  await page.getByRole('heading', { name: 'Notifications', exact: true }).waitFor();
  await page.getByRole('switch', { name: 'StudyGuard notifications' }).click();
  await button(page, 'Appearance').click();
  await button(page, 'Light').click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await capture(page, 'settings-light');
  await button(page, 'System').click();
  await waitForSnapshot(page, data => data.settings.theme === 'system');
  await button(page, 'Tracking').click();
  await page.getByLabel('Daily goal (minutes)').fill('90');
  await page.getByLabel('Idle timeout (seconds)').fill('10');
  await page.getByLabel('Passive study mode').check();
  await button(page, 'Save tracking settings').click();
  await page.getByRole('status').getByText('Settings saved').waitFor();
  assert.equal((await snapshot(page)).settings.goalMinutes, 90);

  await app.evaluate(({ Tray }) => {
    const original = Tray.prototype.setContextMenu;
    Tray.prototype.setContextMenu = function(menu) {
      globalThis.testTrayMenu = menu;
      return original.call(this, menu);
    };
  });
  await navigate(page, 'Focus Session');
  await button(page, 'Start study').click();
  await status(page, 'Waiting');
  assert.equal((await snapshot(page)).total, 0);
  await button(page, 'Pause').click();
  await status(page, 'Paused');
  assert.equal((await snapshot(page)).total, 0);
  await button(page, 'Resume').click();
  await status(page, 'Waiting');
  const waiting = await snapshot(page);
  assert.equal(waiting.total, 0);
  assert.ok(waiting.session);

  await app.evaluate(() => globalThis.testTrayMenu.items.find(item => item.label === 'Settings').click());
  await page.getByRole('heading', { name: 'General', exact: true }).waitFor();
  const miniOpened = app.waitForEvent('window');
  await button(page, 'Open mini timer').click();
  const mini = await miniOpened;
  await button(mini, 'Pause').click();
  await button(mini, 'Resume').waitFor();
  await capture(mini, 'mini-paused');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(win => win.isAlwaysOnTop()).setSize(200, 92));
  const bounds = await mini.evaluate(() => ({
    width: innerWidth, height: innerHeight,
    controls: Array.from(document.querySelectorAll('button'), button => button.getBoundingClientRect().toJSON()),
  }));
  assert.ok(bounds.controls.every(rect => rect.left >= 0 && rect.right <= bounds.width && rect.top >= 0 && rect.bottom <= bounds.height),
    `Mini controls must fit at the minimum size: ${JSON.stringify(bounds)}`);
  await button(mini, 'Resume').click();
  await button(mini, 'Finish').click();
  await button(mini, 'Start').waitFor();
  assert.equal((await snapshot(page)).session, null);
  await button(mini, 'Open StudyGuard dashboard').click();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(win => win.isAlwaysOnTop()).close());
}

async function checkResources(page) {
  await navigate(page, 'Approved Resources');
  await page.getByRole('button', { name: /^Websites/ }).click();
  await button(page, 'Add website').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Hostname').fill('example.org');
  await dialog.getByLabel('Path (optional)').fill('/course');
  await dialog.getByLabel('Include subdomains').check();
  await button(dialog, 'Save website').click();
  await button(page, 'Edit example.org').click();
  await dialog.getByLabel('Path (optional)').fill('/lessons');
  await button(dialog, 'Save website').click();
  await page.getByText('Includes subdomains · /lessons').waitFor();
  await button(page, 'Approval for example.org').click();
  await waitForSnapshot(page, data => data.websites[0]?.enabled === 0);
  await capture(page, 'website-rules');
  await button(page, 'Remove example.org').click();
  await page.keyboard.press('Escape');
  await button(page, 'Remove example.org').click();
  await button(dialog, 'Yes, remove').click();
  await page.getByText('No websites approved').waitFor();

  await button(page, 'Browser tracking').click();
  const policy = page.getByLabel('Google Chrome tracking policy');
  await policy.selectOption('all');
  await waitForSnapshot(page, data => data.settings.chromeMode === 'all');
  await policy.selectOption('sites');
  await waitForSnapshot(page, data => data.settings.chromeMode === 'sites');
  await page.getByText('Connect a locally installed extension').click();
  const ids = (await snapshot(page)).ids;
  await page.getByLabel('Chrome extension ID').fill('a'.repeat(32));
  await button(page, 'Save IDs').click();
  await waitForSnapshot(page, data => data.ids.chrome === 'a'.repeat(32));
  await page.getByText('Connect a locally installed extension').click();
  await page.getByLabel('Chrome extension ID').fill(ids.chrome);
  await button(page, 'Save IDs').click();
  await waitForSnapshot(page, data => data.ids.chrome === ids.chrome);
}

async function checkHistory(app, page, dir) {
  await navigate(page, 'Analytics');
  await button(page, 'This month').click();
  await page.getByRole('heading', { name: 'Daily goal completion' }).waitFor();
  await button(page, 'Custom period').click();
  const [from] = (await snapshot(page)).report.daily.slice(-7);
  await page.getByLabel('From', { exact: true }).fill(from.day);
  await page.getByText('Course Reader', { exact: true }).waitFor();
  await capture(page, 'analytics');

  await navigate(page, 'Sessions');
  await page.getByLabel('Session status').selectOption('Finished');
  await page.getByRole('button', { name: /^View session started/ }).nth(1).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Course Reader', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await capture(page, 'sessions');

  for (const format of ['csv', 'json']) {
    const filePath = path.join(dir, `export.${format}`);
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, filePath);
    await button(page, `Export ${format.toUpperCase()}`).click();
    await page.getByRole('status').getByText(/Export saved to/).waitFor();
    const contents = await fs.readFile(filePath, 'utf8');
    if (format === 'json') assert.ok(JSON.parse(contents).intervals.length > 0);
    else assert.ok(contents.startsWith('session,start_utc,end_utc,duration_ms,kind,resource'));
  }
}

async function run() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studyguard-ui-'));
  let app;
  try {
    await seedHistory(dir);
    const launched = await launch(dir);
    app = launched.app;
    const { page } = launched;
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await navigate(page, 'Overview');
    await capture(page, 'overview-dark');
    await checkLayout(app, page);
    await checkSettingsAndSession(app, page);
    await checkResources(page);
    await checkHistory(app, page, dir);
    assert.deepEqual(errors, []);
    const before = await snapshot(page);
    await app.close();

    const reopened = await launch(dir);
    app = reopened.app;
    const after = await snapshot(reopened.page);
    assert.deepEqual(after.report.sessions, before.report.sessions);
    assert.deepEqual(after.websites, before.websites);
    assert.equal(after.settings.goalMinutes, 90);
    assert.equal(after.settings.theme, 'system');
    assert.equal(after.session, null);
    await reopened.page.evaluate(() => window.studyguard.call('website', { domain: 'keep.example.org' }));
    await navigate(reopened.page, 'Settings');
    await button(reopened.page, 'Data and Export').click();
    for (const response of [0, 1]) {
      await app.evaluate(({ dialog }, response) => {
        globalThis.historyPrompted = false;
        dialog.showMessageBox = async (_window, options) => {
          if (options.defaultId !== 0 || options.cancelId !== 0 || options.buttons[0] !== 'Cancel') {
            throw new Error('History deletion must default to Cancel');
          }
          globalThis.historyPrompted = true;
          return { response };
        };
      }, response);
      await button(reopened.page, 'Delete study history').click();
      const current = await snapshot(reopened.page);
      assert.equal(await app.evaluate(() => globalThis.historyPrompted), true);
      if (response === 0) assert.deepEqual(current.report.sessions, after.report.sessions);
      else await waitForSnapshot(reopened.page, data => data.report.sessions.length === 0);
    }
    assert.deepEqual((await snapshot(reopened.page)).websites.map(rule => rule.domain), ['keep.example.org']);
    console.log(`StudyGuard UI regression passed at ${await reopened.page.evaluate(() => devicePixelRatio)}× scale. Screenshots: ${output}`);
  } finally {
    if (app) await app.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
