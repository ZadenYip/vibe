import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const origin = 'https://study.test'
const overview = { totalCount: 1, dueCount: 0, newCount: 0, earlyCount: 1 }
const emptyStats = {
  recentDays: Array.from({ length: 7 }, (_, i) => ({
    date: `2026-12-${15 + i}`, newSenseCount: 0, reviewCount: 0, durationMs: 0,
  })),
  studyDays: 0, reviewCount: 0, durationMs: 0, ratingCounts: [0, 0, 0, 0],
}
const fullStats = {
  recentDays: emptyStats.recentDays.map((day, i) => ({
    ...day, newSenseCount: [2, 1, 0, 0, 3, 0, 1][i],
    reviewCount: [1, 2, 0, 3, 1, 0, 4][i], durationMs: [900, 3000, 0, 4000, 1000, 0, 61500][i],
  })),
  studyDays: 9, reviewCount: 24, durationMs: 3750000, ratingCounts: [2, 4, 12, 6],
}
const generatedExamples = [
  { sentence: 'We ate lunch on the river bank.', targetForm: 'bank', translation: '我们在河岸上吃午饭。' },
  { sentence: 'The banks of this river are green.', targetForm: 'banks', translation: '这条河的两岸是绿色的。', targetTranslation: '两岸' },
  { sentence: 'A boat stopped near the muddy bank.', targetForm: 'bank', translation: '一条船停在泥泞的河岸边。' },
]
const card = {
  cardId: 7, senseId: 12,
  content: {
    word: 'bank', phonetic: { bre: '/bæŋk/', ame: null }, partOfSpeech: 'noun',
    sourceDefinition: 'Land by a river.', targetDefinition: '河岸',
    generatedExamples: [],
    canGenerate: false,
    contexts: Array.from({ length: 4 }, (_, i) => ({
      text: `Example ${i + 1}`, translation: `译文 ${i + 1}`,
    })),
  },
}

async function checkLayout(page) {
  const issues = await page.locator('main').evaluate(main => {
    const errors = []
    if (document.documentElement.scrollWidth > innerWidth) errors.push('horizontal overflow')
    for (const el of document.querySelectorAll('main *, [role=dialog] *')) {
      if (!el.getClientRects().length || ![...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue
      if (parseFloat(getComputedStyle(el).fontSize) < 12) errors.push(el.textContent)
      const rect = el.getBoundingClientRect()
      if (rect.left < 0 || rect.right > innerWidth) errors.push(el.textContent)
    }
    const panels = [...main.querySelectorAll('.study-statistics > *')].map(el => el.getBoundingClientRect())
    for (const [i, a] of panels.entries()) {
      if (a.left < 16 || a.right > innerWidth - 16) errors.push('panel gutter')
      for (const b of panels.slice(i + 1)) {
        if (b.left < a.right + 4 && b.top < a.bottom + 4) errors.push('panel spacing')
      }
    }
    const buttons = [...main.querySelectorAll('footer button')].map(el => el.getBoundingClientRect())
    for (const [i, a] of buttons.entries()) {
      for (const b of buttons.slice(i + 1)) {
        if (b.left < a.right + 4 && b.top < a.bottom + 4) errors.push('button spacing')
      }
    }
    return errors
  })
  assert.deepEqual(issues, [])
}

test('学习概览与连续取卡（仅使用本地构建和模拟接口）', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true })
  page.setDefaultTimeout(4000)
  const button = name => page.getByRole('button', { name, exact: true })
  const visible = text => page.getByText(text, { exact: true }).waitFor()
  const draws = [], reviews = [], errors = []
  let counts = overview
  let statistics
  let draw = route => route.fulfill({ json: { card } })
  let review
  let generate
  let history
  page.on('pageerror', err => errors.push(err.message))
  await page.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) return route.abort()
    const path = url.pathname
    if (path === '/v1/auth/me') return route.fulfill({ json: { id: 1, role: 1 } })
    if (path === '/v1/study/overview') return route.fulfill({ json: counts })
    if (path === '/v1/study/statistics') return statistics(route)
    if (path.endsWith('/reviewHistory')) return history(route, path)
    if (path === '/v1/study:generateExamples') return generate(route)
    if (path === '/v1/study:draw') {
      draws.push(request.postData())
      return draw(route)
    }
    if (path === '/v1/study:review') {
      reviews.push(request.postDataJSON())
      return review(route)
    }
    const file = request.isNavigationRequest() ? '/index.html' : path
    if (!/^\/(index\.html|favicon\.svg|assets\/[\w.-]+)$/.test(file)) return route.abort()
    return route.fulfill({ path: fileURLToPath(new URL('../dist' + file, import.meta.url)) })
  })

  async function scenario(name, path, run) {
    await t.test(name, async () => {
      counts = overview
      statistics = route => route.fulfill({ json: fullStats })
      draws.length = reviews.length = 0
      draw = route => route.fulfill({ json: { card } })
      review = route => route.fulfill({ status: 204 })
      await page.goto(origin + path)
      await run()
      for (const body of draws) assert.equal(body, null)
    })
  }

  async function checkStatistics() {
    await visible('12 次 · 50%')
    const stats = page.getByRole('region', { name: '个人学习统计' })
    assert.deepEqual(await stats.locator('.ant-statistic-content').allTextContents(),
      ['1', '4', '1分2秒', '9', '24', '1小时2分'])
    assert.deepEqual(await stats.locator('time').allTextContents(),
      ['12/15', '12/16', '12/17', '12/18', '12/19', '12/20', '12/21'])
    const headers = stats.getByRole('columnheader')
    assert.deepEqual(await headers.allTextContents(), ['日期', '新增义项', '复习次数'])
    assert.ok(await headers.evaluateAll(cells => cells.every(cell =>
      getComputedStyle(cell).backgroundColor === getComputedStyle(cell.closest('.ant-card')).backgroundColor)))
    assert.deepEqual(await stats.locator('tbody tr').last().locator('td').allTextContents(), ['12/21', '1', '4'])
    assert.deepEqual(await stats.locator('.study-ratings .section-title-row').allTextContents(),
      ['忘记了2 次 · 8.3%', '困难4 次 · 16.7%', '记住了12 次 · 50%', '很轻松6 次 · 25%'])
    await checkLayout(page)
  }

  await scenario('统计说明按需显示，支持悬停、键盘聚焦和触屏点按', '/study', async () => {
    await visible('累计 24 次')
    const hint = button('学习统计说明')
    const tip = page.getByRole('tooltip')
    assert.equal(await page.locator('main').getByText(/北京时间/).count(), 0)
    await hint.hover()
    await tip.waitFor()
    assert.match(await tip.innerText(), /每日按北京时间 0 点划分。\s*复习用时从卡片展示到提交评分，\s*不含阅读时间。/)
    await page.mouse.move(0, 0)
    await tip.waitFor({ state: 'hidden' })
    await button('开始学习').press('Tab')
    await tip.waitFor()
    assert.ok(await hint.evaluate(el => el === document.activeElement && el.hasAttribute('aria-describedby')))
    await page.keyboard.press('Escape')
    await tip.waitFor({ state: 'hidden' })
    await page.keyboard.press('Shift+Tab')
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 640 })
      await hint.tap()
      await tip.waitFor()
      await tip.evaluate(async el => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        await Promise.allSettled(el.closest('.ant-tooltip').getAnimations().map(a => a.finished))
      })
      const box = await tip.boundingBox()
      assert.ok(box.x >= 16 && box.x + box.width <= width - 16)
      assert.ok(await tip.evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 12))
      await page.getByRole('heading', { name: '个人学习统计' }).tap()
      await tip.waitFor({ state: 'hidden' })
    }
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  await scenario('统计独立加载、失败可重试，刷新展示最近七天与全部评分', '/study', async () => {
    await checkStatistics()
    const waiting = Promise.withResolvers()
    statistics = async route => {
      await waiting.promise
      return route.fulfill({ status: 503, json: {} })
    }
    await button('刷新').press('Enter')
    await visible('正在读取学习统计')
    assert.ok(await button('开始学习').isEnabled())
    await checkLayout(page)
    waiting.resolve()
    await visible('暂时无法读取学习统计。')
    assert.ok(await button('开始学习').isEnabled())
    await checkLayout(page)
    statistics = route => route.fulfill({ json: {
      ...emptyStats, studyDays: 1,
      recentDays: emptyStats.recentDays.map((day, i) => i === 6 ? { ...day, newSenseCount: 1 } : day),
    } })
    await button('重试').press('Enter')
    await visible('还没有评分记录。')
    assert.deepEqual(await page.locator('.study-statistics .ant-statistic-content').allTextContents(),
      ['1', '0', '0秒', '1', '0', '0秒'])
    assert.equal(await page.locator('main').getByText(/NaN|Infinity/).count(), 0)
    assert.equal(draws.length, 0)
    statistics = route => route.fulfill({ json: fullStats })
    await button('刷新').press('Enter')
    await visible('12 次 · 50%')
  })

  await scenario('评分后手动结束和空队列返回都会重新读取统计', '/study', async () => {
    await visible('累计 24 次')
    for (const manual of [true, false]) {
      await button('开始学习').press('Enter')
      await button('查看答案').press('Enter')
      statistics = route => route.fulfill({ json: {
        ...fullStats, reviewCount: 24 + reviews.length, ratingCounts: [2, 4, 12 + reviews.length, 6],
        recentDays: fullStats.recentDays.map((day, i) => i === 6
          ? { ...day, reviewCount: 4 + reviews.length } : day),
      } })
      if (!manual) {
        draw = route => route.fulfill({ json: { card: null } })
        counts = { ...overview, earlyCount: 0 }
      }
      await button('记住了').press('Enter')
      if (manual) {
        await button('查看答案').waitFor()
        await button('结束学习').press('Enter')
      }
      await visible(manual ? '累计 25 次' : '累计 26 次')
      assert.equal(await page.locator('tbody tr').last().locator('td').last().textContent(), manual ? '5' : '6')
    }
  })

  await scenario('仅剩今日学习卡时可开始，刷新重取正面并重置展开状态', '/study', async () => {
    await visible('当前待学习 1 张')
    assert.equal(draws.length, 0)
    await checkLayout(page)
    await button('开始学习').press('Enter')
    await visible('Example 3')
    assert.equal(page.url(), origin + '/study/review')
    assert.equal(await page.getByText('Example 4').count(), 0)
    await button('查看更多例句').click()
    await visible('Example 4')
    await button('查看答案').press('Enter')
    await visible('河岸')
    await visible('译文 4')
    await checkLayout(page)
    await page.reload()
    await visible('bank')
    assert.equal(await page.getByText('河岸').count(), 0)
    assert.equal(await page.getByText('Example 4').count(), 0)
    assert.equal(draws.length, 2)
    assert.equal(reviews.length, 0)
  })

  await scenario('评分成功才继续取卡，取卡失败可单独重试', '/study/review', async () => {
    await visible('bank')
    const saved = Promise.withResolvers()
    review = async route => {
      await saved.promise
      return route.fulfill({ status: 204 })
    }
    draw = route => route.abort()
    await button('查看答案').click()
    await button('记住了').click()
    await page.locator('footer .ant-btn-loading').waitFor()
    assert.ok(await button('结束学习').isDisabled())
    assert.equal(await page.locator('footer button:disabled').count(), 4)
    assert.equal(draws.length, 1)
    saved.resolve()
    await button('重新取卡').waitFor()
    assert.equal(reviews.length, 1)
    assert.equal(reviews[0].cardId, 7)
    assert.equal(reviews[0].rating, 3)
    assert.ok(Number.isInteger(reviews[0].durationMs) && reviews[0].durationMs >= 0)
    const retry = Promise.withResolvers()
    draw = async route => {
      await retry.promise
      return route.fulfill({ json: { card } })
    }
    await button('重新取卡').click()
    await visible('正在取卡')
    retry.resolve()
    await button('查看答案').waitFor()
    assert.equal(draws.length, 3)
    assert.equal(reviews.length, 1)
  })

  await scenario('四档评分逐次提交，同一张卡可以再次出现', '/study/review', async () => {
    for (const label of ['忘记了', '困难', '记住了', '很轻松']) {
      await button('查看答案').click()
      await button(label).click()
    }
    await button('查看答案').waitFor()
    assert.deepEqual(reviews.map(request => request.rating), [1, 2, 3, 4])
    assert.equal(draws.length, 5)
  })

  await scenario('评分响应丢失时禁止重发，刷新后按空队列返回概览', '/study/review', async () => {
    review = route => route.abort()
    await button('查看答案').click()
    await button('困难').click()
    await page.getByText(/无法确认评分/).waitFor()
    assert.equal(await button('重新取卡').count(), 0)
    assert.equal(await page.locator('footer button:disabled').count(), 4)
    assert.equal(draws.length, 1)
    counts = { ...overview, earlyCount: 0 }
    draw = route => route.fulfill({ json: { card: null } })
    await page.reload()
    await visible('当前没有待学习的卡片')
    assert.equal(page.url(), origin + '/study')
    assert.equal(reviews.length, 1)
    assert.equal(draws.length, 2)
    assert.equal(await button('开始学习').count(), 0)
  })

  const dialog = page.getByRole('dialog', { name: '复习记录' })
  const progress = {
    state: 1, reviewCount: 8, dueTime: '2026-12-20T16:05:00Z',
    recentReviews: [1, 2, 3, 4, 1].map((rating, i) => ({
      reviewTime: `2026-12-20T15:0${5 - i}:00Z`, rating, durationMs: 800 + i * 1000,
    })),
  }
  await scenario('翻面后按需查看本义项记录，失败可重试，换卡清除进度', '/study/review', async () => {
    const requests = []
    const wait = Promise.withResolvers()
    history = async (route, path) => {
      requests.push([route.request().method(), path])
      if (requests.length === 1) {
        await wait.promise
        return route.fulfill({ status: 503, json: {} })
      }
      return route.fulfill({ json: requests.length === 2 ? progress : {
        state: 0, reviewCount: 0, dueTime: null, recentReviews: [],
      } })
    }
    await button('查看答案').waitFor()
    assert.equal(await button('复习记录').count(), 0)
    await button('查看答案').press('Enter')
    await button('复习记录').waitFor()
    assert.deepEqual(requests, [])
    await button('复习记录').press('Enter')
    await dialog.getByText('正在读取复习记录').waitFor()
    wait.resolve()
    await dialog.getByText('暂时无法读取复习记录。').waitFor()
    await button('重试').press('Enter')
    await dialog.getByText('累计评分 8 次').waitFor()
    await dialog.getByText('学习中').waitFor()
    await dialog.getByText(/bank.*河岸/).waitFor()
    await dialog.getByText('很轻松').waitFor()
    await dialog.getByText(/2026\/12\/21 00:05:00/).waitFor()
    assert.equal(await dialog.locator('time').count(), 6)
    await checkLayout(page)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(reviews.length, 0)
    draw = route => route.fulfill({ json: { card: {
      ...card, cardId: 8, senseId: 13, content: { ...card.content, targetDefinition: '银行' },
    } } })
    await button('记住了').click()
    await button('查看答案').click()
    await button('复习记录').click()
    await dialog.getByText(/bank.*银行/).waitFor()
    await dialog.getByText('这个义项还没有评分记录。').waitFor()
    assert.equal(await dialog.locator('time').count(), 0)
    await button('返回学习').press('Enter')
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await button('记住了').isEnabled())
    assert.deepEqual(requests, [7, 7, 8].map(id => ['GET', `/v1/study/cards/${id}/reviewHistory`]))
    assert.equal(reviews.length, 1)
  })

  const withExamples = (items = generatedExamples, targetDefinition = card.content.targetDefinition) => route => route.fulfill({ json: {
    card: { ...card, content: { ...card.content, targetDefinition, generatedExamples: items, canGenerate: true } },
  } })
  const translatedWords = page.locator('.study-examples p mark')
  await scenario('旧例句仅高亮能唯一定位的译词，不猜测重复或未命中的文字', '/study', async () => {
    const items = [
      { sentence: 'Mia opened a bank account to save money for her trip.', targetForm: 'bank', translation: '米娅开了一个银行账户，为旅行存钱。' },
      { sentence: 'The bank moved across the road.', targetForm: 'bank', translation: '这家银行搬到了另一家银行对面。' },
      { sentence: 'My bank closes early on Fridays.', targetForm: 'bank', translation: '我开户的地方周五关门很早。' },
    ]
    draw = withExamples(items, '银行')
    await button('开始学习').press('Enter')
    await button('查看答案').waitFor()
    assert.equal(await page.locator('.study-examples p').count(), 0)
    await button('查看答案').press('Enter')
    await visible(items[0].translation)
    assert.deepEqual(await translatedWords.allTextContents(), ['银行'])
    await button('查看更多例句').press('Enter')
    await visible(items[2].translation)
    assert.deepEqual(await page.locator('.study-examples p').allTextContents(), items.map(item => item.translation))
    assert.deepEqual(await translatedWords.allTextContents(), ['银行'])
  })

  await scenario('按义项高亮一句，翻面展开译文、其他例句与词典，重生成失败不影响评分', '/study', async () => {
    draw = withExamples()
    await button('开始学习').press('Enter')
    await page.locator('mark').waitFor()
    assert.deepEqual(await page.locator('mark').allTextContents(), ['bank'])
    assert.equal(await page.getByText(generatedExamples[0].translation).count(), 0)
    assert.equal(await page.getByText('Example 1').count(), 0)
    assert.equal(await button('重新生成例句').count(), 0)
    await checkLayout(page)
    await button('查看答案').press('Enter')
    await visible(generatedExamples[0].translation)
    await button('查看更多例句').press('Enter')
    await visible(generatedExamples[2].translation)
    assert.deepEqual(await page.locator('.example-english mark').allTextContents(), ['bank', 'banks', 'bank'])
    assert.deepEqual(await translatedWords.allTextContents(), ['河岸', '两岸', '河岸'])
    await button('查看词典例句').press('Enter')
    await visible('译文 4')
    await checkLayout(page)
    await button('收起词典例句').press('Enter')
    generate = route => {
      assert.deepEqual(route.request().postDataJSON(), { cardId: 7, regenerate: true })
      return route.fulfill({ status: 503, json: { detail: { message: '生成暂时不可用' } } })
    }
    await button('重新生成例句').press('Enter')
    await visible('生成暂时不可用')
    await visible(generatedExamples[0].translation)
    assert.deepEqual(await translatedWords.allTextContents(), ['河岸', '两岸', '河岸'])
    const delayed = Promise.withResolvers()
    const finished = Promise.withResolvers()
    const sent = page.waitForRequest(origin + '/v1/study:generateExamples')
    generate = async route => {
      await delayed.promise
      finished.resolve(route.fulfill({ json: { generatedExamples } }))
    }
    await button('重新生成例句').click()
    await page.locator('.study-examples .ant-btn-loading').waitFor()
    assert.deepEqual((await sent).postDataJSON(), { cardId: 7, regenerate: true })
    draw = route => route.fulfill({ json: { card: {
      cardId: 8, senseId: 13, content: {
        ...card.content, sourceDefinition: 'A financial institution.', targetDefinition: '银行',
        contexts: [{ text: 'I work at a bank.', translation: '我在银行工作。' }],
      },
    } } })
    await button('忘记了').click()
    await visible('I work at a bank.')
    delayed.resolve()
    await finished.promise
    await button('查看答案').press('Enter')
    await visible('银行')
    await visible('我在银行工作。')
    assert.equal(await page.locator('mark').count(), 0)
    assert.deepEqual(reviews.map(({ cardId, rating }) => [cardId, rating]), [[7, 1]])
  })

  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 640 })
    await scenario(`${width}px 查看答案时英文例句保持原位，释义显示在例句下方`, '/study', async () => {
      draw = withExamples()
      await button('开始学习').click()
      const english = page.locator('.example-english')
      await english.waitFor()
      const label = page.getByText('AI 简单例句', { exact: true })
      assert.equal(await label.count(), 0)
      const before = await english.boundingBox()
      assert.equal(await page.locator('.study-word section').count(), 0)
      await button('查看答案').press('Enter')
      await visible(generatedExamples[0].translation)
      await button('复习记录').waitFor()
      assert.equal(await label.count(), 0)
      assert.deepEqual(await english.boundingBox(), before)
      assert.equal(await translatedWords.textContent(), '河岸')
      const markStyle = el => {
        const { color, backgroundColor, fontWeight, borderRadius } = getComputedStyle(el)
        return { color, backgroundColor, fontWeight, borderRadius }
      }
      assert.deepEqual(await translatedWords.evaluate(markStyle), await english.locator('mark').evaluate(markStyle))
      const examples = await page.locator('.study-examples').boundingBox()
      const definition = await page.locator('.study-word section').boundingBox()
      assert.ok(definition.y >= examples.y + examples.height)
      await checkLayout(page)
    })

    await scenario(`${width}px 重新生成超时后保留旧例句，在原卡重试成功`, '/study', async () => {
      const requests = []
      const retry = Promise.withResolvers()
      const message = '暂时无法生成例句，仍可继续评分。'
      const replacement = [
        { sentence: 'We walked along the bank at noon.', targetForm: 'bank', translation: '中午我们沿着河岸散步。' },
        { sentence: 'The bank was covered in flowers.', targetForm: 'bank', translation: '河岸上开满了花。' },
        { sentence: 'Two ducks swam to the far bank.', targetForm: 'bank', translation: '两只鸭子游到了对岸。', targetTranslation: '对岸' },
      ]
      draw = withExamples()
      generate = async route => {
        requests.push(route.request().postDataJSON())
        if (requests.length === 1) return route.fulfill({
          status: 503, json: { detail: { code: 'EXAMPLES_UNAVAILABLE', message } },
        })
        await retry.promise
        return route.fulfill({ json: { generatedExamples: replacement } })
      }
      await button('开始学习').press('Enter')
      await button('查看答案').press('Enter')
      await button('查看更多例句').press('Enter')
      const sentences = page.locator('.example-english')
      const old = generatedExamples.map(item => item.sentence)
      await button('重新生成例句').press('Enter')
      await visible(message)
      assert.deepEqual(await sentences.allTextContents(), old)
      assert.ok(await button('记住了').isEnabled())
      await checkLayout(page)
      await button('重新生成例句').press('Enter')
      await page.locator('.study-examples .ant-btn-loading').waitFor()
      assert.deepEqual(await sentences.allTextContents(), old)
      retry.resolve()
      await visible(replacement[0].translation)
      assert.equal(await page.getByText(message).count(), 0)
      await button('查看更多例句').press('Enter')
      assert.deepEqual(await sentences.allTextContents(), replacement.map(item => item.sentence))
      assert.deepEqual(await translatedWords.allTextContents(), ['河岸', '河岸', '对岸'])
      await checkLayout(page)
      assert.deepEqual(requests, Array(2).fill({ cardId: 7, regenerate: true }))
      assert.equal(draws.length, 1)
      assert.deepEqual(reviews, [])
    })
  }

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 640 })
    await scenario(`${width}px 下统计无溢出、卡片有间距`, '/study', checkStatistics)
  }
  await scenario('窄屏统计失败仍能直接开始学习', '/study', async () => {
    await visible('累计 24 次')
    statistics = route => route.abort()
    await button('刷新').press('Enter')
    await visible('暂时无法读取学习统计。')
    await checkLayout(page)
    await button('开始学习').press('Enter')
    await visible('bank')
    assert.equal(draws.length, 1)
  })
  await scenario('窄屏查看五条记录，关闭弹窗仍可继续评分', '/study/review', async () => {
    history = route => route.fulfill({ json: progress })
    await button('查看答案').click()
    await button('复习记录').click()
    await dialog.getByText('最近 5 次评分（北京时间）').waitFor()
    await checkLayout(page)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await button('记住了').isEnabled())
    assert.equal(reviews.length, 0)
  })
  await scenario('窄屏旧卡手动生成，正在生成时可继续评分，成功后保留词典', '/study', async () => {
    draw = withExamples([])
    await button('开始学习').click()
    await button('查看答案').click()
    await visible('译文 1')
    generate = route => route.fulfill({ status: 409, json: { detail: { message: '例句正在生成，请稍后再试。' } } })
    await button('生成简单例句').click()
    await visible('例句正在生成，请稍后再试。')
    await checkLayout(page)
    const wait = Promise.withResolvers()
    generate = async route => {
      assert.deepEqual(route.request().postDataJSON(), { cardId: 7, regenerate: false })
      await wait.promise
      await route.fulfill({ json: { generatedExamples } })
    }
    await button('生成简单例句').click()
    await page.locator('.study-examples .ant-btn-loading').waitFor()
    assert.ok(await button('记住了').isEnabled())
    wait.resolve()
    await visible(generatedExamples[0].translation)
    await button('查看更多例句').click()
    await button('查看词典例句').click()
    await visible('译文 4')
    await checkLayout(page)
    await button('结束学习').click()
    assert.equal(reviews.length, 0)
  })
  await scenario('窄屏空概览、无例句与手动结束', '/study', async () => {
    await visible('当前待学习 1 张')
    counts = { ...counts, totalCount: 0, earlyCount: 0 }
    statistics = route => route.fulfill({ json: emptyStats })
    await button('刷新').click()
    await visible('还没有学习卡片')
    await visible('还没有评分记录。')
    await checkLayout(page)
    counts = { ...overview, newCount: 1, earlyCount: 0 }
    draw = route => route.fulfill({ json: { card: { ...card, content: {
      ...card.content, contexts: [], phonetic: { bre: null, ame: null },
      partOfSpeech: null, targetDefinition: null,
    } } } })
    await button('刷新').click()
    await button('开始学习').waitFor()
    await checkLayout(page)
    await button('开始学习').click()
    await visible('bank')
    assert.equal(await button('查看更多例句').count(), 0)
    await button('查看答案').click()
    await visible('Land by a river.')
    await checkLayout(page)
    await button('结束学习').click()
    await visible('当前待学习 1 张')
    assert.equal(reviews.length, 0)
  })
  await scenario('不可用卡片禁止重复评分，返回概览重新计数', '/study/review', async () => {
    review = route => route.fulfill({
      status: 404, json: { detail: { code: 'LEARNING_CARD_NOT_FOUND' } },
    })
    await button('查看答案').click()
    await button('很轻松').click()
    const notice = page.getByText(/这张卡片已不可用/)
    await notice.waitFor()
    await page.waitForFunction(() => window.scrollY === 0)
    const box = await notice.boundingBox()
    assert.ok(box.y >= 0 && box.y + box.height <= page.viewportSize().height)
    assert.ok((await button('结束学习').boundingBox()).y >= 0)
    assert.equal(await page.locator('footer button:disabled').count(), 4)
    await checkLayout(page)
    counts = { ...overview, earlyCount: 0 }
    await button('结束学习').click()
    await visible('当前没有待学习的卡片')
    assert.equal(reviews.length, 1)
    assert.equal(draws.length, 1)
  })
  assert.deepEqual(errors, [])
})
