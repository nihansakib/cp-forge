// Imports real problems from every site CP Forge reads directly, to notice when a site changes
// its page layout. Needs the internet. Run with: npm run test:sites
const path = require('path');
const { importProblem, BrowserNeeded } = require(path.join(__dirname, '..', 'out', 'sites'));

// [site, link or ID, expected name, minimum number of samples]
const CASES = [
  ['codeforces', '4A', 'A. Watermelon', 1],
  ['atcoder', 'abc300_a', 'A - N-choice question', 3],
  ['atcoder', 'abc001_1', 'A - 積雪深差', 3],
  ['codechef', 'FLOW001', 'Add Two Numbers', 1],
  ['cses', '1068', 'Weird Algorithm', 1],
  ['toph', 'add-them-up', 'Add Them Up', 1],
  ['kattis', 'different', 'A Different Problem', 1],
  ['timus', '1000', '1000. A+B Problem', 1],
  ['yukicoder', '3', 'No.3 ビットすごろく', 3],
  ['leetcode', 'two-sum', '1. Two Sum', 3],
  ['leetcode', '146', '146. LRU Cache', 1],
  ['baekjoon', '1000', '1000. A+B', 1],
];

(async () => {
  let failed = 0;
  for (const [site, query, name, minTests] of CASES) {
    try {
      const p = await importProblem(site, query);
      const problems = [];
      if (p.name !== name) problems.push(`name ${JSON.stringify(p.name)}`);
      if (p.tests.length < minTests) problems.push(`${p.tests.length} samples`);
      if (!p.timeLimit && site !== 'leetcode') problems.push('no time limit');
      if (p.tests.some((t) => !t.input.endsWith('\n') || !t.output.trim())) problems.push('an empty or unterminated sample');
      if (problems.length) {
        failed++;
        console.log(`  ✗ ${site} ${query}: ${problems.join(', ')}`);
      } else {
        console.log(`  ✓ ${site} ${query}: ${p.name} (${p.tests.length} samples, ${p.timeLimit} ms, ${p.memoryLimit ?? '?'} MB)`);
      }
    } catch (e) {
      if (e instanceof BrowserNeeded && e.reason === 'blocked') {
        console.log(`  - ${site} ${query}: blocked by a browser check right now (falls back to the browser)`);
      } else {
        failed++;
        console.log(`  ✗ ${site} ${query}: ${e.message}`);
      }
    }
  }
  console.log(failed ? `\n${failed} failed` : '\nall sites OK');
  process.exit(failed ? 1 : 0);
})();
