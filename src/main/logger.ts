/**
 * 小熊番茄 —— 主进程日志（electron-log，文件落盘 %userData%/logs）
 */
import log from 'electron-log/main'

export function initLogger(userDataDir: string): void {
  log.initialize()
  log.transports.file.resolvePathFn = () => `${userDataDir}/logs/main.log`
  log.transports.file.maxSize = 2 * 1024 * 1024
  log.info('==== PomoCub 启动 ====')
}

export { log }
