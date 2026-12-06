export type PageCommentReplyTreeMode = 'lineCollapseMain' | 'lineKeepMain' | 'indentOnly'
export type PageCommentReplyPaginationMode = 'loadMore' | 'pagination'

/** Minimal settings payload shared with the page's main-world script. */
export interface PageSettingsPayload {
  localLoudnessEnabled: boolean
  localLoudnessTarget: number
  localLoudnessStrength: number
  /** 音画同步关闭时，页面脚本不接管声音做延后。 */
  audioDelayEnabled: boolean
  /** 收藏夹整理需要在三连后同步时，页面脚本才监听三连请求。 */
  observeTripleRequests: boolean
  adjustCommentImageHeight: boolean
  cleanShareLinkIncludeTitle: boolean
  cleanShareLinkRemoveTrackingParams: boolean
  commentReplyPaginationMode: PageCommentReplyPaginationMode
  commentReplyTreeContainerHeight: number
  commentReplyTreeMode: PageCommentReplyTreeMode
  /** 评论区等级过滤开关 */
  commentLevelFilterEnabled: boolean
  /** 屏蔽低于该等级（1-6）的评论 */
  commentLevelFilterMinLevel: number
  /** 大肥鱼（AI 机器人）评论过滤开关 */
  commentAiFilterEnabled: boolean
  /** 大肥鱼判定阈值 */
  commentAiFilterThreshold: number
  /** 同时屏蔽「@ 大肥鱼」的召唤评论 */
  commentAiFilterHideMentions: boolean
  /** 对可疑评论拉取作者主页画像（粉丝数、投稿标题）辅助判断 */
  commentAiFilterProfileCheck: boolean
  depersonalizeSearchResults: boolean
  enableCleanShareLink: boolean
  enableCommentReplyTreeContainer: boolean
  enableCommentReplyTreeDisplay: boolean
  language: string
  preventMobileRedirect: boolean
  showCommentHostTag: boolean
  showIPLocation: boolean
  showSex: boolean
  skipConciseDanmaku: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isCommentReplyTreeMode(value: unknown): value is PageCommentReplyTreeMode {
  return value === 'lineCollapseMain' || value === 'lineKeepMain' || value === 'indentOnly'
}

function isCommentReplyPaginationMode(value: unknown): value is PageCommentReplyPaginationMode {
  return value === 'loadMore' || value === 'pagination'
}

function isCommentReplyTreeContainerHeight(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export const COMMENT_LEVEL_FILTER_MIN_LEVEL = 1
export const COMMENT_LEVEL_FILTER_MAX_LEVEL = 6
export const COMMENT_AI_FILTER_MIN_THRESHOLD = 40
export const COMMENT_AI_FILTER_MAX_THRESHOLD = 95

// 只校验类型、取值交给下面的钳制函数：单个字段越界不应让整份设置被丢弃。
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * 同一份协议被两边复用：content script 传入的是 Settings（开关命名 enableXxx），
 * 页面脚本收到的是已经转换过的 payload（字段命名 xxxEnabled），这里两种都要认。
 */
function hasBooleanFlag(first: unknown, second?: unknown): boolean {
  return typeof first === 'boolean' || typeof second === 'boolean'
}

export function clampCommentLevelFilterMinLevel(value: unknown): number {
  const level = Number(value)
  if (!Number.isFinite(level))
    return 2
  return Math.min(COMMENT_LEVEL_FILTER_MAX_LEVEL, Math.max(COMMENT_LEVEL_FILTER_MIN_LEVEL, Math.round(level)))
}

export function clampCommentAiFilterThreshold(value: unknown): number {
  const threshold = Number(value)
  if (!Number.isFinite(threshold))
    return 60
  return Math.min(
    COMMENT_AI_FILTER_MAX_THRESHOLD,
    Math.max(COMMENT_AI_FILTER_MIN_THRESHOLD, Math.round(threshold)),
  )
}

export function createPageSettingsPayload(value: unknown): PageSettingsPayload | null {
  if (!isRecord(value)
    || typeof value.adjustCommentImageHeight !== 'boolean'
    || typeof value.cleanShareLinkIncludeTitle !== 'boolean'
    || typeof value.cleanShareLinkRemoveTrackingParams !== 'boolean'
    || !isCommentReplyPaginationMode(value.commentReplyPaginationMode)
    || !isCommentReplyTreeContainerHeight(value.commentReplyTreeContainerHeight)
    || !isCommentReplyTreeMode(value.commentReplyTreeMode)
    || typeof value.depersonalizeSearchResults !== 'boolean'
    || typeof value.enableCleanShareLink !== 'boolean'
    || typeof value.enableCommentReplyTreeContainer !== 'boolean'
    || typeof value.enableCommentReplyTreeDisplay !== 'boolean'
    || typeof value.language !== 'string'
    || typeof value.preventMobileRedirect !== 'boolean'
    || typeof value.showCommentHostTag !== 'boolean'
    || typeof value.showIPLocation !== 'boolean'
    || typeof value.showSex !== 'boolean'
    || !hasBooleanFlag(value.enableCommentLevelFilter, value.commentLevelFilterEnabled)
    || !isFiniteNumber(value.commentLevelFilterMinLevel)
    || !hasBooleanFlag(value.enableCommentAiFilter, value.commentAiFilterEnabled)
    || !isFiniteNumber(value.commentAiFilterThreshold)
    || typeof value.commentAiFilterHideMentions !== 'boolean'
    || typeof value.commentAiFilterProfileCheck !== 'boolean') {
    return null
  }

  // 页面脚本校验已转换的 payload 时没有总开关字段，此时子项已按总开关计算过。
  const commentsEnabled = value.enableCommentEnhancements !== false
  const playerEnabled = value.enablePlayerEnhancements !== false

  return {
    localLoudnessEnabled: playerEnabled && value.localLoudnessEnabled === true,
    localLoudnessTarget: typeof value.localLoudnessTarget === 'number' && Number.isFinite(value.localLoudnessTarget)
      ? Math.max(-24, Math.min(-14, value.localLoudnessTarget))
      : -18,
    localLoudnessStrength: typeof value.localLoudnessStrength === 'number' && Number.isFinite(value.localLoudnessStrength)
      ? Math.max(40, Math.min(100, value.localLoudnessStrength))
      : 75,
    // 页面脚本会再次校验已转换的 payload，此时直接沿用字段。
    audioDelayEnabled: playerEnabled && (value.audioDelayEnabled === true || value.playerAudioDelayEnabled === true),
    observeTripleRequests: value.observeTripleRequests === true
      || (value.favoriteOrganizerSyncAfterTriple === true
        && Array.isArray(value.favoriteOrganizerFolders)
        && value.favoriteOrganizerFolders.length > 0),
    adjustCommentImageHeight: commentsEnabled && value.adjustCommentImageHeight,
    cleanShareLinkIncludeTitle: value.cleanShareLinkIncludeTitle,
    cleanShareLinkRemoveTrackingParams: value.cleanShareLinkRemoveTrackingParams,
    commentReplyPaginationMode: value.commentReplyPaginationMode,
    commentReplyTreeContainerHeight: value.commentReplyTreeContainerHeight,
    commentReplyTreeMode: value.commentReplyTreeMode,
    commentLevelFilterEnabled: commentsEnabled
      && (value.enableCommentLevelFilter === true || value.commentLevelFilterEnabled === true),
    commentLevelFilterMinLevel: clampCommentLevelFilterMinLevel(value.commentLevelFilterMinLevel),
    commentAiFilterEnabled: commentsEnabled
      && (value.enableCommentAiFilter === true || value.commentAiFilterEnabled === true),
    commentAiFilterThreshold: clampCommentAiFilterThreshold(value.commentAiFilterThreshold),
    commentAiFilterHideMentions: commentsEnabled
      && (value.enableCommentAiFilter === true || value.commentAiFilterEnabled === true)
      && value.commentAiFilterHideMentions === true,
    commentAiFilterProfileCheck: commentsEnabled
      && (value.enableCommentAiFilter === true || value.commentAiFilterEnabled === true)
      && value.commentAiFilterProfileCheck === true,
    depersonalizeSearchResults: value.depersonalizeSearchResults,
    enableCleanShareLink: value.enableCleanShareLink,
    enableCommentReplyTreeContainer: commentsEnabled && value.enableCommentReplyTreeContainer,
    enableCommentReplyTreeDisplay: commentsEnabled && value.enableCommentReplyTreeDisplay,
    language: value.language,
    preventMobileRedirect: value.preventMobileRedirect,
    showCommentHostTag: commentsEnabled && value.showCommentHostTag,
    showIPLocation: commentsEnabled && value.showIPLocation,
    showSex: commentsEnabled && value.showSex,
    skipConciseDanmaku: playerEnabled && value.skipConciseDanmaku !== false,
  }
}

/**
 * 页面启动快照：主站 localStorage 中保存决定 document_start 钩子是否安装的开关。
 * 页面脚本启动时设置尚未送达，只能同步读取上一次加载写入的值；
 * 快照缺失或无法读取时调用方按默认行为处理，不能据此跳过默认开启的功能。
 */
export interface PageBootSnapshot {
  preventMobileRedirect: boolean
  skipConciseDanmaku: boolean
}

const PAGE_BOOT_SNAPSHOT_KEY = 'bewlycat:page-boot'

export function readPageBootSnapshot(): Partial<PageBootSnapshot> | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PAGE_BOOT_SNAPSHOT_KEY) ?? 'null')
    if (!isRecord(value))
      return null
    return {
      preventMobileRedirect: typeof value.preventMobileRedirect === 'boolean' ? value.preventMobileRedirect : undefined,
      skipConciseDanmaku: typeof value.skipConciseDanmaku === 'boolean' ? value.skipConciseDanmaku : undefined,
    }
  }
  catch {
    return null
  }
}

export function writePageBootSnapshot(settings: PageSettingsPayload) {
  const snapshot: PageBootSnapshot = {
    preventMobileRedirect: settings.preventMobileRedirect,
    skipConciseDanmaku: settings.skipConciseDanmaku,
  }
  try {
    const value = JSON.stringify(snapshot)
    if (localStorage.getItem(PAGE_BOOT_SNAPSHOT_KEY) !== value)
      localStorage.setItem(PAGE_BOOT_SNAPSHOT_KEY, value)
  }
  catch {
    // 存储不可用时下次加载按默认行为安装钩子
  }
}
