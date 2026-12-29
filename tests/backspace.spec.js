import { test, expect } from '@playwright/test'

// installSerialMock 安装浏览器串口替身；page 为 Playwright 页面，eraseByte 仅取 0x08 或 0x7f。
async function installSerialMock(page, eraseByte = 0x08) {
  // deviceEraseByte 为模拟设备接受的退格字节，取值由 eraseByte 传入。
  await page.addInitScript((deviceEraseByte) => {
    // state 记录实际串口输出及模拟设备状态；字节为 0..255，计数为非负整数。
    const state = { writes: [], line: '', openCount: 0, closeCount: 0, readerReady: false }
    window.__serialMock = state
    // receiveController 是接收流控制器，连接打开前为 undefined。
    let receiveController
    // encoder 将模拟设备回显文本编码为 UTF-8 字节。
    const encoder = new TextEncoder()
    // port 模拟 Web Serial 的单个 USB 串口，仅在本测试页面内有效。
    const port = {
      getInfo: () => ({ usbVendorId: 0x1234, usbProductId: 0x5678 }),
      async open() {
        state.openCount += 1
        this.readable = new ReadableStream({
          // controller 是当前接收流的控制器。
          start(controller) {
            receiveController = controller
            state.readerReady = true
          }
        })
        this.writable = new WritableStream({
          // chunk 为应用真正交给串口的 Uint8Array，每个元素为 0..255。
          write(chunk) {
            state.writes.push(Array.from(chunk))
            // byte 为当前发送字节，范围 0..255；设备只响应自己支持的退格码。
            for (const byte of chunk) {
              if (byte === deviceEraseByte && state.line.length > 0) {
                state.line = state.line.slice(0, -1)
                receiveController.enqueue(encoder.encode('\b \b'))
              } else if (byte >= 32 && byte < 127) {
                state.line += String.fromCharCode(byte)
                receiveController.enqueue(new Uint8Array([byte]))
              }
            }
          }
        })
      },
      async close() {
        state.closeCount += 1
      }
    }
    Object.defineProperty(navigator, 'serial', {
      configurable: true,
      value: { requestPort: async () => port }
    })
  }, eraseByte)
}

// connect 操作真实页面建立模拟串口连接；page 为 Playwright 页面。
async function connect(page) {
  await page.getByRole('button', { name: '串口配置', exact: true }).click()
  await page.getByRole('button', { name: '选择串口', exact: true }).click()
  await page.getByRole('button', { name: '确认并连接', exact: true }).click()
  await expect(page.locator('.xtermHead')).toHaveText('设备已连接')
  await expect.poll(() => page.evaluate(() => window.__serialMock.readerReady)).toBe(true)
}

// chooseMode 通过界面选择退格模式；label 为 BS（Ctrl+H）或 DEL（0x7F）。
async function chooseMode(page, label) {
  await page.locator('.toolBar .ant-select-selector').click()
  await page.locator('.ant-select-item-option-content').getByText(label, { exact: true }).click()
  await expect(page.locator('.toolBar .ant-select-selection-item')).toHaveText(label)
}

// expectBytes 比较所有实际串口输出；expected 是元素为 0..255 的字节数组。
async function expectBytes(page, expected) {
  await expect.poll(() => page.evaluate(() => window.__serialMock.writes.flat())).toEqual(expected)
}

// mode 为当前测试的退格模式，只取 bs 或 del。
for (const mode of ['bs', 'del']) {
  // expectedByte 为对应模式的普通退格输出，只取 0x08 或 0x7f。
  const expectedByte = mode === 'bs' ? 0x08 : 0x7f

  // page 为隔离的浏览器页面，使用真实 xterm.js 键盘处理。
  test(`${mode}: Backspace and Ctrl+Backspace send the correct bytes`, async ({ page }) => {
    await installSerialMock(page, expectedByte)
    await page.goto('/')
    if (mode === 'del') await chooseMode(page, 'DEL（0x7F）')
    await connect(page)
    await page.locator('.xterm-helper-textarea').focus()
    await page.keyboard.type('abc')
    await page.keyboard.press('Backspace')
    await expect.poll(() => page.evaluate(() => window.__serialMock.line)).toBe('ab')
    await page.keyboard.press('Control+Backspace')
    await page.keyboard.press('Control+h')
    await expectBytes(page, [97, 98, 99, expectedByte, 8, 8])
    await expect.poll(() => page.evaluate(() => window.__serialMock.line)).toBe(mode === 'bs' ? '' : 'ab')
  })

  // page 为隔离的浏览器页面，重复 keydown 模拟长按退格。
  test(`${mode}: repeated Backspace sends one byte for each keydown`, async ({ page }) => {
    await installSerialMock(page, expectedByte)
    await page.goto('/')
    if (mode === 'del') await chooseMode(page, 'DEL（0x7F）')
    await connect(page)
    await page.locator('.xterm-helper-textarea').focus()
    await page.keyboard.type('abcdef')
    // repeatIndex 为连续 keydown 次数索引，取值 0..5。
    for (let repeatIndex = 0; repeatIndex < 6; repeatIndex += 1) {
      await page.keyboard.down('Backspace')
    }
    await page.keyboard.up('Backspace')
    await expectBytes(page, [97, 98, 99, 100, 101, 102, ...Array(6).fill(expectedByte)])
    await expect.poll(() => page.evaluate(() => window.__serialMock.line)).toBe('')
  })
}

// page 为隔离的浏览器页面；此用例验证切换不触发串口重连。
test('mode changes apply immediately and survive reload', async ({ page }) => {
  await installSerialMock(page)
  await page.goto('/')
  await expect(page.locator('.toolBar .ant-select-selection-item')).toHaveText('BS（Ctrl+H）')
  await connect(page)
  await page.locator('.xterm-helper-textarea').press('Backspace')
  await chooseMode(page, 'DEL（0x7F）')
  await page.locator('.xterm-helper-textarea').press('Backspace')
  await chooseMode(page, 'BS（Ctrl+H）')
  await page.locator('.xterm-helper-textarea').press('Backspace')
  await expectBytes(page, [8, 127, 8])
  expect(await page.evaluate(() => [window.__serialMock.openCount, window.__serialMock.closeCount])).toEqual([1, 0])
  await chooseMode(page, 'DEL（0x7F）')
  await page.reload()
  await expect(page.locator('.toolBar .ant-select-selection-item')).toHaveText('DEL（0x7F）')
  await connect(page)
  await page.locator('.xterm-helper-textarea').press('Backspace')
  await expectBytes(page, [127])
  await chooseMode(page, 'BS（Ctrl+H）')
  await page.reload()
  await expect(page.locator('.toolBar .ant-select-selection-item')).toHaveText('BS（Ctrl+H）')
})

// page 为隔离的浏览器页面；存储值故意使用不属于 bs/del 的字符串。
test('invalid saved mode falls back to BS', async ({ page }) => {
  await installSerialMock(page)
  await page.addInitScript(() => localStorage.setItem('wterm.backspaceMode', 'invalid'))
  await page.goto('/')
  await expect(page.locator('.toolBar .ant-select-selection-item')).toHaveText('BS（Ctrl+H）')
  await connect(page)
  await page.locator('.xterm-helper-textarea').press('Backspace')
  await expectBytes(page, [8])
})

// page 为隔离的浏览器页面；抛出异常模拟浏览器禁止使用本地存储。
test('unavailable storage does not break default or live mode changes', async ({ page }) => {
  await installSerialMock(page)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage blocked for test', 'SecurityError') }
    })
  })
  await page.goto('/')
  await expect(page.locator('.toolBar .ant-select-selection-item')).toHaveText('BS（Ctrl+H）')
  await connect(page)
  await page.locator('.xterm-helper-textarea').press('Backspace')
  await chooseMode(page, 'DEL（0x7F）')
  await page.locator('.xterm-helper-textarea').press('Backspace')
  await expectBytes(page, [8, 127])
})

// page 为隔离的浏览器页面；验证传统发送不经过终端退格转换。
test('traditional HEX and text sending remain unchanged', async ({ page }) => {
  await installSerialMock(page)
  await page.goto('/')
  await connect(page)
  await page.getByRole('switch').click()
  await expect(page.getByRole('combobox', { name: '退格键：' })).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'hex 发送' }).check()
  await page.locator('textarea.text-area').fill('7f 08 41')
  await page.getByRole('button', { name: /^发\s*送$/ }).click()
  await expectBytes(page, [127, 8, 65])
  await page.getByRole('checkbox', { name: 'hex 发送' }).uncheck()
  await page.locator('textarea.text-area').fill('\x7f')
  await page.getByRole('button', { name: /^发\s*送$/ }).click()
  await expectBytes(page, [127, 8, 65, 127])
  await page.getByRole('switch').click()
  await expect(page.locator('.toolBar .ant-select-selection-item')).toHaveText('BS（Ctrl+H）')
  await page.locator('.xterm-helper-textarea').press('Backspace')
  await expectBytes(page, [127, 8, 65, 127, 8])
})

// page 为隔离的浏览器页面；普通按键、转义序列和多字符粘贴必须原样发送。
test('other keys and multi-character paste retain their original bytes', async ({ page }) => {
  await installSerialMock(page)
  await page.goto('/')
  await connect(page)
  await page.locator('.xterm-helper-textarea').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Delete')
  await page.keyboard.press('Control+c')
  await expectBytes(page, [13, 9, 27, 91, 68, 27, 91, 51, 126, 3])
  await page.evaluate(() => {
    // clipboardData 为测试粘贴事件的数据容器，内容包含一个嵌入的 DEL 字节。
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', 'a\x7fb')
    document.querySelector('.xterm-helper-textarea').dispatchEvent(new ClipboardEvent('paste', {
      clipboardData, bubbles: true, cancelable: true
    }))
  })
  await expectBytes(page, [13, 9, 27, 91, 68, 27, 91, 51, 126, 3, 97, 127, 98])
})
