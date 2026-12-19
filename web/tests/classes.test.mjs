import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const origin = 'https://classes.test'
const classroom = { id: 12, name: '高一英语阅读与写作进阶训练班', description: null, teacher_id: 1, member_count: 3 }

async function checkLayout(page) {
  const issues = await page.evaluate(() => {
    const errors = []
    if (document.documentElement.scrollWidth > innerWidth) errors.push('页面横向溢出')
    for (const el of document.querySelectorAll('main *, [role=dialog] *')) {
      if (!el.clientWidth || ![...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue
      const rect = el.getBoundingClientRect()
      if (parseFloat(getComputedStyle(el).fontSize) < 12 || rect.left < 0 || rect.right > innerWidth) {
        errors.push(el.textContent)
      }
    }
    const actions = [...document.querySelectorAll('.class-heading button, .ant-modal-footer button')]
    for (const [index, button] of actions.entries()) {
      const a = button.getBoundingClientRect()
      for (const other of actions.slice(index + 1)) {
        if (button.closest('main') !== other.closest('main')) continue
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

test('学生退出班级（模拟接口）', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(5000)
  const dialog = page.getByRole('dialog')
  const button = name => page.getByRole('button', { name, exact: true })
  const errors = [], requests = []
  const pending = Promise.withResolvers()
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
      return route.fulfill({ json: { readingTasks: [], page: 1, totalPages: 0 } })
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
  }

  await t.test('教师不能退班，学生可以用键盘打开和取消', async () => {
    await openClass()
    assert.equal(await button('退出班级').count(), 0)
    user = { id: 2, role: 1 }
    await openClass()
    assert.equal(await button('邀请学生').count(), 0)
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
    await button('退出班级').click()
    await button('确认退出').click()
    await dialog.getByText('你不是该班级成员').waitFor()
    await button('取消').click()
    await dialog.waitFor({ state: 'hidden' })
    await button('退出班级').click()
    await dialog.waitFor()
    assert.equal(await dialog.getByRole('alert').count(), 0)
    status = 404
    await button('确认退出').click()
    await dialog.getByText(/班级不存在或已删除/).waitFor()
    assert.equal(lists, 0)
    assert.equal(requests.length, 2)
    await button('取消').click()
    await dialog.waitFor({ state: 'hidden' })
  })

  await t.test('窄屏确认期间禁止重复提交，成功后重新加载列表', async () => {
    await page.setViewportSize({ width: 320, height: 640 })
    status = 204
    await button('退出班级').click()
    await button('确认退出').waitFor()
    await checkLayout(page)
    await button('确认退出').press('Enter')
    await dialog.locator('.ant-btn-loading').waitFor()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    assert.ok(await button('取消').isDisabled())
    pending.resolve()
    await page.getByText('还没有班级').waitFor()
    assert.equal(page.url(), origin + '/')
    assert.equal(lists, 1)
    assert.deepEqual(requests, Array(3).fill(['POST', '/v1/classes/12:leave', null]))
    await checkLayout(page)
  })
  assert.deepEqual(errors, [])
})
