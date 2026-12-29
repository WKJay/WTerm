import { preview } from 'vite'

// 测试只服务构建产物，不加载开发证书插件或访问真实串口。
await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 4173, strictPort: true }
})
