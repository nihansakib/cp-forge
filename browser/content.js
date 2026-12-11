// CP Forge Submit: fills in and sends the submit form, then follows the verdict and reports it to
// VS Code. Runs on Codeforces, AtCoder and CSES pages.
//
// It also brings problems back: when a site shows CP Forge a browser check, Import opens the
// problem with "#cpforge-import=<token>:<port>" and this script sends the page to VS Code.
//
// And it sends problems on request: a "Send to VS Code" button on problem pages (and the popup, or
// Alt+Shift+F) sends this problem, or every problem of its contest, with this browser's sign-in.
//
// VS Code opens the submit page with "#cpforge=<token>:<port>". This script fetches the code for
// that token, fills in the form and clicks Submit. The site then shows its submissions page, where
// this script (running again on the new page) reads the verdict until judging is over.
//
// The helpers at the top have no DOM access, so test/smoke.js can test them under Node.
(function () {
  'use strict';

  // ------------------------------------------------------------------ helpers (no DOM)

  /** "…#cpforge=<32 hex>:<port>" (the colon may arrive encoded) → { token, port }. */
  function parseMarker(href) {
    let s = href;
    try {
      s = decodeURIComponent(href);
    } catch (e) {
      /* keep as is */
    }
    const m = s.match(/[#&]cpforge=([0-9a-f]{32})(?::(\d{2,5}))?/);
    return m ? { token: m[1], port: Number(m[2] || 27121) } : null;
  }

  /** "…#cpforge-import=<32 hex>:<port>" → { token, port }: a problem page Import opened. */
  function parseImportMarker(href) {
    let s = href;
    try {
      s = decodeURIComponent(href);
    } catch (e) {
      /* keep as is */
    }
    const m = s.match(/[#&]cpforge-import=([0-9a-f]{32})(?::(\d{2,5}))?/);
    return m ? { token: m[1], port: Number(m[2] || 27121) } : null;
  }

  /** Language options to try, most preferred first, per site and CP Forge language id. */
  const LANGS = {
    codeforces: {
      cpp: [/G\+\+\s*23/i, /G\+\+\s*20/i, /G\+\+\s*17/i, /G\+\+/i, /C\+\+/i],
      c: [/GCC C11/i, /\bC11\b/i, /GNU GCC/i],
      python: [/^Python 3/i, /^PyPy 3/i, /Python/i],
      java: [/^Java 2\d/i, /^Java\s/i],
      kotlin: [/^Kotlin 2/i, /^Kotlin 1\.9/i, /^Kotlin/i],
      rust: [/Rust/i],
      go: [/^Go\b/i],
      javascript: [/Node\.js/i, /JavaScript/i],
    },
    atcoder: {
      cpp: [/C\+\+\s*2[3-9].*gcc/i, /C\+\+\s*2\d.*gcc/i, /C\+\+.*gcc/i, /C\+\+/i],
      c: [/^C\s*\(gcc/i, /^C\s*\(/i],
      python: [/^Python\s*\(CPython/i, /^Python/i],
      java: [/^Java\s*\(/i],
      kotlin: [/^Kotlin/i],
      rust: [/^Rust/i],
      go: [/^Go\s*\(/i],
      javascript: [/^JavaScript\s*\(Node/i, /^JavaScript/i],
    },
    cses: {
      cpp: [/^C\+\+$/i, /C\+\+/i],
      c: [/^C$/i],
      python: [/^Python\s*3$/i, /Python/i],
      java: [/^Java$/i],
      kotlin: [/Kotlin/i],
      rust: [/^Rust$/i],
      go: [/^Go$/i],
      javascript: [/Node/i, /JavaScript/i],
    },
  };
  /** CSES has a second select for the version. */
  const CSES_OPTIONS = { cpp: [/C\+\+\s*20/i, /C\+\+\s*17/i, /C\+\+\s*11/i, /./], python: [/CPython/i, /./] };

  /**
   * Picks an option: the user's own pattern (cpforge.submitLanguage) first, then the defaults.
   * options: [{ text, value, disabled }]. Returns the option or null.
   */
  function pickOption(options, patterns, hint) {
    const usable = options.filter((o) => !o.disabled && o.value !== '');
    const list = [];
    if (hint) {
      try {
        list.push(new RegExp(hint, 'i'));
      } catch (e) {
        /* not a valid pattern: ignore */
      }
    }
    list.push(...(patterns || []));
    for (const re of list) {
      const o = usable.find((x) => re.test(x.text.trim()));
      if (o) return o;
    }
    return null;
  }

  const JUDGING = /running|in queue|queued|testing|compiling|judging|pending|waiting|^wj$|^wr$|^\d+\s*\/\s*\d+$/i;

  /**
   * What a judge page is, from its address: a problem ('problem') or a list of a contest's problems
   * ('contest'), with the address of that list (`contest`, null when there is none), else null.
   */
  function pageKind(href) {
    let u;
    try {
      u = new URL(href);
    } catch (e) {
      return null;
    }
    const p = u.pathname.replace(/\/+$/, '');
    let m;
    if (/(^|\.)codeforces\.com$/.test(u.hostname)) {
      const round = '(\\/(?:contest|gym)\\/\\d+|\\/group\\/\\w+\\/contest\\/\\d+)';
      if ((m = p.match(new RegExp(`^${round}\\/problem\\/(\\w+)$`)))) return { site: 'codeforces', kind: 'problem', contest: u.origin + m[1] };
      if ((m = p.match(/^\/problemset\/problem\/(\d+)\/(\w+)$/))) return { site: 'codeforces', kind: 'problem', contest: `${u.origin}/contest/${m[1]}` };
      if ((m = p.match(new RegExp(`^${round}$`)))) return { site: 'codeforces', kind: 'contest', contest: u.origin + m[1] };
    }
    if (u.hostname === 'atcoder.jp') {
      if ((m = p.match(/^(\/contests\/[\w-]+)\/tasks\/[\w-]+$/))) return { site: 'atcoder', kind: 'problem', contest: `${u.origin}${m[1]}/tasks` };
      if ((m = p.match(/^(\/contests\/[\w-]+)\/tasks$/))) return { site: 'atcoder', kind: 'contest', contest: `${u.origin}${m[1]}/tasks` };
    }
    if (u.hostname === 'cses.fi' && /^\/problemset\/task\/\d+$/.test(p)) return { site: 'cses', kind: 'problem', contest: null };
    return null;
  }

  /** The problems of `contest` among a page's links, in page order, each once (at most 50). */
  function problemLinks(contest, hrefs) {
    const out = [];
    for (const h of hrefs) {
      let u;
      try {
        u = new URL(h, contest);
      } catch (e) {
        continue;
      }
      const k = pageKind(u.origin + u.pathname);
      const clean = u.origin + u.pathname.replace(/\/+$/, '');
      if (k && k.kind === 'problem' && k.contest === contest && !out.includes(clean)) out.push(clean);
    }
    return out.slice(0, 50);
  }

  const exported = { parseMarker, parseImportMarker, pickOption, pageKind, problemLinks, LANGS, CSES_OPTIONS, JUDGING };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
    return;
  }

  // ------------------------------------------------------------------ browser

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** Resolves with find() as soon as it returns something (pages may build their form late), or null after `ms`. */
  function waitFor(find, ms = 10000) {
    const now = find();
    if (now) return Promise.resolve(now);
    return new Promise((resolve) => {
      const obs = new MutationObserver(() => {
        const el = find();
        if (el) {
          obs.disconnect();
          clearTimeout(timer);
          resolve(el);
        }
      });
      const timer = setTimeout(() => {
        obs.disconnect();
        resolve(find() || null);
      }, ms);
      obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    });
  }

  /** Resolves on the next change to the page, or after `ms`, whichever comes first. */
  function nextChange(ms) {
    return new Promise((resolve) => {
      const obs = new MutationObserver(() => {
        obs.disconnect();
        clearTimeout(timer);
        setTimeout(resolve, 50); // let a burst of updates settle
      });
      const timer = setTimeout(() => {
        obs.disconnect();
        resolve();
      }, ms);
      obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    });
  }
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const send = (type, data) => chrome.runtime.sendMessage({ type, ...(data || {}) });
  const report = (r) => send('report', { report: r });

  function banner(text, kind) {
    let el = document.getElementById('cpforge-banner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'cpforge-banner';
      Object.assign(el.style, {
        position: 'fixed',
        top: '12px',
        right: '12px',
        zIndex: '2147483647',
        maxWidth: '380px',
        padding: '10px 14px',
        borderRadius: '10px',
        font: '13px/1.45 system-ui, -apple-system, Segoe UI, sans-serif',
        color: '#fff',
        boxShadow: '0 8px 24px rgba(0,0,0,.25)',
        whiteSpace: 'pre-wrap',
        cursor: 'pointer',
      });
      el.title = 'Click to hide';
      el.addEventListener('click', () => el.remove());
      document.documentElement.appendChild(el);
    }
    el.style.background = kind === 'error' ? '#c0392b' : kind === 'ok' ? '#1e8e5a' : '#5b4bd6';
    el.textContent = `CP Forge: ${text}`;
  }

  function setValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function chooseLanguage(select, patterns, hint, what) {
    if (!select) throw new Error('the language list was not found');
    const options = [...select.options].map((o) => ({ text: o.textContent || '', value: o.value, disabled: o.disabled }));
    const o = pickOption(options, patterns, hint);
    if (!o) throw new Error(`no ${what} option in the language list`);
    setValue(select, o.value);
    return o.text.trim();
  }

  const visible = (el) => !!el && el.offsetParent !== null;

  async function putCode(textarea, code) {
    if (textarea) setValue(textarea, code);
    const r = await send('setEditor', { code });
    if (!textarea && !(r && r.editors)) throw new Error('the code box was not found');
  }

  /** A CAPTCHA or browser check has to be done by the user. */
  function humanCheck() {
    return document.querySelector('.cf-turnstile, iframe[src*="challenges.cloudflare.com"], .g-recaptcha, iframe[src*="recaptcha"], .h-captcha');
  }

  async function clickSubmit(button, site) {
    if (!button) throw new Error('the Submit button was not found');
    await send('stage', { stage: 'submitted' });
    if (humanCheck()) {
      banner(`Everything is filled in. Complete the check on the page, then click Submit.`);
      await report({ status: 'submitted', message: `Complete the check on ${site}, then click Submit there.` });
      return;
    }
    banner('Submitting…');
    await report({ status: 'submitted' });
    await sleep(150); // let the page copy editor contents into the form
    button.click();
  }

  // ------------------------------------------------------------------ sites

  const SITES = [
    {
      id: 'codeforces',
      /** The problem statement, once the page shows it. */
      statement: () => document.querySelector('.problem-statement'),
      name: 'Codeforces',
      host: /(^|\.)codeforces\.com$/,
      isSubmitPage: () => /\/submit\/?$/.test(location.pathname),
      isStatusPage: () => /\/(my|status)\/?$|\/submissions\//.test(location.pathname),
      async fill(sub) {
        const form = await waitFor(() => document.querySelector('form.submit-form') || document.querySelector('form[action*="submit"]'), 8000);
        if (!form) throw new Error('the submit form was not found. Are you logged in to Codeforces?');
        const index = form.querySelector('select[name="submittedProblemIndex"]');
        const code = form.querySelector('input[name="submittedProblemCode"]');
        if (index) {
          if (![...index.options].some((o) => o.value === sub.problem.index)) throw new Error(`problem ${sub.problem.index} is not in this contest's list`);
          setValue(index, sub.problem.index);
        } else if (code) setValue(code, `${sub.problem.contest}${sub.problem.index}`);
        const lang = chooseLanguage(form.querySelector('select[name="programTypeId"]'), LANGS.codeforces[sub.language], sub.languageHint, sub.language);
        await putCode(form.querySelector('textarea[name="source"]'), sub.code);
        banner(`Filled in (${lang}).`);
        await clickSubmit(form.querySelector('#singlePageSubmitButton, input[type="submit"], button[type="submit"]'), this.name);
      },
      submitError() {
        const e = [...document.querySelectorAll('form .error, .error.for__source, span.error')].map((x) => clean(x.textContent)).find(Boolean);
        return e || null;
      },
      readVerdict(problem) {
        const rows = [...document.querySelectorAll('tr[data-submission-id]')];
        const row =
          rows.find((r) => {
            const a = r.querySelector('a[href*="/problem/"]');
            return a && new RegExp(`/${problem.index}$`, 'i').test(a.getAttribute('href') || '');
          }) || rows[0];
        if (!row) return null;
        const cell = row.querySelector('.status-verdict-cell') || row.querySelector('td.status-cell');
        if (!cell) return null;
        const text = clean(cell.textContent);
        const link = row.querySelector('a[href*="/submission/"]');
        return {
          verdict: text,
          final: !!text && cell.getAttribute('waiting') !== 'true' && !JUDGING.test(text),
          time: clean(row.querySelector('.time-consumed-cell') && row.querySelector('.time-consumed-cell').textContent),
          memory: clean(row.querySelector('.memory-consumed-cell') && row.querySelector('.memory-consumed-cell').textContent),
          url: link ? link.href : undefined,
        };
      },
    },
    {
      id: 'atcoder',
      /** The problem statement, once the page shows it. */
      statement: () => document.querySelector('#task-statement'),
      name: 'AtCoder',
      host: /(^|\.)atcoder\.jp$/,
      isSubmitPage: () => /^\/contests\/[^/]+\/submit\/?$/.test(location.pathname),
      isStatusPage: () => /^\/contests\/[^/]+\/submissions(\/me|\/\d+)?\/?$/.test(location.pathname),
      async fill(sub) {
        const form = await waitFor(() => document.querySelector('form[action$="/submit"]') || document.querySelector('form.form-horizontal'), 8000);
        if (!form) throw new Error('the submit form was not found. Are you logged in to AtCoder, and is the contest open for submissions?');
        const task = form.querySelector('select[name="data.TaskScreenName"]');
        if (task) {
          if (![...task.options].some((o) => o.value === sub.problem.task)) throw new Error(`task ${sub.problem.task} is not in this contest's list`);
          setValue(task, sub.problem.task);
          // The page then shows the language list of the chosen task.
          await waitFor(() => {
            const box = document.getElementById(`select-lang-${sub.problem.task}`);
            return box && box.querySelector('select');
          }, 1500);
        }
        const selects = [...form.querySelectorAll('select[name="data.LanguageId"]')];
        const box = document.getElementById(`select-lang-${sub.problem.task}`);
        const langSelect = (box && box.querySelector('select')) || selects.find((s) => visible(s) || visible(s.parentElement)) || selects[0];
        const lang = chooseLanguage(langSelect, LANGS.atcoder[sub.language], sub.languageHint, sub.language);
        await putCode(form.querySelector('textarea[name="sourceCode"]'), sub.code);
        banner(`Filled in (${lang}).`);
        await clickSubmit(form.querySelector('#submit, button[type="submit"]'), this.name);
      },
      submitError() {
        const e = document.querySelector('.alert-danger, .alert-warning');
        return e ? clean(e.textContent).replace(/^×\s*/, '') : null;
      },
      readVerdict(problem) {
        const rows = [...document.querySelectorAll('table tbody tr')].filter((r) => r.querySelector('a[href*="/tasks/"]'));
        const row = rows.find((r) => r.querySelector(`a[href$="/tasks/${problem.task}"]`)) || rows[0];
        if (!row) {
          // A single submission's page.
          const label = document.querySelector('#judge-status span.label, td#judge-status span');
          if (!label) return null;
          const text = clean(label.textContent);
          return { verdict: label.getAttribute('title') || label.getAttribute('data-original-title') || text, final: !JUDGING.test(text), url: location.href };
        }
        const label = row.querySelector('span.label');
        if (!label) return null;
        const text = clean(label.textContent);
        const cells = [...row.querySelectorAll('td')].map((td) => clean(td.textContent));
        const detail = [...row.querySelectorAll('a[href*="/submissions/"]')].find((a) => /\/submissions\/\d+$/.test(a.getAttribute('href') || ''));
        return {
          verdict: label.getAttribute('title') || label.getAttribute('data-original-title') || text,
          final: !!text && !JUDGING.test(text),
          time: cells.find((c) => /^\d+\s*ms$/.test(c)),
          memory: cells.find((c) => /^\d+\s*(KiB|KB|MiB|MB)$/i.test(c)),
          url: detail ? detail.href : undefined,
        };
      },
    },
    {
      id: 'cses',
      /** The problem statement, once the page shows it. */
      statement: () => (/Time limit:/.test((document.body && document.body.textContent) || '') ? document.body : null),
      name: 'CSES',
      host: /(^|\.)cses\.fi$/,
      isSubmitPage: () => /^\/problemset\/submit\/\d+/.test(location.pathname),
      isStatusPage: () => /^\/problemset\/result\/\d+/.test(location.pathname),
      async fill(sub) {
        const file = await waitFor(() => document.querySelector('input[type="file"]'), 8000);
        if (!file) throw new Error('the submit form was not found. Are you logged in to CSES?');
        const form = file.form || document;
        const dt = new DataTransfer();
        dt.items.add(new File([sub.code], sub.fileName, { type: 'text/plain' }));
        file.files = dt.files;
        file.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(50);
        const lang = chooseLanguage(form.querySelector('select[name="lang"]'), LANGS.cses[sub.language], sub.languageHint, sub.language);
        await waitFor(() => { const o = form.querySelector('select[name="option"]'); return o && o.options.length ? o : null; }, 800); // the version list depends on the language
        const opt = form.querySelector('select[name="option"]');
        if (opt && opt.options.length) chooseLanguage(opt, CSES_OPTIONS[sub.language] || [/./], undefined, 'version');
        banner(`Filled in (${lang}).`);
        await clickSubmit(form.querySelector('input[type="submit"], button[type="submit"]'), this.name);
      },
      submitError() {
        const e = document.querySelector('.error, .alert');
        return e ? clean(e.textContent) : null;
      },
      readVerdict() {
        const rows = [...document.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => clean(c.textContent)));
        const get = (label) => {
          const r = rows.find((x) => x.length >= 2 && new RegExp(`^${label}:?$`, 'i').test(x[0]));
          return r ? r[1] : '';
        };
        const status = get('status');
        const result = get('result');
        if (!status && !result) return null;
        const pending = JUDGING.test(status) || (!result && !/error/i.test(status));
        return { verdict: result || status, final: !pending, url: location.href };
      },
      /** The result page may not update by itself. */
      reloadWhileJudging: true,
    },
  ];

  // ------------------------------------------------------------------ flow

  const IMPORT_KEY = 'cpforge-import';

  /**
   * The import token of this page: from the address (then kept for this tab, in case a browser
   * check reloads the page) or from earlier in this tab.
   */
  function importMarker() {
    const m = parseImportMarker(location.href);
    if (m) {
      sessionStorage.setItem(IMPORT_KEY, JSON.stringify({ ...m, path: location.pathname, at: Date.now() }));
      history.replaceState(null, '', location.href.split('#')[0]); // keep the token out of sight
      return m;
    }
    try {
      const saved = JSON.parse(sessionStorage.getItem(IMPORT_KEY) || 'null');
      if (saved && saved.path === location.pathname && Date.now() - saved.at < 15 * 60 * 1000) return saved;
    } catch (e) {
      /* nothing saved */
    }
    return null;
  }

  /** Sends this problem page to VS Code, which reads it with the same parser as Import. */
  async function sendProblem(site, m) {
    banner('Sending this problem to VS Code…');
    if (!(await waitFor(site.statement, 20000))) {
      banner(`The problem did not appear. If ${site.name} shows a check, finish it: the problem is sent as soon as it appears.`, 'error');
      return;
    }
    sessionStorage.removeItem(IMPORT_KEY);
    // The page as the site sent it (with the formulas' TeX for the complexity hint), else as shown.
    let html = document.documentElement.outerHTML;
    try {
      const r = await fetch(location.href.split('#')[0], { credentials: 'include' });
      const text = await r.text();
      if (r.ok && text.length > 1000 && text.includes(site.id === 'cses' ? 'task-constraints' : site.id === 'atcoder' ? 'task-statement' : 'problem-statement')) html = text;
    } catch (e) {
      /* keep the page as shown */
    }
    const r = await send('import', { token: m.token, port: m.port, html });
    if (r && r.ok) {
      banner(`"${r.name}" is in VS Code now.`, 'ok');
      // This tab was opened only to get the problem: close it and leave the user in VS Code.
      await sleep(1200);
      await send('closeTab');
    } else banner((r && r.error) || 'Could not reach VS Code.', 'error');
  }

  async function start(site) {
    const imp = importMarker();
    if (imp) {
      await sendProblem(site, imp);
      return;
    }
    const marker = parseMarker(location.href);
    if (marker && !site.isSubmitPage()) {
      // The site sent us elsewhere, usually to its login page.
      history.replaceState(null, '', location.href.split('#')[0]);
      const r = await send('fetch', marker);
      const msg = `${site.name} did not show its submit page. Log in to ${site.name} in this browser, then click Submit in VS Code again.`;
      banner(msg, 'error');
      if (r && r.ok) await report({ status: 'error', message: msg });
      return;
    }
    if (marker && site.isSubmitPage()) {
      history.replaceState(null, '', location.href.split('#')[0]); // keep the token out of sight
      banner('Getting your code from VS Code…');
      const r = await send('fetch', marker);
      if (!r || !r.ok) {
        banner((r && r.error) || 'Could not reach VS Code.', 'error');
        return;
      }
      try {
        await site.fill(r.sub);
      } catch (e) {
        const why = (e && e.message) || String(e);
        banner(`Could not fill in the form: ${why}\nThe code is on your clipboard: paste it and submit.`, 'error');
        await report({ status: 'manual', message: `The browser extension could not fill in the form (${why}). The code is on the clipboard: paste it and submit.` });
      }
      return;
    }

    const t = await send('tracking');
    const entry = t && t.ok ? t.entry : null;
    if (!entry || entry.site !== site.id || entry.stage !== 'submitted') return;
    if (site.isSubmitPage()) {
      // Still on the submit page after clicking Submit: the site refused it.
      const err = await waitFor(() => site.submitError(), 1500);
      if (err) {
        banner(`${site.name} did not accept the submission: ${err}`, 'error');
        await report({ status: 'error', message: `${site.name}: ${err}` });
      }
      return;
    }
    if (site.isStatusPage()) await follow(site, entry);
  }

  async function follow(site, entry) {
    banner('Waiting for the verdict…');
    let last = '';
    const started = Date.now();
    while (Date.now() - started < 15 * 60 * 1000) {
      const v = site.readVerdict(entry.problem);
      if (v && v.verdict) {
        if (v.final) {
          sessionStorage.removeItem('cpforge-reloads');
          banner(`${v.verdict}${v.time ? ` · ${v.time}` : ''}${v.memory ? ` · ${v.memory}` : ''}`, /^(accepted|ac|pretests passed)\b/i.test(v.verdict) ? 'ok' : 'error');
          await report({ status: 'final', verdict: v.verdict, time: v.time, memory: v.memory, url: v.url });
          return;
        }
        if (v.verdict !== last) {
          last = v.verdict;
          banner(v.verdict);
          await report({ status: 'judging', verdict: v.verdict, url: v.url });
        }
      }
      if (site.reloadWhileJudging && Date.now() - started > 3000) {
        const n = Number(sessionStorage.getItem('cpforge-reloads') || 0);
        if (n >= 60) {
          banner('Gave up waiting for the verdict. Check the page yourself.', 'error');
          await report({ status: 'error', message: `No verdict could be read from ${site.name}. Check the submission there.` });
          return;
        }
        sessionStorage.setItem('cpforge-reloads', String(n + 1));
        await sleep(1500);
        location.reload();
        return;
      }
      // Wake up as soon as the page updates the verdict (checked at least every second anyway).
      await nextChange(1000);
    }
  }

  // ------------------------------------------------------------------ send to VS Code

  /** Text that only a site's problem pages have (as the site sends them). */
  const MARK = { codeforces: 'problem-statement', atcoder: 'task-statement', cses: 'task-constraints' };

  /** A problem page as the site sends it (with its formulas' TeX), from this browser with its sign-in. */
  async function problemHtml(site, url) {
    let r;
    try {
      r = await fetch(url, { credentials: 'include' });
    } catch (e) {
      throw new Error(`${site.name} could not be reached.`);
    }
    const text = await r.text();
    if (r.ok && text.includes(MARK[site.id])) return text;
    throw new Error(r.status === 404 ? 'no such problem' : `${site.name} did not show the problem (a check? open it once in this browser)`);
  }

  let sending = false;

  /** Sends this page's problem, or every problem of its contest, to VS Code. */
  async function sendToVsCode(site, what) {
    const info = pageKind(location.href);
    if (!info) throw new Error('This page is not a problem or a contest.');
    if (sending) return;
    sending = true;
    try {
      if (what === 'contest' || info.kind === 'contest') {
        if (!info.contest) throw new Error(`${site.name} problems have no contest to send.`);
        await sendContest(site, info.contest);
        return;
      }
      if (!site.statement()) throw new Error('The problem has not appeared on this page yet.');
      banner('Sending this problem to VS Code…');
      const url = location.href.split('#')[0];
      let html;
      try {
        html = await problemHtml(site, url);
      } catch (e) {
        html = document.documentElement.outerHTML; // the page as shown works too
      }
      const r = await send('page', { url, html });
      if (!r || !r.ok) throw new Error((r && r.error) || 'Could not reach VS Code.');
      banner(`"${r.name}" is in VS Code now.`, 'ok');
    } finally {
      sending = false;
    }
  }

  async function sendContest(site, contest) {
    banner('Finding the problems of this contest…');
    const hrefs = (root) => [...root.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
    let links = pageKind(location.href).kind === 'contest' ? problemLinks(contest, hrefs(document)) : [];
    if (!links.length) {
      const r = await fetch(contest, { credentials: 'include' }).catch(() => null);
      const text = r && r.ok ? await r.text() : '';
      links = problemLinks(contest, hrefs(new DOMParser().parseFromString(text, 'text/html')));
    }
    if (!links.length) throw new Error(`No problems were found on the contest page. If ${site.name} shows a check there, open the contest once in this browser.`);
    const batch = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, size: links.length };
    const failed = [];
    for (let i = 0; i < links.length; i++) {
      const letter = links[i].split('/').pop();
      banner(`Sending ${i + 1} of ${links.length} to VS Code… (${letter})`);
      try {
        const r = await send('page', { url: links[i], html: await problemHtml(site, links[i]), batch });
        if (!r || !r.ok) throw new Error((r && r.error) || 'Could not reach VS Code.');
      } catch (e) {
        failed.push(`${letter}: ${(e && e.message) || e}`);
        if (/reach VS Code/.test(String(e && e.message))) break;
      }
      if (i + 1 < links.length) await sleep(350); // one page after another, gently
    }
    const sent = links.length - failed.length;
    if (!failed.length) banner(`All ${links.length} problems are in VS Code.`, 'ok');
    else banner(`${sent} of ${links.length} problems are in VS Code. Not sent:\n${failed.join('\n')}`, 'error');
  }

  /** The "Send to VS Code" button, bottom right, while VS Code is open (it can be turned off in the popup). */
  async function launcher(site) {
    const info = pageKind(location.href);
    if (!info || document.getElementById('cpforge-launcher')) return;
    const st = await send('status');
    if (!st || !st.ok || !st.connected || st.hideButton) return;
    if (info.kind === 'problem' && !(await waitFor(site.statement, 10000))) return;
    const count = info.kind === 'contest' ? problemLinks(info.contest, [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))).length : 0;
    if (info.kind === 'contest' && !count) return;
    const host = document.createElement('div');
    host.id = 'cpforge-launcher';
    Object.assign(host.style, { position: 'fixed', right: '16px', bottom: '16px', zIndex: '2147483646' });
    const root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    const main = info.kind === 'contest' ? `Send all ${count} problems` : 'Send to VS Code';
    root.innerHTML = `<style>
      .bar { display: flex; gap: 1px; border-radius: 999px; overflow: hidden; box-shadow: 0 6px 20px rgba(0,0,0,.28); font: 600 12.5px/1 system-ui, -apple-system, Segoe UI, sans-serif; }
      button { all: unset; cursor: pointer; padding: 9px 13px; color: #fff; background: #5b4bd6; display: flex; align-items: center; gap: 7px; }
      button:hover { background: #4a3bc4; }
      button.alt { background: #3d3399; font-weight: 500; }
      button.alt:hover { background: #2f2780; }
      button[disabled] { opacity: .6; cursor: default; }
      svg { width: 14px; height: 14px; }
    </style>
    <div class="bar" role="group" aria-label="CP Forge">
      <button class="main" title="Send to CP Forge in VS Code (Alt+Shift+F)"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 12V3M4 7l4-4 4 4M3 13h10"/></svg><span></span></button>
      ${info.kind === 'problem' && info.contest ? '<button class="alt" title="Send every problem of this contest to VS Code">Whole contest</button>' : ''}
    </div>`;
    root.querySelector('.main span').textContent = main;
    const buttons = [...root.querySelectorAll('button')];
    const run = (what) => {
      buttons.forEach((b) => (b.disabled = true));
      sendToVsCode(site, what)
        .catch((e) => banner((e && e.message) || String(e), 'error'))
        .finally(() => buttons.forEach((b) => (b.disabled = false)));
    };
    root.querySelector('.main').addEventListener('click', () => run(info.kind));
    const alt = root.querySelector('.alt');
    if (alt) alt.addEventListener('click', () => run('contest'));
    document.documentElement.appendChild(host);
  }

  const site = SITES.find((s) => s.host.test(location.hostname));
  if (site) {
    // A page opened by VS Code (submitting, or importing) has its own job; others get the button.
    const opened = /#cpforge/.test(location.href);
    start(site).catch((e) => banner(`Something went wrong: ${(e && e.message) || e}`, 'error'));
    if (!opened) launcher(site).catch(() => {});
    // The popup and the keyboard shortcut ask through the background script.
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (msg && msg.type === 'cpforge-info') {
        const info = pageKind(location.href);
        const title = clean((site.statement() && document.querySelector('.problem-statement .title, #task-statement h2, h1')?.textContent) || document.title);
        const count = info && info.kind === 'contest' ? problemLinks(info.contest, [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))).length : 0;
        reply(info ? { ...info, title: title.slice(0, 120), count } : null);
        return false;
      }
      if (msg && msg.type === 'cpforge-send') {
        sendToVsCode(site, msg.what).catch((e) => banner((e && e.message) || String(e), 'error'));
        reply({ ok: true });
        return false;
      }
      return false;
    });
  }
})();
