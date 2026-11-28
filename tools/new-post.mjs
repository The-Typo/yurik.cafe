#!/usr/bin/env node
/**
 * 交互式新建文章：src/content/posts/<年>/<slug>/index.md + frontmatter。
 *
 * 字段严格按 src/content.config.ts 的 posts schema 生成：
 *   title       必填
 *   date        必填，取本机当前时间与本机时区偏移
 *   updated     可选，脚手架不写，需要时自己补
 *   summary     可选（description / excerpt 是它的别名，这里只写 summary）
 *   categories  可选，一个分类；卡片上的 eyebrow、分类页都只认它
 *   tags        可选，字符串数组
 *   cover       可选，文章目录里的文件名
 *   coverAlt    可选，封面 alt
 *   author      可选，不写就用 site.author
 *   sticky      可选，置顶权重，越大越靠前
 *   draft       可选，默认 true
 *
 * 用法：
 *   bun run new
 *   node tools/new-post.mjs --title "标题" --slug my-post --yes
 *
 * 选项（给了就不再问，其余照常提问）：
 *   --title <文本>        标题
 *   --slug <文本>         目录名，决定 URL
 *   --date <时间>         可覆盖默认的“此刻”：2026-03-18 / "2026-03-18 09:00"
 *   --categories <文本>   分类，只能一个
 *   --tags <a,b>          标签
 *   --summary <文本>      摘要
 *   --cover <文件名>      文章目录里的封面文件名，如 cover.webp
 *   --cover-alt <文本>    封面 alt
 *   --author <文本>       作者
 *   --sticky <数字>       置顶权重
 *   --draft / --no-draft  是否草稿
 *   --yes                 全部采用默认值，不再提问
 *   --dry-run             只打印将要写入的内容
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const postsDir = path.join(root, 'src', 'content', 'posts');

/* ---------- 参数 ---------- */

const argv = process.argv.slice(2);

/** 取 --name value 或 --name=value */
function flag(name) {
  const inline = argv.find((arg) => arg.startsWith(`--${name}=`));
  if (inline) return inline.slice(name.length + 3);

  const index = argv.indexOf(`--${name}`);
  if (index === -1) return undefined;

  const next = argv[index + 1];
  return next && !next.startsWith('--') ? next : '';
}

const has = (name) => argv.includes(`--${name}`);

if (has('help') || has('h')) {
  const source = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
  const block = source.match(/\/\*\*([\s\S]*?)\*\//)[1];
  console.log(block.replace(/^ \* ?/gm, '').trim());
  process.exit(0);
}

const dryRun = has('dry-run');
const assumeYes = has('yes');

/* ---------- 站点配置 ---------- */

/** 从 src/lib/site.ts 里取作者名；不引 TS，免得上编译器 */
function siteConfig() {
  try {
    const text = fs.readFileSync(path.join(root, 'src', 'lib', 'site.ts'), 'utf8');
    const match = text.match(/\bauthor:\s*'([^']*)'/);
    return { author: match ? match[1] : '' };
  } catch {
    return { author: '' };
  }
}

const site = siteConfig();

/* ---------- 日期 ---------- */

const pad = (n, width = 2) => String(n).padStart(width, '0');

/**
 * 本机时区偏移，形如 +0800。
 * getTimezoneOffset() 返回的是「本地落后 UTC 多少分钟」，符号跟我们要的相反。
 */
function localOffset(date) {
  const offset = -date.getTimezoneOffset();
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  return `${sign}${pad(Math.floor(abs / 60))}${pad(abs % 60)}`;
}

/** 2026-03-18 09:00:00 +0800，取本机墙上时间与本机偏移 */
function formatDate(date) {
  const fields = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-');
  const time = [pad(date.getHours()), pad(date.getMinutes()), pad(date.getSeconds())].join(':');

  return `${fields} ${time} ${localOffset(date)}`;
}

/**
 * 解析 --date，按本机时区理解。
 * 接受 2026-03-18、2026-03-18 09:00、2026-03-18 09:00:00，以及带偏移的 ISO。
 */
function parseDate(input) {
  const text = input.trim();
  if (!text) return null;

  // 自带偏移或 Z 的，交给 Date 自己算
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    const instant = new Date(text.replace(' ', 'T'));
    return Number.isNaN(instant.getTime()) ? null : instant;
  }

  const match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!match) return null;

  const [, y, mo, d, h, mi, s] = match;
  const fields = [Number(y), Number(mo) - 1, Number(d), Number(h ?? 0), Number(mi ?? 0), Number(s ?? 0)];

  if (fields[1] < 0 || fields[1] > 11) return null;
  if (fields[3] > 23 || fields[4] > 59 || fields[5] > 59) return null;

  // 本地时间直接构造，Date 会按本机时区解释
  const instant = new Date(...fields);
  return Number.isNaN(instant.getTime()) ? null : instant;
}

/* ---------- slug ---------- */

/** 标题 → 目录名；纯中文会剩空串，让用户自己填 */
function slugify(title) {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** 目录名只接受小写字母、数字、点和连字符 */
const SLUG_RE = /^[a-z0-9][a-z0-9._-]*$/;

/* ---------- YAML ---------- */

/** 需要加引号的值：有首尾空格、冒号、井号，或起手就是 YAML 特殊符号 */
function yamlString(value) {
  const text = String(value);
  if (!text) return "''";
  if (/^\s|\s$/.test(text) || /[:#&*!|>'"%@`{}[\],]/.test(text) || /^[-?]/.test(text)) {
    return `'${text.replace(/'/g, "''")}'`;
  }
  return text;
}

/** 逗号或顿号分隔 → 去重 */
function splitList(input) {
  return [
    ...new Set(
      String(input)
        .split(/[,，、]/)
        .map((item) => item.trim())
        .filter(Boolean)
    ),
  ];
}

/* ---------- 交互 ---------- */

const rl = process.stdin.isTTY
  ? readline.createInterface({ input: process.stdin, output: process.stdout })
  : null;

rl?.on('SIGINT', () => {
  console.log('\n已取消');
  process.exit(130);
});

/** 能提问吗；管道或 CI 里一律走默认值 */
const interactive = Boolean(rl) && !assumeYes;

/** 问一个问题；有默认值时回车即可 */
async function ask(label, fallback = '') {
  if (!interactive) return fallback;

  const hint = fallback ? ` [${fallback}]` : '';
  try {
    const answer = (await rl.question(`${label}${hint}: `)).trim();
    return answer || fallback;
  } catch {
    // Ctrl-D
    console.log('\n已取消');
    process.exit(130);
  }
}

/** 反复问到答案可用为止；非交互模式下只校验一次 */
async function askValid(label, fallback, check) {
  for (;;) {
    const answer = await ask(label, fallback);
    const problem = check(answer);
    if (!problem) return answer;

    if (!interactive) {
      console.error(`\n${problem}`);
      process.exit(1);
    }
    console.log(`  ${problem}`);
  }
}

// 时间默认取此刻，不打扰用户；--date 才需要解析
const instant = flag('date') ? parseDate(flag('date')) : new Date();
if (!instant) {
  console.error(`\n看不懂 --date "${flag('date')}"，试试 2026-03-18 或 2026-03-18 09:00`);
  process.exit(1);
}

const date = formatDate(instant);
const year = String(instant.getFullYear());

if (interactive) {
  console.log(`新建文章（${site.author ? `作者 ${site.author}，` : ''}时间 ${date}）`);
  console.log('回车采用方括号里的默认值，Ctrl-C 取消。\n');
}

const title = await askValid('标题', flag('title') ?? '', (value) =>
  value ? null : '标题不能为空，用 --title 指定'
);

const slug = await askValid('目录名（URL 用）', flag('slug') ?? slugify(title), (value) => {
  if (!value) return '目录名不能为空，中文标题请用 --slug 起一个英文名';
  if (!SLUG_RE.test(value)) return '只能用 a-z、0-9、点、连字符，且以字母或数字开头';
  return null;
});

// 目录名定下来才能查重
const dir = path.join(postsDir, year, slug);
if (fs.existsSync(dir)) {
  console.error(`\n${path.relative(root, dir)} 已存在，换一个目录名吧`);
  process.exit(1);
}

const category = (await ask('分类（只能一个）', flag('categories') ?? flag('category') ?? '')).trim();
const tags = splitList(await ask('标签（逗号分隔）', flag('tags') ?? ''));
const summary = await ask('摘要（用于 SEO 与 RSS）', flag('summary') ?? '');
const cover = await ask('封面文件名（放文章目录里，可留空）', flag('cover') ?? '');
const coverAlt = cover ? await ask('封面 alt', flag('cover-alt') ?? '') : '';
const author = await ask('作者（留空沿用站点作者）', flag('author') ?? '');
const stickyInput = await ask('置顶权重（0 为不置顶）', flag('sticky') ?? '0');
const draft = has('draft')
  ? true
  : has('no-draft')
    ? false
    : (await ask('草稿？(Y/n)', 'Y')).toLowerCase() !== 'n';

rl?.close();

/* ---------- 生成 ---------- */

const sticky = Number(stickyInput);
const fields = [
  `title: ${yamlString(title)}`,
  `date: ${date}`,
  ...(category ? [`categories: ${yamlString(category)}`] : []),
  ...(tags.length ? [`tags: [${tags.map(yamlString).join(', ')}]`] : []),
  ...(summary ? [`summary: ${yamlString(summary)}`] : []),
  ...(cover ? [`cover: ${yamlString(cover)}`] : []),
  ...(coverAlt ? [`coverAlt: ${yamlString(coverAlt)}`] : []),
  ...(author ? [`author: ${yamlString(author)}`] : []),
  ...(Number.isFinite(sticky) && sticky !== 0 ? [`sticky: ${sticky}`] : []),
  `draft: ${draft}`,
];

const content = `---\n${fields.join('\n')}\n---\n\n`;

const file = path.join(dir, 'index.md');
const url = `/${year}/${slug}/`;

if (dryRun) {
  console.log(`\n—— ${path.relative(root, file)} ——\n`);
  console.log(content);
  process.exit(0);
}

fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(file, content);

console.log(`\n已创建 ${path.relative(root, file)}`);
console.log(`地址 ${url}${draft ? '（草稿：astro dev 可见，build 跳过）' : ''}`);
if (cover) {
  console.log(`封面 ${cover} 还不在目录里，把图片放进去即可`);
}
console.log('下一步：bun run dev');
