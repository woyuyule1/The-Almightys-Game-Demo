# 人生 · 单机文字游戏（规则框架 / 引擎）

一个**手机端单机文字游戏的规则引擎**：状态机、判定、结算、卡牌、预知、存档与世界线快照全部在 `src/engine/` 内以纯函数实现，
剧情、事件、选项文案、数值影响全部来自外部 `content/` 配置。**引擎里没有一句剧情。**

- 技术栈：TypeScript + React + Vite（纯前端、无后端、无联网、无账号）
- 界面形态：移动端 Web UI（单列布局，底部弹窗结算）
- 核心与 UI 完全解耦：引擎不 import React，也不读 localStorage / 文件系统

---

## 快速开始

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm test           # 238 个单元测试
npm run typecheck
npm run build
```

---

## 目录结构

```
content/                       # 外部内容（剧情/数值/结局文案/姓名素材），引擎不内置任何剧情
  config/ difficulty.json      # 难度：卡牌数量
  config/ rules.json           # 生命上限波动策略
  config/ names.json           # 随机姓名素材池
  endings.json                 # 结局文案 + 结局 id 映射
  bonds.json                   # 羁绊模板（孩子 / 伙伴）
  debuffs.json                 # 负面状态模板（风寒 ……）
  events/worldline99.*.json     # 彩蛋线（选项全知后才会进入）
  events/tutorial.*.json        # 试玩教学关（世界线 -1）
  events/generic.school.json    # 7-12 岁通用事件池（8 个）
  events/generic.middle.json    # 13-15 岁通用事件池（7 个）
  events/generic.high.json      # 16-18 岁通用事件池（7 个）
  events/generic.adult.json     # 20-30 岁通用事件池（20 个）
  events/generic.prime.json     # 30-40 岁壮年通用事件池（20 个，金币 0.5 分）
  events/generic.adult.json     # 20-30 岁通用事件池（20 个，不提上班/上学背景）
  items.json                   # 道具模板（万灵药 / 比特币 ...）
  events/ prologue.worldline0.json
  events/ prologue.worldline1.json
  events/_templates/           # 模板（不参与加载，扩展名 .template.json）
src/engine/                    # 规则引擎（纯函数，无框架依赖）
  types.ts                     # 全部类型 / 常量
  state.ts                     # 初始状态、clamp、target 读取
  rng.ts                       # 稳定随机（FNV-1a + mulberry32）
  requirements.ts              # 判定：条件、缺口、幸运抵扣
  effects.ts                   # 效果 DSL 执行、clamp、边界结局
  events.ts                    # 事件筛选：特殊剧情 / 通用池 / 占位事件
  foresight.ts                 # 灵视预知（模拟计算，不污染状态）
  collection.ts                # 羁绊 / 道具 / debuff / 判定临时加成 / 价格曲线
  itemActions.ts               # 使用、卖出道具（纯函数）
  snapshots.ts                 # 世界线 / 年度快照
  game.ts                      # 门面：startGame / getView / selectOption / advanceYear / useRewind
  save.ts                      # 存档序列化 / 反序列化 / 校验
  names.ts                     # 姓名校验与随机
  __tests__/                   # 验收测试
  testing/                     # 测试夹具
src/data/
  schema/validator.ts          # 事件/选项/效果/条件/结局 校验器（手写，无依赖）
  contentLoader.ts             # 原始 JSON -> ContentPack + 校验问题
  contentBundle.ts             # Vite import.meta.glob 读取 content/
src/app/                       # React UI（只消费 GameView，不碰规则）
```

---

## 架构约定

1. **引擎是纯函数**：`(GameState, ContentPack, 操作) => GameState`，内部 `structuredClone` 后再改，不修改入参。
2. **UI 只读 `GameView`**：`getView(state, content)` 一次性算出面板、事件、4 个选项、预知、禁用原因、卡牌状态。
3. **内容即数据**：新增剧情 = 新增一个 JSON，不需要改代码。
4. **占位优先于编造**：找不到事件时返回系统占位事件并提示「内容未配置：请填写 event id」，**绝不补写剧情**。

---

## 回合状态机

```
startGame(difficulty, seed, player)
        │  载入年龄 0 事件 + 写快照
        ▼
   ┌─────────────┐   selectOption(optionId, useCheat?)        ┌──────────────────┐
   │  PLAYING    │ ─────────────────────────────────────────► │  RESOLUTION 弹窗  │
   │ 事件 + 4 选项│                                            │ 结果文案/判定/效果 │
   └─────────────┘ ◄────────── useRewind（回溯卡）────────────  └──────────────────┘
        ▲                                                          │        │
        │                                                          │        │ 进入下一年
        │                                                          │        ▼
        │                                              ENDING      │   advanceYear()
        │                                            （不可选/       │   年龄+1 → 金币结算
        └─────────────────────────────────────────────── 不可推进）  │   → 生命上限波动 → 结局检查
                                                                    │   → 载入下一事件 + 快照
```

结算弹窗固定三个操作：

| 操作 | 可用条件 | 作用 |
| --- | --- | --- |
| 使用回溯卡 | 有卡、神权卡未禁用、已有结算结果 | **撤销本次选择**，回到同一年重新选；数值一点都不动 |
| 进入下一年 | 未触发结局 **且** 该结果不是「只能回溯推进」（`resolutionMode: rewindRequired`） | 结算这次选择的所有数值/效果，然后涨一岁 |
| 保存并返回主菜单 | 总是可用 | 存档并回主菜单 |

> **关键约定：选择只做判定，不改数值。** 幸运、作弊卡、六维、道具、羁绊、世界线切换……全部在点「进入下一年」时才写入状态。
> 因此回溯不需要任何回滚：把待结算内容丢掉，就等于「关掉弹窗重选」。

---

## GameState

| 字段 | 说明 |
| --- | --- |
| `player` | `{ surname, givenName, fullName }`，姓/名分别存储 |
| `age` / `yearIndex` | 出生 0 岁，每年 +1 |
| `health` | `{ current, max }`，初始 `5/10` |
| `stats` | 六维 `iq/eq/fq/stamina/charm/anxiety`，初始 0，clamp `[-100,100]` |
| `luck` | 初始 0，无上下限，可为负 |
| `spiritSight` | 初始 0，clamp `[0,100]` |
| `assets` | `{ coins: 0, [key]: number }`，无上限，可为负 |
| `godCards` | `{ cheat, rewind }`，数量来自难度配置 |
| `godCardsDisabled` | 灵视达 100 后永久 `true` |
| `debtYears` | 连续负债年数 |
| `worldLineId` / `rewindCount` | 当前世界线 / 累计回溯次数 |
| `flags` | `Record<string, boolean\|number\|string>` |
| `history` | 年度记录（选择、判定、效果摘要、年度结算摘要、是否用卡） |
| `lastResolution` | 上一次选择的系统结算摘要 |
| `saveSeed` / `randomSeed` | 稳定随机种子（预知、事件抽取） |
| `worldLines` | `worldLines[worldLineId].snapshots[year]`，按世界线分开存 |
| `pendingEvent` / `foresight` | 当前事件实例 / 当前预知结果 |
| `rewindLocked` | 本年度是否已主动回溯过（进入下一年解锁） |

---

## 判定规则

```ts
requirements: [{ target: 'stat:iq', op: '>=', value: 20 }]
```

1. 全部满足 → **成功**（走 `successEffects`）。
2. 否则，只看「允许幸运兜底」的要求：`luckFallback` 默认 `stat:*` 为 `true`，`asset:*`（金币等）为 `false`。
   - 缺口：`>=`/`>` 用 `value - 当前值`；`<=`/`<` 用 `当前值 - value`；`==` 用绝对差。
   - `luck >= 总缺口` → 扣掉等量幸运，判定**成功**。
   - 幸运不足 → **失败**，且**本次一点幸运都不扣**（不做部分扣除）。
3. 若存在不可兜底的要求未满足（例如金币不够）→ 直接失败，不扣幸运。
4. `allowFailure: false` 的选项：判定不过时该选项在面板上**不可选**（并给出原因）。
5. **「或」分组**：`requirements` 里同一 `group` 的条件之间是「或」，不同组 / 未分组之间是「且」。
   组内全不满足时，缺口取组里**最容易补上的那一个**，因此幸运抵扣也只补这一个。
   ```jsonc
   "requirements": [
     { "target": "stat:stamina", "op": ">=", "value": 10, "group": "or" },
     { "target": "stat:fq",      "op": ">=", "value": 10, "group": "or" }
   ]
   ```
6. 作弊卡：无视该选项全部判定条件，强制成功分支；`cheat-1`、`luck-5`（固定扣，可为负）。

执行顺序：`选择时：判定（含幸运折算）→ 生成结果文案 + 预计效果`；
`进入下一年时：真实扣幸运/扣卡 → 应用效果 → clamp → 边界检查 → 年度结算`。

---

## 效果 DSL

效果是数组，按顺序执行；遇到 `triggerEnding` 立即停止后续效果。

| 效果 | 字段 | 说明 |
| --- | --- | --- |
| `addStat` | `key, delta` | 六维增减 |
| `setStat` | `key, value` | 六维赋值 |
| `multiplyStat` | `key, factor` | 六维乘 `factor`（变聪明喷雾「智商翻倍」= ×2，之后仍 clamp 到 [-100,100]） |
| `addHealth` / `setHealth` | `delta` / `value` | 当前生命 |
| `addMaxHealth` | `delta` | 生命上限（不低于 0） |
| `addLuck` | `delta` | 幸运 |
| `addSpiritSight` | `delta` | 灵视 |
| `addCoins` | `delta` | `assets.coins` |
| `addAsset` | `key, delta` | 其它资产 |
| `addCard` | `card: cheat\|rewind, delta` | 卡牌增减（不低于 0） |
| `setFlag` / `clearFlag` | `key, value` / `key` | 标记 |
| `enterWorldLine` | `worldLineId` | **选择后立即切换世界线**（不消耗回溯卡），本年快照 fork 到新线 |
| `addItem` | `itemId, count` | 获得道具（自动按唯一 / 上限约束） |
| `addBond` / `removeBond` | `bondId` | 获得 / 移除羁绊（名字按模板规则生成） |
| `addAilment` / `removeAilment` | `id, name` / `id` | 患病 / 治愈 |
| `addDebuff` | `debuffId, durationYears?` | 获得负面状态；同 id 再获得会**刷新**时长，`durationYears` 可覆盖模板默认值 |
| `removeDebuff` | `debuffId` | 解除指定负面状态 |
| `cureAll` | — | 治愈一切疾病（清空全部 debuff，万灵药的主动效果） |
| `triggerEnding` | `endingId, reason?` | 脚本结局（id 由 `endings.json` 提供文案） |

`key` 取值：`iq` `eq` `fq` `stamina` `charm` `anxiety`。

效果后自动 clamp：六维 `[-100,100]`、灵视 `[0,100]`、生命 `[0, max]`。随后：
- 任一六维 `>= 100` / `<= -100` → 立即触发强制结局（id 由 `endings.mapping` 映射，支持 `byStat` 覆盖）；
- 灵视 `>= 100` → `godCardsDisabled = true`，所有神权卡立即不可用；
- 生命 `<= 0` → 失败结局。

---

## 事件数据协议

```jsonc
{
  "kind": "event",
  "id": "unique.event.id",
  "title": "标题",
  "text": "正文（可写 TODO 占位）",
  "year": 0,                       // 精确年龄（特殊剧情）
  "yearRange": [1, 17],            // 或年龄区间（通用剧情池）
  "conditions": [{ "target": "flag:origin", "op": "==", "value": "beggar" }],
  "worldLineConditions": { "worldLineId": 1, "minRewindCount": 1, "flags": { "k": "v" } },
  "priority": 100,                 // 越大越优先（仅特殊剧情之间比较）
  "weight": 1,                     // 同优先级内的权重
  "previewAll": true,              // 本事件 4 个选项预知全开（不改真实灵视）
  "options": [ /* 必须恰好 4 个 */ ]
}
```

选项：

```jsonc
{
  "id": "A",
  "text": "选项文案",
  "requirements": [{ "target": "stat:iq", "op": ">=", "value": 10, "luckFallback": true }],
  "successEffects": [...],
  "failureEffects": [...],          // 可选
  "allowFailure": true,             // false 时判定不过则不可选
  "successText": "结果文案，可用 {{fullName}}",
  "failureText": "失败文案",
  "previewText": "预知时显示的系统摘要（可选，优先于模拟计算）",
  "resolutionMode": "normal",       // rewindRequired: 结算后禁止进入下一年，只能回溯推进
  "rewindTargetWorldLineId": 1      // 使用回溯卡后切到的世界线（可选）
}
```

文本模板变量：`{{fullName}}` `{{surname}}` `{{givenName}}` `{{age}}` `{{coins}}` `{{luck}}` `{{spiritSight}}` `{{worldLineId}}` `{{rewindCount}}` `{{health}}` `{{stat:iq}}` `{{asset:coins}}` `{{flag:origin}}`。

### 事件选择优先级

1. **特殊剧情池**：命中 `year`（精确年龄）**或** `worldLineConditions` **或** `conditions` 的事件。
   按 `priority` 降序，同优先级内按 `weight` 稳定随机。
2. **通用剧情池**：只有 `yearRange` 的事件，按 `weight` 稳定随机。
3. 都没有 → 系统占位事件（4 个选项全部禁用，提示「内容未配置：请填写 event id」）。

---

## 灵视预知

- 可预知数量 `n = floor(spiritSight / 25)`，上限 4；`previewAll` 事件恒为 4。
- 抽取稳定可复现：`hash(saveSeed, age, eventId, worldLineId, optionIds)` 决定抽哪几个选项，同存档必得同结果。
- 预知是**模拟计算**：在状态副本上跑判定 + 效果，只输出「判定成功/失败、幸运抵扣、效果摘要、是否触发结局」，**不改真实状态、不扣卡**。
- 选中选项若配置了 `previewText`，直接用配置文案（例如序章的「回溯」「结局」）。

---

## 结算与回顾

- 天赋点 = `(年龄 + 金币得分) × 结局倍率 × 难度倍率`
- 金币得分：金币 > 1 时取 `floor(log1.2(金币))`，否则 0
- 结局倍率：失败 1 / 常规 2 / 成功 5（`src/app/settlement.ts`）
- 每次结算写一条记录到 `life-engine:runs:v1`，只留最近 10 局（主菜单「回顾」可查）

## 开局难度

取名页下方选，不选默认「凡人」。只影响两件事：开局神权卡数量、结算天赋点再乘的倍率。

| 档位 | 作弊卡 | 回溯卡 | 天赋点倍率 | 特殊 |
| --- | --- | --- | --- | --- |
| 轻松 | 99 | 99 | ×0（不结算天赋点） | — |
| 凡人（默认） | 2 | 4 | ×1 | — |
| 困难 | 1 | 2 | ×2 | 卡片上只写「结算奖励更多」 |
| 天谴之人 | 0 | 0 | ×4 | 全程禁用神权卡，卡牌数量可为负 |

卡片上**不显示倍率数字**，只有困难和天谴的说明文字里带一句「结算奖励更多」。

配置在 `content/config/difficulty.json` 的 `presets`。天赋减卡在非「天谴之人」难度下会被夹到 0。

## 神权卡

| 卡 | 使用时机 | 条件 | 效果 |
| --- | --- | --- | --- |
| 作弊卡 | 选择选项前（可再次点击取消） | `cheat>0` 且未禁用 | 无视判定强制成功；结算时 `cheat-1`；`luck-5`（可为负） |
| 回溯卡 | 结算弹窗内 | `rewind>0`、未禁用、已有结算结果 | **撤销本次选择**回到同一年重选；`rewind-1`；`rewindCount+1`；灵视按公式重算 |

---

## 羁绊（羁绊分页）

```jsonc
{
  "id": "child.first",
  "kind": "child",                        // child / companion / spirit / other
  "nameRule": { "type": "child" },         // child：主角的姓 + “小” + 主角的名（李四 -> 李小四）
  "description": "你的孩子。……",
  "upkeep": 10,                            // 每年额外消耗的金币
  "bonuses": [{ "target": "stat:anxiety", "value": 20 }]
}
```

- `nameRule.type` 支持 `child` / `fixed`（固定名）/ `template`（`{{surname}}小{{givenName}}` 这类模板）。
- **判定临时加成**：`bonuses` 只在判定阶段叠加到六维上，**不写回状态**，因此不会触发任何六维边界结局。
- **每年开销**：所有羁绊的 `upkeep` 求和，进入下一年时从金币里扣（结算行「羁绊开销」）。
- `unique: true` 的羁绊同一时刻只会存在一个。
- 界面只读：羁绊分页展示姓名、类型、描述、每年开销、判定加成、加入年龄。

## 藏品（藏品分页）

```jsonc
{
  "id": "bitcoin",
  "name": "比特币",
  "description": "……",
  "stackable": true,
  "maxStack": 99,
  "sellable": true,
  "price": { "type": "yearWave", "base": 1000, "amplitude": 800, "periodYears": 8 },
  "tags": ["可卖出", "可堆叠"]
}
```

- `unique: true` / `stackable: false` → 数量恒为 1（万灵药）；`maxStack` 上限由 `addItem` 自动 clamp。
- `passive`：任何判定生效的六维临时加成（同样不触发结局）。
- `active`：主动效果（`effects` + 按钮文案），使用后按 `consumes`（默认 1）扣数量；道具消失则被动一并失效。
  - `active.hideWhen`：`{ stat, le, text }` 条件隐藏——使用前该维度 `<= le` 时，结果文案改用 `text`，但**效果仍照常执行**。
    用于「变聪明喷雾」这类恶趣味：智商 ≤ 0 时显示「你看不懂说明书，不知道有什么用」，实际智商翻倍（负数翻倍更低）。
  - `active.effects` 支持 `multiplyStat`（`key × factor`），变聪明喷雾用它做「智商翻倍」。
- `price`：`fixed` 固定价，`yearWave` 随年份正弦波动（`base + amplitude·sin(2π(year+phase)/period)`），卖出金币按当前年份计算。
- 藏品分页只显示名称 + 数量，点击展开才显示描述、被动/主动说明、当前售价与操作按钮。

## 负面状态 debuff（面板上的红色标签）

```jsonc
// content/debuffs.json
{
  "id": "cold",
  "name": "风寒",
  "description": "持续期间，需要体能判定的场合必定失败，除非使用作弊卡跳过判定。",
  "defaultDurationYears": 3,
  "rules": [{ "type": "autoFail", "target": "stat:stamina" }]
}
```

- **可用规则**：
  - `autoFail` —— 该维度参与判定时**必定失败**，且**不能用幸运抵扣**；作弊卡仍可跳过。
  - `maxHealthPerYear` —— 每年开始时扣生命上限（`delta` 为负，最低到 0）。结算发生在「冬季」那一侧（结算上年选择之前），所以当年刚患上的 debuff 不会立刻生效，玩家总有一年时间应对。
- **持续时间**：`appliedYear = 获得时的年份 + 1`（授予发生在当年事件结算之后），`expiresAtYear = appliedYear + N`，判定条件 `appliedYear <= yearIndex < expiresAtYear`。
  例：第 3 年结算时感染 `defaultDurationYears: 3` → 4、5、6 岁期间生效，7 岁解除。
- 选项可以覆盖时长：`{ "type": "addDebuff", "debuffId": "cold", "durationYears": 1 }`。
- **重复获得**同 id 的 debuff 会刷新起止年份（而不是叠加多条）；不同 id 可以同时存在。
- 过期会在 `advanceYear` 涨岁后自动移除。
- 提前解除：`removeDebuff` 效果，或 `cureAll`（万灵药这类「治愈一切」的道具）。

界面：面板上「负债 X 年」右侧显示 debuff，**只显示名称**；点击展开显示描述、生效规则与「剩余 N 年 · X 岁解除」。没有 debuff 时整块不渲染。

## 六维结局（每维独立）

六维边界结局已经按维度拆开，`endings.mapping.byStat` 是「维度 → 结局 id」的映射：

```jsonc
"byStat": {
  "iq":      { "max": "stat_max_iq",      "min": "stat_min_iq" },
  "eq":      { "max": "stat_max_eq",      "min": "stat_min_eq" },
  "fq":      { "max": "stat_max_fq",      "min": "stat_min_fq" },
  "stamina": { "max": "stat_max_stamina", "min": "stat_min_stamina" },
  "charm":   { "max": "stat_max_charm",   "min": "stat_min_charm" },
  "anxiety": { "max": "stat_max_anxiety", "min": "stat_min_anxiety" }
}
```

- 同一次结算里多个维度同时越界时，按 `STAT_KEYS` 顺序（智/情/财/体/魅/焦）取第一个，**只落一个结局**，不会互相覆盖或重复触发。
- 结算用的维度由 `applyEffects` 检测后随 `EffectOutcome.statKey` 传出，`commitEndingFromOutcome` 直接使用，不再二次推断。
- 没被 `byStat` 覆盖的维度会退回 `statMax` / `statMin` 兜底。
- 12 条六维边界结局（6 满值 + 6 谷值）文案已填齐：满值 5 条「救世 + 自身毁灭」、焦虑满值唯一坏结局；谷值 5 条纯坏结局、焦虑谷值（-100）为「极致个体满足 → 文明躺平倒退」的特殊结局。

## 羁绊：可激活效果

羁绊除了常驻的 `bonuses`，还可以挂 `activeEffect`，由玩家在羁绊页手动开/关：

```jsonc
{
  "id": "god", "kind": "spirit", "name": "上帝",
  "upkeep": 0, "bonuses": [],
  "activeEffect": { "type": "autoSuccess", "label": "跳过本次判定，必定成功，且不扣幸运" }
}
```

- `autoSuccess`：判定时直接成功，**不扣幸运**，也不消耗作弊卡（`Judgement.bondName` 会记下是谁）。
- 同时最多激活 3 个（`MAX_ACTIVE_BONDS`），超出的 `toggleBondActive` 返回提示且不改状态。
- 激活后**常驻**，跨年有效，直到玩家手动取消（状态存在 `BondInstance.active`，随存档持久化）。
- **所有羁绊效果都要激活才生效**：判定加成（`bonuses`）、每年收入（`income`）、主动效果（`activeEffect`）都挂在 `active` 上；
  没有 `activeEffect` 的羁绊（孩子 / 小青 / 流浪商人）也能点激活，按钮文案由 `bondEffectLabel()` 拼出来。
- **生活费与激活无关**：`bondUpkeepTotal` 把所有羁绊的 `upkeep` 直接加总，不看 `active`——孩子（宝宝）一旦结下，每年都要养。
- 界面：一行一条，左「名字 + 类型」，中「效果 + 描述」，右「激活/取消」；激活后整行变金色，标题栏显示「已激活 N/3」。

## 藏品：每年产出与升级

```jsonc
{
  "id": "pc_old", "name": "老式四核电脑",
  "stackable": false, "unique": true, "sellable": true,
  "price": { "type": "fixed", "base": 10 },
  "yearly": { "coinCost": 10, "produceItemId": "bitcoin", "produceCount": 4, "halveWithMarket": true },
  "upgrade": { "label": "升级为中端消费级显卡", "cost": 20, "toItemId": "pc_gpu" }
}
```

- `yearly` 在 `settleYear` 里结算，**从入手的下一年开始**（入手当年不扣不产）：
  - `coinCost` 每年扣金币（有 `produceItemId` 是「电费」，否则是「学费」，如校园卡）；
  - `coinGain` 每年发金币（工资）；
  - `statDeltas` 每年固定增减六维（上学涨智商/情商、上班掉体能）；
  - `produceItemId` / `produceCount` 每年产出道具；产量每减半一次就除以 2，`floor` 后 <1 视为 0；
  - 减半怎么算：`halveWithMarket: true` → **跟日历减半年走**（`countHalvingsBetween(入手年, 当前年)`，买在 10 岁就在 12 岁掉一半）；否则按 `halveEveryYears`（持有 N 年）；
  - 衰减计时用 `ItemRecord.acquiredAtAge`，**升级默认不重置**（换的是模板，入手年份跟着走）；配 `upgrade.resetHeldYears: true` 则升级后重新起算（劳动合同类）。
- `upgrade`：`upgradeItem()` 花 `cost` 金币把道具换成 `toItemId`。
  - `minHeldYears`：需要持有满 N 年（不算入手当年）才能升级，未满时返回提示、状态不变；
  - 金币不足时返回提示、状态不变。
- `upgrade.payoutPrice`：升级时先按**当前售价**把旧证结算掉（跳槽拿公积金），所以重置持有年限不会让攒下的售价打水漂。
- `resourceDeltas`：每年固定变化的其他资源（灵视 / 生命上限 / 当前生命），富婆线三份兼职用它。
- `statCaps`：持有期间给六维设硬上限（取绝对值），在**边界判定之前**生效——养老金账户的「焦虑 |值| ≤ 90」就是靠它挡住 `stat_max_anxiety` 结局。
- `expireRewardItemId`：有效期到的那一年发放后续道具（先发再判过期），工牌 35 年到期转「养老金账户」。
- `expireBondId` + `disappearOnExpire`：到期时自动结下羁绊、并把自己从藏品栏删掉（肉球 3 年后破开，哪吒降生）。
- `BondTemplate.autoActive`：结下时直接是激活状态（`bond.mother` 用，防止玩家忘点）。
- `bond:<id>` 可以当条件目标（33 岁怀孕事件要求身上有 `bond.xiaoqing`）。
- 电脑三档的折旧价远低于累计投入（**卖出价 10 / 20 / 40，累计投入 20 / 40 / 80**，每档正好打五折）：
  卖机器永远亏，割肉只是一个「止损」而不是「退出还本」。
- `price.type` 新增 `yearLinear`（`base + perYear × 持有年数`），蒙娜丽莎用它每年涨 5。
- `lifespanYears`：有效期（年）。到期后道具**留在藏品栏**，但被动（判定加成）与每年效果一并失效，界面显示「已过期」。
  - 被动是否过期由 `collectJudgementBonus` 按 `itemExpired` 过滤。
- `price.type: "fixed"` 的 `base` 允许为 0（普工上班卡「裸辞」售价恒 0）。
- **买入**：`buyItem()` 只对 `price.type === "market"` 的道具开放，按当前行情价买入。
  - 解锁条件：`flag: unlockBitcoinBuy === true`，只有 19 岁选「潜心投入股市」（D）才置位；买入是独立的大收益，解锁后与持有量无关（卖光也能再买）。
  - 与「是否拥有过比特币」是两回事：拥有过（`state.market` 已初始化，10 岁挖矿）只是 D 选项可选的**门槛**，解锁买入靠 flag。
  - 取整后的成交价为 0（黑天鹅连发跌到不足 1）时禁止买入，防止 0 成本囤币（`canBuy` 含 `price > 0`，`buyItem` 同样拦截）。
  - UI：藏品页「买入 1 枚」按钮在卖出按钮左边；价格 0 时按钮仍在但置灰禁用；金币不足时返回提示。
- **行情类道具卖完不消失**：`sellItem` 对 `market` 类道具卖到 0 时保留一条 `count=0` 的记录（`takeOne` 的 `keepZero`），
  藏品栏继续显示 ×0、当前价格与卖出按钮（数量 0 时卖出按钮禁用）。这样行情独立于持有量、随时能再买回。
  非行情类道具（电脑 / 书 / 画）卖出后照旧彻底移除。
- `price.type: "market"`：行情价，存在 `state.market`（原始值可为小数），每年结算掷一次：

| 档位 | 平常年份 | 减半年 |
| --- | --- | --- |
| 熊市 ×0.8 | 25% | 0% |
| 牛市 ×2 | 15% | 0% |
| 狂暴牛 ×5 | 5% | **65%** |
| 黑天鹅 ×0.2 | 5% | **35%** |
| 平淡 ×1 | 50% | 0% |

> 减半年只剩两个档位：期望 ×3.32（平常年 ×1.26）。
> 中位数对 `P(狂暴牛)^n` 极其敏感——每多一次减半，就是一次「能不能全中 5 倍」的抛硬币。
> 65/35 时 2 次减半全中的概率是 42%（不到一半），所以 8 年中位只有 3.2 倍；如果调到 75/25，全中概率 56%，中位会直接翻到 16 倍。

- 判定只用 `saveSeed + 道具 id + 年份`，与其他数值无关，回溯/读档结果一致（`rollMarketMove`）。
- 第一次拿到道具时价格初始化为 `initial`（比特币 = 1）；展示与成交都向下取整，但记的是原始小数，所以 1 → 熊市 0.8（显示 0）→ 牛市 1.6（显示 1）。
- **减半年是日历属性**：`isHalvingYear()` 按 `content/config/rules.json` 的 `market.halvingEveryYears`（默认 4 年）判定，
  和「玩家有没有矿机」完全无关——卖掉矿机之后照样会遇上下一个减半年。yearIndex 0 = 2000 年，所以 12 / 16 / 20 岁正好是 2012 / 2016 / 2020。
- 矿机的产量也是跟着减半年掉的（`halveWithMarket`）——机器没有老，是币在缩水。它只影响产量，不参与行情表。
- `projectSettlement` 预览时不掷行情，避免预览的年份和真实结算错位。
- 界面：藏品卡片多一行「每年 …」和「升级 …」按钮（金币不足时禁用）。

## 试玩教学关（世界线 -1）

主菜单「游戏规则」页底部有「试玩教学关」入口，用 `startGame(..., { worldLineId: -1 })` 直接落在世界线 -1：

- 五关：
  1. `tutorial.age0` 判定门槛与失败代价；
  2. `tutorial.age1` `previewAll` 演示预知，并发放羁绊[上帝] + 15 灵视；
  3. `tutorial.age2` **四个选项门槛全部不可达**（≥50），只能用作弊卡或激活[上帝]；失败 → 结局「教学事故」并 **+1 回溯卡 / -5 灵视**，可回溯重来；通过 → 拿到万灵药并患上 [虚无]；
  4. `tutorial.age3` [虚无] 每年开始 -20 生命上限，引导玩家去藏品页用万灵药；不处理就推进 → 生命上限归零 → 生命归零结局；
  5. `tutorial.age4` 四个选项**全部** `triggerEnding: tutorial_clear`。
- 难度固定 1 作弊卡 + 1 回溯卡，种子固定，方便所有人看到同一段教学。
- **不写正式存档**：`App` 里的 `tutorial` 状态会让 `commit()` 跳过 `writeSave`，退出后主存档还是原样。
- 界面伪装：`worldLineId < 0` 时顶栏与结算弹窗都不显示「世界线」，存档按钮文案变成「退出试玩」。
- 教学关文案由工具生成，`_meta.authoredBy: "agent"`；授权 lint 只对 `worldLineConditions.worldLineId === -1` 放行，正式剧情仍然强制 `authoredBy: "user"`。

## 彩蛋：选项全知后静默换线

事件可以挂 `easterEgg`，用来做「玩家已经知道所有选项结果」时才会出现的东西：

```jsonc
"easterEgg": {
  "worldLineId": 99,          // 条件满足后静默切到的世界线
  "returnWorldLineId": 0,     // 选 exitOptionId 时退回的线
  "exitOptionId": "D",        // 视为「正常推进」的选项
  "variantEventId": "worldline99.beggar.age7",  // 其余选项的结算替身
  "displayAs": 0,             // 可选，界面伪装成几号线（默认 returnWorldLineId）
  "sealFromYear": 8           // 可选，从这一岁起「封印」：隐藏灵视 / 关闭预知 / 禁用神权卡
}
```

- **「已知晓」的口径**：自己选过并看过结果（含回溯后重选），或灵视预知/`previewAll` 揭示过。记录存在 `state.knownOptions[eventId]`，预知结果实时并入。
- 四个选项都已知 → 世界线**静默**切到 `worldLineId`，**不重新解析事件**：`pendingEvent` 原样保留，所以标题/正文/选项仍是被伪装那条线的。
- **伪装**：`getView().worldLineId`、结算弹窗、历史记录、回溯日志统一走 `displayWorldLineId()`，玩家看不到真实编号。
- 选 `exitOptionId` → 退回 `returnWorldLineId`，按原选项正常结算。
- 选其它选项 → 留在彩蛋线，文案与效果改用 `variantEventId` 里**同名选项**（页面正文不变，只有结果不一样）。
- **封印（`sealFromYear`）**：进入彩蛋线时写进 `worldLines[id].sealFromYear`，`isEggSealed(state)` 用「当前世界线 + yearIndex」判断：
  - `panel.spiritSightHidden = true` → 面板与精简状态条都不显示灵视；
  - `computeForesight` 直接返回空（预知、`previewAll` 全部失效）；
  - `cheatCardStatus` / `rewindCardStatus` / `canUseCheatCard` 一律不可用，理由写「神权卡已失效」；
  - 写 8 表示 **7 岁那年仍一切正常**，8 岁起才封印——所以玩家在触发彩蛋的当下看不出任何异常。
- 彩蛋线只该通向普通结局；弑父 / 弑神这类主线分支请只写在世界线 0 / 1 上。

## 剧本结局的结算时机

普通选项的效果延迟到「进入下一年」才写入；但**带 `triggerEnding` 的选项没有下一年**，所以这类选项的全部效果（卡牌消耗、幸运、灵视、道具、debuff）在选中时就真实写入。
这样「教学事故」这类失败结局可以配合回溯卡重来：代价已经付掉，重来时带着 +1 卡和 -5 灵视。

## 预知 / 效果预览的口径

弹窗与预知里只给玩家**能感知**的变化，内部设定一律不外露：

| 会显示 | 不显示 |
| --- | --- |
| 六维、生命 / 生命上限、幸运、灵视、金币、额外资产、卡牌 | `flag`（`state.flags` 的键值） |
| 道具获得 / 失去、羁绊结下 / 失去、debuff 感染 / 解除 | 世界线编号（`enterWorldLine` 的日志行） |
| `结局`（只有这两个字） | 结局 id、结局文案、`rewindRequired` 之类的规则标记 |

实现上：`applyEffects` 用 `HIDDEN_LOG_EFFECTS` 跳过 `setFlag` / `clearFlag` / `enterWorldLine` 的日志，
`describeEffect('triggerEnding')` 固定返回「结局」；预知摘要走 `summarizeStateDiff`（道具 / 羁绊 / debuff 都在里面，flags 已移除）。
边界提示与结局 `reason` 也改用中文标签（`智商 达到 100`），不再出现 `iq`。

**彩蛋线例外**：在彩蛋线里用替身选项结算时，弹窗的「预计效果 / 预计年度结算」仍按**原世界线那个选项**算（比如显示 `结局`、金币不变），
真正生效的才是替身选项（+100 金币）——否则一眼就看出选项被换过。

## 手机端系统返回

安卓返回键 / 侧滑手势、浏览器后退、iOS 边缘滑动都走同一套拦截（`src/app/backAction.ts` + `App.tsx` 里的哨兵）：

| 当前页面 | 系统返回的动作 |
| --- | --- |
| 主菜单 | **放行**，真正退出页面（唯一的退出点） |
| 游戏内 | 等于「保存并返回主菜单」（`handleSaveExit`） |
| 规则 / 取名 / 退出提示页 | 回主菜单 |

实现：进入子页面时压一条 `history.pushState({ __appGuard: true })` 哨兵，`popstate` 里按上表分发；
回到主菜单时再把哨兵退掉，这样在主菜单按返回才是真的退出。哨兵的 push / drop 都做了幂等（`history.state` 判断 + `droppingGuardRef`），
所以 React StrictMode 下 effect 跑两次也不会残留历史记录。

## 模板变量

正文 / 选项文案里可以写 `{{fullName}}`、`{{age}}`、`{{stat:iq}}` 这类占位符，**大小写敏感**。
白名单在 `text.ts` 的 `TEMPLATE_KEYS` + `isKnownTemplateKey()`：`stat:` 后面必须是合法的六维键，`asset:` / `flag:` 后接受任意 key。
写错的变量不会静默保留——`validateTemplateVars` 会在内容校验里报 error（`content.templateVar`），内容测试直接红。

## 两个界面细节

**取名彩蛋**：`isReservedName()`（`src/engine/names.ts`）——全名里**同时**出现「上」和「帝」就判为被占用（上帝 / 帝上 / 上帝老儿…），
点「开始人生」会清空两个输入框并提示「该名称已被占用」；「上官婉儿」只有上、「玉皇帝帝」只有帝，都合法。

**结算弹窗是三明治结构**（`.sheet-head` / `.sheet-body` / `.sheet-foot`）：

- 头：判定徽标 + 年龄 / 世界线 / 选项标题，固定不滚
- 身：剧情文本 + 预计效果 + 预知下一年结算 + 系统提示，**单独滚动**
- 脚：三个按钮固定贴底，正好落在分页栏上方（`.overlay` 的 `bottom: var(--tabbar-h)`）

## 自动结下的羁绊（小丽）

`BondTemplate.autoGrant: Condition[]`：条件全部满足且还没这个羁绊时，`settleYear` 末尾自动结下（预知预览不结）。
小丽要求三个 flag 全为 true：`sold.18`（18 岁 A/B）、`sold.24`（24 岁 A/B/C）、`sold.28`（28 岁 A）——出卖过三次身体才到手。

`upkeep` 允许为负：负数就是「倒贴」，走 `羁绊倒贴：金币 +X`，而且**不看有没有激活**（小丽的包养费）。

## 判定式结局道具

`active.judgement: { checks, successEndingId, failureEndingId }`：使用时逐条判定（含羁绊/道具的临时加成），
缺口用幸运一次性补掉，全过走 success、否则 failure。备用识别卡用它（智商/情商/体能 ≥ 50）。
和 `godSlayer` 的区别：没有灵视门槛、结局只有两档。

## 大学线：只用 flag，不切世界线

19 岁选「上大学」只做两件事：发校园卡 + `setFlag university=true`，**不再 `enterWorldLine 1`**。
21 / 23 / 26 岁的大学剧情都按 `flags.university`（以及 `masters` / `doctor`）解析，所以人在哪条世界线都能上大学；
23 / 26 岁毕业选工作、自由职业、考公也不会把玩家「送回」世界线 0。

结果：世界线 1 现在只剩一个用途——5 / 6 岁「怀疑上帝」分叉出去的死局线（7 岁必死）。
`enterWorldLine` 的 `unlessWorldLines` 参数因此暂时没有内容在用，但引擎里保留着。

## 神级藏品与羁绊

- **腐败之眼**：`active.costCard: "any"` → 使用前消耗一张神权卡（不触发效果、不扣幸运）；`spiritOverflowToMaxHealth` → 灵视超出 100 的部分转生命上限，用 `flag:spirit.overflowConverted` 记账，只结算增量。
- **《如何杀死上帝》**：`active.kind: "godSlayer"` → `resolveGodSlayer()` 判六维各需 100（**含羁绊/道具的临时加成**，因为裸到 100 会先触发结局），全过且 `bond.xiaoqing` + `bond.merchant` 都在 → `god_slain_true`；只过六维 → `god_slain`；否则 `erased`。`active.confirmText` 让前端先弹二次确认。
- **羁绊年收入**：`BondTemplate.income: { fixed?: number; byAge?: boolean }`，`bondIncomeTotal()` 在 `settleYear` 里加金币（流浪商人 byAge 正好抵掉等额生活费）。
- **神秘藏品**：`mystery: { unlockCost, slot, pool }`，`unlockMysteryItem()` 花金币把槽位换成目标藏品；三个槽位的对应关系由 `saveSeed` 洗牌决定，同一存档稳定、三件互不重复。

## 迷雾遮蔽（灵视过低）

`src/engine/fog.ts`：灵视 ≤ -25 / -50 / -75 / -100 时，随机遮住 1 / 2 / 3 / 4 个选项的**文本、判定条件和预知**，
统一显示「迷雾遮蔽了你的视线，你无法看清这条道路」。遮蔽只影响显示，选项照样可点、效果不变。
选中哪几条用 `saveSeed + 事件 id + 年龄` 做种子，同一局同一年刷新页面也不会变。

## 周期事件与「货架空了」

- `yearStart` + `repeatEveryYears`：周期事件（`common.merchant.shelf` 从 40 岁起每 10 年一次）。这类事件算 special，优先级照常参与竞争。
- `conditionsAny`：任一满足即可（「三件藏品还有一件没买」这种 OR）。
- 选项上的 `disabledWhen: { target, op, value, reason }`：条件成立就不可选，并显示 `reason`（货架空了）。
- `item:<id>` 可以当条件目标，读到的是藏品栏里的数量。

货架商人的完整链路：`conditions` 挡住彩蛋后（`flag:merchant.gone`）+ `conditionsAny` 挡住买齐 + 每个选项的 `disabledWhen` 挡住单独买过的那件；
彩蛋分支（10/20/30 三次都选 D）由 `flag:merchant.declined.*` 判定，优先级 1100 压过货架，四个选项都置 `merchant.gone`。

## 界面约定

- 移动端单列布局，底部固定三分页：**羁绊 / 剧情 / 藏品**（剧情居中，为默认页）。
- 结算弹窗位于底部分页栏之上：弹窗打开时仍可切换分页，切回「剧情」弹窗原样还在。
- **生命条配色**：`current/max < 1/3` 红色、`> 2/3` 绿色、中间橙色。
- **六维条**：一律从左往右填充；默认「负值红、正值绿」；右端标识当前方向的上限（`−100` / `+100`）。
- **焦虑反向配色**：`statTone('anxiety', v)` 把方向翻过来 —— 正值红（越高压越糟）、负值绿；其余五维不变，目前只有焦虑是反向维度。
- **焦虑反向配色**：`statTone('anxiety', v)` 把方向翻过来 —— 正值红（越高压越糟）、负值绿。只有焦虑是反向维度。
- 布局几何不使用 `env()`/`dvh` 参与计算（曾导致 `inset` 整条声明失效、弹窗掉到文档底部），底部安全区不参与定位。

## 金币与负债（进入下一年时结算，出生年不结算）

1. `coins += stats.fq`（财商可为负）
2. `age >= 18`：`coins -= age`（生活费）
3. `coins < 0` → `debtYears++`，否则 `debtYears = 0`
4. `debtYears >= 3` → 失败结局（id 由 `endings.mapping.debtPrison` 提供）

## 灵视

灵视是**派生值**，不靠逐次累加：

```
spiritSight = clamp(spiritSightBase + 5 × rewindCount, 0, 100)
```

- `spiritSightBase`：事件 / 道具给的灵视（`addSpiritSight` 只改这个基数）。
- `rewindCount`：累计回溯次数，每次回溯 +1（**不再锁同一年**，有卡就能一直回）。
- 好处：回溯不需要回滚状态，也不会因为反复回溯而线性堆叠／算错；读到 100 仍会永久禁用神权卡。

## 生命上限年龄规则

初始 `max = 10`，每跨过 5 的倍数触发一次（策略可配，见 `content/config/rules.json`）：
- `age <= 40` → `max += 5`
- `age > 40` → `max -= 5`
- 下限 `floor = 0`；上限增加时当前生命不自动增加；上限减少时 `current = min(current, max)`
- `age >= 100` → `current = 0` 并强制结束

曲线：5/10/…/40 岁各 +5 到 50；45 岁起每 5 岁 -5；90 岁上限归 0（自然结束）。

---

## 世界线、快照与回溯

- 每年事件生成后写快照：完整 `GameState` 深拷贝（`worldLines` 置空避免递归）+ 事件实例 + 预知结果 + 种子 + 世界线 id + flags。
- 存储结构：`worldLines[worldLineId].snapshots[year]`，**旧世界线的快照原样保留**。
- 回溯：**不读快照、不回滚状态**。丢弃待结算的选择 → `rewind-1`、`rewindCount+1`、灵视重算 → 年份不变：
  - 世界线不变 → 事件与选项原样保留（等价于「关掉弹窗」）；
  - 有 `rewindTargetWorldLineId` → 切到目标世界线并重解析这一年的事件。
- 快照仍然每年写一份（`worldLines[id].snapshots[year]`），用于世界线分叉与调试，回溯本身不再依赖它。
- 回溯默认留在当前世界线；选项里写 `rewindTargetWorldLineId` 只影响**回溯卡**回溯后落在哪条线。

### 切换世界线的两种方式

| 方式 | 写法 | 时机 | 是否花卡 |
| --- | --- | --- | --- |
| 选项直接切 | 选项效果 `{ "type": "enterWorldLine", "worldLineId": N }` | 选完立刻生效，下次 `advanceYear` 就按新世界线找事件 | 否 |
| 回溯切 | 选项字段 `"rewindTargetWorldLineId": N` | 在结算弹窗里点回溯卡之后 | 是（1 张） |

- `enterWorldLine` 会做**世界线分叉**：把当前世界线已有的年度快照复制到目标线（只补缺失年份），`parentWorldLineId` 记录分叉来源，旧世界线快照不受影响。
- 复制出的快照保留原 `worldLineId`，所以在新世界线里回溯时，会按**新世界线**重新解析事件（分支剧情因此可以覆盖同一年的内容）。
- 这让「先被传送到世界线 1，再通过某个选项收束回世界线 0」成为纯内容决定的事，不需要玩家有回溯卡。

---

## 存档

`serializeSave(state)` / `deserializeSave(json)`，版本号 `1`，校验关键字段后重建。UI 侧存 `localStorage['life-engine:save:v1']`，
每次操作自动写入，主菜单「继续游戏」按钮依此启用/禁用。

---

## 序章（当前已配置的流程）

`content/events/prologue.worldline0.json` + `prologue.worldline1.json` 按需求实现：

1. 0 岁固定事件，`previewAll: true`，A/B/C/D 预知结果为「六维全部 -5，灵视 +25 / 回溯 / 回溯 / 回溯」。
2. 选 B/C/D → 弹出「你不觉得这样故事有点俗套吗？设法取悦我吧（上帝使用了一张回溯卡）」，
   「进入下一年」禁用，唯一可点的是**回溯卡**；点击后扣 1 张、灵视 +5、进入**世界线 1**，仍是 0 岁的剧情（只是换了一版）。
3. 世界线 1 里 D 变为「道理我都懂，但为什么扣的是我的回溯卡？」（预知：结局），再选 D → 结局「上帝合上了书本」。
   结局弹窗里只要还有回溯卡，仍可回溯。
4. 选 A → 结果文案包含玩家姓名（`{{fullName}}`），记 `origin=beggar`，六维 -5、灵视 +25；A 带 `enterWorldLine: 0`，
   **无论之前是不是被传送到世界线 1，选完 A 都收束回世界线 0**（不花回溯卡），下一年按世界线 0 的剧情解析。
5. 回溯卡用尽后 B/C/D 自动不可选（提示「回溯卡不足」），只剩 A。

---

## 默认假设（原文有歧义时我做的决定）

1. **`snapshots` 与 `worldLines` 的归属**：都放在 `GameState` 里，但快照内的状态深拷贝会先把 `worldLines` 置空，避免无限递归；恢复时把当前世界线容器整体挂回。
2. **序章的强制回溯与「不可连续回溯」冲突**：`resolutionMode: "rewindRequired"` 的强制回溯**不设**「本年度已用过」锁；只有玩家主动点的回溯卡才会锁，进入下一年解锁。
3. **年龄 0 没有「上一年」快照**：回溯退回当前年快照（用于序章循环与结局回溯），否则序章无法推进。
4. **回溯卡用尽 + 只剩需要回溯的选项**：把这些选项设为不可选（附原因），而不是让玩家卡死。
5. **`==` 的缺口**：原文只定义了 `>=/>` 与 `<=/<`，`==` 未通过时按绝对差计算缺口。
6. **预计年度结算**：结算发生在 `advanceYear`，所以结算弹窗里的「年度结算」标注为**预计**；真正执行后写入 `history` 的 `yearlySummary`。
7. **结局优先级**：100 岁 > 生命归零 > 连续负债；脚本 `triggerEnding` 最高（立即中断后续效果）。
8. **`previewAll` 的「临时 100 灵视」**：只提升展示与预知范围，**不写**真实 `spiritSight`，否则会立刻禁用神权卡，序章就点不了回溯卡了。
9. **作弊卡不可用于占位事件**（没有真实判定可绕过）。
10. **`record.history` 在回溯时回滚**（时间旅行语义），并追加一条 `kind: "rewind"` 记录。

---

## 测试覆盖（`npm test`，238 项）

| # | 文件 | 覆盖 |
| --- | --- | --- |
| 1 | `initial-and-health` | 初始 5/10、六维 0、幸运/灵视/金币 0、卡牌读难度；生命上限 5→40 岁 +5、45 起 -5、clamp、100 岁归零 |
| 2 | `judgement` | 六维 ±100 强制结局、生命归零、结局后禁止操作；幸运 1:1 抵扣、不足不部分扣、作弊卡强制成功扣 5 幸运、资产不可兜底、`allowFailure=false` |
| 3 | `foresight` | 25/50/75 → 1/2/3 个且稳定、100 → 4 个并禁用神权卡、预知不改变状态、`previewAll` |
| 4 | `economy` | 每年 +财商、18 岁扣年龄、连续负债 3 年结局、非负清零、出生年不结算、快照含 coins/debtYears |
| 5 | `validation` | 4 个选项、id 唯一、效果合法、条件合法、结局映射、剧情授权 lint |
| 6 | `save` | 序列化往返一致、恢复后继续一致、恢复后回溯一致、坏档拒绝、存档摘要 |
| 7 | `content` | 扫描 `content/`：无 agent 自创剧情、加载零 error、序章结构正确 |
| 8 | `prologue` | 序章完整流程（预知全开、B→回溯→世界线 1、D→结局、结局可回溯、A 含姓名、卡牌用尽只剩 A、无内容时占位） |
| 9 | `assets` | 道具堆叠上限 / 唯一道具、价格随年份、卖出、使用消耗与被动失效、万灵药治愈、羁绊命名（李四→李小四）、焦虑 +20、每年开销、**回溯后再次获取不重复** |
| 10 | `panel`（UI） | 生命条三档配色阈值、六维配色方向、焦虑反向（正红负绿）、0 不染色 |
| 11 | `worldline` | 选项直接切世界线不花卡、分叉快照复制、旧线保留、切换后按新线解析事件、切换后仍可回溯、序章 A 收束回 0 并进入 1 岁事件 |
| 12 | `requirements-group` | 「或」分组：任一满足即通过、缺口取最小、组内任意一侧可用幸运补、组间仍为「且」、`groupOk` 回写供 UI 着色 |
| 13 | `rewind`（重写） | 回溯停留在同一年、选项原样、不撤销已结算数值、可连续回溯、灵视 = 基数 + 5×次数 |
| 14 | `stat-endings` | 每维 ±100 各自命中独立结局、多维同触发只落一个且 id 合法、结束后不被覆盖 |
| 15 | `easter-egg` | 部分已知不换线、全知后静默切 99、界面/弹窗/历史不泄露、选 D 退回 0、选 A/B/C 走替身文案并留在彩蛋线、预知路径触发、无关事件不受影响；**彩蛋线 7 岁不封印、8 岁起隐藏灵视/关闭预知/禁用卡牌、普通线不受影响** |
| 16 | `tutorial` | 世界线 -1 起步、三关依次推进不掉占位、第二关 previewAll 全公开、最后一关四个选项都通往 `tutorial_clear`、金币/负债不炸 |
| 17 | `bond-activation` | 激活/取消、最多 3 个、无效果不可激活、激活后判定必成且不扣幸运、跨年常驻直到手动取消、生活费与激活无关 |
| 18 | `preview-privacy` | 序章效果日志不含 flag/世界线、预知到结局只写「结局」、道具/羁绊变化仍显示、边界提示与结局原因用中文、彩蛋线预览与原选项一致但实际 +100 |
| 19 | `generic-events` | 四个年龄段池（小学 8 / 初中 7 / 高中 7 / 成年 20）：总收益分布、权重 10、年龄范围、金币分值（小学 2 / 其余 1）、数值都是 5 的倍数、并非每条都有判定、收益对齐（门槛项按池递增：小学 15 / 中学 20 / 高中 25 / 成年 30，额外收益小学 5 / 中学 5 / 高中 10 / 成年 10，失败为负）、财商判定门槛放低（高中 5 / 成年 10，其余维度按池默认）、各世界线都能抽到、只改数值、可正常结算；成年池收益分布 5×0 + 5×5 + 5×10 + 2×15 + 3×(-5)，财商选项尽量少，无羁绊/藏品 |
| 20 | `merchant-items` | 商人 10 岁事件（0/1 线有、99 线无）、买藏品扣钱、电脑每年电费/产出/三年减半/九年后归零、升级保留衰减计时、金币不足、卖出停止结算、蒙娜丽莎每年涨价、书的魅力被动与主动消耗 |
| 21 | `market` | 首次 1 金币、每年乘倍数累积且保留小数、同年判定可复现、没有比特币不结算、减半年无平淡且狂暴牛 75%/黑天鹅 25%、权重合计 100、跌破 1 按 0 成交 |
| 22 | `back-action`（UI） | 主菜单是唯一退出点、游戏内返回=保存并回主菜单、其余子页面只回主菜单 |
| 23 | `reserved-name` | 含「上」「帝」两字判为占用、单字名字合法、普通名字不受影响 |
| 24 | `merchant-rotation` | 40 岁首现 / 每 10 年一次 / 39·41 岁不出现 / 买齐后不再来 / 单件已买显示「这个货架已经空了」/ 99 线遇不到 / 三次拒绝触发彩蛋且此后永久消失 |
| 25 | `god-items` | 腐败之眼耗卡/无卡不可用/溢出转生命且不重复、弑神三档结局（含临时加成）、二次确认文案、两个羁绊的年收入、神秘藏品三槽不重复且价格正确 |
| 26 | `flavor` | 彩蛋线 15/20/25/30 岁专属剧情都能抽到、不串线、四选项收益一致且为正、只改六维与生命 |
| 27 | `ending-title` | 每个结局都有 title 字段、落结局时带进状态、空标题不露 id；19 岁股市选项的自定义禁用文案；灵视 -100 时该选项被遮住且无提示 |
| 28 | `patricide` | 29 岁 B/C 给小伍+识别卡、小伍体能+20/生活费 20、小丽财商+20/倒贴 20（不激活也给）、三次出卖自动结小丽、识别卡三项判定两档结局、幸运抵扣、二次确认 |
| 29 | `child-nezha` | 33 岁怀孕要小青羁绊才触发、A/B 给男孩女孩（名字规则/固定名）、D 给肉球、肉球 3 年破开自动结哪吒、哪吒六维+5 生活费 50 |
| 30 | `achievements` | 四个成就初始全锁、品质四档、回溯/癫狂结局/双羁绊/99 线 8 岁事件各自解锁、解锁不重复、视图显示真名 |
| 31 | `debuff` | 风寒 4-6 岁生效 7 岁解除、进度覆盖时长、重复获得刷新、体能判定必定失败且幸运不可兜底、作弊卡可跳过、不影响其它维度、或条件另一侧仍可通过、道具/效果提前清除、过期自动移除 |
| 24 | `graduation` | 19 岁毕业事件固定全世界线通用（0/1/99）、A 校园卡（唯一不可卖不可用、4 年有效期到期失效留纪念）、B 普工上班卡（售价恒 0 裸辞、每年 stamina-5 工资+20、满 3 年花 40 升中级工重置持有计时、再满 3 年花 80 升高级工不可再升）、C 自由职业财商+5 不拿道具、D 股市解锁买入、校园卡到期被动失效且不再结算、买入（未解锁不可买 / 按行情价 / 金币不足失败 / 价格 0 禁买 / 卖出后 flag 仍可买 / 卖完留 ×0） |
| 25 | `smart-spray` | 流浪商人Ⅱ 20 岁事件（0/1 线有、99 线无）、C 扣 20 生命上限换变聪明喷雾、喷雾可堆叠不可卖无被动、主动使用智商翻倍（×2 clamp 到 100）、智商 ≤ 0 时文案隐藏为「你看不懂说明书」但效果仍执行（负数翻倍更低）、多次使用逐个消耗 |

---

## 需要你补的内容（占位符）

- `content/endings.json`：`stat_max` / `stat_min` 两个兜底结局（未被 `byStat` 覆盖时才会用到）的文案仍为空；`health_zero` / `age_hundred` / `debt_prison` 已有文案。
- `content/events/`：除已配置的年龄（0 序章、1-18 通用池、19 毕业、7-9 世界线剧情、10 商人）之外的年龄没有事件 → 会显示系统占位事件。
- 世界线 1 的 0 岁正文暂时复用世界线 0 的作者原文（`_meta.note` 已标注 TODO）。
- 选 A 之后的结果文案目前只有姓名 + 身世标记，其余留空待你填写。
