// Run via server/tests/reading_flow.py with a fresh database for each viewport.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const [, , origin, size, output] = process.argv
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
const width = Number(size)
const viewport = { width, height: width === 1440 ? 900 : 640 }
const browser = await chromium.launch()
const errors = []
const title = 'A Walk by the River'
const article = 'The bank closed at five. We rested on the bank of the river.'
const requirement = '结合上下文判断第二个 bank 的含义。'
const button = (p, name) => p.getByRole('button', { name, exact: true })
const visible = (p, text) => p.getByText(text, { exact: true }).waitFor()

async function newSession() {
  const page = await browser.newPage({ viewport })
  page.setDefaultTimeout(10_000)
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    const path = new URL(response.url()).pathname
    const status = response.status()
    if (status < 400 || (path === '/v1/auth/me' && status === 401)
      || (path === '/v1/classes:join' && status === 400)) return
    errors.push(`${status} ${path}`)
  })
  // Serve only compiled static files here. Cookies and API requests go through Chromium.
  await page.route('**/*', route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname.startsWith('/v1/')) return route.continue()
    const file = req.isNavigationRequest() ? '/index.html' : url.pathname
    if (!/^\/(index\.html|favicon\.svg|assets\/[\w.-]+)$/.test(file)) return route.abort()
    return route.fulfill({ path: fileURLToPath(new URL('../dist' + file, import.meta.url)) })
  })
  return page
}

async function capture(page, name, fullPage = true) {
  const issues = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const animations = document.getAnimations().filter(a => a.effect.getComputedTiming().iterations !== Infinity)
    await Promise.allSettled(animations.map(a => a.finished))
    const issues = []
    if (document.documentElement.scrollWidth > innerWidth) issues.push('页面横向溢出')
    for (const el of document.querySelectorAll('.workspace-bar *, main *, [role=dialog] *')) {
      if (!el.getClientRects().length || ![...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue
      const { left, right } = el.getBoundingClientRect()
      if (left < 0 || right > innerWidth || parseFloat(getComputedStyle(el).fontSize) < 12) {
        issues.push(el.textContent)
      }
    }
    return issues
  })
  await page.screenshot({ path: join(output, name + '.png'), fullPage })
  assert.deepEqual(issues, [], name)
}

async function register(page, id) {
  await page.locator('#login-id').fill(id)
  await page.locator('#login-password').fill('flow-test')
  await page.locator('#confirm-password').fill('flow-test')
  await page.locator('#confirm-password').press('Enter')
}

async function invite(teacher, student) {
  await teacher.goto(origin)
  await button(teacher, '注册账号').press('Enter')
  await teacher.getByRole('radio', { name: '学生' }).press('ArrowRight')
  await register(teacher, 'flow_teacher')
  await visible(teacher, '还没有班级')
  await button(teacher, '创建班级').press('Enter')
  const dialog = teacher.getByRole('dialog')
  await dialog.getByLabel('班级名称').fill('英语阅读班')
  await button(dialog, '创建班级').click()
  await teacher.getByRole('link', { name: /英语阅读班/ }).click()
  await button(teacher, '邀请学生').press('Enter')
  await teacher.getByLabel('加入暗号（选填）').fill('读书')
  await button(teacher, '生成新邀请').click()
  const link = await teacher.locator('.invitation-value p').first().innerText()
  assert.equal(new URL(link).origin, origin)
  await teacher.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })

  await student.goto(link)
  await button(student, '注册学生账号').press('Enter')
  await register(student, 'flow_student')
  const code = student.getByLabel('邀请码或邀请链接')
  assert.equal(await code.inputValue(), new URL(link).searchParams.get('invite_code'))
  await button(student, '确认加入').press('Enter')
  await visible(student, '加入暗号不匹配，请核对后重试。')
  await student.getByLabel('加入暗号（选填）').fill('读书')
  await button(student, '确认加入').press('Enter')
  await student.getByRole('link', { name: /英语阅读班/ }).click()
  await visible(student, '暂无已发布任务')
}

async function publish(teacher, student) {
  await button(teacher, '布置阅读任务').press('Enter')
  const publish = button(teacher, '发布任务')
  await publish.waitFor()
  assert.ok(await publish.isDisabled())
  await teacher.locator('.title-input').fill(title)
  await teacher.locator('.content-input').fill(article)
  await teacher.locator('.requirements-input').fill(requirement)
  await visible(teacher, '已保存')
  await teacher.reload()
  assert.equal(await teacher.locator('.content-input').inputValue(), article)
  await student.reload()
  await visible(student, '暂无已发布任务')
  await capture(student, '01-joined')
  await capture(teacher, '02-draft')
  await publish.press('Enter')
  await button(teacher, '确认发布').click()
  await visible(teacher, '编辑已发布任务')
  await teacher.getByRole('link', { name: '班级任务' }).click()
  await teacher.getByRole('link', { name: /查看统计/ }).click()
  await button(teacher, '无记录 1').waitFor()
  await visible(teacher, 'flow_student')
  await capture(teacher, '03-before')
  await student.reload()
  await student.getByRole('link', { name: title }).press('Enter')
  await visible(student, requirement)
  assert.equal(await student.locator('.reader-text').count(), 0)
}

async function lookupBank(student) {
  const text = student.locator('.reader-text')
  await text.evaluate(el => {
    el.focus()
    const i = el.textContent.lastIndexOf('bank')
    document.getSelection().setBaseAndExtent(el.firstChild, i, el.firstChild, i + 4)
  })
  await button(student, '查词典').waitFor()
  await text.press('Enter')
  await visible(student, '银行')
  await visible(student, '河岸')
  await student.locator('.dictionary-popover:focus').waitFor()
}

async function read(student) {
  await button(student, '开始阅读').click()
  assert.equal(await student.locator('.reader-text').textContent(), article)
  await lookupBank(student)
  await button(student, '原句问答').press('Enter')
  const question = student.getByLabel('你的问题')
  await question.fill('这里的 bank 是什么意思？')
  await question.press('Control+Enter')
  const answers = student.locator('.sentence-answer')
  await answers.first().getByText('bank', { exact: true }).waitFor()
  assert.equal(await answers.first().locator('strong').textContent(), 'bank')
  await question.fill('为什么不是银行？')
  await question.press('Enter')
  await answers.nth(1).locator('strong').waitFor()
  assert.equal(await answers.nth(1).locator('strong').textContent(), 'of the river')
  await capture(student, '04-answer', false)
  await student.keyboard.press('Escape')
  await student.locator('.dictionary-popover:focus').waitFor()
  const row = student.locator('.dictionary-row').filter({ hasText: '河岸' })
  await row.scrollIntoViewIfNeeded()
  await button(row, '加入学习').click()
  await button(row, '已加入').waitFor()
  assert.equal(await button(student, '加入学习').count(), 1)
  await student.keyboard.press('Escape')
  await student.locator('.dictionary-popover').waitFor({ state: 'hidden' })
  await lookupBank(student)
  assert.ok(await button(row, '已加入').isDisabled())
  const other = student.locator('.dictionary-row').filter({ hasText: '银行' })
  assert.ok(await button(other, '加入学习').isEnabled())
  await row.scrollIntoViewIfNeeded()
  await capture(student, '05-card', false)
  const panel = await student.locator('.dictionary-popover').boundingBox()
  assert.ok(panel.y >= 8 && panel.y + panel.height <= viewport.height - 8, JSON.stringify(panel))
  await student.keyboard.press('Escape')
  const heartbeat = await student.waitForResponse(r => r.url().endsWith(':heartbeat'), { timeout: 50_000 })
  assert.equal(heartbeat.status(), 204)
  await student.getByRole('link', { name: /返回任务列表/ }).press('Enter')
  await button(student, '班级信息').press('Enter')
  const info = student.getByRole('dialog', { name: '班级信息' })
  await visible(info, '1 人')
  await visible(info, '累计新增 1 个释义')
  await student.keyboard.press('Escape')
  await info.waitFor({ state: 'hidden' })
  const counts = await student.getByText(/查词 2 次 · 新增 1 个释义/).innerText()
  await capture(student, '06-student')
  return counts
}

async function review(student) {
  await student.locator('a[href="/study"]').click()
  await button(student, '开始学习').press('Enter')
  await visible(student, 'AI 简单例句')
  assert.equal(await student.locator('.example-english').innerText(), 'We ate lunch on the river bank.')
  assert.equal(await student.getByText('河岸', { exact: true }).count(), 0)
  await button(student, '查看答案').press('Enter')
  await visible(student.locator('.study-word section'), '河岸')
  await button(student, '查看更多例句').press('Enter')
  await visible(student, '一条船停在泥泞的河岸边。')
  assert.deepEqual(await student.locator('.study-examples p mark').allTextContents(), ['河岸', '两岸', '河岸'])
  await capture(student, '07-review')
  const saved = student.waitForResponse(r => r.url().endsWith('/study:review'))
  await button(student, '很轻松').press('Enter')
  const response = await saved
  assert.equal(response.status(), 204)
  await visible(student, '累计 1 次')
  await visible(student, '1 次 · 100%')
  await capture(student, '08-overview')
  return response.request().postDataJSON()
}

async function checkStats(teacher, counts) {
  const refreshed = teacher.waitForResponse(r => r.url().includes('/studentStats?'))
  await button(teacher, '刷新统计').press('Enter')
  const { summary, studentStats } = await (await refreshed).json()
  assert.equal(studentStats.length, 1)
  const { studentId, readingDurationSeconds, lookupCount, newSenseCount } = studentStats[0]
  assert.equal(counts, `已读 ${readingDurationSeconds}秒 · 查词 2 次 · 新增 1 个释义`)
  assert.equal(summary.readingDurationSeconds, readingDurationSeconds)
  assert.equal(summary.lookupCount, 2)
  assert.equal(summary.newSenseCount, 1)
  await button(teacher, '有记录 1').waitFor()
  await visible(teacher, 'flow_student')
  const progress = teacher.locator('.stats-block')
  if (width >= 576) {
    assert.deepEqual(await progress.locator('tbody td').allTextContents(), ['flow_student', `${readingDurationSeconds}秒`, '2', '1'])
  } else {
    await visible(progress, `阅读 ${readingDurationSeconds}秒`)
    await visible(progress, '查词 2 次')
    await visible(progress, '新增 1 个释义')
  }
  await capture(teacher, '09-teacher')
  await button(teacher, '无记录 0').press('Enter')
  await visible(teacher, '所有在班学生都已有记录')
  return { studentId, readingDurationSeconds, lookupCount, newSenseCount }
}

const teacher = await newSession()
const student = await newSession()
try {
  await invite(teacher, student)
  await publish(teacher, student)
  const counts = await read(student)
  const result = await review(student)
  const stats = await checkStats(teacher, counts)
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ ...stats, review: result }))
} catch (error) {
  console.error(errors)
  throw error
} finally {
  await browser.close()
}
