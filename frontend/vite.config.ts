import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 动态基路径，支持通过环境变量在 CI 中注入（如 GitHub Actions）
const rawBase = (process.env.PUBLIC_BASE ?? process.env.BASE_PATH ?? '').trim()
const normalizedBase = rawBase === '' ? '/' : (rawBase.endsWith('/') ? rawBase : `${rawBase}/`)

export default defineConfig({
	base: normalizedBase,
	plugins: [react()],
	server: {
		port: 3020,
		strictPort: false,
		host: true, // 允许外部访问
		open: true // 自动打开浏览器
	},
	build: {
		outDir: 'dist',
		sourcemap: true
	}
})


