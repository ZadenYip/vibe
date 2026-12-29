import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const origin = 'https://classes.test'
const classroom = { id: 12, name: '高一英语阅读与写作进阶训练班', description: null, teacher_id: 1, member_count: 3 }

async function checkLayout(page) {
  // 弹窗以缩放动画打开，等它到达实际尺寸再量间距。
  await page.locator('[role=dialog]').evaluateAll(async dialogs => {
    if (!dialogs.length) return
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    await Promise.allSettled(dialogs.flatMap(el => el.getAnimations().map(a => a.finished)))
  })
  await page.waitForFunction(() => [...document.querySelectorAll('.ant-modal')]
    .every(el => !el.clientWidth || (!el.matches('[class*="ant-zoom-"]')
      && Math.abs(el.getBoundingClientRect().width - el.offsetWidth) < 1)))
  const issues = await page.evaluate(() => {
    const errors = []
    if (document.documentElement.scrollWidth > innerWidth) errors.push('页面横向溢出')
    for (const el of document.querySelectorAll('header .profile-button, main *, [role=dialog] *')) {
      if (!el.clientWidth || ![...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue
      const rect = el.getBoundingClientRect()
      if (parseFloat(getComputedStyle(el).fontSize) < 12 || rect.left < 0 || rect.right > innerWidth) {
        errors.push(el.textContent)
      }
    }
    const actions = [...document.querySelectorAll(
      '.class-heading h1, .class-heading button, .ant-modal-footer button, .stats-block [aria-pressed], ' +
      '.class-members form button[type=submit], .class-members .ant-input-affix-wrapper, .member-list button, ' +
      '.task-search button[type=submit], .task-search .ant-input-affix-wrapper, .workspace-bar > a, .profile-button',
    )].filter(el => el.clientWidth)
    for (const [index, button] of actions.entries()) {
      const a = button.getBoundingClientRect()
      for (const other of actions.slice(index + 1)) {
        if (button.closest('header, main, [role=dialog]') !== other.closest('header, main, [role=dialog]')) continue
        const b = other.getBoundingClientRect()
        if (Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom) < 4) {
          errors.push(button.textContent + ' 紧贴 ' + other.textContent)
        }
      }
    }
    return errors
  })
  assert.deepEqual(issues, [])
}

test('个人资料、班级管理与阅读任务（模拟接口）', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(5000)
  const dialog = page.getByRole('dialog')
  const button = name => page.getByRole('button', { name, exact: true })
  const errors = [], requests = []
  let pending
  let user = { id: 1, role: 2 }
  let status = 403, lists = 0
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', async route => {
    const request = route.request()
    const { origin: host, pathname } = new URL(request.url())
    if (host !== origin) return route.abort()
    if (pathname === '/v1/auth/me') return route.fulfill({ json: user })
    if (pathname.startsWith('/v1/') && request.method() !== 'GET') {
      requests.push([request.method(), pathname, request.postData()])
      if (status === 204) {
        await pending.promise
        return route.fulfill({ status: 204 })
      }
      const detail = status === 403
        ? { code: 'FORBIDDEN', message: '你不是该班级成员' }
        : { code: 'CLASS_NOT_FOUND', message: '班级不存在' }
      return route.fulfill({ status, json: { detail } })
    }
    if (pathname === '/v1/classes/12') return route.fulfill({ json: classroom })
    if (pathname === '/v1/classes/12/readingTasks') {
      return route.fulfill({ json: { readingTasks: [], page: 1, totalPages: 0,
        ...(user.role === 1 && { myClassNewSenseCount: 0 }),
      } })
    }
    if (pathname === '/v1/classes') {
      lists++
      return route.fulfill({ json: [] })
    }
    const file = request.isNavigationRequest() ? '/index.html' : pathname
    if (!/^\/(index\.html|favicon\.svg|assets\/[\w.-]+)$/.test(file)) return route.abort()
    return route.fulfill({ path: fileURLToPath(new URL('../dist' + file, import.meta.url)) })
  })

  async function openClass() {
    await page.goto(origin + '/classes/12')
    await page.getByText('暂无已发布任务').waitFor()
    assert.equal(await page.title(), user.role === 1 ? '阅读任务 · 学生阅读' : '阅读任务 · 教师工作台')
    assert.doesNotMatch(await page.locator('.class-heading').innerText(), /累计新增|位学生/)
  }

  async function checkClassInfo(members, senses) {
    await button('班级信息').press('Enter')
    const info = page.getByRole('dialog', { name: '班级信息' })
    await info.getByText(classroom.name).waitFor()
    await info.getByText(classroom.description || '暂无说明').waitFor()
    await info.getByText(members + ' 人', { exact: true }).waitFor()
    if (senses == null) assert.doesNotMatch(await info.innerText(), /我的学习|累计新增/)
    else await info.getByText('累计新增 ' + senses + ' 个释义').waitFor()
    await checkLayout(page)
    await page.keyboard.press('Escape')
    await info.waitFor({ state: 'hidden' })
  }

  await t.test('班级信息独立展示，只有学生看到自己的累计新增释义', async () => {
    await openClass()
    await checkClassInfo(3)
    user = { id: 2, role: 1 }
    await openClass()
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 640 })
      await checkClassInfo(3, 0)
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    user = { id: 1, role: 2 }
  })

  await t.test('个人资料支持师生修改昵称、键盘取消、错误重试和窄屏操作', async t => {
    const url = origin + '/v1/auth/profile'
    const read = Promise.withResolvers()
    const save = Promise.withResolvers()
    const changes = []
    let failed = true
    let expired = false
    let nickname = 'teacher01'
    const loginId = 'teacher01'
    const input = dialog.getByRole('textbox', { name: '昵称' })
    const open = button('个人资料')
    const submit = button('保存昵称')
    t.after(() => page.unroute(url))
    await page.route(url, async route => {
      const req = route.request()
      if (expired) return route.fulfill({ status: 401, json: {} })
      if (req.method() === 'GET' && failed) {
        await read.promise
        return route.fulfill({ status: 503, json: { detail: { message: '资料加载失败' } } })
      }
      if (req.method() === 'PATCH') {
        const body = req.postDataJSON()
        changes.push(body)
        if (changes.length === 1) {
          return route.fulfill({ status: 503, json: { detail: { message: '暂时无法保存' } } })
        }
        await save.promise
        nickname = body.nickname
      }
      return route.fulfill({ json: { ...user, login_id: user.role === 1 ? 'student01' : loginId, nickname } })
    })
    await openClass()
    await open.press('Enter')
    await dialog.getByText('正在读取个人资料').waitFor()
    read.resolve()
    await dialog.getByText('资料加载失败').waitFor()
    failed = false
    await button('重试').press('Enter')
    await dialog.getByText(loginId).waitFor()
    await dialog.getByText('教师', { exact: true }).waitFor()
    assert.equal(await input.inputValue(), loginId)
    assert.ok(await submit.isDisabled())
    await checkLayout(page)
    await input.fill('   ')
    await dialog.getByText('请输入昵称。').waitFor()
    assert.ok(await submit.isDisabled())
    await input.fill('长'.repeat(17))
    await dialog.getByText('昵称不能超过 16 个字符。').waitFor()
    assert.ok(await submit.isDisabled())
    await input.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.deepEqual(changes, [])
    await open.click()
    assert.equal(await input.inputValue(), loginId)
    const name = '阅读 📚'.repeat(4)
    await input.fill('   ' + name + '　')
    await input.press('Enter')
    await dialog.getByText('暂时无法保存').waitFor()
    assert.equal((await input.inputValue()).trim(), name)
    assert.ok(await submit.isEnabled())
    await submit.press('Enter')
    await dialog.locator('.ant-btn-loading').waitFor()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    assert.ok(await input.isDisabled())
    assert.ok(await button('取消').isDisabled())
    save.resolve()
    await dialog.waitFor({ state: 'hidden' })
    assert.deepEqual(changes, [{ nickname: name }, { nickname: name }])
    assert.equal(page.url(), origin + '/classes/12')
    await open.click()
    assert.equal(await input.inputValue(), name)
    await button('取消').click()
    await dialog.waitFor({ state: 'hidden' })

    user = { id: 2, role: 1 }
    nickname = 'student01'
    await openClass()
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 640 })
      await open.click()
      await dialog.getByText('学生', { exact: true }).waitFor()
      await dialog.getByText('student01').waitFor()
      assert.equal(await input.inputValue(), nickname)
      await checkLayout(page)
      await input.fill('阅读组员' + width)
      await submit.click()
      await dialog.waitFor({ state: 'hidden' })
      assert.equal(nickname, '阅读组员' + width)
    }
    expired = true
    await open.click()
    await page.waitForURL(origin + '/login')
    assert.equal(await page.title(), '阅读任务')
    await page.setViewportSize({ width: 1440, height: 900 })
    user = { id: 1, role: 2 }
  })

  await t.test('教师不能退班，学生可以用键盘打开和取消', async () => {
    await openClass()
    assert.equal(await button('退出班级').count(), 0)
    await button('删除班级').waitFor()
    await checkLayout(page)
    user = { id: 2, role: 1 }
    await openClass()
    assert.equal(await button('班级成员').count(), 0)
    assert.equal(await button('邀请学生').count(), 0)
    assert.equal(await button('删除班级').count(), 0)
    await button('退出班级').press('Enter')
    await dialog.getByText(classroom.name).waitFor()
    assert.match(await dialog.innerText(), /无法访问.*阅读任务.*学习卡.*复习/)
    await checkLayout(page)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await button('退出班级').click()
    await button('取消').click()
    await dialog.waitFor({ state: 'hidden' })
    assert.deepEqual(requests, [])
  })

  await t.test('退班失败提示原因，关闭后清除错误', async () => {
    user = { id: 2, role: 1 }
    await openClass()
    await button('退出班级').click()
    await button('确认退出').click()
    await dialog.getByText('你不是该班级成员').waitFor()
    await button('确认退出').waitFor()
    await button('取消').click()
    await dialog.waitFor({ state: 'hidden' })
    await button('退出班级').press('Enter')
    await dialog.getByText(classroom.name).waitFor()
    assert.equal(await dialog.getByRole('alert').count(), 0)
    status = 404
    await button('确认退出').press('Enter')
    await dialog.getByText(/班级不存在或无权访问/).waitFor()
    assert.equal(lists, 0)
    assert.deepEqual(requests, Array(2).fill(['POST', '/v1/classes/12:leave', null]))
    await button('取消').click()
    await dialog.waitFor({ state: 'hidden' })
  })

  await t.test('只有所属教师可删除，提示影响，取消不发请求，404 保留弹窗', async () => {
    requests.length = 0
    user = { id: 3, role: 2 }
    await openClass()
    assert.equal(await button('班级成员').count(), 0)
    assert.equal(await button('删除班级').count(), 0)
    assert.equal(await button('退出班级').count(), 0)
    user = { id: 1, role: 2 }
    await openClass()
    await button('删除班级').press('Enter')
    await dialog.getByText(classroom.name).waitFor()
    assert.match(await dialog.innerText(), /无法访问.*邀请链接和邀请码.*失效.*学习卡.*保留.*无法恢复/)
    await checkLayout(page)
    await button('取消').click()
    await dialog.waitFor({ state: 'hidden' })
    assert.deepEqual(requests, [])
    status = 404
    await button('删除班级').click()
    await button('确认删除').click()
    await dialog.getByText(/班级不存在或无权访问/).waitFor()
    assert.equal(lists, 0)
    assert.deepEqual(requests, [['DELETE', '/v1/classes/12', null]])
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
  })

  await t.test('按标题搜索并从任务、统计、编辑和草稿返回原列表', async t => {
    const base = origin + '/v1/classes/12/readingTasks'
    const keyword = '第 1 课 A+B & 50%_'
    const title = keyword + ' 阅读训练'.repeat(5)
    const task = {
      name: 'classes/12/readingTasks/7', title, publishTime: '2026-12-20T08:00:00Z',
      content: 'Story', requirements: null,
    }
    const gate = Promise.withResolvers()
    let failed = true
    t.after(() => page.unroute(base + '**'))
    await page.route(base + '**', async route => {
      const { pathname, searchParams } = new URL(route.request().url())
      if (pathname.endsWith('/studentStats')) {
        const current = Number(searchParams.get('page'))
        return route.fulfill({ json: {
          page: current, totalPages: 2, summary: {
            memberCount: 11, recordedCount: 0, leftCount: 0, readingDurationSeconds: 0, lookupCount: 0, newSenseCount: 0,
          },
          studentStats: [{ studentId: current, nickname: '学生' + current, hasLeftClass: false,
            readingDurationSeconds: 0, lookupCount: 0, newSenseCount: 0 }],
        } })
      }
      if (pathname.endsWith(':getOrCreateDraft')) return route.fulfill({ json: {
        ...task, status: 'draft', publishTime: null, createTime: task.publishTime, updateTime: task.publishTime,
      } })
      if (pathname.endsWith('/7')) return route.fulfill({ json: task })
      const q = searchParams.get('q')
      const current = Number(searchParams.get('page'))
      if (q === keyword && failed) {
        await gate.promise
        return route.fulfill({ status: 503, json: { detail: { message: '查询暂不可用' } } })
      }
      const found = !q || q === keyword
      return route.fulfill({ json: {
        page: current, totalPages: found ? 2 : 0,
        readingTasks: !found || current > 2 ? [] : [{ ...task, title: current === 1 ? '第一篇 ' + keyword : title }],
        ...(user.role === 1 && { myClassNewSenseCount: 5 }),
      } })
    })
    const input = page.getByRole('textbox', { name: '任务标题' })
    const link = name => page.getByRole('link', { name, exact: true })
    const list = origin + '/classes/12'
    const second = list + '?' + new URLSearchParams({ page: '2', q: keyword })
    const next = page.locator('.ant-pagination-item-2').getByRole('button')
    async function checkReturn() {
      await link(title).waitFor()
      assert.equal(await input.inputValue(), keyword)
      assert.equal(page.url(), second)
    }

    user = { id: 1, role: 2 }
    await page.goto(list + '?page=2')
    await input.fill('  ' + keyword + '  ')
    await input.press('Enter')
    await page.getByText('正在读取班级任务').waitFor()
    gate.resolve()
    await page.getByText('查询暂不可用').waitFor()
    failed = false
    await button('重试').press('Enter')
    await link('第一篇 ' + keyword).waitFor()
    await next.press('Enter')
    await checkReturn()
    await checkLayout(page)
    await link('查看统计').press('Enter')
    await page.getByText('学生1', { exact: true }).waitFor()
    await next.press('Enter')
    await page.getByText('学生2').waitFor()
    await button('无记录 11').press('Enter')
    await page.getByText('学生1').waitFor()
    await page.reload()
    await page.getByRole('link', { name: /编辑任务/ }).click()
    await page.getByRole('link', { name: /查看学生统计/ }).click()
    await link('班级任务').click()
    await checkReturn()
    await link(title).click()
    await link('班级任务').press('Enter')
    await checkReturn()
    await page.getByRole('button', { name: /布置阅读任务/ }).click()
    await link('班级任务').click()
    await checkReturn()
    await page.goto(list + '/draft?task=bad&listPage=2&q=' + encodeURIComponent(keyword))
    await button('返回任务列表').press('Enter')
    await checkReturn()
    await input.fill('无匹配')
    await button('搜索任务').click()
    await page.getByText('没有匹配的任务').waitFor()
    await button('查看全部任务').press('Enter')
    await link('第一篇 ' + keyword).waitFor()
    assert.equal(await input.inputValue(), '')

    user = { id: 2, role: 1 }
    await page.goto(second)
    await checkReturn()
    await checkClassInfo(3, 5)
    await checkLayout(page)
    await link(title).press('Enter')
    await page.getByRole('link', { name: /返回任务列表/ }).waitFor()
    await page.reload()
    await page.getByRole('link', { name: /返回任务列表/ }).press('Enter')
    await checkReturn()
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 640 })
      await checkLayout(page)
      await input.fill('没有结果')
      await input.press('Enter')
      await page.getByText('没有匹配的任务').waitFor()
      await checkLayout(page)
      await input.fill(keyword)
      await button('搜索任务').click()
      await next.press('Enter')
      await checkReturn()
    }
    await page.goto(list + '?page=3&q=Read')
    await page.getByText('当前页没有任务').waitFor()
    await button('返回第一页').click()
    await page.getByText('没有匹配的任务').waitFor()
    assert.equal(await input.inputValue(), 'Read')
    await page.setViewportSize({ width: 1440, height: 900 })
    user = { id: 1, role: 2 }
  })

  await t.test('任务汇总独立于筛选和翻页，支持键盘、重试、空名单及窄屏', async t => {
    const apiPath = origin + '/v1/classes/12/readingTasks/7'
    const url = apiPath + '**'
    const gate = Promise.withResolvers()
    const students = Array.from({ length: 13 }, (_, index) => ({
      studentId: index + 1, nickname: '阅读进阶班学生' + (index + 1) + '号', hasLeftClass: index === 12,
      readingDurationSeconds: index === 0 ? 95 : 0, lookupCount: index === 0 ? 3 : 0,
      newSenseCount: index === 0 ? 2 : 0,
    }))
    let failed = true, empty = false
    t.after(() => page.unroute(url))
    await page.route(url, async route => {
      if (route.request().url() === apiPath) return route.fulfill({ json: {
        title: '长标题阅读任务'.repeat(6), publishTime: '2026-12-20T08:00:00Z',
      } })
      await gate.promise
      if (failed) return route.fulfill({ status: 503, json: { detail: { message: '统计加载失败' } } })
      const params = new URL(route.request().url()).searchParams
      const current = Number(params.get('page'))
      const matches = empty ? [] : {
        all: students, recorded: students.slice(0, 1), unrecorded: students.slice(1, 12), left: students.slice(12),
      }[params.get('group')]
      return route.fulfill({ json: {
        page: current, totalPages: Math.ceil(matches.length / 10),
        studentStats: matches.slice((current - 1) * 10, current * 10),
        summary: empty
          ? { memberCount: 0, recordedCount: 0, leftCount: 0, readingDurationSeconds: 0, lookupCount: 0, newSenseCount: 0 }
          : { memberCount: 12, recordedCount: 1, leftCount: 1, readingDurationSeconds: 95, lookupCount: 3, newSenseCount: 2 },
      } })
    })
    await page.goto(origin + '/classes/12/tasks/7/stats')
    await page.getByText('正在读取学生统计').waitFor()
    gate.resolve()
    await page.getByText('统计加载失败').waitFor()
    failed = false
    await button('重试').press('Enter')
    await page.getByRole('table').waitFor()
    const summary = page.locator('.task-stats-totals')
    await summary.getByText('1分35秒').waitFor()
    await checkLayout(page)
    await button('无记录 11').press('Enter')
    await page.getByText('阅读进阶班学生11号').waitFor()
    await page.locator('.ant-pagination-item-2').getByRole('button').press('Enter')
    await page.getByText('阅读进阶班学生12号').waitFor()
    assert.match(page.url(), /page=2&group=unrecorded/)
    await page.reload()
    await page.getByText('阅读进阶班学生12号').waitFor()
    await summary.getByText('1分35秒').waitFor()
    await button('已退班 1').press('Enter')
    await page.getByText('阅读进阶班学生13号').waitFor()
    await page.getByText('已退班', { exact: true }).waitFor()
    assert.match(page.url(), /page=1&group=left/)
    await button('有记录 1').click()
    await page.getByText('阅读进阶班学生1号').waitFor()
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 680 })
      await page.getByText('阅读 1分35秒').waitFor()
      await checkLayout(page)
      await button('无记录 11').click()
      await page.getByText('阅读进阶班学生11号').waitFor()
      await checkLayout(page)
      await button('有记录 1').click()
    }
    empty = true
    await button('全部 13').click()
    await page.getByText('暂无在班学生或历史记录').waitFor()
    await checkLayout(page)
    empty = false
    await button('刷新统计').press('Enter')
    await button('全部 13').waitFor()
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  await t.test('班级成员支持搜索、重试、移除确认和末页回退', async t => {
    const url = origin + '/v1/classes/12/members**'
    const gate = Promise.withResolvers()
    const removal = Promise.withResolvers()
    const deletes = []
    let failed = true
    let students = Array.from({ length: 11 }, (_, index) => ({
      student_id: index + 1, login_id: 'student-login-' + (index + 1), nickname: '同名学生英语阅读与写作进阶训练',
    }))
    t.after(() => page.unroute(url))
    await page.route(url, async route => {
      const req = route.request()
      const { pathname, searchParams } = new URL(req.url())
      if (req.method() === 'DELETE') {
        deletes.push(pathname)
        if (deletes.length === 1) {
          return route.fulfill({ status: 503, json: { detail: { message: '移除失败' } } })
        }
        await removal.promise
        students = students.filter(s => pathname !== '/v1/classes/12/members/' + s.student_id)
        return route.fulfill({ status: 204 })
      }
      if (failed) {
        await gate.promise
        return route.fulfill({ status: 503, json: { detail: { message: '名单加载失败' } } })
      }
      const q = searchParams.get('q')
      const matches = students.filter(s => s.login_id.includes(q) || s.nickname.includes(q))
      const totalPages = Math.ceil(matches.length / 10)
      const current = Math.min(Number(searchParams.get('page')), totalPages || 1)
      return route.fulfill({ json: {
        members: matches.slice((current - 1) * 10, current * 10),
        member_count: students.length, total: matches.length, page: current, total_pages: totalPages,
      } })
    })

    await openClass()
    await button('班级成员').press('Enter')
    await dialog.getByText('正在读取班级成员').waitFor()
    gate.resolve()
    await dialog.getByText('名单加载失败').waitFor()
    failed = false
    await button('重试').press('Enter')
    await dialog.getByText('全班 11 人').waitFor()
    await checkLayout(page)
    const input = page.getByRole('textbox', { name: '昵称或登录 ID' })
    await input.fill('  %&+  ')
    await input.press('Enter')
    await dialog.getByText('没有匹配的学生').waitFor()
    await dialog.getByText('「%&+」匹配 0 人 · 全班 11 人').waitFor()
    await input.fill('login-11')
    await button('搜索').click()
    await dialog.getByText('「login-11」匹配 1 人 · 全班 11 人').waitFor()
    const remove = button('移除 student-login-11')
    await remove.press('Enter')
    const confirm = page.getByRole('dialog', { name: '移除班级成员？' })
    assert.match(await confirm.innerText(), /同名学生.*student-login-11.*高一英语阅读/)
    await checkLayout(page)
    await button('取消').click()
    await confirm.waitFor({ state: 'hidden' })
    assert.deepEqual(deletes, [])
    await button('查看全部').press('Enter')
    await page.locator('.ant-pagination-next button').press('Enter')
    await remove.waitFor()
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 640 })
      await checkLayout(page)
      await remove.press('Enter')
      await confirm.waitFor()
      await checkLayout(page)
      await button('取消').click()
      await confirm.waitFor({ state: 'hidden' })
    }
    await remove.click()
    await button('确认移除').click()
    await confirm.getByText('移除失败').waitFor()
    await button('确认移除').press('Enter')
    await confirm.locator('.ant-btn-loading').waitFor()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    assert.ok(await button('取消').isDisabled())
    removal.resolve()
    await confirm.waitFor({ state: 'hidden' })
    await button('移除 student-login-1').waitFor()
    await dialog.getByText('全班 10 人').waitFor()
    assert.equal(await remove.count(), 0)
    assert.deepEqual(deletes, Array(2).fill('/v1/classes/12/members/11'))
    assert.equal(page.url(), origin + '/classes/12')
    await checkLayout(page)
    await input.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await checkClassInfo(10)
    students = []
    await button('班级成员').click()
    await dialog.getByText('班级暂无学生').waitFor()
    await dialog.getByText('全班 0 人').waitFor()
    await checkLayout(page)
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  await t.test('加载和失败时隐藏班级信息入口，重试及翻页后可查看本人的累计数', async t => {
    user = { id: 2, role: 1 }
    const url = origin + '/v1/classes/12/readingTasks*'
    const gate = Promise.withResolvers()
    t.after(() => page.unroute(url))
    let failed = true
    await page.route(url, async route => {
      if (failed) {
        await gate.promise
        return route.fulfill({ status: 503, json: { detail: { message: '任务暂不可用' } } })
      }
      const current = Number(new URL(route.request().url()).searchParams.get('page'))
      const task = {
        name: 'classes/12/readingTasks/' + current, title: '阅读任务 ' + current,
        publishTime: '2026-12-19T12:00:00Z',
        myStats: { readingDurationSeconds: 0, lookupCount: 0, newSenseCount: current },
      }
      return route.fulfill({ json: {
        readingTasks: [task], page: current, totalPages: 2, myClassNewSenseCount: 3,
      } })
    })
    await page.goto(origin + '/classes/12')
    await page.getByText('正在读取班级任务').waitFor()
    assert.equal(await button('班级信息').count(), 0)
    gate.resolve()
    await page.getByText('任务暂不可用').waitFor()
    assert.equal(await button('班级信息').count(), 0)
    failed = false
    await page.getByRole('button', { name: /重\s*试/ }).press('Enter')
    await checkClassInfo(3, 3)
    await checkLayout(page)
    await page.locator('.ant-pagination-item-2').getByRole('button').press('Enter')
    await page.getByText('阅读任务 2').waitFor()
    await checkClassInfo(3, 3)
    await page.getByText(/查词 0 次 · 新增 2 个释义/).waitFor()
    await page.setViewportSize({ width: 320, height: 640 })
    await checkLayout(page)
  })

  await page.setViewportSize({ width: 320, height: 640 })
  async function confirmOnce(verb, expected) {
    await openClass()
    await checkLayout(page)
    const previousLists = lists
    requests.length = 0
    pending = Promise.withResolvers()
    status = 204
    await button(verb + '班级').click()
    await button('确认' + verb).waitFor()
    await checkLayout(page)
    await button('确认' + verb).press('Enter')
    await dialog.locator('.ant-btn-loading').waitFor()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    assert.ok(await button('取消').isDisabled())
    pending.resolve()
    await page.getByText('还没有班级').waitFor()
    assert.equal(page.url(), origin + '/')
    assert.equal(lists, previousLists + 1)
    assert.deepEqual(requests, [expected])
    await checkLayout(page)
  }

  await t.test('窄屏退班禁止重复提交，成功后重新加载列表', async () => {
    user = { id: 2, role: 1 }
    await confirmOnce('退出', ['POST', '/v1/classes/12:leave', null])
  })

  await t.test('窄屏删班禁止重复提交，成功后重新加载列表', async () => {
    user = { id: 1, role: 2 }
    await confirmOnce('删除', ['DELETE', '/v1/classes/12', null])
  })
  assert.deepEqual(errors, [])
})
