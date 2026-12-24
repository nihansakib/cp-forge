// CP Forge Submit: talks to CP Forge in VS Code (http://127.0.0.1:<port>) for the content script,
// remembers which tab is following which submission, fills in code editors inside the page, shows
// the verdict on the toolbar icon, gets problem pages for Import (see "live link" below), and
// answers the popup.

const key = (tabId) => `tab:${tabId}`;
const DEFAULT_PORT = 27121;

async function cpforge(port, path, init) {
  let r;
  try {
    r = await fetch(`http://127.0.0.1:${port}${path}`, init);
  } catch {
    throw new Error(`VS Code (CP Forge) is not reachable on port ${port}. Is VS Code open?`);
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `CP Forge answered ${r.status}.`);
  return body;
}

async function tracked(tabId) {
  return (await chrome.storage.session.get(key(tabId)))[key(tabId)] || null;
}

/** Short verdict for the toolbar badge, and its color. */
function badgeFor(report) {
  const v = String(report.verdict || '').toLowerCase();
  if (report.status === 'final') {
    if (/^(accepted|ac)\b|pretests passed/.test(v)) return ['AC', '#1e8e5a'];
    if (/wrong answer|^wa\b/.test(v)) return ['WA', '#c0392b'];
    if (/time limit|^tle\b/.test(v)) return ['TLE', '#b7791f'];
    if (/memory limit|^mle\b/.test(v)) return ['MLE', '#9b59b6'];
    if (/compil|^ce\b/.test(v)) return ['CE', '#c0392b'];
    if (/runtime|^re\b/.test(v)) return ['RE', '#d35400'];
    return ['?', '#5b4bd6'];
  }
  if (report.status === 'error' || report.status === 'manual') return ['!', '#c0392b'];
  return ['…', '#5b4bd6']; // submitted, judging
}

async function badge(tabId, text, color) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color });
    await chrome.action.setBadgeText({ tabId, text });
  } catch {
    /* the tab is gone */
  }
}

/** Runs inside the page: puts the code into Ace, CodeMirror or Monaco editors. */
function setEditors(code) {
  let n = 0;
  try {
    document.querySelectorAll('.ace_editor').forEach((el) => {
      const ed = (el.env && el.env.editor) || (window.ace && window.ace.edit(el));
      if (ed) {
        ed.setValue(code, -1);
        n++;
      }
    });
  } catch (e) {
    /* no Ace */
  }
  try {
    document.querySelectorAll('.CodeMirror').forEach((el) => {
      if (el.CodeMirror) {
        el.CodeMirror.setValue(code);
        n++;
      }
    });
  } catch (e) {
    /* no CodeMirror */
  }
  try {
    if (window.monaco && window.monaco.editor) {
      window.monaco.editor.getModels().forEach((m) => {
        m.setValue(code);
        n++;
      });
    }
  } catch (e) {
    /* no Monaco */
  }
  return n;
}

async function handleTab(msg, tabId) {
  switch (msg.type) {
    case 'import': {
      // A problem page that Import in VS Code opened: VS Code reads it with its own parser.
      const port = Number(msg.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Not a port number.');
      const r = await cpforge(port, '/cpforge/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: msg.token, html: msg.html }),
      });
      await badge(tabId, '✓', '#1e8e5a');
      return { name: r.name };
    }
    case 'page': {
      // A problem the user sent from its page (button, popup or shortcut): VS Code reads it with its own parser.
      const { port = DEFAULT_PORT } = await chrome.storage.local.get('port');
      const r = await cpforge(port, '/cpforge/page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: msg.url, html: msg.html, batch: msg.batch }),
      });
      await badge(tabId, '✓', '#1e8e5a');
      return { name: r.name };
    }
    case 'status': {
      // Whether the page should offer "Send to VS Code".
      const { port = DEFAULT_PORT, hideButton = false } = await chrome.storage.local.get(['port', 'hideButton']);
      let connected = !!link && link.readyState === 1;
      if (!connected) {
        try {
          connected = (await fetch(`http://127.0.0.1:${port}/cpforge/ping`)).ok;
        } catch {
          /* VS Code is closed */
        }
        if (connected) void connect();
      }
      return { connected, hideButton };
    }
    case 'closeTab':
      // Only asked by a page that was opened for Import, once VS Code has the problem.
      await chrome.tabs.remove(tabId).catch(() => {});
      return {};
    case 'fetch': {
      await badge(tabId, '↑', '#5b4bd6');
      const sub = await cpforge(msg.port, `/cpforge/submission/${msg.token}`);
      await chrome.storage.session.set({ [key(tabId)]: { token: msg.token, port: msg.port, site: sub.site, problem: sub.problem, stage: 'filling', since: Date.now() } });
      return { sub };
    }
    case 'tracking':
      return { entry: await tracked(tabId) };
    case 'stage': {
      const entry = await tracked(tabId);
      if (entry) await chrome.storage.session.set({ [key(tabId)]: { ...entry, stage: msg.stage } });
      return {};
    }
    case 'report': {
      const entry = await tracked(tabId);
      if (!entry) return {};
      const [text, color] = badgeFor(msg.report);
      await badge(tabId, text, color);
      await chrome.storage.local.set({
        last: { site: entry.site, problem: entry.problem, at: Date.now(), port: entry.port, ...msg.report },
      });
      await cpforge(entry.port, '/cpforge/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...msg.report, token: entry.token }),
      });
      if (['final', 'error', 'manual'].includes(msg.report.status)) await chrome.storage.session.remove(key(tabId));
      return {};
    }
    case 'setEditor': {
      const [res] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: setEditors, args: [msg.code] });
      return { editors: (res && res.result) || 0 };
    }
  }
  throw new Error(`unknown message ${msg.type}`);
}

/** Messages from the popup (no tab). */
async function handlePopup(msg) {
  switch (msg.type) {
    case 'popup-status': {
      const { port = DEFAULT_PORT, last = null, hideButton = false } = await chrome.storage.local.get(['port', 'last', 'hideButton']);
      let connected = false;
      let version = '';
      try {
        const r = await cpforge(port, '/cpforge/ping');
        connected = !!r.ok;
        version = r.version || '';
      } catch {
        /* not reachable */
      }
      const commands = chrome.commands && chrome.commands.getAll ? await chrome.commands.getAll() : [];
      const shortcut = (commands.find((c) => c.name === 'send-problem') || {}).shortcut || '';
      return { port, connected, version, last, hideButton, shortcut };
    }
    case 'set-hide-button':
      await chrome.storage.local.set({ hideButton: !!msg.hide });
      return {};
    case 'set-port': {
      const port = Number(msg.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Not a port number.');
      await chrome.storage.local.set({ port });
      if (link) link.close();
      link = null;
      void connect();
      return {};
    }
  }
  throw new Error(`unknown message ${msg.type}`);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = sender.tab && sender.tab.id;
  const work = tabId === undefined ? handlePopup(msg) : handleTab(msg, tabId);
  work.then(
    (r) => sendResponse({ ok: true, ...r }),
    (e) => sendResponse({ ok: false, error: String((e && e.message) || e) }),
  );
  return true; // answer asynchronously
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void chrome.storage.session.remove(key(tabId));
});

// ------------------------------------------------------------------ live link to VS Code
// While VS Code runs, a WebSocket to CP Forge stays open. When Import meets a browser check, CP
// Forge asks for the page over it: the page is fetched here, with this browser's own sign-in and
// checks, and no tab opens. Only when the site wants its check done by hand does a tab open; the
// content script sends the problem once it shows. A check is never answered or worked around.

/** Pages Import may ask for, and text that only their problem pages have. */
const IMPORT_PAGES = { 'codeforces.com': 'problem-statement', 'atcoder.jp': 'task-statement', 'cses.fi': 'task-constraints' };

/** Problem pages Import may fetch, per judge: nothing else on these sites, and no other site. */
const PROBLEM_PATHS = {
  'codeforces.com': /^(?:contest\/\d+\/problem|gym\/\d+\/problem|problemset\/problem\/\d+|group\/[\w-]+\/contest\/\d+\/problem)\/\w+$/,
  'atcoder.jp': /^contests\/[\w-]+\/tasks\/[\w-]+$/,
  'cses.fi': /^[\w-]+\/task\/\d+$/,
};
/** The page language VS Code may ask for: Codeforces' `locale`, AtCoder's `lang`. */
const LANGUAGE_PARAM = { 'codeforces.com': 'locale', 'atcoder.jp': 'lang' };

/**
 * The problem page's address on its judge, rebuilt from its checked parts with the judge's own
 * origin: whatever VS Code sends, only a problem page of these three judges is ever fetched.
 * Null for anything else (another site or page, http, a port, a user name).
 */
function judgePage(url) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const pattern = PROBLEM_PATHS[url.hostname];
  if (!pattern || !parts.every((p) => /^[\w-]{1,64}$/.test(p)) || !pattern.test(parts.join('/'))) return null;
  const path = parts.map((p) => encodeURIComponent(p)).join('/');
  const key = LANGUAGE_PARAM[url.hostname];
  const lang = key ? url.searchParams.get(key) : null;
  const query = lang && /^[a-z]{2}$/.test(lang) ? `?${key}=${encodeURIComponent(lang)}` : '';
  switch (url.hostname) {
    case 'codeforces.com':
      return 'https://codeforces.com/' + path + query;
    case 'atcoder.jp':
      return 'https://atcoder.jp/' + path + query;
    case 'cses.fi':
      return 'https://cses.fi/' + path;
    default:
      return null;
  }
}

let link = null;
let linking = null;
/** After VS Code went away (closed or reloaded), it is looked for every 2 s for a minute. */
let lookUntil = 0;

/** Opens the live link if VS Code is there (one attempt at a time). */
function connect() {
  if (!linking) linking = openLink().finally(() => (linking = null));
  return linking;
}

async function openLink() {
  if (link) return;
  const { port = DEFAULT_PORT } = await chrome.storage.local.get('port');
  // Asked first with a plain request: a refused WebSocket would fill the extension's error list
  // every half minute while VS Code is closed, a refused fetch stays quiet.
  try {
    if (!(await fetch(`http://127.0.0.1:${port}/cpforge/ping`)).ok) return;
  } catch {
    return;
  }
  if (link) return;
  let ws;
  try {
    ws = new WebSocket(`ws://127.0.0.1:${port}/cpforge/ws`);
  } catch {
    return;
  }
  link = ws;
  let beat = 0;
  let opened = false;
  ws.onopen = () => {
    opened = true;
    ws.send(JSON.stringify({ type: 'hello', version: chrome.runtime.getManifest().version }));
    // A message every 20 s keeps this service worker awake while VS Code is open.
    beat = setInterval(() => ws.readyState === 1 && ws.send('{"type":"alive"}'), 20000);
  };
  ws.onmessage = (ev) => {
    let m;
    try {
      m = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (m && m.type === 'import') importJob(m, port).catch(() => {});
  };
  ws.onclose = () => {
    clearInterval(beat);
    if (link === ws) link = null;
    if (opened) lookAgain();
  };
}

function lookAgain() {
  lookUntil = Date.now() + 60000;
  const again = () => {
    if (link || Date.now() > lookUntil) return;
    connect().then(() => {
      if (!link) setTimeout(again, 2000);
    });
  };
  setTimeout(again, 1000);
}

/** Import in VS Code met a browser check: fetch the page here, or open it when the site insists. */
async function importJob(job, port) {
  const token = String(job.token || '');
  let url;
  try {
    url = new URL(job.url);
  } catch {
    return;
  }
  const mark = IMPORT_PAGES[url.hostname];
  const page = judgePage(url);
  if (!/^[0-9a-f]{32}$/.test(token) || !mark || !page) return;
  let html = '';
  try {
    const r = await fetch(page, { credentials: 'include', cache: 'no-store' });
    const text = await r.text();
    if (r.ok && text.includes(mark)) html = text;
  } catch {
    /* offline, or the site refused: open it instead */
  }
  const post = (body) =>
    cpforge(port, '/cpforge/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, ...body }) });
  if (html) {
    await post({ html });
    return;
  }
  // A check (or a sign-in) is waiting for the user: show the page, and tell VS Code it is open.
  const tab = await chrome.tabs.create({ url: `${page}#cpforge-import=${token}:${port}`, active: true });
  if (tab && tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  await post({ tab: true });
}

// Keyboard shortcuts (chrome://extensions/shortcuts): send this problem, or its whole contest.
if (chrome.commands && chrome.commands.onCommand) {
  chrome.commands.onCommand.addListener(async (command) => {
    const what = { 'send-problem': 'problem', 'send-contest': 'contest' }[command];
    if (!what) return;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id !== undefined) chrome.tabs.sendMessage(tab.id, { type: 'cpforge-send', what }).catch(() => {});
  });
}

// The link opens when the browser starts, and VS Code is looked for every half minute while it is closed.
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'cpforge-link') void connect();
});
chrome.runtime.onStartup.addListener(() => void connect());
chrome.runtime.onInstalled.addListener(() => void connect());
chrome.alarms.get('cpforge-link').then((a) => a || chrome.alarms.create('cpforge-link', { periodInMinutes: 0.5 }));
void connect();

// Exposed for test/smoke.js (which loads this file with a fake chrome object).
if (typeof module !== 'undefined' && module.exports) module.exports = { badgeFor, connect, importJob, judgePage };
