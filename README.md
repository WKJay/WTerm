# W·Terminal

![W·Terminal](./figures/demo.gif)

每次换电脑总要找各种串口终端软件，很烦。

有的软件要付费，有的软件要注册，很烦。

找到免费的，还得先下载下来，很烦。

开源的软件下载速度不稳定，很烦。

公司电脑有监控还得让 IT 同事来安装，烦死了。

。。。

算了，最近浏览器（谷歌，Edge）也支持打开串口了，就自己搞一个网页版终端吧，有网就行。

没网怎么办？额，虽然你也可以本地部署，但这种情况下似乎比 U 盘拷个软件安装更麻烦，就大大方方承认在这方面确实不行吧。

哦对了，也不只是这方面，功能上除了终端功能啥也没有，这方面也被各大终端软件吊打。

业余写写，可能会有 BUG 。

以上，介绍完了。

在线使用：[WTerm](https://wterm.wkjay.com)

## 退格键兼容设置

终端模式的工具栏可选择退格键发送方式，切换后立即生效，无需断开串口：

| 设置 | Backspace | Ctrl + Backspace |
| --- | --- | --- |
| BS（Ctrl+H，默认） | `0x08` | `0x08` |
| DEL | `0x7F` | `0x08` |

默认使用 BS，适合在原有版本中需要 Ctrl + Backspace 才能删除字符的设备。
如果设备要求 DEL，可在工具栏切换。浏览器会记住上次选择；没有有效记录或无法读取本地存储时使用 BS。
本地存储无法写入时，当前页面的选择仍然有效。此设置仅影响终端输入，传统模式的文本和 HEX 发送保持原样。


## 推荐的开发工具

[VSCode](https://code.visualstudio.com/) + [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## 自定义配置

参考 [Vite Configuration Reference](https://vitejs.dev/config/).

## 工程环境安装

```sh
pnpm install
```

### 启动开发服务器

```sh
pnpm dev
```

### 打包

```sh
pnpm build
```
### 本地修改注意
1: 修改vite.config.js中的域名，可以设置为"./"或者"/"
2: windows 本地编译由于pnpm的安全设置，需要手动`pnpm approve-builds`,允许core-js和esbuild，然后正常构建即可。
3：构建之后的文件位于dist目录下。

## 退格键自动化测试

安装依赖后，在已安装 Microsoft Edge 的电脑上运行：

```sh
pnpm test:backspace
```

测试先构建生产页面，再通过无界面 Edge 和真实 xterm.js 模拟按键，仅替换浏览器的串口接口，不连接真实设备。
覆盖 BS / DEL 下的普通退格、Ctrl + Backspace、Ctrl + H、连续退格、连接中切换、刷新后恢复、本地存储异常，以及传统模式和其他按键的发送行为。
测试可以验证应用实际写入串口的字节和模拟设备的删除结果；真实交换机的兼容性仍需接入设备验证。