// CP Forge Submit popup: is VS Code reachable, send this page's problem (or its contest), and how
// did the last submission go.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const COLORS = { AC: '#1e8e5a', WA: '#c0392b', TLE: '#b7791f', MLE: '#9b59b6', CE: '#c0392b', RE: '#d35400' };

  function short(verdict) {
    const v = String(verdict || '').toLowerCase();
    if (/^(accepted|ac)\b|pretests passed/.test(v)) return 'AC';
    if (/wrong answer|^wa\b/.test(v)) return 'WA';
    if (/time limit|^tle\b/.test(v)) return 'TLE';
    if (/memory limit|^mle\b/.test(v)) return 'MLE';
    if (/compil|^ce\b/.test(v)) return 'CE';
    if (/runtime|^re\b/.test(v)) return 'RE';
    return '';
  }

  function ago(t) {
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return `${s} s ago`;
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    return `${Math.round(s / 3600)} h ago`;
  }

  function showLast(last) {
    if (!last) return;
    $('last').hidden = false;
    const problem = last.problem ? last.problem.index ? `${last.problem.contest || ''}${last.problem.index}` : last.problem.task || last.problem.id || '' : '';
    const site = { codeforces: 'Codeforces', atcoder: 'AtCoder', cses: 'CSES' }[last.site] || last.site || '';
    const s = last.status === 'final' ? short(last.verdict) : last.status === 'error' || last.status === 'manual' ? '!' : '…';
    $('last-badge').textContent = s || '?';
    $('last-badge').style.background = COLORS[s] || (s === '!' ? '#c0392b' : '#5b4bd6');
    $('last-text').textContent = last.status === 'final' ? last.verdict : last.message || (last.status === 'judging' ? last.verdict || 'Judging…' : 'Submitting…');
    $('last-meta').textContent = [site, problem, last.time, last.memory, last.at ? ago(last.at) : ''].filter(Boolean).join(' · ');
    if (last.url && /^https:\/\//.test(last.url)) {
      $('last-link').hidden = false;
      $('last-link').onclick = (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: last.url });
      };
    }
  }

  chrome.runtime.sendMessage({ type: 'popup-status' }, (r) => {
    if (!r || !r.ok) {
      $('conn').className = 'card bad';
      $('conn-text').textContent = (r && r.error) || 'Could not check VS Code.';
      return;
    }
    $('port').value = r.port;
    $('show-button').checked = !r.hideButton;
    if (r.shortcut) $('key').textContent = r.shortcut;
    showPage(r.connected);
    $('conn').className = `card ${r.connected ? 'ok' : 'bad'}`;
    $('conn-text').textContent = r.connected
      ? `Connected to VS Code (CP Forge ${r.version || ''}, port ${r.port})`.replace('  ', ' ')
      : `VS Code is not reachable on port ${r.port}. Open VS Code with CP Forge.`;
    showLast(r.last);
  });

  /** "This page": a problem or a contest the content script recognises in the active tab. */
  function showPage(connected) {
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (!tab || tab.id === undefined) return;
      chrome.tabs.sendMessage(tab.id, { type: 'cpforge-info' }, (info) => {
        if (chrome.runtime.lastError || !info || !info.kind) return;
        $('page').hidden = false;
        $('page-title').textContent = info.title || '';
        const problem = $('send-problem');
        const contest = $('send-contest');
        problem.hidden = info.kind !== 'problem';
        contest.hidden = !info.contest;
        if (info.kind === 'contest') {
          contest.textContent = info.count ? `Send all ${info.count} problems` : 'Send all problems';
          contest.className = 'primary';
        }
        if (!connected) {
          $('page-hint').textContent = 'Open VS Code with CP Forge first.';
          problem.disabled = contest.disabled = true;
        }
        const go = (what) => {
          chrome.tabs.sendMessage(tab.id, { type: 'cpforge-send', what }, () => window.close());
        };
        problem.onclick = () => go('problem');
        contest.onclick = () => go('contest');
      });
    });
  }

  $('show-button').addEventListener('change', () => {
    chrome.runtime.sendMessage({ type: 'set-hide-button', hide: !$('show-button').checked });
  });

  $('port').addEventListener('change', () => {
    chrome.runtime.sendMessage({ type: 'set-port', port: $('port').value }, () => location.reload());
  });
})();
