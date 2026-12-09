import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { TARGET_URL, REPORTS_DIR, CHROME_PATH } from './config.mjs';

// Проверяем страницу в двух размерах экрана: часть проблем видна только на мобильном.
const VIEWPORTS = {
  desktop: { width: 1280, height: 900 },
  mobile: { width: 375, height: 812 },
};
const IMPACT_ORDER = ['critical', 'serious', 'moderate', 'minor'];
const IMPACT_RU = {
  critical: 'критичный', serious: 'серьёзный', moderate: 'средний', minor: 'низкий',
};

async function scan(browser, name, viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.goto(TARGET_URL, { waitUntil: 'networkidle' });
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  await context.close();
  return { name, violations: results.violations, passes: results.passes.length };
}

function describe(violation) {
  const targets = violation.nodes.slice(0, 3).map((n) => `\`${n.target.join(' ')}\``).join(', ');
  const more = violation.nodes.length > 3 ? ` и ещё ${violation.nodes.length - 3}` : '';
  return `| ${IMPACT_RU[violation.impact] ?? violation.impact} | \`${violation.id}\` | ${violation.help} | ${violation.nodes.length} | ${targets}${more} |`;
}

await mkdir(REPORTS_DIR, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME_PATH });

try {
  const scans = [];
  for (const [name, viewport] of Object.entries(VIEWPORTS)) {
    // eslint-disable-next-line no-await-in-loop
    scans.push(await scan(browser, name, viewport));
  }
  await writeFile(new URL('axe-results.json', REPORTS_DIR), JSON.stringify(scans, null, 2));

  const sections = scans.flatMap(({ name, violations, passes }) => {
    const sorted = [...violations].sort((a, b) => IMPACT_ORDER.indexOf(a.impact) - IMPACT_ORDER.indexOf(b.impact));
    return [
      `## ${name} (${VIEWPORTS[name].width}×${VIEWPORTS[name].height})`,
      '',
      `Пройдено правил: ${passes}, нарушений: ${violations.length}.`,
      '',
      ...(sorted.length
        ? ['| Важность | Правило | Описание | Элементов | Примеры |', '|---|---|---|---|---|', ...sorted.map(describe)]
        : ['Нарушений не найдено.']),
      '',
    ];
  });

  const summary = [
    '# axe-core: сводка',
    '',
    `Страница: ${TARGET_URL}`,
    `Дата прогона: ${new Date().toISOString().slice(0, 10)}; правила WCAG 2.1 A/AA и best practices.`,
    '',
    ...sections,
  ].join('\n');

  await writeFile(new URL('axe-summary.md', REPORTS_DIR), summary);
  console.log(summary);
} finally {
  await browser.close();
}
