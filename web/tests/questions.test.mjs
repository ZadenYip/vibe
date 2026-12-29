import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const origin = 'https://reading.test'
const task = '/v1/classes/1/readingTasks/2'
const first = '🌳 I left the bank at five. '
const sentence = 'Then I sat on the bank of the river.'
const bakery = 'He ran a bakery with his brother.'
const bakeryAnswer = '这里的 ran 是 run 的过去式，表示经营。'
const content = first + sentence + ' ' + bakery + ' They are running a cafe.'
const run = {
  word: 'run', phoneticSymbol: { bre: '/rʌn/' },
  senses: [{ partOfSpeech: 'verb', definitions: [
    { defId: 10, inLearning: false, definition: { src: 'move quickly on foot', target: '跑，奔跑' }, examples: [] },
    { defId: 11, inLearning: false, definition: { src: 'manage a business', target: '经营，管理' },
      examples: [{ src: 'I run a shop.', target: '我经营一家商店。' }] },
  ] }],
}
const ran = {
  word: 'ran', phoneticSymbol: { bre: '/ræn/' },
  senses: [{ partOfSpeech: '', definitions: [
    { defId: 12, inLearning: false, definition: { src: 'past of run', target: 'run 的过去式' }, examples: [] },
  ] }],
  lemmaEntry: run,
}
const answer = '这里的 bank 是河岸。<b>river</b> 提供了线索。'

test('阅读原句问答（模拟接口）', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(4500)
  const button = name => page.getByRole('button', { name, exact: true })
  const text = page.locator('.reader-text')
  const dictionary = page.locator('.dictionary-popover')
  const modal = page.getByRole('dialog', { name: '原句问答' })
  const input = page.getByLabel('你的问题')
  const questions = [], lookups = [], cards = [], errors = []
  let failure, pending, lookup, adding, reply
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
      if (lookup) return lookup(route)
      return route.fulfill({ json: { word: 'bank', phoneticSymbol: {}, senses: [
        { partOfSpeech: 'n.', definitions: [{ defId: 9, inLearning: cards.some(card => card.defId === 9), definition: { target: '河岸' }, examples: [] }] },
      ] } })
    }
    if (pathname === task + ':addToLearning') {
      if (adding) await adding.promise
      cards.push(req.postDataJSON())
      return route.fulfill({ status: 204 })
    }
    if (pathname === task + ':askSentence') {
      const question = req.postDataJSON()
      questions.push(question)
      if (failure) return route.fulfill({ status: failure.status, json: { detail: failure } })
      if (pending) await pending.promise
      return route.fulfill({ json: { answer: reply ?? (question.selection === 'ran' ? bakeryAnswer : answer) } })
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
    // 两帧后缩放动画也可能尚未开始。等 afterOpenChange 聚焦浮窗后再测量。
    if (await dictionary.count()) await page.locator('.dictionary-popover:focus-within').waitFor()
    assert.deepEqual(await page.evaluate(() => {
      const issues = []
      if (document.documentElement.scrollWidth > innerWidth) issues.push('页面溢出')
      for (const el of document.querySelectorAll('.reader *, [role=dialog] *')) {
        if (!el.getClientRects().length || ![...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue
        const box = el.getBoundingClientRect()
        if (box.left < 0 || box.right > innerWidth || parseFloat(getComputedStyle(el).fontSize) < 12) {
          issues.push(el.textContent)
        }
      }
      const dialog = document.querySelector('.sentence-modal')
      if (dialog) {
        const box = dialog.getBoundingClientRect()
        if (box.left < 12 || box.right > innerWidth - 12 || box.top < 8 || box.bottom > innerHeight - 8)
          issues.push('问答窗口贴边')
        const log = dialog.querySelector('.sentence-messages')
        if (log.scrollWidth > log.clientWidth) issues.push('对话横向溢出')
      }
      const panel = document.querySelector('.dictionary-popover')
      if (panel) {
        const box = panel.getBoundingClientRect()
        if (box.left < 12 || box.right > innerWidth - 12 || box.top < 8 || box.bottom > innerHeight - 8)
          issues.push('浮窗贴边')
        const body = panel.querySelector('.dictionary-body')
        if (body.scrollWidth > body.clientWidth) issues.push('浮窗横向溢出')
        const groups = panel.querySelectorAll('.dictionary-entry')
        if (groups.length === 2 && groups[1].getBoundingClientRect().top < groups[0].getBoundingClientRect().bottom + 4)
          issues.push('词条间距')
      }
      return issues
    }), [])
  }

  await page.goto(origin + '/classes/1')
  await button('班级信息').press('Enter')
  await page.getByRole('dialog').getByText('累计新增 0 个释义').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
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
    await modal.getByText('正在回答…').waitFor()
    await input.press('Control+Enter')
    pending.resolve()
    await modal.getByText(answer, { exact: false }).waitFor()
    assert.deepEqual(questions, [{ start: Array.from(first).length, sentence, selection: 'bank of the river', question: '为什么是河岸？' }])
    assert.deepEqual(lookups, [])
    await layout()
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'hidden' })
  })

  for (const width of [1440, 390, 320]) {
    await t.test(`${width}px 连续追问、Markdown 排版、失败重试和关闭清空`, async () => {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 640 })
      const open = async () => {
        await select('ran')
        await button('查词典').click()
        await button('原句问答').click()
        await modal.locator('.sentence-source mark').waitFor()
        assert.equal(await modal.locator('.sentence-source mark').textContent(), 'ran')
      }
      lookup = route => route.fulfill({ json: ran })
      const start = questions.length
      const replies = modal.locator('.sentence-answer')
      await open()
      await layout()
      await button('解释含义').click()
      assert.equal(questions.length, start)
      assert.ok((await input.inputValue()).includes('ran'))
      await input.fill('这里的 run 是什么意思？')
      await input.press('Shift+Enter')
      assert.ok((await input.inputValue()).includes('\n'))
      reply = '这里的 **run** 是“经营、运营”的意思。**He ran a bakery** 可理解为“他经营一家面包店”。\n\n- **ran** 是过去式\n- a bakery 是宾语'
      await input.press('Enter')
      await replies.locator('strong').first().waitFor()
      assert.equal(await replies.locator('strong').first().textContent(), 'run')
      assert.equal(await replies.locator('li').count(), 2)
      assert.ok(!(await replies.textContent()).includes('**'))
      assert.equal(await input.inputValue(), '')
      assert.ok(!('history' in questions.at(-1)))
      const previous = { question: questions.at(-1).question, answer: reply }
      await input.fill('那为什么不是跑步？')
      failure = { status: 503, message: '暂时无法回答' }
      await button('发送问题').click()
      await modal.getByText(failure.message).waitFor()
      assert.equal(await replies.count(), 1)
      assert.equal(await input.inputValue(), '那为什么不是跑步？')
      failure = undefined
      reply = '这里有宾语。\n\n> run a bakery\n\n[参考](https://example.com) ![图片](https://example.com/pic) <b>文本</b>'
      await input.press('Control+Enter')
      await replies.nth(1).locator('blockquote').waitFor()
      assert.deepEqual(questions.at(-1).history, [previous])
      assert.equal(await replies.locator('img, a, b').count(), 0)
      assert.equal(await modal.locator('.sentence-user').count(), 2)
      await layout()
      if (width === 1440) {
        for (let i = 1; i <= 10; i++) {
          await input.fill('追问 ' + i)
          await input.press('Enter')
          await replies.nth(i + 1).waitFor()
        }
        assert.equal(questions.at(-1).history.length, 10)
        assert.equal(questions.at(-1).history.at(-1).question, '追问 9')
        assert.equal(questions.at(-1).history[0].question, '那为什么不是跑步？')
      }
      await button('关闭问答').click()
      await modal.waitFor({ state: 'hidden' })
      await button('原句问答').click()
      await input.waitFor()
      assert.equal(await replies.count(), 0)
      assert.equal(await input.inputValue(), '')
      assert.equal(await modal.locator('.sentence-user').count(), 0)
      await input.fill('重新提问')
      await input.press('Enter')
      await replies.first().waitFor()
      assert.ok(!('history' in questions.at(-1)))
      await page.keyboard.press('Escape')
      await modal.waitFor({ state: 'hidden' })
      await button('关闭').click()
      reply = undefined
      lookup = undefined
    })
  }
  await page.setViewportSize({ width: 1440, height: 900 })

  await t.test('词典内提问失败可保留输入，返回词典仍能加入学习', async () => {
    const before = lookups.length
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
    assert.deepEqual(lookups.slice(before), [{ word: 'bank' }])
    assert.deepEqual(cards, [{ defId: 9 }])
    await button('关闭').click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
  })

  await t.test('加入学习后返回班级，自动刷新累计数', async () => {
    await page.getByRole('link', { name: /返回任务列表/ }).press('Enter')
    await button('班级信息').press('Enter')
    await page.getByRole('dialog').getByText('累计新增 1 个释义').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.getByRole('link', { name: 'The River' }).press('Enter')
    await button('开始阅读').click()
    await text.waitFor()
  })

  await t.test('重新进入文章时按服务端记录禁用已加入的释义', async () => {
    await select('bank')
    await button('查词典').click()
    await button('已加入').waitFor()
    assert.ok(await button('已加入').isDisabled())
    assert.equal(await button('加入学习').count(), 0)
    assert.deepEqual(cards, [{ defId: 9 }])
    await button('关闭').click()
  })

  await t.test('关闭等待中的问答，重新选择后忽略之前的结果', async () => {
    failure = undefined
    pending = Promise.withResolvers()
    await select(sentence)
    await button('原句问答').click()
    await input.fill('主语是什么？')
    await button('发送问题').click()
    await modal.getByText('正在回答…').waitFor()
    await button('关闭问答').click()
    await select('left the bank')
    await button('原句问答').click()
    pending.resolve()
    await modal.getByText('🌳 I left the bank at five.').waitFor()
    assert.equal(await input.inputValue(), '')
    assert.equal(await modal.locator('.sentence-answer').count(), 0)
    await button('关闭问答').click()
  })

  const original = page.getByRole('region', { name: '原词 ran' })
  const lemma = page.getByRole('region', { name: '原形 run' })
  async function checkGroups() {
    await lemma.getByText('经营，管理').waitFor()
    await original.getByText('run 的过去式').waitFor()
    assert.equal(await original.locator('.dictionary-row').count(), 1)
    assert.equal(await lemma.locator('.dictionary-row').count(), 2)
    assert.equal(await dictionary.locator('mark').textContent(), 'ran')
    assert.equal(await dictionary.locator('blockquote').textContent(), bakery)
    await layout()
    await button('查看原形').press('Enter')
    assert.ok(await lemma.evaluate(el => {
      const body = el.parentElement.getBoundingClientRect()
      const title = el.querySelector('h3').getBoundingClientRect()
      return el === document.activeElement && title.top >= body.top && title.bottom <= body.bottom
    }))
    await lemma.locator('summary').press('Enter')
    await lemma.getByText(/I run a shop/).waitFor()
    await layout()
  }

  for (const width of [1440, 390, 320]) {
    await t.test(`${width}px 英美音标同行、词性分框、释义分隔和双语例句换行`, async t => {
      t.after(async () => {
        lookup = undefined
        if (await dictionary.count()) {
          await button('关闭').click()
          await dictionary.waitFor({ state: 'hidden' })
        }
      })
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 640 })
      const entry = structuredClone(run)
      entry.phoneticSymbol.ame = '/rʌn/'
      entry.senses[0].definitions[0].examples = [
        { src: 'She runs along the river before going to work every morning.', target: '她每天早晨沿着河边跑步，然后去上班。' },
        { src: 'Run to the gate.', target: '跑到门口去。' },
        { src: 'The dog ran ahead.', target: '小狗跑到了前面。' },
        { src: 'We ran home.', target: '我们跑回家。' },
        { src: 'The children ran outside.', target: '孩子们跑到了外面。' },
        { src: 'I ran to catch the train.', target: '我跑着去赶火车。' },
        { src: 'Can you run faster?', target: '你能跑得更快吗？' },
        { src: 'They ran all the way.', target: '' },
      ]
      entry.senses.push({ partOfSpeech: 'noun', definitions: [
        { defId: 13, inLearning: false, definition: { src: 'an act of running', target: '跑步' }, examples: [] },
      ] })
      lookup = route => route.fulfill({ json: entry })
      await select('running')
      await button('查词典').click()
      const groups = dictionary.locator('.dictionary-group')
      await groups.last().getByText('noun').waitFor()
      await layout()
      const british = await dictionary.getByText('英 /rʌn/', { exact: true }).boundingBox()
      const american = await dictionary.getByText('美 /rʌn/', { exact: true }).boundingBox()
      assert.equal(american.y, british.y)
      assert.ok(american.x >= british.x + british.width + 8)
      assert.deepEqual(await groups.locator('.dictionary-pos').allTextContents(), ['verb', 'noun'])
      assert.equal(await groups.count(), 2)
      const rows = groups.first().locator('.dictionary-row')
      assert.equal(await rows.count(), 2)
      assert.equal(await rows.nth(1).evaluate(el => getComputedStyle(el).borderTopWidth), '1px')
      assert.ok(await groups.evaluateAll(els => els.every(el => getComputedStyle(el).borderWidth === '1px')))
      const summary = rows.first().locator('summary')
      await summary.press('Enter')
      const items = rows.first().locator('.dictionary-examples li')
      await items.first().waitFor()
      assert.equal(await items.count(), 8)
      assert.equal(await items.last().locator('p').count(), 1)
      assert.ok(await items.evaluateAll(els => els.slice(0, -1).every(el => {
        const en = el.querySelector('[lang=en]').getBoundingClientRect()
        const zh = el.querySelector('[lang=zh-CN]').getBoundingClientRect()
        return zh.top >= en.bottom + 4 && zh.left === en.left
      })))
      await layout()
      await summary.press('Enter')
      await items.first().waitFor({ state: 'hidden' })
    })
  }
  await page.setViewportSize({ width: 1440, height: 900 })

  await t.test('双命中按拼写分组，原句问答保留 ran，按选中的 run 义项建卡', async () => {
    const before = lookups.length
    const wait = Promise.withResolvers()
    lookup = async route => {
      await wait.promise
      return route.fulfill({ json: ran })
    }
    await select('ran')
    await button('查词典').waitFor()
    await text.press('Enter')
    await dictionary.getByText('正在查询…').waitFor()
    await layout()
    wait.resolve()
    await checkGroups()
    await button('原句问答').click()
    await modal.getByText(bakery, { exact: true }).waitFor()
    await input.fill('ran 在这里是什么意思？')
    await button('发送问题').click()
    await modal.getByText(bakeryAnswer, { exact: false }).waitFor()
    assert.equal(questions.at(-1).selection, 'ran')
    await button('关闭问答').click()
    const business = lemma.locator('.dictionary-row').filter({ hasText: '经营，管理' })
    adding = Promise.withResolvers()
    await business.getByRole('button', { name: '加入学习' }).press('Enter')
    await business.getByText('加入中…').waitFor()
    await page.keyboard.press('Escape')
    await dictionary.waitFor({ state: 'hidden' })
    await select('ran')
    await button('查词典').click()
    assert.ok(await business.getByRole('button', { name: '加入中…' }).isDisabled())
    adding.resolve()
    adding = undefined
    await business.getByText('已加入').waitFor()
    assert.ok(await business.getByRole('button', { name: '已加入' }).isDisabled())
    assert.equal(await dictionary.getByRole('button', { name: '加入学习' }).count(), 2)
    assert.deepEqual(cards.at(-1), { defId: 11 })
    assert.deepEqual(lookups.slice(before), [{ word: 'ran' }, { word: 'ran' }])
    assert.equal(cards.filter(card => card.defId === 11).length, 1)
    await page.keyboard.press('Escape')
    await dictionary.waitFor({ state: 'hidden' })
  })

  await t.test('未命中和失败可恢复，只命中原形时保留原词标题', async () => {
    lookup = route => route.fulfill({ contentType: 'application/json', body: 'null' })
    await select('bakery')
    await button('查词典').click()
    await dictionary.getByText('词典中未找到 bakery。').waitFor()
    await layout()
    await button('关闭').click()
    lookup = route => route.abort()
    await select('running')
    await button('查词典').click()
    await dictionary.getByText('暂时无法查询 running，请重试。').waitFor()
    await layout()
    lookup = route => route.fulfill({ json: run })
    await button('重试').press('Enter')
    await dictionary.getByText('running → run').waitFor()
    assert.equal(await dictionary.locator('.dictionary-entry').count(), 1)
    assert.equal(await button('查看原形').count(), 0)
    await button('关闭').click()
  })

  const prefix = (first + sentence + '\n\n').repeat(36)
  const middle = 'We stopped on the bank of the river to watch the boats.'
  const longText = prefix + middle + '\n\n' + prefix.trimEnd()
  const start = Array.from(prefix).length
  const fullTask = origin + task + '?view=FULL'
  await page.route(fullTask, route => route.fulfill({ json: {
    name: task.slice(4), title: 'The River', content: longText, publishTime: '2026-12-19T12:00:00Z',
  } }))
  lookup = undefined
  pending = undefined

  for (const width of [1440, 390, 320]) {
    await t.test(`${width}px 长文中段直接提问和词典提问，关闭后原句留在原位`, async () => {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 640 })
      await page.reload()
      await button('开始阅读').click()
      await text.waitFor()
      const line = await text.evaluateHandle((el, { offset, length }) => {
        const range = new Range()
        range.setStart(el.firstChild, offset)
        range.setEnd(el.firstChild, offset + length)
        window.scrollBy(0, range.getBoundingClientRect().top - innerHeight / 3)
        return range
      }, { offset: prefix.length, length: middle.length })
      const position = () => line.evaluate(async range => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const { top, bottom } = range.getBoundingClientRect()
        return { top, visible: top > 0 && bottom < innerHeight, sentence: range.toString() }
      })
      const before = await position()
      assert.ok(before.visible && before.sentence === middle)
      assert.ok(await page.evaluate(() => scrollY > innerHeight))
      for (const selection of ['bank of the river', 'bank']) {
        for (const close of ['回答后关闭', '等待中关闭', 'Esc']) {
          const fromDictionary = selection === 'bank'
          const count = lookups.length
          await line.evaluate((range, selection) => {
            const i = range.startOffset + range.toString().indexOf(selection)
            document.getSelection().setBaseAndExtent(range.startContainer, i, range.startContainer, i + selection.length)
          }, selection)
          if (fromDictionary) {
            await button('查词典').click()
            await dictionary.getByText('河岸').waitFor()
            await page.locator('.dictionary-popover:focus').waitFor()
            await layout()
          }
          // 按可见坐标点击，避免 locator.click() 在 pointerdown 前自动滚动正文。
          const ask = button('原句问答')
          await ask.waitFor()
          const box = await ask.boundingBox()
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
          await modal.getByText(middle, { exact: true }).waitFor()
          assert.deepEqual(await position(), before)
          const question = '这里的 bank 是什么意思？'
          await input.fill(question)
          pending = close === '等待中关闭' ? Promise.withResolvers() : undefined
          const sent = page.waitForRequest(origin + task + ':askSentence')
          await input.press('Control+Enter')
          assert.deepEqual((await sent).postDataJSON(), { start, sentence: middle, selection, question })
          if (pending) await modal.getByText('正在回答').waitFor()
          else await modal.getByText(answer, { exact: false }).waitFor()
          if (close === 'Esc') await page.keyboard.press('Escape')
          else await button('关闭问答').click()
          await modal.waitFor({ state: 'hidden' })
          pending?.resolve()
          if (fromDictionary) {
            await dictionary.getByText('河岸').waitFor()
            assert.equal(await dictionary.locator('blockquote').textContent(), middle)
            assert.equal(await dictionary.locator('mark').textContent(), selection)
            assert.equal(lookups.length, count + 1)
            await page.locator('.dictionary-popover:focus').waitFor()
            await layout()
          }
          assert.deepEqual(await position(), before, selection + ' ' + close)
          if (fromDictionary) {
            await page.keyboard.press('Escape')
            await dictionary.waitFor({ state: 'hidden' })
            assert.deepEqual(await position(), before)
          }
        }
      }
      await line.dispose()
    })
  }
  await page.unroute(fullTask)
  await page.reload()
  await button('开始阅读').click()
  await text.waitFor()

  for (const width of [390, 320]) {
    await t.test(`${width}px 双词条可跳转、展开例句并单独加入原词`, async () => {
      await page.setViewportSize({ width, height: 640 })
      const saved = structuredClone(ran)
      saved.lemmaEntry.senses[0].definitions[1].inLearning = true
      saved.senses[0].definitions[0].inLearning = cards.some(card => card.defId === 12)
      lookup = route => route.fulfill({ json: saved })
      await select('ran')
      await button('查词典').click()
      await checkGroups()
      if (width === 390) await original.getByRole('button', { name: '加入学习' }).click()
      await original.getByText('已加入').waitFor()
      assert.deepEqual(cards.at(-1), { defId: 12 })
      assert.ok(await original.getByRole('button', { name: '已加入' }).isDisabled())
      assert.ok(await lemma.getByRole('button', { name: '已加入' }).isDisabled())
      assert.equal(await lemma.getByRole('button', { name: '加入学习' }).count(), 1)
      assert.equal(cards.filter(card => card.defId === 12).length, 1)
      await button('关闭').click()
    })
  }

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
