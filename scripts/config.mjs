// Объект аудита и общие настройки.
export const TARGET_URL = process.env.TARGET_URL ?? 'https://dandary.github.io/arcane-forge-dnd/';
export const REPORTS_DIR = new URL('../reports/', import.meta.url);
// Локально можно указать установленный Chrome: CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe"
export const CHROME_PATH = process.env.CHROME_PATH;
