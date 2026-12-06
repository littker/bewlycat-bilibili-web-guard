// 评论作者主页画像：读取公开接口判断账号是否为「大肥鱼」一类的 AI 机器人。
// 只在页面主世界运行，只请求 B 站公开接口（用户卡片、关系数、投稿标题），
// 不发送任何本地数据；结果由调用方缓存，避免重复请求。
// WBI 签名算法参考 B 站 Web 端公开实现，仅用于读取公开投稿标题。

export interface CommentAuthorProfile {
  mid: string
  name: string
  sign: string
  level: number | null
  fans: number | null
  attention: number | null
  videoTitles: string[]
}

export interface FetchProfileOptions {
  /** 是否额外拉取投稿标题（需要 WBI 签名），默认 true */
  withVideos?: boolean
  /** 超时（毫秒），默认 6 秒 */
  timeoutMs?: number
}

const API_ORIGIN = 'https://api.bilibili.com'

// WBI 重排表
const MIXIN_KEY_ENC_TAB = [
  46,
  47,
  18,
  2,
  53,
  8,
  23,
  32,
  15,
  50,
  10,
  31,
  58,
  3,
  45,
  35,
  27,
  43,
  5,
  49,
  33,
  9,
  42,
  19,
  29,
  28,
  14,
  39,
  12,
  38,
  41,
  13,
  37,
  48,
  7,
  16,
  24,
  55,
  40,
  61,
  26,
  17,
  0,
  1,
  60,
  51,
  30,
  4,
  22,
  25,
  54,
  21,
  56,
  59,
  6,
  63,
  57,
  62,
  11,
  36,
  20,
  34,
  44,
  52,
]

const S_BOX_SHIFT = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21]
const K_TABLE = Array.from({ length: 64 }, (_, index) => Math.floor(Math.abs(Math.sin(index + 1)) * 2 ** 32))

function toHexLe(value: number): string {
  return value.toString(16).padStart(8, '0').match(/../g)!.reverse().join('')
}

/** 页面环境没有 WebCrypto MD5，这里内联一份最小实现，避免引入依赖 */
export function md5Hex(input: string): string {
  const bytes = new TextEncoder().encode(input)
  const length = bytes.length
  const words = new Uint32Array(((((length + 8) >> 6) + 1) << 4))
  for (let index = 0; index < length; index += 1)
    words[index >> 2] |= bytes[index] << ((index % 4) * 8)
  words[length >> 2] |= 0x80 << ((length % 4) * 8)
  words[words.length - 2] = (length * 8) >>> 0

  let a = 0x67452301
  let b = 0xEFCDAB89
  let c = 0x98BADCFE
  let d = 0x10325476

  for (let offset = 0; offset < words.length; offset += 16) {
    const startA = a
    const startB = b
    const startC = c
    const startD = d
    for (let round = 0; round < 64; round += 1) {
      let f: number
      let g: number
      if (round < 16) {
        f = (b & c) | (~b & d)
        g = round
      }
      else if (round < 32) {
        f = (d & b) | (~d & c)
        g = (5 * round + 1) % 16
      }
      else if (round < 48) {
        f = b ^ c ^ d
        g = (3 * round + 5) % 16
      }
      else {
        f = c ^ (b | ~d)
        g = (7 * round) % 16
      }
      const sum = (a + f + K_TABLE[round] + words[offset + g]) >>> 0
      const shift = S_BOX_SHIFT[round]
      const rotated = (sum << shift) | (sum >>> (32 - shift))
      a = d
      d = c
      c = b
      b = (b + rotated) >>> 0
    }
    a = (a + startA) >>> 0
    b = (b + startB) >>> 0
    c = (c + startC) >>> 0
    d = (d + startD) >>> 0
  }

  return toHexLe(a) + toHexLe(b) + toHexLe(c) + toHexLe(d)
}

interface WbiKeys {
  imgKey: string
  subKey: string
  expiresAt: number
}

let wbiKeys: WbiKeys | null = null

async function readJson<T>(url: string, timeoutMs: number): Promise<T | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { credentials: 'include', signal: controller.signal })
    if (!response.ok)
      return null
    return await response.json() as T
  }
  catch {
    return null
  }
  finally {
    clearTimeout(timer)
  }
}

async function getWbiKeys(timeoutMs: number): Promise<WbiKeys | null> {
  if (wbiKeys && wbiKeys.expiresAt > Date.now())
    return wbiKeys

  const nav = await readJson<{ code: number, data?: { wbi_img?: { img_url: string, sub_url: string } } }>(
    `${API_ORIGIN}/x/web-interface/nav`,
    timeoutMs,
  )
  const imgUrl = nav?.data?.wbi_img?.img_url
  const subUrl = nav?.data?.wbi_img?.sub_url
  if (!imgUrl || !subUrl)
    return null

  const imgKey = imgUrl.split('/').pop()?.split('.')[0] ?? ''
  const subKey = subUrl.split('/').pop()?.split('.')[0] ?? ''
  if (!imgKey || !subKey)
    return null

  wbiKeys = { imgKey, subKey, expiresAt: Date.now() + 30 * 60 * 1000 }
  return wbiKeys
}

function encodeWbiParam(value: unknown): string {
  return encodeURIComponent(String(value).replace(/[!'()*]/g, ''))
}

/** 按 WBI 规范给参数签名，返回已编码的查询串 */
export async function buildWbiQuery(params: Record<string, string | number>, timeoutMs = 6000): Promise<string | null> {
  const keys = await getWbiKeys(timeoutMs)
  if (!keys)
    return null

  const raw = keys.imgKey + keys.subKey
  const mixinKey = MIXIN_KEY_ENC_TAB.slice(0, 32).map(index => raw[index]).join('')
  const all: Record<string, string | number> = { ...params, wts: Math.floor(Date.now() / 1000) }
  const query = Object.keys(all)
    .sort()
    .map(key => `${encodeWbiParam(key)}=${encodeWbiParam(all[key])}`)
    .join('&')

  return `${query}&w_rid=${md5Hex(query + mixinKey)}`
}

interface UserCardResponse {
  code: number
  data?: {
    card?: {
      mid?: string
      name?: string
      sign?: string
      fans?: number
      attention?: number
      level_info?: { current_level?: number }
    }
  }
}

interface RelationStatResponse {
  code: number
  data?: { following?: number, follower?: number }
}

interface SpaceArchiveResponse {
  code: number
  data?: { list?: { vlist?: Array<{ title?: string }> } }
}

/** 读取评论作者的主页画像；任何一步失败都只丢弃对应部分，不抛错 */
export async function fetchCommentAuthorProfile(
  mid: string,
  options: FetchProfileOptions = {},
): Promise<CommentAuthorProfile | null> {
  const { withVideos = true, timeoutMs = 6000 } = options
  if (!/^\d{1,20}$/.test(mid))
    return null

  const [card, stat] = await Promise.all([
    readJson<UserCardResponse>(`${API_ORIGIN}/x/web-interface/card?mid=${mid}`, timeoutMs),
    readJson<RelationStatResponse>(`${API_ORIGIN}/x/relation/stat?vmid=${mid}`, timeoutMs),
  ])

  const data = card?.data?.card
  if (!data)
    return null

  const profile: CommentAuthorProfile = {
    mid,
    name: data.name ?? '',
    sign: data.sign ?? '',
    level: Number.isFinite(Number(data.level_info?.current_level)) ? Number(data.level_info?.current_level) : null,
    fans: Number.isFinite(Number(data.fans)) ? Number(data.fans) : (Number.isFinite(Number(stat?.data?.follower)) ? Number(stat?.data?.follower) : null),
    attention: Number.isFinite(Number(data.attention)) ? Number(data.attention) : (Number.isFinite(Number(stat?.data?.following)) ? Number(stat?.data?.following) : null),
    videoTitles: [],
  }

  if (withVideos) {
    const query = await buildWbiQuery({ mid, pn: 1, ps: 10, order: 'pubdate' }, timeoutMs)
    if (query) {
      const archives = await readJson<SpaceArchiveResponse>(
        `${API_ORIGIN}/x/space/wbi/arc/search?${query}`,
        timeoutMs,
      )
      profile.videoTitles = (archives?.data?.list?.vlist ?? [])
        .map(item => item.title ?? '')
        .filter(Boolean)
    }
  }

  return profile
}
