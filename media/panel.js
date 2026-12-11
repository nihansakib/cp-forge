// @ts-check
(function () {
  // @ts-ignore
  const vscode = acquireVsCodeApi();
  const app = /** @type {HTMLElement} */ (document.getElementById('app'));
  const saved = vscode.getState() || {};
  /** test id -> true (user expanded) / false (user collapsed) */
  const toggled = saved.toggled || {};
  /** Create / edit problem form: { mode: 'create'|'edit', data, error, busy } or null. */
  let form = saved.form || null;
  if (form) form.importing = false; // an import cannot survive a reload of the panel
  let lastFormNonce = saved.formNonce || 0;
  /** Site picked last time in "Import from a site". */
  let lastSite = saved.lastSite || 'codeforces';
  /** @type {any} */
  let S = null;
  /** pending debounced edits: key -> {timer, msg} */
  const pending = {};
  const isMac = /Mac/i.test(navigator.userAgent);
  const KEY_RUN = isMac ? '⌃⌥R' : 'Ctrl+Alt+R';

  const post = (type, extra) => vscode.postMessage(Object.assign({ type }, extra || {}));
  const persist = () => vscode.setState({ toggled, form, formNonce: lastFormNonce, lastSite });
  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const VERDICT = {
    AC: 'Accepted',
    WA: 'Wrong Answer',
    TLE: 'Time Limit Exceeded',
    RE: 'Runtime Error',
    MLE: 'Memory Limit Exceeded',
    OLE: 'Output Limit Exceeded',
    CE: 'Compilation Error',
    RAN: 'Ran (no expected output)',
    RUNNING: 'Running',
    PENDING: 'Queued',
    SKIP: 'Skipped',
  };
  const SHORT = { RUNNING: 'Running', PENDING: 'Queued', SKIP: 'Skipped', RAN: 'Ran' };

  const svg = (d, extra = '') =>
    `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
  const ICON = {
    play: svg('<path d="M5 3.3v9.4l7.4-4.7z" fill="currentColor" stroke="none"/>'),
    stop: svg('<rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" stroke="none"/>'),
    plus: svg('<path d="M8 3.5v9M3.5 8h9"/>'),
    trash: svg('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>'),
    copy: svg('<rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.5"/><path d="M3 10.5V4a1 1 0 0 1 1-1h6.5"/>'),
    chevron: svg('<path d="M6 4l4 4-4 4"/>'),
    check: svg('<path d="M3 8.5l3.2 3L13 4.5"/>', 'stroke-width="2"'),
    foldAll: svg('<path d="M4.5 6.5L8 3l3.5 3.5M4.5 9.5L8 13l3.5-3.5"/>'),
    unfoldAll: svg('<path d="M4.5 3L8 6.5 11.5 3M4.5 13L8 9.5l3.5 3.5"/>'),
    ext: svg('<path d="M9 3h4v4M13 3L7.5 8.5M11.5 9.5V13H3V4.5h3.5"/>'),
    use: svg('<path d="M3 8.5l3.2 3L13 4.5"/>'),
    clock: svg('<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/>'),
    chip: svg('<rect x="4" y="4" width="8" height="8" rx="1.5"/><path d="M6 1.5v2M10 1.5v2M6 12.5v2M10 12.5v2M1.5 6h2M1.5 10h2M12.5 6h2M12.5 10h2"/>'),
    file: svg('<path d="M4 1.5h5l3.5 3.5V14a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5V2a.5.5 0 0 1 .5-.5z"/><path d="M9 1.5V5h3.5"/>'),
    shield: svg('<path d="M8 1.5l5 2v4c0 3.2-2.2 5.6-5 7-2.8-1.4-5-3.8-5-7v-4z"/>'),
    // The CP Forge mark: brackets in forge-fire colours around a spark (same as the extension icon).
    logo:
      '<svg viewBox="0 0 128 128" width="34" height="34" aria-hidden="true"><defs><linearGradient id="cpf-mk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD36B"/><stop offset=".55" stop-color="#FF8A1F"/><stop offset="1" stop-color="#F0441C"/></linearGradient><linearGradient id="cpf-st" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#FFE29A"/></linearGradient><filter id="cpf-bl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter></defs>' +
      '<g fill="none" stroke="url(#cpf-mk)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"><path d="M44 38L21 64 44 90"/><path d="M84 38l23 26-23 26"/></g>' +
      '<path d="M64 35C70.4 57.6 70.4 57.6 93 64 70.4 70.4 70.4 70.4 64 93 57.6 70.4 57.6 70.4 35 64 57.6 57.6 57.6 57.6 64 35Z" fill="#FFB547" opacity=".45" filter="url(#cpf-bl)"/>' +
      '<path d="M64 41C69.1 58.9 69.1 58.9 87 64 69.1 69.1 69.1 69.1 64 87 58.9 69.1 58.9 69.1 41 64 58.9 58.9 58.9 58.9 64 41Z" fill="url(#cpf-st)"/></svg>',
    gear: svg('<path d="M2.5 4.5h6M12 4.5h1.5M2.5 11.5h1.5M7.5 11.5h6"/><circle cx="10.2" cy="4.5" r="1.7"/><circle cx="5.8" cy="11.5" r="1.7"/>'),
    back: svg('<path d="M10 3.5L5.5 8l4.5 4.5"/>'),
    download: svg('<path d="M8 2.5v8M4.5 7.5L8 11l3.5-3.5M3 13.5h10"/>'),
    upload: svg('<path d="M8 13.5v-9M4.5 8L8 4.5 11.5 8M3 2.5h10"/>'),
    gauge: svg('<path d="M2.8 11.5a5.5 5.5 0 1 1 10.4 0"/><path d="M8 9l2.6-3"/>'),
    swap: svg('<path d="M3 5.5h9.5M10 3l2.5 2.5L10 8M13 10.5H3.5M6 8l-2.5 2.5L6 13"/>'),
    book: svg('<path d="M8 4.2C6.6 3.2 4.6 3 2.5 3.3v9c2.1-.3 4.1-.1 5.5.9 1.4-1 3.4-1.2 5.5-.9v-9C11.4 3 9.4 3.2 8 4.2zM8 4.2v9"/>'),
  };

  const fmtTime = (v) => {
    if (v == null) return '';
    const ms = Number(v);
    return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
  };
  const fmtMem = (v) => {
    if (v == null) return '';
    const kb = Number(v);
    return kb < 1024 ? `${kb} KB` : `${(kb / 1024).toFixed(1)} MB`;
  };
  const pill = (v) =>
    `<span class="pill ${esc(v)}" title="${esc(VERDICT[v] || v)}">${v === 'RUNNING' ? '<span class="spinner"></span>' : '<i></i>'}${esc(SHORT[v] || v)}</span>`;

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m) return;
    if (m.type === 'state') {
      S = m.state;
      if (S.formRequest && S.formRequest.nonce > lastFormNonce) {
        lastFormNonce = S.formRequest.nonce;
        openForm(S.formRequest.mode, S.formRequest.focus);
        return;
      }
      if (form && form.mode === 'edit' && !S.file) form = null;
      render();
    } else if (m.type === 'formResult' && form) {
      if (m.ok) form = null;
      else {
        form.error = m.message || 'Something went wrong.';
        form.busy = false;
      }
      persist();
      render();
      (document.scrollingElement || document.documentElement).scrollTop = m.ok ? 0 : 1e6;
    } else if (m.type === 'importResult' && (form || m.open)) {
      // A problem that came back from the browser opens the form if it was closed.
      if (m.open && (!form || form.mode !== 'create')) openForm('create');
      // `pending`: the browser is fetching it, so the Import button keeps spinning.
      form.importing = !!m.pending;
      if (m.site) form.data.site = lastSite = m.site;
      // A patch before the problem arrives holds what is known already (its link).
      if (m.patch) Object.assign(form.data, m.patch);
      form.importNote = { kind: m.ok ? 'ok' : m.opened || m.pending ? 'info' : 'err', text: m.message, action: m.action };
      // An imported problem is created right away (in the language chosen in the form) and opens.
      const create = m.ok && m.patch && form.mode === 'create' && !form.busy && String(form.data.name || '').trim();
      if (create) {
        form.busy = true;
        form.error = '';
        post('createProblem', { form: Object.assign({}, form.data) });
      }
      persist();
      render();
    } else if (m.type === 'closeForm' && form) {
      form = null;
      persist();
      render();
    }
  });

  // ---------------------------------------------------------------- rendering

  function render() {
    const active = /** @type {any} */ (document.activeElement);
    let focus = null;
    if (active && active.dataset && active.dataset.key) {
      focus = { key: active.dataset.key, value: active.value, start: active.selectionStart, end: active.selectionEnd, scroll: active.scrollTop };
    }
    const scroller = document.scrollingElement || document.documentElement;
    const top = scroller.scrollTop;
    app.innerHTML = view();
    app.querySelectorAll('textarea').forEach((t) => autosize(/** @type {HTMLTextAreaElement} */ (t)));
    if (focus) {
      const el = /** @type {any} */ (app.querySelector(`[data-key="${focus.key}"]`));
      if (el) {
        if (el.tagName === 'TEXTAREA') {
          el.value = focus.value; // keep what the user is typing right now
          autosize(el);
        }
        el.focus();
        try {
          el.setSelectionRange(focus.start, focus.end);
        } catch (_) {
          /* number inputs */
        }
        el.scrollTop = focus.scroll;
      }
    }
    scroller.scrollTop = top;
  }

  function view() {
    if (!S) return '<div class="empty"><span class="spinner"></span></div>';
    if (form) return formView() + footer();
    if (!S.file) return emptyView();
    return `<main class="wrap">${setupNote()}${contestStrip()}${hero()}${actions()}${submitRow()}${compileBox()}${summary()}${testsView()}</main>${footer()}`;
  }

  /** Shown while a compiler or interpreter CP Forge needs is not installed on this computer. */
  function setupNote() {
    const m = S.missingTools || [];
    if (!m.length) return '';
    const names = m.map((t) => esc(t.name)).join(' and ');
    return `<div class="note n-TLE setup-note">${ICON.shield}<span>${names} ${m.length > 1 ? 'are' : 'is'} not installed on this computer. <a href="#" data-act="setup">Install automatically</a></span></div>`;
  }

  function emptyView() {
    const step = (n, t, d) => `<li><span class="step-n">${n}</span><div><b>${t}</b><span>${d}</span></div></li>`;
    return `<main class="wrap"><div class="empty">
      <div class="logo-tile">${ICON.logo}</div>
      <h1>CP Forge</h1>
      <p class="lead">Judge and debug your solutions without leaving the editor.</p>
      ${setupNote()}
      <button class="btn primary wide" data-act="openCreate">${ICON.plus}<span>Create Problem</span></button>
      <ol class="steps">
        ${step(1, 'Get a problem', 'Paste a link or ID in <b>Create Problem</b> (Codeforces, AtCoder, CodeChef, CSES…), or click <b>+</b> in Competitive Companion.')}
        ${step(2, 'Write your solution', 'Samples are saved automatically.')}
        ${step(3, 'Run', `Press <kbd>${KEY_RUN}</kbd> to judge every testcase.`)}
      </ol>
    </div></main>${footer()}`;
  }

  function hero() {
    const p = S.problem;
    const title = p.url
      ? `<a href="#" class="ptitle" data-act="openUrl" title="Open problem page">${esc(p.name)}</a>`
      : `<span class="ptitle">${esc(p.name)}</span>`;
    const chips = [
      `<span class="chip lang">${esc(S.langName || 'Unsupported')}</span>`,
      p.memoryLimit ? `<span class="chip" title="Memory limit">${ICON.chip}${Number(p.memoryLimit) || ''} MB</span>` : '',
      p.interactive || S.interactorFile ? `<span class="chip${S.interactorFile ? '' : ' warn'}" title="${S.interactorFile ? 'Judged with an interactor' : 'Interactive problem: create an interactor to judge it'}">${ICON.swap}interactive</span>` : '',
      `<a href="#" class="chip file" data-act="openFile" title="Open file">${ICON.file}${esc(S.fileName)}</a>`,
    ].join('');
    return `<header class="hero">
      <div class="hero-top">
        <div class="eyebrow" title="${esc(p.group || '')}"><span class="mark"></span><span class="eyebrow-text">${esc(p.group || 'Local problem')}</span></div>
        <button class="ib" data-act="openEdit" title="Edit problem settings">${ICON.gear}</button>
        <button class="btn xs" data-act="openCreate" title="Create a new problem">${ICON.plus}<span>Create Problem</span></button>
      </div>
      ${title}
      <div class="chips">${chips}</div>
      ${
        S.hint
          ? `<div class="cx" title="The biggest input size in the constraints is ${esc(S.hint.size)}. At this size, solutions around ${esc(S.hint.fits)} or faster usually pass (roughly 10⁸ simple steps per second).">${ICON.gauge}<span>${esc(S.hint.size)}</span><span class="cx-to">→</span><b>${esc(S.hint.fits)}</b></div>`
          : ''
      }
    </header>`;
  }

  function actions() {
    const busy = !!S.busy;
    const opt = (v, label) => `<option value="${v}" ${S.checker === v ? 'selected' : ''}>${esc(label)}</option>`;
    return `<div class="actions">
        ${
          busy
            ? `<button class="btn danger grow" data-act="stop">${ICON.stop}<span>Stop</span></button>`
            : `<button class="btn primary grow" data-act="runAll" title="Run all testcases">${ICON.play}<span>Run All</span><kbd>${KEY_RUN}</kbd></button>`
        }
        <button class="btn" data-act="addTest" title="Add a testcase">${ICON.plus}<span>Test</span></button>
        <button class="btn icon" data-act="addTestFromFile" title="Add a test from files (for big inputs)">${ICON.file}</button>
        ${S.library ? `<button class="btn icon" data-act="library" title="Insert an algorithm: segment tree, DSU, Dijkstra, NTT… (or type cpf in the editor)">${ICON.book}</button>` : ''}
      </div>
      ${busy ? `<div class="busy"><div class="busy-bar"></div><span class="spinner"></span><span>${esc(S.busy)}</span></div>` : ''}
      <div class="controls">
        ${
          S.interactorFile
            ? '' // the interactor decides the verdict
            : `<label class="field" title="How your output is compared with the expected output">
          <span class="fl">Checker</span>
          <select data-key="checker" data-change="checker">
            ${opt('token', 'Tokens')}${opt('nocase', 'Tokens · any case')}${opt('exact', 'Exact lines')}${opt('float', `Float ±${S.epsilon}`)}${opt('custom', 'Custom checker')}
          </select>
        </label>`
        }
        <label class="field" title="Time limit per test">
          <span class="fl">Time limit</span>
          <span class="num"><input type="number" min="50" step="100" data-key="tl" data-change="tl" value="${Number(S.timeLimit) || ''}"><span>ms</span></span>
        </label>
        ${
          S.cfamily && S.sanitizeAvailable !== false
            ? `<label class="switch" title="AddressSanitizer + UBSan + STL checks. Catches out-of-bounds, signed overflow, use-after-free and division by zero. Slower; memory numbers are not meaningful while on.">
                 <input type="checkbox" data-change="sanitize" ${S.sanitize ? 'checked' : ''}>
                 <span class="track"><span class="thumb"></span></span>
                 <span class="sw-label">${ICON.shield}Sanitize</span>
                 <span class="sw-hint">catch out-of-bounds &amp; UB</span>
               </label>`
            : ''
        }
      </div>
      ${interactorRow()}
      ${
        !S.interactorFile && S.checker === 'custom'
          ? `<div class="checker-row">${ICON.file}<span>Checker</span>${
              S.checkerFile
                ? `<a href="#" data-act="openChecker" title="Open the checker">${esc(S.checkerFile)}</a>`
                : `<button class="btn xs" data-act="createChecker" title="Create ${esc(S.baseName)}__checker.cpp from a template">${ICON.plus}<span>Create checker</span></button>`
            }</div>`
          : ''
      }`;
  }

  /** Interactive problems: which interactor judges them, or a button to make one. */
  function interactorRow() {
    if (S.interactorFile) {
      return `<div class="checker-row" title="Each test's Input is given to the interactor; it talks with your program and decides the verdict">${ICON.swap}<span>Interactor</span><a href="#" data-act="openInteractor">${esc(S.interactorFile)}</a></div>`;
    }
    if (!S.problem.interactive) return '';
    return `<div class="checker-row">${ICON.swap}<span>Interactive problem</span><button class="btn xs" data-act="createInteractor" title="Create ${esc(S.baseName)}__interactor.cpp from a template">${ICON.plus}<span>Create interactor</span></button></div>`;
  }

  /** The problems of this contest, with how their last Run All went, and the time since it began. */
  function contestStrip() {
    const c = S.contest;
    if (!c) return '';
    const word = { AC: 'all tests passed', CE: 'compilation error', RAN: 'ran (no expected outputs)' };
    const chips = c.problems
      .map(
        (p) =>
          `<button class="cp v-${esc(p.verdict || 'NONE')}${p.current ? ' current' : ''}" data-act="openProblem" data-file="${esc(p.file)}" title="${esc(p.name)}: ${esc(
            p.verdict ? word[p.verdict] || VERDICT[p.verdict] || p.verdict : 'not run yet',
          )}">${esc(p.label)}</button>`,
      )
      .join('');
    const timer = c.started ? `<span class="contest-time" data-since="${Number(c.started)}" title="Since the first problem of this contest arrived">${elapsed(Number(c.started))}</span>` : '';
    return `<nav class="contest"><div class="contest-head"><span class="contest-name" title="${esc(c.group)}">${esc(c.group)}</span>${timer}</div><div class="contest-probs">${chips}</div></nav>`;
  }

  function elapsed(since) {
    const m = Math.max(0, Math.floor((Date.now() - since) / 60000));
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    return h < 24 ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
  }
  setInterval(() => document.querySelectorAll('[data-since]').forEach((el) => (el.textContent = elapsed(Number(/** @type {HTMLElement} */ (el).dataset.since)))), 30000);

  /** Submit button and what happened to the last submission. */
  function submitRow() {
    if (!S.problem.url) return '';
    const s = S.submission;
    const working = !!s && ['opening', 'filling', 'submitted', 'judging'].includes(s.status);
    const label = working ? 'Submitting…' : `Submit to ${esc(S.submitSite || 'the site')}`;
    const btn = `<button class="btn soft wide submit" data-act="submit" ${S.busy || working ? 'disabled' : ''} title="Runs every test first; when all pass, submits in your browser">${
      working ? '<span class="spinner"></span>' : ICON.upload
    }<span>${label}</span></button>`;
    return `<div class="submit-row">${btn}${submissionNote(s)}</div>`;
  }

  function submissionNote(s) {
    if (!s) return '';
    const open = s.url ? ` <a href="#" data-act="openSubmission">Open</a>` : '';
    const note = (cls, html) => `<div class="note ${cls}">${html}</div>`;
    switch (s.status) {
      case 'opening':
        return note('', `<span class="spinner"></span><span>Opening ${esc(s.site)} in your browser…</span>`);
      case 'filling':
        return note('', `<span class="spinner"></span><span>Filling in the submit form on ${esc(s.site)}…</span>`);
      case 'submitted':
        return note('', `<span class="spinner"></span><span>${esc(s.message || `Submitted to ${s.site}. Waiting for the verdict…`)}</span>`);
      case 'judging':
        return note('', `<span class="spinner"></span><span>${esc(s.text || 'Judging…')}${open}</span>`);
      case 'final': {
        const extra = [s.time, s.memory].filter(Boolean).map(esc).join(' · ');
        return note(s.verdict ? `n-${esc(s.verdict)}` : '', `${s.verdict ? pill(s.verdict) : ''}<span>${esc(s.text || '')}${extra ? ` · ${extra}` : ''}${open}</span>`);
      }
      case 'manual':
        return note('n-TLE', `<span>${esc(s.message || '')}</span>`);
      case 'error':
        return note('n-WA', `<span>${esc(s.message || 'The submission failed.')}</span>`);
      case 'noextension':
        return note(
          'n-TLE',
          `<span>No answer from the CP Forge browser extension. Is it installed in your default browser? <a href="#" data-act="extensionHelp">How to install</a>. The code is on your clipboard, so you can also paste it on the page.</span>`,
        );
    }
    return '';
  }

  function compileBox() {
    const c = S.compile;
    if (!c) return '';
    if (!c.ok) return `<div class="alert error"><div class="alert-title">${pill('CE')}Compilation failed</div><pre>${esc(c.output)}</pre></div>`;
    if (c.output) {
      const n = (c.output.match(/warning:/g) || []).length;
      return `<details class="alert warn"><summary>${n || ''} compiler warning${n === 1 ? '' : 's'}</summary><pre>${esc(c.output)}</pre></details>`;
    }
    return '';
  }

  function summary() {
    const tests = S.problem.tests;
    const res = tests.map((t) => S.results[t.id]).filter(Boolean);
    if (!res.length) return '';
    const done = res.filter((r) => r.verdict !== 'PENDING' && r.verdict !== 'RUNNING');
    const judged = done.filter((r) => r.verdict !== 'RAN' && r.verdict !== 'SKIP');
    const ac = judged.filter((r) => r.verdict === 'AC').length;
    const allAc = !S.busy && judged.length > 0 && ac === judged.length && done.length === tests.length;
    const maxT = Math.max(0, ...done.map((r) => r.timeMs || 0));
    const maxM = Math.max(0, ...done.map((r) => r.memKB || 0));
    const segs = tests
      .map((t, i) => {
        const r = S.results[t.id];
        return `<button class="seg ${esc(r ? r.verdict : 'NONE')}" data-act="jump" data-target="${esc(t.id)}" title="Test ${i + 1}: ${esc(r ? VERDICT[r.verdict] || r.verdict : 'not run')}"></button>`;
      })
      .join('');
    let score;
    if (S.busy) score = `<span class="big">${done.length}<span class="of">/${res.length}</span></span><span class="cap">running</span>`;
    else if (!judged.length) score = `<span class="big">${done.length}</span><span class="cap">ran</span>`;
    else score = `<span class="big">${allAc ? ICON.check : ''}${ac}<span class="of">/${judged.length}</span></span><span class="cap">${allAc ? 'all passed' : 'passed'}</span>`;
    const stat = (icon, k, v) => (v ? `<span class="stat" title="${k}">${icon}<span class="v">${v}</span></span>` : '');
    const cls = allAc ? 'ok' : judged.length && !S.busy && ac < judged.length ? 'bad' : '';
    return `<section class="summary ${cls}">
      <div class="score">${score}</div>
      <div class="stats">${stat(ICON.clock, 'Max time', fmtTime(maxT))}${stat(ICON.chip, 'Peak memory', maxM ? fmtMem(maxM) : '')}</div>
      <div class="segs">${segs}</div>
    </section>`;
  }

  function isCollapsed(t, r) {
    if (t.id in toggled) return !toggled[t.id];
    return !!(S.autoCollapse && r && r.verdict === 'AC');
  }

  function testsView() {
    const tests = S.problem.tests;
    const open = tests.some((t) => !isCollapsed(t, S.results[t.id]));
    const fold = tests.length
      ? `<span class="grow"></span><button class="ib sm" data-act="toggleAll" title="${open ? 'Collapse all' : 'Expand all'}">${open ? ICON.foldAll : ICON.unfoldAll}</button>`
      : '';
    const head = `<div class="section-label"><span>Testcases</span><span class="count">${tests.length}</span>${fold}</div>`;
    if (!tests.length) return head + `<div class="hint center">No testcases yet. Click <b>Test</b> to add one, or send the problem from Competitive Companion.</div>`;
    return head + `<div class="tests">${tests.map(card).join('')}</div>`;
  }

  function card(t, i) {
    const r = S.results[t.id];
    const v = r ? r.verdict : '';
    const col = isCollapsed(t, r);
    const showMeta = r && r.timeMs != null && !['PENDING', 'RUNNING', 'CE', 'SKIP'].includes(v);
    const meta = showMeta
      ? `<span class="metric">${fmtTime(r.timeMs)}</span>${r.memKB ? `<span class="metric">${fmtMem(r.memKB)}</span>` : ''}`
      : '';
    return `<section class="card ${v ? 'v-' + esc(v) : ''} ${col ? 'collapsed' : ''}" data-id="${esc(t.id)}" id="t-${esc(t.id)}">
      <div class="card-head" data-act="toggle">
        <span class="chev">${ICON.chevron}</span>
        <span class="tname">Test ${i + 1}</span>
        ${t.sample ? '' : '<span class="tag" title="Added by you">custom</span>'}
        ${v ? pill(v) : ''}
        <span class="grow"></span>
        <span class="metrics">${meta}</span>
        <span class="row-actions">
          <button class="ib" data-act="runOne" title="Run only this test">${ICON.play}</button>
          <button class="ib" data-act="deleteTest" title="Delete this test">${ICON.trash}</button>
        </span>
      </div>
      ${col ? '' : cardBody(t, r)}
    </section>`;
  }

  function field(label, name, t) {
    const inter = !!S.interactorFile;
    if (inter) label = name === 'input' ? 'Interactor input' : 'Answer';
    const ph = inter ? (name === 'input' ? 'given to the interactor, e.g. the hidden number' : 'optional') : name === 'input' ? 'stdin' : 'empty: just run';
    return `<div class="fld"><div class="lbl"><span>${label}</span>
        <button class="ib sm" data-act="copyTest" data-field="${name}" title="Copy">${ICON.copy}</button></div>
      <textarea data-key="${name}-${esc(t.id)}" data-field="${name}" spellcheck="false" rows="1" ${t.big ? 'readonly title="Too large to edit here"' : ''}
        placeholder="${ph}">${esc(t[name])}</textarea></div>`;
  }

  /** Same text apart from trailing spaces and blank lines at the end. */
  function sameText(a, b) {
    const norm = (x) => String(x || '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\s+$/, '');
    return norm(a) === norm(b);
  }

  function outputLines(text, diff) {
    if (!text) return '<span class="none">(no output)</span>';
    const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
    const bad = new Set(diff || []);
    let html = lines.map((l, i) => `<span class="ln${bad.has(i) ? ' bad' : ''}">${esc(l) || ' '}</span>`).join('');
    const missing = [...bad].filter((i) => i >= lines.length).length;
    if (missing) html += `<span class="ln bad missing">${missing} line${missing > 1 ? 's' : ''} missing</span>`;
    return html;
  }

  /** The conversation of an interactive test: → lines your program printed, ← the interactor's. */
  function transcriptLines(text) {
    if (!text) return '<span class="none">(nothing was said)</span>';
    return text
      .split('\n')
      .map((l) => {
        const dir = l.startsWith('> ') ? 'you' : l.startsWith('< ') ? 'jury' : 'more';
        const body = dir === 'more' ? l : l.slice(2);
        return `<span class="ln tx-${dir}"><b>${dir === 'you' ? '→' : dir === 'jury' ? '←' : ''}</b>${esc(body) || ' '}</span>`;
      })
      .join('');
  }

  function cardBody(t, r) {
    let html = `<div class="card-body"><div class="io">${field('Input', 'input', t)}${field('Expected', 'output', t)}</div>`;
    if (r && r.message) html += `<div class="note n-${esc(r.verdict)}">${esc(r.message)}</div>`;
    if (r && r.transcript !== undefined && ['AC', 'WA', 'TLE', 'RE', 'MLE', 'OLE'].includes(r.verdict)) {
      html += `<div class="lbl"><span>Interaction</span><em class="tx-key"><b>→</b>yours <b>←</b>interactor</em>
          <button class="ib sm" data-act="copyOutput" title="Copy what your program printed">${ICON.copy}</button></div>
        <pre class="out tx">${transcriptLines(r.transcript)}</pre>`;
    } else if (r && ['AC', 'WA', 'RAN', 'TLE', 'RE', 'MLE', 'OLE'].includes(r.verdict)) {
      const canUse = r.verdict === 'WA' || r.verdict === 'RAN';
      const copy = `<button class="ib sm" data-act="copyOutput" title="Copy your output">${ICON.copy}</button>`;
      if (r.verdict === 'AC' && r.stdout && sameText(r.stdout, t.output)) {
        // Identical to the expected output: one line instead of a second copy of it.
        html += `<div class="lbl same"><span>Your output</span><em>${ICON.check}same as expected</em>${copy}</div>`;
      } else {
        html += `<div class="lbl"><span>Your output</span>
            ${canUse ? `<button class="ib sm" data-act="useOutput" title="Use this as the expected output">${ICON.use}</button>` : ''}${copy}</div>
          <pre class="out">${outputLines(r.stdout, r.verdict === 'WA' ? r.diff : null)}</pre>`;
      }
    }
    if (r && r.stderr) {
      html += `<details class="dbg" ${r.verdict === 'RE' || r.verdict === 'RAN' || r.verdict === 'WA' ? 'open' : ''}>
        <summary><span class="dbg-dot"></span>Debug output <span class="muted">stderr</span></summary><pre>${esc(r.stderr)}</pre></details>`;
    }
    return html + '</div>';
  }

  /** Whether CP Forge Submit is connected (Import and Submit through the browser); click for setup. */
  function browserLink(on) {
    const title = on ? 'CP Forge Submit is connected: Import and Submit work through your browser' : 'CP Forge Submit is not connected. Click to set it up';
    return `<a href="#" class="blink" data-act="browserHelp" title="${title}"><span class="led ${on ? 'on' : 'idle'}"></span>Browser</a>`;
  }

  function footer() {
    const sv = S.server;
    return `<footer class="footer">${
      sv.listening
        ? `<span class="led on"></span><span>Companion</span><span class="port">:${Number(sv.port)}</span>${browserLink(Number(sv.browsers) > 0)}`
        : `<span class="led off"></span><span class="ferr">${esc(sv.error || 'Not listening')}</span><a href="#" data-act="serverHelp">Fix</a>`
    }<span class="grow"></span><a href="#" data-act="doctor" title="Check compilers and setup">Doctor</a>
      <div class="credit">Created by <a href="#" data-act="openAuthor" title="nihansakib.com">Nihan Sakib</a></div></footer>`;
  }

  // ---------------------------------------------------------------- create / edit problem form

  /** Same rule as the extension: "A. Watermelon" -> "A_Watermelon". */
  function sanitizeName(name) {
    return String(name)
      .normalize('NFKD')
      .replace(/[^\w]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 80);
  }

  function openForm(mode, focusKey) {
    const m = S.meta;
    if (mode === 'edit' && S.file) {
      const p = S.problem;
      form = {
        mode,
        error: '',
        data: { name: p.name, group: p.group || '', url: p.url || '', timeLimit: p.timeLimit ?? '', memoryLimit: p.memoryLimit ?? '', checker: S.checker },
      };
    } else {
      form = {
        mode: 'create',
        error: '',
        importing: false,
        importNote: null,
        data: {
          site: (m.sites || []).some((s) => s.id === lastSite) ? lastSite : 'codeforces',
          query: '',
          name: '',
          group: '',
          url: '',
          language: m.defaultLanguage,
          // Where the file goes: the current problem's folder, or cpforge.problemsFolder.
          folder: m.folder || '',
          timeLimit: m.timeLimit,
          memoryLimit: 256,
          checker: m.checker,
          tests: [{ input: '', output: '' }],
        },
      };
    }
    persist();
    render();
    (document.scrollingElement || document.documentElement).scrollTop = 0;
    const first = /** @type {HTMLInputElement|null} */ (app.querySelector(`[data-key="f-${focusKey === 'query' ? 'query' : 'name'}"]`));
    if (first) first.focus();
  }

  /** Site of a pasted link ("https://atcoder.jp/…" or "atcoder.jp/…"), or null for an ID. */
  function siteForQuery(q) {
    q = String(q || '').trim();
    if (!/^https?:\/\//i.test(q) && !/^[\w-]+(\.[\w-]+)+\/\S*$/.test(q)) return null;
    let host;
    try {
      host = new URL(/^https?:\/\//i.test(q) ? q : 'https://' + q).hostname.toLowerCase().replace(/^www\./, '');
    } catch (_) {
      return null;
    }
    const s = (S.meta.sites || []).find((x) => x.hosts.some((d) => host === d || host.endsWith('.' + d)));
    return s ? s.id : null;
  }

  function importGroup(d) {
    const sites = S.meta.sites || [];
    const site = sites.find((s) => s.id === d.site) || sites[0];
    if (!site) return '';
    const opt = (s) => `<option value="${esc(s.id)}" ${s.id === site.id ? 'selected' : ''}>${esc(s.name)}</option>`;
    const browser = site.mode === 'browser';
    const n = form.importNote;
    const more = n && n.action === 'browserHelp' ? ` <a href="#" data-act="browserHelp">Set up CP Forge Submit</a>` : '';
    const note = n ? `<div class="note ${n.kind === 'ok' ? 'n-AC' : n.kind === 'err' ? 'n-WA' : ''}"><span>${esc(n.text)}${more}</span></div>` : '';
    const busy = !!form.importing;
    return fgroup(
      'Import from a site',
      `<div class="import-row">
        <select data-form="site" data-key="f-site" title="Site" aria-label="Site">
          <optgroup label="Imports name, limits &amp; samples">${sites.filter((s) => s.mode !== 'browser').map(opt).join('')}</optgroup>
          <optgroup label="Opens in your browser">${sites.filter((s) => s.mode === 'browser').map(opt).join('')}</optgroup>
        </select>
        <input type="text" class="text" data-form="query" data-key="f-query" value="${esc(d.query)}" placeholder="${esc(site.example)}" aria-label="Problem link or ID" spellcheck="false" autocomplete="off">
        <button class="btn soft" data-act="formImport" ${busy ? 'disabled' : ''} title="${browser ? 'Open the problem in your browser' : 'Fill in the name, limits and samples'}">${busy ? '<span class="spinner"></span>' : browser ? ICON.ext : ICON.download}<span>${browser ? 'Open' : 'Import'}</span></button>
      </div>
      ${note}`,
      '',
      'import',
    );
  }

  function formLang() {
    const langs = S.meta.languages;
    return langs.find((l) => l.id === form.data.language) || langs[0];
  }

  function pathPreview() {
    const d = form.data;
    const folder = String(d.folder || '').replace(/[\\/]+$/, '');
    const base = sanitizeName(d.name) || 'problem';
    return `${folder ? folder + '/' : ''}${base}${formLang().ext}`;
  }

  function fgroup(title, body, extra = '', cls = '') {
    return `<section class="fgroup ${cls}"><div class="fgroup-title">${title}${extra}</div>${body}</section>`;
  }

  function finput(label, key, value, placeholder, opts = {}) {
    return `<label class="ffield">
      <span class="fl">${label}${opts.required ? ' <em>*</em>' : ''}</span>
      <input type="${opts.type || 'text'}" class="text" data-form="${key}" data-key="f-${key}" value="${esc(value)}" placeholder="${esc(placeholder)}"
        ${opts.min != null ? `min="${opts.min}"` : ''} ${opts.step ? `step="${opts.step}"` : ''} spellcheck="false" autocomplete="off">
      ${opts.suffix ? `<span class="affix">${opts.suffix}</span>` : ''}
    </label>`;
  }

  function checkerSelect(value) {
    const opt = (v, label) => `<option value="${v}" ${value === v ? 'selected' : ''}>${esc(label)}</option>`;
    return `<label class="ffield"><span class="fl">Checker</span>
      <select data-form="checker" data-key="f-checker">
        ${opt('token', 'Tokens (like most judges)')}${opt('nocase', 'Tokens, any case (YES = yes)')}${opt('exact', 'Exact lines')}${opt('float', `Float ±${S.epsilon ?? 1e-6}`)}${opt('custom', 'Custom checker (many correct answers)')}
      </select></label>`;
  }

  function formView() {
    const d = form.data;
    const create = form.mode === 'create';
    const m = S.meta;

    let langSelect = '';
    let testsGroup = '';
    if (create) {
      const langOpts = m.languages.map((l) => `<option value="${esc(l.id)}" ${l.id === d.language ? 'selected' : ''}>${esc(l.name)}  (${esc(l.ext)})</option>`).join('');
      langSelect = `<label class="ffield"><span class="fl">Language</span><select data-form="language" data-key="f-language">${langOpts}</select></label>`;
      const tests = d.tests
        .map(
          (t, i) => `<div class="ftest">
            <div class="ftest-head"><span>Sample ${i + 1}</span><button class="ib sm" data-act="formDelTest" data-index="${i}" title="Remove">${ICON.trash}</button></div>
            <div class="ftest-grid">
              <label><span class="fl">Input</span><textarea rows="2" spellcheck="false" data-ftest="${i}" data-ffield="input" data-key="f-t${i}-in" placeholder="stdin">${esc(t.input)}</textarea></label>
              <label><span class="fl">Expected output</span><textarea rows="2" spellcheck="false" data-ftest="${i}" data-ffield="output" data-key="f-t${i}-out" placeholder="optional">${esc(t.output)}</textarea></label>
            </div>
          </div>`,
        )
        .join('');
      testsGroup = fgroup(
        'Testcases',
        `${tests || '<p class="hint">No testcases. You can add them later too.</p>'}
        <button class="btn wide dashed" data-act="formAddTest">${ICON.plus}<span>Add testcase</span></button>`,
        `<span class="count">${d.tests.length}</span>`,
      );
    }

    // While an import is under way the problem is about to be created from it: no half-filled one first.
    const ready = String(d.name || '').trim().length > 0 && !form.busy && !form.importing;
    return `<main class="wrap form">
      <div class="form-head">
        <button class="ib" data-act="formCancel" title="Back">${ICON.back}</button>
        <div class="form-titles">
          <div class="eyebrow"><span class="mark"></span>${create ? 'New problem' : 'Problem settings'}</div>
          <h2>${create ? 'Create problem' : esc(d.name || 'Untitled')}</h2>
        </div>
      </div>
      ${create ? importGroup(d) : ''}
      ${fgroup(
        'Problem',
        `${finput('Name', 'name', d.name, 'A. Watermelon', { required: true })}
        ${finput('Contest', 'group', d.group, 'Codeforces Round 999 (Div. 2)')}
        ${finput('Link', 'url', d.url, 'https://codeforces.com/problemset/problem/4/A', { type: 'url' })}
        ${langSelect}`,
      )}
      ${fgroup(
        'Limits &amp; checking',
        `<div class="two">
          ${finput('Time limit', 'timeLimit', d.timeLimit, String(S.meta.timeLimit), { type: 'number', min: 50, step: 100, suffix: 'ms' })}
          ${finput('Memory limit', 'memoryLimit', d.memoryLimit, 'none', { type: 'number', min: 1, step: 64, suffix: 'MB' })}
        </div>
        ${checkerSelect(d.checker)}`,
      )}
      ${testsGroup}
      ${form.error ? `<div class="note n-WA">${esc(form.error)}</div>` : ''}
      <div class="form-actions">
        <button class="btn primary grow" data-act="formSubmit" ${ready ? '' : 'disabled'}>
          ${form.busy ? '<span class="spinner"></span>' : ICON.check}<span>${create ? 'Create problem' : 'Save changes'}</span></button>
        <button class="btn" data-act="formCancel">Cancel</button>
      </div>
      ${create ? `<p class="hint path-preview">${ICON.file}<span>Creates <code data-preview>${esc(pathPreview())}</code></span></p>` : ''}
    </main>`;
  }

  /** Update the bits that depend on the name without re-rendering (keeps IME typing smooth). */
  function syncFormBits() {
    const d = form.data;
    const pv = app.querySelector('[data-preview]');
    if (pv) pv.textContent = pathPreview();
    const submit = /** @type {HTMLButtonElement|null} */ (app.querySelector('[data-act="formSubmit"]'));
    if (submit) submit.disabled = !String(d.name || '').trim() || !!form.busy || !!form.importing;
  }

  // ---------------------------------------------------------------- events

  /**
   * Fits a textarea to its text (at most ~14 lines, then it scrolls). The newline that ends almost
   * every test would show as an empty last line; it is hidden unless you are typing in the box.
   */
  function autosize(t) {
    t.style.height = 'auto';
    let h = t.scrollHeight;
    if (document.activeElement !== t && /\n$/.test(t.value) && t.value.length > 1) h -= parseFloat(getComputedStyle(t).lineHeight) || 18;
    t.style.height = Math.min(h + 2, 240) + 'px';
  }

  /** Send any pending edits right away (before running). */
  function flush() {
    for (const k of Object.keys(pending)) {
      clearTimeout(pending[k].timer);
      vscode.postMessage(pending[k].msg);
      delete pending[k];
    }
  }

  for (const ev of ['focusin', 'focusout']) {
    app.addEventListener(ev, (e) => {
      const t = /** @type {HTMLElement} */ (e.target);
      if (t.tagName === 'TEXTAREA') setTimeout(() => autosize(/** @type {HTMLTextAreaElement} */ (t)), 0);
    });
  }

  app.addEventListener('click', (e) => {
    const el = /** @type {HTMLElement} */ (e.target).closest('[data-act]');
    if (!el) return;
    if (el.tagName === 'A' || el.tagName === 'BUTTON') e.preventDefault();
    const cardEl = el.closest('[data-id]');
    const id = cardEl ? /** @type {HTMLElement} */ (cardEl).dataset.id : undefined;
    const act = /** @type {HTMLElement} */ (el).dataset.act;
    switch (act) {
      case 'openCreate':
        openForm('create');
        return;
      case 'openEdit':
        if (S.file) openForm('edit');
        return;
      case 'formCancel':
        form = null;
        persist();
        render();
        return;
      case 'formSubmit': {
        if (!form || form.busy || form.importing || !String(form.data.name || '').trim()) return;
        form.busy = true;
        form.error = '';
        post(form.mode === 'create' ? 'createProblem' : 'updateProblem', { form: Object.assign({}, form.data) });
        render();
        return;
      }
      case 'openProblem':
        post('openProblem', { file: /** @type {HTMLElement} */ (el).dataset.file });
        return;
      case 'formImport': {
        if (!form || form.importing) return;
        const q = String(form.data.query || '').trim();
        if (!q) {
          form.importNote = { kind: 'err', text: 'Paste a problem link or type its ID.' };
          render();
          const qi = /** @type {HTMLInputElement|null} */ (app.querySelector('[data-key="f-query"]'));
          if (qi) qi.focus();
          return;
        }
        form.importing = true;
        form.importNote = null;
        post('importProblem', { site: form.data.site, query: q });
        persist();
        render();
        return;
      }
      case 'formAddTest': {
        form.data.tests.push({ input: '', output: '' });
        persist();
        render();
        const n = form.data.tests.length - 1;
        const ta = /** @type {HTMLTextAreaElement|null} */ (app.querySelector(`[data-key="f-t${n}-in"]`));
        if (ta) ta.focus();
        return;
      }
      case 'formDelTest':
        form.data.tests.splice(Number(/** @type {HTMLElement} */ (el).dataset.index), 1);
        persist();
        render();
        return;
      case 'toggle': {
        const t = S.problem.tests.find((x) => x.id === id);
        if (!t) return;
        toggled[t.id] = isCollapsed(t, S.results[t.id]);
        persist();
        render();
        return;
      }
      case 'toggleAll': {
        const tests = S.problem.tests;
        const expand = !tests.some((x) => !isCollapsed(x, S.results[x.id]));
        for (const x of tests) toggled[x.id] = expand;
        persist();
        render();
        return;
      }
      case 'jump': {
        const target = /** @type {HTMLElement} */ (el).dataset.target;
        toggled[target] = true;
        persist();
        render();
        const node = document.getElementById('t-' + target);
        if (node) node.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      case 'copyTest':
        post('copyTest', { id, field: /** @type {HTMLElement} */ (el).dataset.field });
        return;
      case 'runAll':
      case 'runOne':
        flush();
        post(act, { id });
        return;
      default:
        post(act, { id });
    }
  });

  app.addEventListener('input', (e) => {
    const t = /** @type {HTMLTextAreaElement} */ (e.target);
    if (form) {
      const fi = /** @type {HTMLInputElement} */ (/** @type {unknown} */ (t));
      if (fi.dataset.form && fi.type !== 'radio' && fi.type !== 'checkbox' && fi.tagName !== 'SELECT') {
        form.data[fi.dataset.form] = fi.value;
        if (fi.dataset.form === 'query') {
          // A pasted link picks its site.
          const site = siteForQuery(fi.value);
          if (site && site !== form.data.site) {
            form.data.site = lastSite = site;
            form.importNote = null;
            persist();
            render();
            return;
          }
        }
        syncFormBits();
        persist();
      } else if (t.dataset.ftest !== undefined) {
        const test = form.data.tests[Number(t.dataset.ftest)];
        if (test) test[t.dataset.ffield] = t.value;
        autosize(t);
        persist();
      }
      return;
    }
    if (t.tagName !== 'TEXTAREA' || !t.dataset.field) return;
    autosize(t);
    const cardEl = t.closest('[data-id]');
    if (!cardEl) return;
    const id = /** @type {HTMLElement} */ (cardEl).dataset.id;
    const fieldName = t.dataset.field;
    const test = S.problem.tests.find((x) => x.id === id);
    if (test) test[fieldName] = t.value;
    const key = id + fieldName;
    if (pending[key]) clearTimeout(pending[key].timer);
    const msg = { type: 'updateTest', id, field: fieldName, value: t.value };
    pending[key] = {
      msg,
      timer: setTimeout(() => {
        delete pending[key];
        vscode.postMessage(msg);
      }, 300),
    };
  });

  app.addEventListener('change', (e) => {
    const el = /** @type {HTMLInputElement} */ (e.target);
    if (form && el.dataset.form && (el.type === 'radio' || el.type === 'checkbox' || el.tagName === 'SELECT')) {
      form.data[el.dataset.form] = el.type === 'checkbox' ? el.checked : el.value;
      if (el.dataset.form === 'site') {
        lastSite = el.value;
        form.importNote = null;
      }
      persist();
      render(); // language / site change other parts of the form
      return;
    }
    switch (el.dataset.change) {
      case 'checker':
        post('setChecker', { mode: el.value });
        break;
      case 'tl':
        post('setTimeLimit', { ms: Number(el.value) });
        break;
      case 'sanitize':
        post('setSanitize', { on: el.checked });
        break;
    }
  });

  document.addEventListener('keydown', (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && form && target.dataset && target.dataset.form === 'query') {
      e.preventDefault();
      const b = /** @type {HTMLButtonElement|null} */ (app.querySelector('[data-act="formImport"]'));
      if (b && !b.disabled) b.click();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (form) {
        const b = /** @type {HTMLButtonElement|null} */ (app.querySelector('[data-act="formSubmit"]'));
        if (b && !b.disabled) b.click();
        return;
      }
      flush();
      post('runAll');
    } else if (e.key === 'Escape' && form) {
      form = null;
      persist();
      render();
    }
  });

  post('ready');
})();
