import axios, { AxiosError } from 'axios'

export type DictionaryEntry = {
  word: string
  phoneticSymbol: { bre: string; ame: string }
  senses: {
    partOfSpeech: string | null
    definitions: { defId: number; inLearning: boolean; definition: BilingualText; examples: BilingualText[] }[]
  }[]
}

export type DictionaryLookup = DictionaryEntry & { lemmaEntry?: DictionaryEntry }
type BilingualText = { src: string; target: string }
export type GeneratedExample = {
  sentence: string
  translation: string
  targetForm: string
  targetTranslation?: string
}
export type StudyCard = {
  cardId: number
  senseId: number
  content: {
    word: string
    phonetic: { bre: string | null; ame: string | null }
    partOfSpeech: string | null
    sourceDefinition: string | null
    targetDefinition: string | null
    contexts: { text: string; translation: string | null }[]
    generatedExamples: GeneratedExample[]
    canGenerate: boolean
  }
}

export type RegistrationRole = 1 | 2
export type ClassMember = { student_id: number; login_id: string; nickname: string }
export type MemberPage = {
  members: ClassMember[]
  member_count: number
  total: number
  page: number
  total_pages: number
}
export type CurrentUser = { id: number; role: number }
export type UserProfile = CurrentUser & { login_id: string; nickname: string }
export type ClassRoom = {
  id: number
  name: string
  description: string | null
  teacher_id: number
}
export type ReadingTask = {
  myStats?: ReadingCounts
  name: string
  title: string
  publishTime: string
  requirements?: string | null
  content?: string
}
export type TaskFields = { title: string; requirements: string | null; content: string }
export type TaskDetail = ReadingTask & TaskFields
type SavedTask = TaskFields & { name: string; createTime: string; updateTime: string }
export type TaskDraft = SavedTask & { status: 'draft'; publishTime: null }
type PublishedTask = SavedTask & { status: 'published'; publishTime: string }
export type ReadingCounts = {
  readingDurationSeconds: number
  lookupCount: number
  newSenseCount: number
}
export type StudentStats = ReadingCounts & {
  studentId: number
  nickname: string
  hasLeftClass: boolean
}
export type Page<T> = { page: number; totalPages: number } & T
export type StatsGroup = 'all' | 'recorded' | 'unrecorded' | 'left'
export type StatsSummary = ReadingCounts & { memberCount: number; recordedCount: number; leftCount: number }
export type StudentStatsPage = Page<{ studentStats: StudentStats[]; summary: StatsSummary }>
export type TaskPage = Page<{ readingTasks: ReadingTask[]; myClassNewSenseCount?: number }>

export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly fields?: Array<{ loc?: Array<string | number>; msg?: string }>

  constructor(
    message: string,
    status: number,
    code?: string,
    fields?: Array<{ loc?: Array<string | number>; msg?: string }>,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

const http = axios.create({
  baseURL: '/v1',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

async function request<T>(path: string, method = 'GET', data?: unknown, timeout = 0, signal?: AbortSignal): Promise<T> {
  try {
    const response = await http.request<T>({ url: path, method, data, timeout, signal })
    return response.data
  } catch (error) {
    if (error instanceof AxiosError) {
      const status = error.response?.status ?? 0
      const detail = error.response?.data?.detail
      const message = typeof detail?.message === 'string'
        ? detail.message
        : status === 401
          ? '登录状态已失效，请重新登录。'
          : status
            ? `请求失败（${status}）`
            : '网络连接失败，请检查服务状态。'
      throw new ApiError(message, status, detail?.code, Array.isArray(detail) ? detail : undefined)
    }
    throw error
  }
}

export type StudyOverview = { totalCount: number; newCount: number; dueCount: number; earlyCount: number }
export type StudyDay = { date: string; newSenseCount: number; reviewCount: number; durationMs: number }
export type StudyStatistics = {
  recentDays: StudyDay[]
  studyDays: number
  reviewCount: number
  durationMs: number
  ratingCounts: [number, number, number, number]
}
export const ratingLabels = ['忘记了', '困难', '记住了', '很轻松'] as const
export type ReviewHistory = {
  state: 0 | 1 | 2 | 3
  reviewCount: number
  dueTime: string | null
  recentReviews: { reviewTime: string; rating: 1 | 2 | 3 | 4; durationMs: number }[]
}
export type SentenceContext = { start: number; sentence: string; selection: string }
export type SentenceTurn = { question: string; answer: string }

export const api = {
  generateExamples: (cardId: number, regenerate: boolean, signal: AbortSignal) =>
    request<{ generatedExamples: GeneratedExample[] }>('/study:generateExamples', 'POST', { cardId, regenerate }, 60_000, signal),
  draw: () =>
    request<{ card: StudyCard | null }>('/study:draw', 'POST', undefined, 15000),
  review: (cardId: number, rating: number, durationMs: number) =>
    request<void>('/study:review', 'POST', { cardId, rating, durationMs }, 15000),
  studyOverview: () => request<StudyOverview>('/study/overview', 'GET', undefined, 15000),
  studyStatistics: (signal: AbortSignal) =>
    request<StudyStatistics>('/study/statistics', 'GET', undefined, 15000, signal),
  reviewHistory: (cardId: number, signal: AbortSignal) =>
    request<ReviewHistory>(`/study/cards/${cardId}/reviewHistory`, 'GET', undefined, 15000, signal),
  askSentence: (classId: number, taskId: number, body: SentenceContext & { question: string; history?: SentenceTurn[] }, signal: AbortSignal) =>
    request<{ answer: string }>(`/classes/${classId}/readingTasks/${taskId}:askSentence`, 'POST', body, 30_000, signal),
  lookupWord: (classId: number, taskId: number, word: string) =>
    request<DictionaryLookup | null>(`/classes/${classId}/readingTasks/${taskId}:lookupWord`, 'POST', { word }, 15_000),
  addToLearning: (classId: number, taskId: number, defId: number) =>
    request<void>(`/classes/${classId}/readingTasks/${taskId}:addToLearning`, 'POST', { defId }, 15_000),
  taskPreview: (classId: number, taskId: number) =>
    request<ReadingTask>(`/classes/${classId}/readingTasks/${taskId}`),
  readingEvent: (classId: number, taskId: number, action: 'enter' | 'heartbeat', windowId: string) =>
    request<void>(`/classes/${classId}/readingTasks/${taskId}:${action}`, 'POST', { windowId }, 15_000),
  me: () => request<CurrentUser>('/auth/me', 'GET', undefined, 15_000),
  profile: (signal: AbortSignal) => request<UserProfile>('/auth/profile', 'GET', undefined, 15_000, signal),
  updateNickname: (nickname: string) => request<UserProfile>('/auth/profile', 'PATCH', { nickname }, 15_000),
  register: (logId: string, password: string, role: RegistrationRole) =>
    request<{ id: number }>('/auth/register', 'POST', { log_id: logId, password, role }, 15_000),
  login: (logId: string, password: string) =>
    request<{ message: string; id: number }>('/auth/login', 'POST', { log_id: logId, password }),
  logout: () => request<void>('/auth/logout', 'POST'),
  classes: () => request<ClassRoom[]>('/classes'),
  classDetail: (classId: number) => request<ClassRoom & { member_count: number }>(`/classes/${classId}`),
  classMembers: (classId: number, page: number, query: string, signal: AbortSignal) =>
    request<MemberPage>(`/classes/${classId}/members?page=${page}&q=${encodeURIComponent(query)}`, 'GET', undefined, 15_000, signal),
  removeMember: (classId: number, studentId: number) =>
    request<void>(`/classes/${classId}/members/${studentId}`, 'DELETE', undefined, 15_000),
  createClass: (name: string, description: string | null) =>
    request<ClassRoom>('/classes', 'POST', { name, description }),
  createJoinLink: (classId: number, passphrase: string) =>
    request<{ invite_code: string }>(`/classes/${classId}:createJoinLink`, 'POST', { passphrase: passphrase || null }, 15_000),
  revokeJoinLink: (classId: number) =>
    request<void>(`/classes/${classId}:revokeJoinLink`, 'POST', undefined, 15_000),
  joinClass: (code: string, passphrase: string) =>
    request<boolean>('/classes:join', 'POST', { invite_code: code, passphrase: passphrase || null }, 15_000),
  leaveClass: (classId: number) =>
    request<void>(`/classes/${classId}:leave`, 'POST', undefined, 15_000),
  deleteClass: (classId: number) =>
    request<void>(`/classes/${classId}`, 'DELETE', undefined, 15_000),
  tasks: (classId: number, params: URLSearchParams) =>
    request<TaskPage>(`/classes/${classId}/readingTasks?${params}`, 'GET', undefined, 15_000),
  getOrCreateDraft: (classId: number) =>
    request<TaskDraft>(`/classes/${classId}/readingTasks:getOrCreateDraft`, 'POST'),
  saveDraft: (classId: number, taskId: number, draft: TaskFields) =>
    request<TaskDraft>(`/classes/${classId}/readingTasks/${taskId}:saveDraft`, 'POST', draft),
  publish: (classId: number, taskId: number) =>
    request<PublishedTask>(`/classes/${classId}/readingTasks/${taskId}:publish`, 'POST'),
  taskDetail: (classId: number, taskId: number) =>
    request<TaskDetail>(`/classes/${classId}/readingTasks/${taskId}?view=FULL`),
  updateTask: (classId: number, taskId: number, patch: Partial<TaskFields>) =>
    request<PublishedTask>(`/classes/${classId}/readingTasks/${taskId}`, 'PATCH', patch),
  stats: (classId: number, taskId: number, page: number, group: StatsGroup, signal: AbortSignal) =>
    request<StudentStatsPage>(`/classes/${classId}/readingTasks/${taskId}/studentStats?page=${page}&group=${group}`, 'GET', undefined, 15_000, signal),
}

export function taskIdFromName(name: string): number {
  const match = name.match(/\/readingTasks\/(\d+)$/)
  if (!match) throw new Error('服务器返回了无效的任务资源名。')
  return Number(match[1])
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat('zh-HK', {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value))
}

export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainingSeconds = seconds % 60
  if (hours) return `${hours}小时${minutes}分`
  if (minutes) return `${minutes}分${remainingSeconds}秒`
  return `${remainingSeconds}秒`
}

export function errorMessage(error: unknown, fallback = '暂时无法完成请求，请稍后重试。'): string {
  if (error instanceof ApiError) {
    if (error.status === 404 && ['CLASS_NOT_FOUND', 'READING_TASK_NOT_FOUND'].includes(error.code || '')) return '班级或任务不存在或不可访问。'
    if (error.status === 422 && error.fields?.length) return error.fields.map((field) => field.msg).filter(Boolean).join('；') || error.message
    return error.message || fallback
  }
  return error instanceof Error ? error.message : fallback
}
