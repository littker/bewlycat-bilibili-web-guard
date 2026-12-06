# 评论自动屏蔽（按等级 / 大肥鱼）

在「设置 → Bilibili → 评论 → 评论过滤」启用。功能只在本地生效：命中的评论仅在本页隐藏，不删除、不举报，也不请求任何接口。

## 两个过滤器

| 设置项 | 作用 | 默认 |
| --- | --- | --- |
| 按等级屏蔽评论 | 隐藏作者等级低于「屏蔽等级下限」的评论 | 关闭，下限 Lv2 |
| 屏蔽 AI「大肥鱼」评论 | 按昵称、签名、等级与正文话术给评论打分，达到阈值即隐藏 | 关闭，阈值 60 |
| 同时屏蔽「@ 大肥鱼」的评论 | 隐藏本页中 @ 了已被识别为机器人的账号的召唤评论 | 关闭 |

等级取自 B 站回复数据里的 `member.level_info.current_level`（Lv0-Lv6）。等级过滤先于 AI 判定执行：结论明确、代价最低。

## 评分规则

规则集中在 `src/utils/commentFilter.ts`，是纯函数模块，不访问 DOM、存储或浏览器 API：

- 账号维度：昵称关键词、个性签名、等级（Lv0-2 加分、Lv6 减分）、大会员与官方认证（减分）。
- 正文维度：AI 自称与「住在家里的鱼」话术、@ 主人汇报、只 @ 不说话、长文安利、Markdown 残留、标准总结句式等。
- 真人特征做负分修正：提问、吐槽、极短评论，避免把正常互动当机器人。
- 阈值 40-95 可调：调高更保守（更容易漏判），调低更激进（更容易误判）。

同一账号在本页频繁出现时不做额外加权——BewlyCat 逐条评估评论，不维护跨页「前科」，避免同一份规则在不同页面给出不同结论。

## 屏蔽方式

页面脚本在 `bili-comment-thread-renderer` / `bili-comment-reply-renderer` 的生命周期钩子里评估评论（回复数据挂在这两个组件的 `.data` 上），命中后给宿主元素打上 `data-bewly-comment-filter="level|ai|mention"` 并内联 `display: none !important`。

屏蔽不是彻底消失，而是留下两个可交互入口：

- **占位行**：原来的位置显示一行提示，例如「已屏蔽 · 疑似大肥鱼（87%）」，右侧「显示」按钮可直接还原这一条；点开过的评论在本页内不再被自动屏蔽。
- **统计条**：评论区列表顶部显示「本页已屏蔽 N 条评论」，右侧「全部显示」一次还原本页所有被屏蔽的评论。

占位行与统计条都是插入在 B 站评论 shadow DOM 里的普通元素，样式沿用评论区的原生 CSS 变量，跟随明暗主题；设置变化时会重扫当前文档（含 shadow DOM）以还原或重新应用。

## 代码位置

- `src/utils/commentFilter.ts`：规则与判定，纯函数。
- `src/utils/pageSettingsProtocol.ts`：把开关与参数送到页面主世界脚本。
- `src/inject/index.ts`：读取回复数据、应用/还原屏蔽、设置变更后重扫。
- `src/logic/storage.ts`：设置项、默认值与取值校验。
- `src/components/Settings/BilibiliFeaturesEnhancement/Comments/Comments.vue`：设置界面。

## 规则来源

识别规则移植自 [liyupi/dafeiyu-cleaner](https://github.com/liyupi/dafeiyu-cleaner)（MIT）的离线识别引擎，并去掉头像像素分析与跨页历史两项依赖运行环境的部分；等级过滤的语义与 [festoney8/bilibili-cleaner](https://github.com/festoney8/bilibili-cleaner)（MIT）一致。两份参考实现均为 MIT 许可，移植处保留来源说明。

## 局限

- 只处理网页版评论区；App 端、小程序不生效。
- 机器人若刻意避开关键词（改写话术、换昵称），离线规则会漏判；本功能不联网、不调用 DeepSeek 等外部模型。
- 只隐藏，不改变服务端数据；刷新或关闭扩展后恢复正常显示。
