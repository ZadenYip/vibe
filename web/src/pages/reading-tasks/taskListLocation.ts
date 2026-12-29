export function listParams(page: number, query: string) {
  return new URLSearchParams(query ? { page: String(page), q: query } : { page: String(page) })
}

// 教师的统计页使用 page 给学生名单翻页，列表的来源页单独保存在 listPage。
export function taskListLocation(classId: number, params: URLSearchParams, pageKey: 'page' | 'listPage') {
  const rawPage = Number(params.get(pageKey))
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
  const query = (params.get('q') ?? '').trim().slice(0, 50)
  const origin = new URLSearchParams()
  if (page > 1) origin.set('listPage', String(page))
  if (query) origin.set('q', query)
  const base = `/classes/${classId}`
  const suffix = origin.size ? `?${origin}` : ''
  return {
    page, query, origin,
    list: `${base}?${listParams(page, query)}`,
    read: (id: number) => `${base}/tasks/${id}?${listParams(page, query)}`,
    edit: (id: number) => `${base}/tasks/${id}/edit${suffix}`,
    stats: (id: number) => `${base}/tasks/${id}/stats${suffix}`,
    draft: (id: number) => `${base}/draft?task=${id}${origin.size ? `&${origin}` : ''}`,
  }
}
