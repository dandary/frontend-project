import { mkdir, writeFile } from 'node:fs/promises';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import { TARGET_URL, REPORTS_DIR, CHROME_PATH } from './config.mjs';

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const LABELS = {
  performance: 'Производительность',
  accessibility: 'Доступность',
  'best-practices': 'Лучшие практики',
  seo: 'SEO',
};

async function runAudit(chrome, formFactor) {
  const flags = {
    port: chrome.port,
    output: ['html', 'json'],
    onlyCategories: CATEGORIES,
    logLevel: 'error',
  };
  const config = formFactor === 'desktop' ? desktopConfig : undefined;
  const result = await lighthouse(TARGET_URL, flags, config);
  const [html, json] = result.report;
  await writeFile(new URL(`lighthouse-${formFactor}.html`, REPORTS_DIR), html);
  await writeFile(new URL(`lighthouse-${formFactor}.json`, REPORTS_DIR), json);
  return result.lhr;
}

function failedAudits(lhr, category) {
  return lhr.categories[category].auditRefs
    .map((ref) => lhr.audits[ref.id])
    .filter((audit) => audit.score !== null && audit.score < 0.9 && audit.scoreDisplayMode !== 'informative'
      && audit.scoreDisplayMode !== 'notApplicable' && audit.scoreDisplayMode !== 'manual')
    .map((audit) => `  - \`${audit.id}\` — ${audit.title}${audit.displayValue ? ` (${audit.displayValue})` : ''}`);
}

await mkdir(REPORTS_DIR, { recursive: true });
const chrome = await chromeLauncher.launch({
  chromePath: CHROME_PATH,
  chromeFlags: ['--headless=new', '--no-sandbox'],
});

try {
  const results = {};
  for (const formFactor of ['mobile', 'desktop']) {
    // Последовательно: параллельные прогоны искажают метрики производительности.
    // eslint-disable-next-line no-await-in-loop
    results[formFactor] = await runAudit(chrome, formFactor);
  }

  const rows = CATEGORIES.map((c) => {
    const score = (ff) => Math.round(results[ff].categories[c].score * 100);
    return `| ${LABELS[c]} | ${score('mobile')} | ${score('desktop')} |`;
  });
  const details = CATEGORIES.flatMap((c) => {
    const items = failedAudits(results.mobile, c);
    return items.length ? [`- **${LABELS[c]}** (mobile):`, ...items] : [];
  });

  const summary = [
    '# Lighthouse: сводка',
    '',
    `Страница: ${TARGET_URL}`,
    `Дата прогона: ${new Date().toISOString().slice(0, 10)}, Lighthouse ${results.mobile.lighthouseVersion}`,
    '',
    '| Категория | Mobile | Desktop |',
    '|---|---|---|',
    ...rows,
    '',
    '## Проверки с оценкой ниже 90 (mobile)',
    '',
    ...(details.length ? details : ['Нет.']),
    '',
    'Полные отчёты: `lighthouse-mobile.html`, `lighthouse-desktop.html`.',
    '',
  ].join('\n');

  await writeFile(new URL('lighthouse-summary.md', REPORTS_DIR), summary);
  console.log(summary);
} finally {
  await chrome.kill();
}
