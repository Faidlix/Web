// 執行 node scripts/sync-plugins.mjs 同步 Blender 套件。來源見 data/plugin-sources.json，GitHub API 可使用 GITHUB_TOKEN。
import { readFile, writeFile } from 'node:fs/promises';

const dataPath = new URL('../data/plugins.json', import.meta.url);
const sourcesPath = new URL('../data/plugin-sources.json', import.meta.url);
const data = JSON.parse(await readFile(dataPath, 'utf8'));
const sources = JSON.parse(await readFile(sourcesPath, 'utf8'));
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Faidlix-portfolio-sync' };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

function compareVersions(left, right) {
  const a = String(left).split('.').map(Number), b = String(right).split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
  }
  return 0;
}

async function getText(url) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

const indexes = new Map();
for (const source of sources) {
  const plugin = data.plugins.find(item => item.id === source.id);
  if (!plugin) throw new Error('未登錄外掛 ' + source.id);
  const rawUrl = `https://raw.githubusercontent.com/${source.repo}/main/${source.path}`;
  if (!indexes.has(rawUrl)) indexes.set(rawUrl, JSON.parse(await getText(rawUrl)).data);
  const item = indexes.get(rawUrl).find(entry => entry.id === source.pluginId);
  if (!item) throw new Error('索引缺少 ' + source.pluginId);
  const download = new URL(item.archive_url, rawUrl);
  const version = item.version;
  const delta = compareVersions(version, plugin.version);
  if (delta < 0) continue;
  if (delta > 0) {
    const path = download.pathname.split('/').slice(4).join('/');
    const url = `https://api.github.com/repos/${source.repo}/commits?path=${encodeURIComponent(path)}&per_page=1`;
    const [release] = JSON.parse(await getText(url));
    if (!release) throw new Error('找不到發布紀錄 ' + path);
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date(release.commit.committer.date));
    const changes = release.commit.message.split('\n')[0];
    plugin.history.push({ version, date, changes });
  }
  plugin.version = version;
  plugin.blender = item.blender_version_min.replace(/\.0$/, '');
  plugin.download = download.href;
}
data.syncedAt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
await writeFile(dataPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
