// CP Forge Submit: talks to CP Forge in VS Code (http://127.0.0.1:<port>) for the content script,
// remembers which tab is following which submission, fills in code editors inside the page, shows
// the verdict on the toolbar icon, sends problem pages that Import opened, and answers the popup.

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
      const { port = DEFAULT_PORT, last = null } = await chrome.storage.local.get(['port', 'last']);
      let connected = false;
      let version = '';
      try {
        const r = await cpforge(port, '/cpforge/ping');
        connected = !!r.ok;
        version = r.version || '';
      } catch {
        /* not reachable */
      }
      return { port, connected, version, last };
    }
    case 'set-port': {
      const port = Number(msg.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Not a port number.');
      await chrome.storage.local.set({ port });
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

// Exposed for test/smoke.js (which loads this file with a fake chrome object).
if (typeof module !== 'undefined' && module.exports) module.exports = { badgeFor };
