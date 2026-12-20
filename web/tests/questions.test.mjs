import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const origin = 'https://reading.test'
const task = '/v1/classes/1/readingTasks/2'
const first = '🌳 I left the bank at five. '
const sentence = 'Then I sat on the bank of the river.'
const content = first + sentence
const answer = '这里的 bank 是河岸。<b>river</b> 提供了线索。'

test('阅读原句问答（模拟接口）', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(4500)
  const button = name => page.getByRole('button', { name, exact: true })
  const text = page.locator('.reader-text')
  const modal = page.getByRole('dialog', { name: '原句问答' })
  const input = page.getByLabel('你的问题')
  const questions = [], lookups = [], cards = [], errors = []
  let failure, pending
  page.on('pageerror', cause => errors.push(cause.message))
  await page.route('**/*', async route => {
    const req = route.request()
    const { origin: host, pathname, search } = new URL(req.url())
    if (host !== origin) return route.abort()
    if (pathname === '/v1/auth/me') return route.fulfill({ json: { id: 2, role: 1 } })
    if (pathname === '/v1/classes/1') return route.fulfill({ json: { id: 1, name: '阅读班', member_count: 2 } })
    if (pathname === '/v1/classes/1/readingTasks') return route.fulfill({ json: {
      page: 1, totalPages: 1, myClassNewSenseCount: cards.length,
      readingTasks: [{ name: task.slice(4), title: 'The River', publishTime: '2026-12-19T12:00:00Z' }],
    } })
    if (pathname === task) return route.fulfill({ json: {
      name: task.slice(4), title: 'The River', publishTime: '2026-12-19T12:00:00Z',
      ...(search === '?view=FULL' && { content }),
    } })
    if (pathname === task + ':enter' || pathname === task + ':heartbeat') return route.fulfill({ status: 204 })
    if (pathname === task + ':lookupWord') {
      lookups.push(req.postDataJSON())
      return route.fulfill({ json: { word: 'bank', phoneticSymbol: {}, senses: [
        { partOfSpeech: 'n.', definitions: [{ defId: 9, definition: { target: '河岸' }, examples: [] }] },
      ] } })
    }
    if (pathname === task + ':addToLearning') {
      cards.push(req.postDataJSON())
      return route.fulfill({ status: 204 })
    }
    if (pathname === task + ':askSentence') {
      questions.push(req.postDataJSON())
      if (failure) return route.fulfill({ status: failure.status, json: { detail: failure } })
      if (pending) await pending.promise
      return route.fulfill({ json: { answer } })
    }
    const file = req.isNavigationRequest() ? '/index.html' : pathname
    if (!/^\/(index\.html|favicon\.svg|assets\/[\w.-]+)$/.test(file)) return route.abort()
    return route.fulfill({ path: fileURLToPath(new URL('../dist' + file, import.meta.url)) })
  })

  async function select(phrase) {
    await text.evaluate((el, phrase) => {
      el.focus()
      const i = el.textContent.lastIndexOf(phrase)
      document.getSelection().setBaseAndExtent(el.firstChild, i, el.firstChild, i + phrase.length)
    }, phrase)
  }

  async function layout() {
    assert.deepEqual(await page.evaluate(() => {
      const issues = []
      if (document.documentElement.scrollWidth > innerWidth) issues.push('页面溢出')
      for (const el of document.querySelectorAll('.reader *, [role=dialog] *')) {
        if (!el.clientWidth || ![...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue
        const box = el.getBoundingClientRect()
        if (box.left < 0 || box.right > innerWidth || parseFloat(getComputedStyle(el).fontSize) < 12) {
          issues.push(el.textContent)
        }
      }
      return issues
    }), [])
  }

  await page.goto(origin + '/classes/1')
  await page.getByText('我在本班累计新增 0 个释义').waitFor()
  await page.getByRole('link', { name: 'The River' }).press('Enter')
  await button('开始阅读').click()
  await text.waitFor()
  await t.test('直接选择短语，提交时才发送原句和准确位置，保留纯文本回答', async () => {
    await select('bank of the river')
    await button('原句问答').waitFor()
    await text.press('Enter')
    await modal.getByText(sentence, { exact: true }).waitFor()
    await input.fill('  ')
    assert.ok(await button('发送问题').isDisabled())
    assert.deepEqual(questions, [])
    await input.fill(' 为什么是河岸？ ')
    pending = Promise.withResolvers()
    await input.press('Control+Enter')
    await modal.locator('.ant-btn-loading').getByText('正在回答').waitFor()
    await input.press('Control+Enter')
    pending.resolve()
    await modal.getByText(answer, { exact: false }).waitFor()
    assert.deepEqual(questions, [{ start: Array.from(first).length, sentence, selection: 'bank of the river', question: '为什么是河岸？' }])
    assert.deepEqual(lookups, [])
    await layout()
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'hidden' })
  })

  await t.test('词典内提问失败可保留输入，返回词典仍能加入学习', async () => {
    await select('bank')
    await button('查词典').click()
    await button('加入学习').waitFor()
    await button('原句问答').click()
    await modal.getByText(sentence, { exact: true }).waitFor()
    failure = { status: 503, code: 'READING_QA_UNAVAILABLE', message: '原句问答暂时不可用' }
    await input.fill('bank 是什么意思？')
    await button('发送问题').click()
    await modal.getByText(failure.message).waitFor()
    assert.equal(await input.inputValue(), 'bank 是什么意思？')
    assert.deepEqual(questions.at(-1), { start: Array.from(first).length, sentence, selection: 'bank', question: 'bank 是什么意思？' })
    await button('关闭问答').click()
    await button('加入学习').click()
    await button('已加入').waitFor()
    assert.deepEqual(lookups, [{ word: 'bank' }])
    assert.deepEqual(cards, [{ defId: 9 }])
    await button('关闭').click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
  })

  await t.test('加入学习后返回班级，自动刷新累计数', async () => {
    await page.getByRole('link', { name: /返回任务列表/ }).press('Enter')
    await page.getByText('我在本班累计新增 1 个释义').waitFor()
    await page.getByRole('link', { name: 'The River' }).press('Enter')
    await button('开始阅读').click()
    await text.waitFor()
  })

  await t.test('关闭等待中的问答，重新选择后忽略之前的结果', async () => {
    failure = undefined
    pending = Promise.withResolvers()
    await select(sentence)
    await button('原句问答').click()
    await input.fill('主语是什么？')
    await button('发送问题').click()
    await modal.locator('.ant-btn-loading').getByText('正在回答').waitFor()
    await button('关闭问答').click()
    await select('left the bank')
    await button('原句问答').click()
    pending.resolve()
    await modal.getByText('🌳 I left the bank at five.').waitFor()
    assert.equal(await input.inputValue(), '')
    assert.equal(await modal.locator('.sentence-answer').count(), 0)
    await button('关闭问答').click()
  })

  await t.test('窄屏显示限流和原文变动提示，手动重试后可阅读回答', async () => {
    await page.setViewportSize({ width: 320, height: 640 })
    await select(sentence)
    await button('原句问答').waitFor()
    await layout()
    await button('原句问答').click()
    await input.fill('解释这句话。')
    for (failure of [
      { status: 429, code: 'READING_QA_LIMIT', message: '请稍后再试。' },
      { status: 409, code: 'READING_TEXT_CHANGED', message: '原文已改变。' },
    ]) {
      await button('发送问题').click()
      await modal.getByText(failure.message).waitFor()
      await layout()
    }
    failure = undefined
    await button('发送问题').click()
    await modal.getByText(answer, { exact: false }).waitFor()
    await layout()
    await button('关闭问答').click()
  })

  await t.test('任务已不可访问时沿用阅读页的退出流程', async () => {
    failure = { status: 404, code: 'READING_TASK_NOT_FOUND', message: '任务不可访问' }
    await page.route(origin + '/v1/classes', route => route.fulfill({ json: [] }))
    const alert = page.waitForEvent('dialog')
    await select('sat on')
    await button('原句问答').click()
    await input.fill('这里的 on 可以省略吗？')
    const sent = button('发送问题').click()
    const notice = await alert
    const message = notice.message()
    await notice.accept()
    await sent
    assert.equal(message, '任务不存在或不可访问')
    await page.getByText('还没有班级').waitFor()
    assert.equal(page.url(), origin + '/')
  })
  assert.deepEqual(errors, [])
})
