/**
 * 草稿开关。
 *
 * `astro dev` 下草稿照常出现在首页、归档、分类、标签、RSS 与详情页，
 * 方便边写边看；`astro build` 时一律过滤掉，线上不会泄露未完成的文章。
 */
export const showDrafts = import.meta.env.DEV;

/** 条目是否对访问者可见；开发服务器放行草稿 */
export function isVisible(entry: { data: { draft?: boolean | null } }) {
  return showDrafts || !entry.data.draft;
}
