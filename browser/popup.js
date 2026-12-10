// CP Forge Submit popup: is VS Code reachable, and how did the last submission go.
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
    $('conn').className = `card ${r.connected ? 'ok' : 'bad'}`;
    $('conn-text').textContent = r.connected
      ? `Connected to VS Code (CP Forge ${r.version || ''}, port ${r.port})`.replace('  ', ' ')
      : `VS Code is not reachable on port ${r.port}. Open VS Code with CP Forge.`;
    showLast(r.last);
  });

  $('port').addEventListener('change', () => {
    chrome.runtime.sendMessage({ type: 'set-port', port: $('port').value }, () => location.reload());
  });
})();
