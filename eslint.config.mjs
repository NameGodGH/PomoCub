/**
 * 架构护栏：只管「谁能 import 谁」，不做代码风格检查。
 * 背景（见 开发指南.md）：preload 曾因 import app 白屏；渲染层必须经 preload 桥访问系统能力。
 */
import tsParser from '@typescript-eslint/parser'
import vueParser from 'vue-eslint-parser'

export default [
  // 共享层：main / preload / renderer 三方共用，必须保持零 electron 依赖的纯函数
  {
    files: ['src/shared/**/*.{ts,mts}'],
    languageOptions: { parser: tsParser },
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['electron', 'electron/**'],
          message: 'src/shared 必须保持零依赖纯函数，禁止 import electron'
        }]
      }]
    }
  },
  // 预加载层：只允许 contextBridge / ipcRenderer；import { app } 曾导致白屏
  {
    files: ['src/preload/**/*.{ts,mts}'],
    languageOptions: { parser: tsParser },
    rules: {
      'no-restricted-imports': ['error', {
        paths: [{
          name: 'electron',
          importNames: ['app', 'BrowserWindow', 'ipcMain', 'globalShortcut', 'tray', 'Menu', 'dialog', 'shell', 'screen', 'nativeImage', 'powerMonitor', 'session', 'webContents'],
          message: 'preload 禁止使用主进程 API（曾导致白屏）；只允许 contextBridge / ipcRenderer'
        }]
      }]
    }
  },
  // 渲染层：禁止 electron / koffi / Node 内置模块，一切能力经 window.pc 桥
  {
    files: ['src/renderer/**/*.{ts,vue}'],
    languageOptions: { parser: vueParser, parserOptions: { parser: tsParser, extraFileExtensions: ['.vue'] } },
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: ['electron', 'electron/**', 'koffi', 'node-sqlite3-wasm'], message: '渲染层禁止直接 import electron/koffi/db，能力一律走 preload 桥 window.pc' },
          { group: ['node:**', 'fs', 'path', 'os', 'child_process', 'http', 'https', 'net', 'crypto'], message: '渲染层禁止 Node 内置模块（contextIsolation 边界）' }
        ]
      }]
    }
  }
]
