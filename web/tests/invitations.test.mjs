import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const origin = 'https://classes.test'
const classroom = { id: 12, name: '英语阅读班', description: null, teacher_id: 1, member_count: 3 }
const code = '01912345-6789-7abc-8def-0123456789ab'
const link = origin + '/join-class?invite_code=' + code

test('班级邀请与加入（模拟接口）', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(3500)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async value => { window.copied = value } },
    })
  })
  let role = 2, member = false, revokeMissing = false
  let waitForRegistration
  const registrations = []
  const firstInvite = Promise.withResolvers()
  const created = [], joins = [], revokes = [], errors = []
  const button = name => page.getByRole('button', { name, exact: true })
  const visible = text => page.getByText(text, { exact: true }).waitFor()
  const phrase = page.getByLabel('加入暗号（选填）')
  const input = page.getByLabel('邀请码或邀请链接')
  page.on('pageerror', err => errors.push(err.message))
  await page.route('**/*', async route => {
    const request = route.request()
    const { origin: host, pathname } = new URL(request.url())
    if (host !== origin) return route.abort()
    const fail = (status, code) => route.fulfill({ status, json: { detail: { code } } })
    if (pathname === '/v1/auth/me') return role
      ? route.fulfill({ json: { id: 1, role } }) : fail(401, 'UNAUTHENTICATED')
    if (pathname === '/v1/auth/register') {
      const body = request.postDataJSON()
      registrations.push(body)
      if (body.log_id === 'student01') return fail(409, 'LOGIN_ID_ALREADY_EXISTS')
      if (body.log_id === 'offline') return route.abort()
      if (waitForRegistration) await waitForRegistration.promise
      if (body.log_id !== 'session-lost') role = 1
      return route.fulfill({ json: { id: 1, message: '注册成功' } })
    }
    if (pathname === '/v1/auth/login') {
      role = 1
      return route.fulfill({ json: { id: 1 } })
    }
    if (pathname === '/v1/classes') return route.fulfill({ json: member ? [classroom] : [] })
    if (pathname === '/v1/classes/12') return route.fulfill({ json: classroom })
    if (pathname === '/v1/classes/12/readingTasks') {
      return route.fulfill({ json: { readingTasks: [], page: 1, totalPages: 0 } })
    }
    if (pathname === '/v1/classes/12:createJoinLink') {
      created.push(request.postDataJSON())
      if (created.length === 1) await firstInvite.promise
      return route.fulfill({ status: 201, json: { invite_code: created.length === 1 ? code : 'new-code' } })
    }
    if (pathname === '/v1/classes/12:revokeJoinLink') {
      revokes.push(request.method())
      return revokeMissing ? fail(404, 'INVITE_NOT_FOUND') : route.fulfill({ status: 204 })
    }
    if (pathname === '/v1/classes:join') {
      const body = request.postDataJSON()
      joins.push(body)
      if (!role) return fail(401, 'UNAUTHENTICATED')
      if (body.invite_code !== code) return fail(404, 'INVITE_NOT_FOUND')
      if (body.passphrase !== ' 读书 ') return fail(400, 'INVITE_PASSPHRASE_MISMATCH')
      const joined = !member
      member = true
      return route.fulfill({ json: joined })
    }
    const file = request.isNavigationRequest() ? '/index.html' : pathname
    if (!/^\/(index\.html|favicon\.svg|assets\/[\w.-]+)$/.test(file)) return route.abort()
    return route.fulfill({ path: fileURLToPath(new URL('../dist' + file, import.meta.url)) })
  })

  async function checkLayout() {
    assert.deepEqual(await page.evaluate(() => {
      const issues = []
      if (document.documentElement.scrollWidth > innerWidth) issues.push('horizontal overflow')
      for (const el of document.querySelectorAll('main *, [role=dialog] *')) {
        if (!el.clientWidth || ![...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue
        if (parseFloat(getComputedStyle(el).fontSize) < 12) issues.push(el.textContent)
        if (el.getBoundingClientRect().right > innerWidth) issues.push('clipped ' + el.textContent)
      }
      return issues
    }), [])
  }

  async function login() {
    await page.locator('#login-id').fill('student01')
    await page.locator('#login-password').fill('test-only')
    await button('登录').click()
    await input.waitFor()
  }

  async function fillRegistration(id) {
    await page.locator('#login-id').fill(id)
    await page.locator('#login-password').fill('read-test')
    await page.locator('#confirm-password').fill('read-test')
  }

  await t.test('老师明确生成后才创建邀请，复制链接不携带暗号', async () => {
    await page.goto(origin + '/classes/12')
    await visible('暂无已发布任务')
    await button('邀请学生').press('Enter')
    await phrase.fill(' 读书 ')
    assert.equal(created.length, 0)
    await button('生成新邀请').click()
    await page.locator('.ant-btn-loading').waitFor()
    assert.ok(await phrase.isDisabled())
    firstInvite.resolve()
    await visible(link)
    assert.deepEqual(created, [{ passphrase: ' 读书 ' }])
    await button('复制邀请链接').click()
    assert.equal(await page.evaluate(() => window.copied), link)
    await checkLayout()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await button('邀请学生').click()
    await visible(code)
  })

  await t.test('重置时清空旧暗号，撤销前可以取消', async () => {
    await button('重置邀请').click()
    await button('生成新邀请').click()
    await visible('new-code')
    assert.deepEqual(created[1], { passphrase: null })
    await button('撤销邀请').click()
    await button('取消').click()
    assert.deepEqual(revokes, [])
    await button('撤销邀请').click()
    await button('确认撤销').click()
    await visible('邀请已撤销')
    assert.deepEqual(revokes, ['POST'])
  })

  await t.test('教师打开邀请不会加入，学生班级列表为空也能看到入口', async () => {
    role = 2
    await page.goto(link)
    await visible('还没有班级')
    assert.equal(await button('确认加入').count(), 0)
    role = 1
    await page.goto(origin)
    await visible('还没有班级')
    await button('加入班级').waitFor()
    assert.equal(await button('创建班级').count(), 0)
    assert.equal(joins.length, 0)
  })

  await t.test('学生通过分享链接登录后保留邀请码，仅确认时发起加入', async () => {
    role = null
    await page.goto(link)
    await login()
    assert.equal(await input.inputValue(), code)
    assert.equal(joins.length, 0)
    await button('确认加入').press('Enter')
    await visible('加入暗号不匹配，请核对后重试。')
    assert.deepEqual(joins[0], { invite_code: code, passphrase: null })
    await phrase.fill(' 读书 ')
    await phrase.press('Enter')
    await visible('已加入班级')
    await visible(classroom.name)
    assert.equal(page.url(), origin + '/')
    assert.equal(joins[1].passphrase, ' 读书 ')
  })

  await t.test('手动加入时登录失效，重新登录保留邀请码且清空暗号', async () => {
    role = 1
    await page.goto(origin + '/join-class')
    await input.fill(code)
    await phrase.fill(' 读书 ')
    role = null
    await button('确认加入').click()
    await login()
    assert.equal(await input.inputValue(), code)
    assert.equal(await phrase.inputValue(), '')
    assert.equal(page.url(), link)
  })

  await t.test('邀请注册仅创建学生账号，保留邀请码，确认之前不入班', async () => {
    role = null
    member = false
    const count = joins.length
    await page.goto(link)
    await visible('班级邀请')
    await button('注册学生账号').press('Enter')
    await visible('邀请码已保留。注册后，请确认加入班级。')
    assert.ok(await page.locator('#login-id').evaluate(el => el === document.activeElement))
    await button('注册并登录').click()
    assert.equal(registrations.length, 0)
    await fillRegistration('new-student')
    await page.locator('#login-password').fill('1234567')
    await page.locator('#confirm-password').fill('1234567')
    await button('注册并登录').click()
    assert.equal(registrations.length, 0)
    await fillRegistration('new-student')
    await page.locator('#confirm-password').fill('wrong-test')
    await button('注册并登录').click()
    await visible('两次输入的密码不一致，请重新确认。')
    assert.equal(registrations.length, 0)
    await checkLayout()
    await page.locator('#confirm-password').fill('read-test')
    waitForRegistration = Promise.withResolvers()
    await page.locator('#confirm-password').press('Enter')
    await page.locator('.ant-btn-loading').waitFor()
    assert.ok(await page.locator('#login-id').isDisabled())
    assert.ok(await button('返回登录').isDisabled())
    waitForRegistration.resolve()
    await input.waitFor()
    assert.deepEqual(registrations, [{ log_id: 'new-student', password: 'read-test', role: 1 }])
    assert.equal(joins.length, count)
    assert.equal(await input.inputValue(), code)
    assert.equal(await phrase.inputValue(), '')
    assert.equal(page.url(), link)
    await phrase.fill(' 读书 ')
    await button('确认加入').click()
    await visible(classroom.name)
    assert.equal(joins.length, count + 1)
  })

  await t.test('账号已创建但会话未恢复时改用登录，保留邀请，不重复注册', async () => {
    role = null
    const count = joins.length
    await page.goto(link)
    await button('注册学生账号').click()
    await fillRegistration('session-lost')
    await button('注册并登录').click()
    await visible('学生账号已创建，暂时无法恢复登录状态。请使用新账号登录。')
    assert.equal(await page.locator('#login-id').inputValue(), 'session-lost')
    assert.equal(await page.locator('#login-password').inputValue(), '')
    await page.locator('#login-password').fill('read-test')
    await button('登录').click()
    await input.waitFor()
    assert.equal(page.url(), link)
    assert.equal(joins.length, count)
    assert.equal(registrations.length, 2)
  })

  await page.setViewportSize({ width: 320, height: 640 })
  await t.test('窄屏重复 ID 和网络失败可恢复，切回登录清空密码并保留邀请', async () => {
    role = null
    await page.goto(link)
    await button('注册学生账号').click()
    await fillRegistration('offline')
    await button('注册并登录').click()
    await visible('未能确认注册结果。请先尝试登录，避免重复注册。')
    await page.locator('#login-id').fill('student01')
    await page.locator('[role=alert]').waitFor({ state: 'hidden' })
    await page.locator('#confirm-password').press('Enter')
    await visible('登录 ID 已被使用，请更换 ID 或使用已有账号登录。')
    await checkLayout()
    await button('返回登录').click()
    assert.equal(await page.locator('#login-id').inputValue(), 'student01')
    assert.equal(await page.locator('#login-password').inputValue(), '')
    await page.locator('#login-password').fill('123456')
    await button('登录').click()
    await input.waitFor()
    assert.equal(page.url(), link)
    await checkLayout()
  })

  await t.test('窄屏普通注册进入空班级列表，教师角色不可选', async () => {
    role = null
    member = false
    await page.goto(origin + '/login')
    await visible('欢迎回来')
    await button('注册学生账号').click()
    await fillRegistration('new-mobile')
    await checkLayout()
    await button('注册并登录').click()
    await visible('还没有班级')
    assert.equal(registrations.at(-1).role, 1)
    await button('加入班级').waitFor()
  })
  await t.test('窄屏手动输入无效邀请码，可改用链接，重复加入正常返回列表', async () => {
    role = 1
    member = true
    await page.goto(origin)
    await button('加入班级').click()
    assert.ok(await button('确认加入').isDisabled())
    await input.fill('expired')
    await button('确认加入').click()
    await visible('邀请无效或已过期，请向老师获取新邀请。')
    await checkLayout()
    await input.fill(link)
    await phrase.fill(' 读书 ')
    await button('确认加入').click()
    await visible('你已在该班级中')
    await visible(classroom.name)
  })

  await t.test('窄屏老师可撤销其他窗口生成的邀请，兼容邀请已不存在', async () => {
    role = 2
    revokeMissing = true
    await page.goto(origin + '/classes/12')
    await visible('暂无已发布任务')
    await checkLayout()
    await button('邀请学生').click()
    await button('撤销邀请').waitFor()
    await page.getByRole('dialog').waitFor()
    await checkLayout()
    await button('撤销邀请').click()
    await button('确认撤销').click()
    await visible('邀请已不存在')
  })
  assert.deepEqual(errors, [])
})
