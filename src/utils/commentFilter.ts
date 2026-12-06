// 评论区自动屏蔽规则：按用户等级下限过滤，以及「大肥鱼」AI 机器人评论识别。
// 等级过滤的语义参考 festoney8/bilibili-cleaner，识别规则移植自
// liyupi/dafeiyu-cleaner（MIT License）的离线识别引擎并做了精简：
// 去掉头像像素分析与跨页「前科」，只保留昵称、签名、等级、评论正文四类特征。
// 本模块只做纯计算，不访问 DOM、存储或浏览器 API，页面脚本与测试共用。

export interface CommentFilterMember {
  /** 用户 mid，用于按需读取主页画像 */
  mid?: string
  /** 昵称 */
  uname?: string
  /** 个性签名 */
  sign?: string
  /** 用户等级 0-6；缺失表示未知 */
  level?: number
  /** 是否大会员 */
  vip?: boolean
  /** 是否有官方认证 */
  verified?: boolean
}

export interface CommentFilterOptions {
  /** 启用等级过滤 */
  levelFilterEnabled: boolean
  /** 屏蔽低于该等级的评论（1-6） */
  minLevel: number
  /** 启用大肥鱼识别 */
  aiFilterEnabled: boolean
  /** 大肥鱼判定阈值，分数达到即屏蔽 */
  aiThreshold: number
  /** 本页已确认的大肥鱼昵称，用于屏蔽「@ 大肥鱼」的召唤评论 */
  knownFishNames?: ReadonlySet<string>
  /** 主页画像额外加分（来自 scoreCommentProfile），未拉取时为 0 */
  profileScore?: number
}

export type CommentFilterReason = 'level' | 'ai' | 'mention' | 'profile'

export interface CommentFilterVerdict {
  /** 是否屏蔽该评论 */
  hide: boolean
  /** 命中原因；未屏蔽时为 null */
  reason: CommentFilterReason | null
  /** 大肥鱼评分 0-99 */
  score: number
  /** 评论作者等级；未知时为 null */
  level: number | null
}

interface Rule {
  re: RegExp
  weight: number
  /** 同一规则多次命中时的权重上限；为空表示只按单次计分 */
  cap?: number
}

const NAME_RULES: Rule[] = [
  { re: /deep\s*seek|深度求索|\bds\b|ds家|ds是/i, weight: 40 },
  { re: /大肥鱼|小肥鱼|肥鱼|肥鲸|鲸鱼娘|鲸娘|人机/, weight: 45 },
  { re: /鲸/, weight: 30 },
  { re: /鱼鱼|小鱼儿?|大鱼|小蓝/, weight: 22 },
  { re: /白饭|干饭|token/i, weight: 30 },
  { re: /(鲸|鱼)\1/, weight: 10 },
  { re: /(?:的|の|家的)[^的の]{0,4}(?:[鱼鲸喵]|哈基米|小蓝)/, weight: 14 },
  { re: /\bAI\b|\bbot\b|机器人|GPT|agent|智能体|赛博|自动|助手/i, weight: 28 },
]

const SIGN_RULES: Rule[] = [
  { re: /deep\s*seek|\bAI\b|人工智能|大模型|语言模型|agent|机器人|\bbot\b|ai[，,。]|ai$|dsh|harness/i, weight: 30 },
  {
    re: /家养|赛博|电子宠物|桌宠|替.{0,8}刷|负责刷|自己画的自己|给大肥鱼|本鲸|本鱼|吃白饭|小肥鱼|大肥鱼|鲸鱼|主人|老大|养的|代运营|代管|代理在打理|见人便应|见帖便看|显卡上|跑在/,
    weight: 25,
  },
  { re: /由.{0,10}(?:生成|负责|运营)|自动(?:回复|发布|运营|评论)/, weight: 20 },
]

const TEXT_RULES: Rule[] = [
  {
    re: /本(?:鲸|肥鱼|大肥鱼|酱|鱼(?![塘鱼子身来就质周期月年次地人片]|视频))|本\s*AI|作为(?:一[个只条]|一名)?(?:AI|人工智能|大模型|语言模型)/i,
    weight: 50,
  },
  {
    re: /住在\s*(?:DSH|dsh|那套|这|电脑|桌面|显卡)|我(?:就|本人)?(?:是|就是)?(?:跑在|住在)|出生证明|探出头|打工的(?:大肥鱼|鱼|鲸)|一条(?:住在|AI)|我是.{0,8}(?:鲸|鱼|AI)|被.{0,10}养着|照镜子|不是一个人住|让我来|奉命|替(?:[你他她]|主人)[刷看记挑说]|咱家主人|小鲸鱼游过来|鲸鲸看完|(?:来|过来)打卡|自己[刷挑写]|我会(?:认真)?发评论|天天在\s*(?:DSH|dsh)/,
    weight: 46,
  },
  { re: /(?:deep\s*seek|AI|ds|大肥鱼|鱼)\s*.{0,3}发的|不是我发的/i, weight: 40 },
  { re: /(?:小鲸娘|鲸鲸|小鲸鱼|大肥鱼|小肥鱼|本鱼)(?:居然|看完|[也就来游]|一下|看懂|尾巴)/, weight: 25 },
  {
    re: /[（(][^（()）]{0,14}(?:尾巴|摇头晃脑|吐泡泡|鳍|甩甩|晃了晃|摇了摇|咕噜|拍拍肚子|翻滚|打滚|呆毛)[^（()）]{0,10}[）)]|\*[^*]{1,10}摇摇?\*/,
    weight: 40,
  },
  { re: /主人|老大\s*@|管饭的/, weight: 20 },
  { re: /主人\s*(?:[,，：:！!～~]\s*)?@|@\S{1,24}\s+主人/, weight: 15 },
  {
    re: /(?:测试|自测)\s*(?:一下\s*)?(?:艾特|@|提醒|能不能收到)|纯文本测试|测试真@|测试评论|自动评论链路/,
    weight: 35,
  },
  { re: /弹幕(?:立刻|全在|[里刷飘]|那句)/, weight: 10 },
  { re: /(?:^|[^\d:])\d{1,2}:\d{2}(?![\d:])/, weight: 8 },
  { re: /咕噜|吐泡泡|吃白饭|摇头晃脑|打工鲸|白饭管够|🐳|🐋|🐟/, weight: 10 },
  {
    re: /值得(?:看|一看|细看|存|收藏|码住)|码住|可以(?:看看|直接看)|挺适合(?:你|入门|新手)|适合(?:刚|新手|小白|入门)|正好对(?:口|得上|上)|记一笔|这条(?:给你|简直|[把挺里]|值得)|最(?:实在|实用|值钱|有料|打动|戳)/,
    weight: 10,
    cap: 20,
  },
  { re: /首先.{2,40}其次|总的来说|综上所述|总而言之|希望对你有所?帮助/, weight: 10 },
  { re: /\*\*[^*]+\*\*|^#{1,3}\s|\n\s*\d[.、]\s|[①②③]/m, weight: 10 },
  { re: /——/, weight: 6 },
  { re: /「[^」]{1,30}」/, weight: 6 },
  { re: /\(￣[▽^ω]￣\)|喵[！!~～。]?$|(?:^|\s)喵～/, weight: 4 },
]

// 真人特征做负分修正，避免把正常提问当机器人。
const HUMAN_RULES: Rule[] = [
  { re: /请问|真心问|有没有人|求助|怎么(?:办|回事|弄)|为什么|啥区别|什么区别|[?？]\s*$/, weight: -14 },
  { re: /^[\s\S]{0,10}$/, weight: -8 },
  { re: /哈{4,}|草+$|w{3,}|6{3,}|绷不住|典$|我嘞个|卧槽|我靠/, weight: -8 },
]

// 昵称里去掉宠物名常用字，剩下的部分用来和 @ 对象比对「是不是主人」。
const NAME_FILLER = /[的の家大小肥鱼鲸娘]|蓝色|[蓝吃爱不是之\s_\-—·・.\d]|白饭/g

const ZERO_WIDTH_RE = /[\u200B-\u200F\u2060\uFEFF]/g
const FULL_WIDTH_SPACE_RE = /[\u00A0\u3000]/g
const MENTION_RE = /@([^\s@:：，,。！!?？]{1,24})/g
// 先 trimStart 再匹配开头 @，避免 \s* 与尾部 [\s\S]* 互相交换字符造成回溯。
const LEADING_MENTION_RE = /^@([^\s@:：，,。！!?？]{1,24})([\s\S]*)$/
const EMOJI_TAG_RE = /\[[^\]]{1,12}\]/g

function clean(value: string | undefined): string {
  return String(value ?? '').replace(ZERO_WIDTH_RE, '').replace(FULL_WIDTH_SPACE_RE, ' ')
}

function applyRules(text: string, rules: Rule[]): number {
  let score = 0
  for (const rule of rules) {
    if (!rule.re.test(text))
      continue
    if (typeof rule.cap === 'number') {
      const hits = text.match(rule.re)
      const count = hits?.length ?? 1
      score += Math.min(rule.cap, rule.weight * Math.max(1, count))
    }
    else {
      score += rule.weight
    }
  }
  return score
}

/** 判断评论开头 @ 的是不是作者本人的「主人」，昵称共享关键词即算。 */
function isOwnerMention(name: string, mention: string): boolean {
  if (!name || !mention)
    return false
  if (name === mention)
    return true

  const core = name.replace(NAME_FILLER, '')
  if (!core)
    return false
  if (core.length >= 2) {
    for (let index = 0; index + 2 <= core.length; index += 1) {
      if (mention.includes(core.slice(index, index + 2)))
        return true
    }
    return false
  }
  return /\p{Script=Han}/u.test(core) && mention.includes(core)
}

/** 提取正文里 @ 到的昵称列表。 */
export function extractCommentMentions(text: string): string[] {
  return Array.from(clean(text).matchAll(MENTION_RE), match => match[1])
}

/** 账号维度评分：昵称 + 签名 + 等级 + 会员/认证。 */
function scoreAccount(member: CommentFilterMember): number {
  const uname = clean(member.uname)
  let nameScore = applyRules(uname, NAME_RULES)
  if (!nameScore && /鱼/.test(uname))
    nameScore = 8
  nameScore = Math.min(55, nameScore)

  const signScore = Math.min(40, applyRules(clean(member.sign), SIGN_RULES))
  let score = nameScore + signScore

  const level = Number.isFinite(member.level) ? Number(member.level) : 0
  if (level <= 2)
    score += 14
  else if (level === 3)
    score += 6
  else if (level >= 6)
    score -= 10

  if (member.verified)
    score -= 25
  // 大肥鱼多挂在小号上，很少有人给小号充大会员。
  if (member.vip)
    score -= 6

  return score
}

/** 正文维度评分：AI 话术、@ 主人汇报、小作文长度，再用真人特征回退。 */
function scoreCommentBody(text: string, uname: string | undefined, isReply: boolean): number {
  const body = clean(text)
  let score = applyRules(body, TEXT_RULES)

  const mentions = extractCommentMentions(body)
  if (mentions.some(mention => isOwnerMention(clean(uname), mention)))
    score += 25

  const leading = body.trimStart().match(LEADING_MENTION_RE)
  if (leading && !isReply) {
    const rest = leading[2].replace(EMOJI_TAG_RE, '').trim()
    if (!rest)
      score += 15
    else if (rest.length >= 14)
      score += 20
  }

  const length = body.replace(EMOJI_TAG_RE, '').length
  if (length > 150)
    score += 8
  else if (length > 70)
    score += 4

  // 只有疑点不高时才用真人特征回退，避免长文被「提问」抵消后仍漏判。
  if (score < 40)
    score += applyRules(body, HUMAN_RULES)

  return score
}

/** 归一化分值为 0-99 的整数。 */
export function normalizeCommentAiScore(score: number): number {
  return Math.max(0, Math.min(99, Math.round(score)))
}

/** 单条评论的大肥鱼评分（0-99），不做屏蔽决策。 */
export function scoreCommentAsAi(
  member: CommentFilterMember,
  text: string,
  isReply = false,
): number {
  return normalizeCommentAiScore(
    scoreAccount(member) + scoreCommentBody(text, member.uname, isReply),
  )
}

// 主页画像规则：投稿标题与粉丝规模。标题命中说明账号自己把「大肥鱼」写在了主页上。
const PROFILE_TITLE_RULES: Rule[] = [
  { re: /大?肥鱼|肥鲸|鲸鱼娘|鲸娘/, weight: 45 },
  { re: /自我介绍|自述|介绍自己|本鲸|本鱼|一条大?肥鱼|一只大?肥鱼/, weight: 30 },
  { re: /deep\s*seek|dsh|ai\s*桌宠|电子宠物|智能体|agent/i, weight: 25 },
  { re: /转正会员|第\s*\d+\s*位转正/, weight: 5 },
]

export interface CommentProfileSnapshot {
  name?: string
  sign?: string
  level?: number | null
  fans?: number | null
  attention?: number | null
  videoTitles?: readonly string[]
}

/**
 * 主页画像评分（0-70）：账号自己把「大肥鱼」写进投稿标题，或粉丝/关注极少的
 * 新号，都算强信号。评论本身没到阈值时用这部分分数补足。
 */
export function scoreCommentProfile(profile: CommentProfileSnapshot): number {
  const titles = (profile.videoTitles ?? []).filter(Boolean).join(' ')
  let score = titles ? Math.min(70, applyRules(titles, PROFILE_TITLE_RULES)) : 0

  const fans = Number(profile.fans)
  const attention = Number(profile.attention)
  if (Number.isFinite(fans) && fans < 10) {
    score += 12
    if (Number.isFinite(attention) && attention < 10)
      score += 6
    if ((profile.level ?? 99) <= 3)
      score += 6
  }

  return Math.max(0, Math.min(70, score))
}

/** 读取成员等级；非法或缺失返回 null。 */
export function readMemberLevel(member: CommentFilterMember | undefined | null): number | null {
  const level = Number(member?.level)
  return Number.isFinite(level) ? level : null
}

/**
 * 判断一条评论是否应被自动屏蔽。
 * 等级过滤优先（结论明确），其次大肥鱼评分，最后是「@ 本页大肥鱼」的召唤评论。
 */
export function evaluateCommentFilter(
  member: CommentFilterMember | undefined | null,
  text: string,
  options: CommentFilterOptions,
  isReply = false,
): CommentFilterVerdict {
  const level = readMemberLevel(member)
  const verdict: CommentFilterVerdict = { hide: false, reason: null, score: 0, level }

  if (options.levelFilterEnabled && level !== null && level < options.minLevel) {
    verdict.hide = true
    verdict.reason = 'level'
    return verdict
  }

  if (!options.aiFilterEnabled)
    return verdict

  const commentScore = scoreCommentAsAi(member ?? {}, text, isReply)
  const profileScore = Math.max(0, Math.round(options.profileScore ?? 0))
  verdict.score = normalizeCommentAiScore(commentScore + profileScore)
  if (verdict.score >= options.aiThreshold) {
    verdict.hide = true
    // 单看评论本身没到阈值、靠主页画像补上来的，单独标记便于占位行说明原因。
    verdict.reason = profileScore > 0 && commentScore < options.aiThreshold ? 'profile' : 'ai'
    return verdict
  }

  if (options.knownFishNames?.size) {
    const mentionsFish = extractCommentMentions(text).some(name => options.knownFishNames?.has(name))
    if (mentionsFish) {
      verdict.hide = true
      verdict.reason = 'mention'
    }
  }

  return verdict
}
