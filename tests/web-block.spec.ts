import { describe, expect, it } from 'vitest'
import {
  normalizeBlockDomain,
  cleanBlocklist,
  buildBlockRules,
  buildBlockPayload,
  BLOCK_RULE_ID_MAX
} from '../src/shared/web-block'

describe('normalizeBlockDomain', () => {
  it('常规域名直接通过', () => {
    expect(normalizeBlockDomain('bilibili.com')).toBe('bilibili.com')
  })
  it('去协议/路径/端口/www/尾点', () => {
    expect(normalizeBlockDomain('https://www.bilibili.com/video/xxx')).toBe('bilibili.com')
    expect(normalizeBlockDomain('douyu.com:443')).toBe('douyu.com')
    expect(normalizeBlockDomain('weibo.com.')).toBe('weibo.com')
    expect(normalizeBlockDomain('  Baidu.COM ')).toBe('baidu.com')
  })
  it('拒绝本机/局域网/纯 IP', () => {
    expect(normalizeBlockDomain('localhost')).toBeNull()
    expect(normalizeBlockDomain('192.168.1.1')).toBeNull()
    expect(normalizeBlockDomain('127.0.0.1')).toBeNull()
    expect(normalizeBlockDomain('10.0.0.2')).toBeNull()
  })
  it('拒绝无点/非法字符/空值/超长', () => {
    expect(normalizeBlockDomain('nodot')).toBeNull()
    expect(normalizeBlockDomain('bad_domain!.com')).toBeNull()
    expect(normalizeBlockDomain('')).toBeNull()
    expect(normalizeBlockDomain('a'.repeat(101) + '.com')).toBeNull()
  })
})

describe('cleanBlocklist', () => {
  it('去重并保序', () => {
    expect(cleanBlocklist(['bilibili.com', 'www.bilibili.com', ' douyu.com '])).toEqual([
      'bilibili.com',
      'douyu.com'
    ])
  })
  it('非法项丢弃,上限截断', () => {
    expect(cleanBlocklist(['x', 'ok.com'])).toEqual(['ok.com'])
    const many = Array.from({ length: BLOCK_RULE_ID_MAX + 10 }, (_, i) => 'site' + i + '.com')
    expect(cleanBlocklist(many)).toHaveLength(BLOCK_RULE_ID_MAX)
  })
})

describe('buildBlockRules', () => {
  it('规则 id 从 1 递增,urlFilter 用 || 域名,main_frame 重定向提示页', () => {
    const rules = buildBlockRules(['bilibili.com', 'douyu.com'])
    expect(rules).toHaveLength(2)
    expect(rules[0].id).toBe(1)
    expect(rules[1].id).toBe(2)
    expect(rules[0].condition.urlFilter).toBe('||bilibili.com')
    expect(rules[0].condition.resourceTypes).toEqual(['main_frame'])
    expect(rules[0].action.redirect.extensionPath).toBe('/blocked.html')
  })
})

describe('buildBlockPayload(温和联动)', () => {
  const domains = ['bilibili.com']
  it('开关开 + 专注中 → 下发规则', () => {
    const p = buildBlockPayload({ enabled: true, domains, focusActive: true })
    expect(p.enabled).toBe(true)
    expect(p.rules).toHaveLength(1)
  })
  it('开关关 → 不拦', () => {
    expect(buildBlockPayload({ enabled: false, domains, focusActive: true }).enabled).toBe(false)
  })
  it('休息/空闲 → 不拦(规则清空)', () => {
    const p = buildBlockPayload({ enabled: true, domains, focusActive: false })
    expect(p.enabled).toBe(false)
    expect(p.rules).toEqual([])
  })
  it('名单空 → 不拦', () => {
    expect(buildBlockPayload({ enabled: true, domains: [], focusActive: true }).enabled).toBe(false)
  })
})
