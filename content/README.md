# content/ — 内容目录（剧情与数值都在这里）

可以自己添加剧情。你在这里加 JSON，游戏就多一段内容；删掉这里的事件，游戏会显示「内容未配置：请填写 event id」。

## 文件类型

加载器按文件名无关的特征识别文件（也可以显式写 `"kind"`）：

| 特征                                           | 类型     | 说明                                 |
| ---------------------------------------------- | -------- | ------------------------------------ |
| 顶层有 `options` 数组，或 `"kind": "event"`    | 单个事件 | 一个文件一个事件                     |
| 顶层有 `events` 数组，或 `"kind": "eventPack"` | 事件包   | 一个文件多个事件                     |
| 顶层有 `endings` 数组                          | 结局配置 | 文案 + id 映射                       |
| 顶层有 `cheatCards` / `rewindCards`            | 难度配置 | 卡牌数量                             |
| 顶层有 `healthPolicy`                          | 规则配置 | 生命上限策略                         |
| 顶层有 `surnames`                              | 姓名素材 | 随机姓名池                           |
| 顶层有 `bonds` 数组                            | 羁绊模板 | 孩子 / 伙伴，判定临时加成 + 每年开销 |
| 顶层有 `items` 数组                            | 道具模板 | 藏品分页里的道具                     |

`_templates/` 目录与 `*.template.json` 不参与加载，可以放心放模板。

## 加一个通用事件（按年龄区间随机）

```jsonc
{
  "kind": "event",
  "id": "general.school.first-day",
  "title": "开学第一天",
  "yearRange": [7, 7], // 或 [6, 12] 这样的区间
  "weight": 2, // 同池内权重越大越容易抽到
  "text": "TODO：正文",
  "options": [
    { "id": "A", "text": "TODO 选项 A", "successEffects": [] },
    { "id": "B", "text": "TODO 选项 B", "successEffects": [] },
    { "id": "C", "text": "TODO 选项 C", "successEffects": [] },
    { "id": "D", "text": "TODO 选项 D", "successEffects": [] },
  ],
}
```

> `options` 必须**恰好 4 个**，否则校验器报错、应用拒绝启动。

## 加一个特殊事件（精确年龄 / 世界线 / flag 约束）

```jsonc
{
  "kind": "event",
  "id": "special.beggar.age10",
  "title": "雨天",
  "year": 10, // 精确年龄，优先级高于通用池
  "priority": 100,
  "conditions": [{ "target": "flag:origin", "op": "==", "value": "beggar" }],
  "worldLineConditions": { "worldLineId": 0, "minRewindCount": 0 },
  "text": "TODO：正文",
  "options": [
    /* 4 个 */
  ],
}
```

同时满足以下任一，即视为「特殊剧情」，优先于通用池：写了 `year`、写了 `worldLineConditions`、写了 `conditions`。
特殊剧情之间按 `priority` 降序，同优先级按 `weight` 随机。

## 写判定

```jsonc
"requirements": [
  { "target": "stat:iq", "op": ">=", "value": 20 },            // 默认可用幸运 1:1 抵扣
  { "target": "asset:coins", "op": ">=", "value": 500, "luckFallback": false }, // 钱不够就是不够
  { "target": "flag:hasLicense", "op": "==", "value": true }   // ❌ 不支持：requirements 只接受数值目标
]
```

- 可用 target：`stat:iq|eq|fq|stamina|charm|anxiety`、`asset:coins|...`、`luck`、`spiritSight`、`health`、`healthMax`、`age`、`debtYears`、`rewindCount`、`worldLineId`
- `op`：`>=` `<=` `>` `<` `==`
- `allowFailure: false` → 判定不过时选项直接不可点
- **「或」关系**：给同一组条件写相同的 `group`，组内是「或」，不同组之间仍是「且」

```jsonc
// 体能 ≥ 10 或 财商 ≥ 10
"requirements": [
  { "target": "stat:stamina", "op": ">=", "value": 10, "group": "any" },
  { "target": "stat:fq",      "op": ">=", "value": 10, "group": "any" }
]
```

## 写效果

```jsonc
"successEffects": [
  { "type": "addStat", "key": "iq", "delta": 3 },
  { "type": "addCoins", "delta": -200 },
  { "type": "addSpiritSight", "delta": 5 },
  { "type": "setFlag", "key": "metOldMan", "value": true },
  { "type": "addCard", "card": "rewind", "delta": 1 }
],
"failureEffects": [
  { "type": "addStat", "key": "anxiety", "delta": 5 }
]
```

效果类型清单与语义见根目录 `README.md` 的「效果 DSL」。

## 结算时机（重要）

- 玩家点选项时**只做判定**，不改任何数值；弹窗里的「效果」是推演结果。
- 所有数值、卡牌、道具、羁绊、世界线切换，都在玩家点 **「进入下一年」** 时一次性写入。
- 因此「回溯卡」= **撤销这次选择**（关掉弹窗回到本年选项），不涉及任何回滚，也不会锁同一年。
- 灵视不逐次累加，而是 `基数 + 5 × 回溯次数`；`addSpiritSight` 加的是基数。

## 事件条件（筛选，不是判定）

```jsonc
"conditions": [
  { "target": "flag:origin", "op": "==", "value": "beggar" },
  { "target": "stat:fq", "op": ">=", "value": 30 },
  { "target": "age", "op": ">=", "value": 18 }
]
```

条件支持 `flag:` 目标与 `==` / `!=` 比较字符串；`requirements` 只支持数值。

## 世界线特殊剧情

回溯可以切到另一条世界线（选项里写 `rewindTargetWorldLineId`）。之后可以用 `worldLineConditions` 只在那条世界线里生效：

```jsonc
{
  "id": "worldline1.opening",
  "year": 0,
  "priority": 1000,
  "worldLineConditions": { "worldLineId": 1, "minRewindCount": 1 },
  "text": "TODO：世界线 1 的专属文案",
  "options": [
    /* 4 个 */
  ],
}
```

序章就是这样做的：`prologue.worldline0.json`（世界线 0）与 `prologue.worldline1.json`（世界线 1）互为覆盖，
从 A/B/C/D 选项里切换世界线。

切换世界线有两种手段：

```jsonc
// 1) 选完立刻切（不花回溯卡）——推荐用来做「收束 / 分支」
"successEffects": [{ "type": "enterWorldLine", "worldLineId": 0 }]

// 2) 只在玩家点回溯卡之后切
"rewindTargetWorldLineId": 2
```

`enterWorldLine` 会把当前世界线已有的年度快照复制一份到目标世界线（只补缺失年份），旧世界线不受影响，
所以在世界线 2 里回溯，回到的仍是「分叉点之前」的那段历史，但事件会按世界线 2 重新解析。

想加世界线 2：在某个选项里写 `enterWorldLine: 2`，再补一份 `worldLineConditions.worldLineId === 2` 的事件即可。

## 加羁绊（孩子 / 伙伴）

```jsonc
{
  "kind": "bonds",
  "bonds": [
    {
      "id": "child.boy",
      "kind": "child",
      "nameRule": { "type": "child" }, // 李四 -> 李小四
      "description": "你的孩子。焦虑判定时临时 +20，每年消耗 10 金币。",
      "upkeep": 10,
      "bonuses": [{ "target": "stat:anxiety", "value": 20 }],
    },
  ],
}
```

- 用效果 `{ "type": "addBond", "bondId": "child.boy" }` 添加。
- `bonuses` 只影响判定，不写回状态，**不会触发六维边界结局**。
- `upkeep` 会在每年结算时自动扣金币。
- `unique: true` 表示同一时刻只保留一个。

## 加道具（藏品）

```jsonc
{
  "kind": "items",
  "items": [
    {
      "id": "panacea",
      "name": "万灵药",
      "description": "唯一道具……",
      "stackable": false,
      "unique": true,
      "sellable": false,
      "passive": [{ "target": "all", "value": 5 }],
      "active": {
        "id": "cure",
        "label": "使用（治愈一切疾病）",
        "effects": [{ "type": "cureAll" }],
      },
    },
    {
      "id": "bitcoin",
      "name": "比特币",
      "description": "可随时卖出，价格随年份波动。",
      "stackable": true,
      "maxStack": 99,
      "sellable": true,
      "price": {
        "type": "yearWave",
        "base": 1000,
        "amplitude": 800,
        "periodYears": 8,
      },
    },
  ],
}
```

- 用效果 `{ "type": "addItem", "itemId": "bitcoin", "count": 7 }` 获得（自动按 `unique` / `maxStack` 约束）。
- `passive` = 任何判定的六维临时加成；`active` = 主动使用（用完道具消失，被动同时失效）。
- `price.type`：`fixed` 固定价；`yearWave` 随年份波动（`base + amplitude·sin(2π(year+phase)/period)`）。
- 道具定义在 `content/items.json`，模板见 `content/_templates/item.template.json`。

## 可激活的羁绊效果

羁绊可以带 `activeEffect`，玩家在羁绊页手动开关，最多同时 3 个，**激活后常驻**（跨年有效，直到手动取消）：

```jsonc
"activeEffect": { "type": "autoSuccess", "label": "跳过本次判定，必定成功，且不扣幸运" }
```

羁绊的 `upkeep` 与是否激活无关——结下就一直扣。

## 加负面状态（debuff）

```jsonc
// content/debuffs.json
{
  "kind": "debuffs",
  "debuffs": [
    {
      "id": "cold",
      "name": "风寒",
      "description": "持续期间，需要体能判定的场合必定失败。",
      "defaultDurationYears": 3,
      "rules": [{ "type": "autoFail", "target": "stat:stamina" }],
    },
  ],
}
```

- 用效果 `{ "type": "addDebuff", "debuffId": "cold" }` 让玩家获得；`durationYears` 可临时改时长。
- 第 N 年结算时获得 → 第 N+1 年起生效，持续 `defaultDurationYears` 年，到期年份自动解除。
- 重复获得同一 id 会刷新时间；不同 id 可共存。
- `autoFail` 让该维度的判定必定失败（幸运不能再兜底），作弊卡可以跳过。
- 提前解除：`removeDebuff`，或 `cureAll`（万灵药这类道具）。

## 通用事件池

三个 `eventPack`，都是一年随机抽一个，权重都是 10：

| 文件                  | 年龄  | 数量 | 总收益分布                 | 金币分值                      |
| --------------------- | ----- | ---- | -------------------------- | ----------------------------- |
| `generic.school.json` | 7-12  | 8    | 0×5、5×3                   | 1 点 = 2 分                   |
| `generic.middle.json` | 13-15 | 7    | 0×3、5×3、10×1             | 1 点 = 1 分（通货膨胀）       |
| `generic.high.json`   | 16-18 | 7    | 0×2、-5×1、5×2、10×2       | 1 点 = 1 分（通货膨胀）       |
| `generic.adult.json`  | 20-30 | 20   | 见 `_meta`                 | 1 点 = 1 分                   |
| `generic.prime.json`  | 30-40 | 20   | 0×2、5×3、10×5、15×4、-5×6 | **1 点 = 0.5 分**（壮年通胀） |

`_meta.coinWeight` 标着该池子的金币分值，测试按它重算。

## 成就（`achievements.json`）

```json
{
  "kind": "achievements",
  "achievements": [
    {
      "id": "ach.reverse",
      "name": "两级反转",
      "quality": "rare",
      "description": "你第一次把时间倒回去了。",
      "condition": [{ "target": "rewindCount", "op": ">=", "value": 1 }]
    }
  ]
}
```

- `quality` 只有四档：`crazy`（疯狂·红）/ `rare`（稀有·蓝）/ `epic`（史诗·紫）/ `legendary`（传说·金）。
- `condition` 全部满足即解锁，**只解锁一次**（跨存档继承，存在 `life-engine:achievements:v1`）。
- 条件目标除了既有那些，额外支持 `bond:<id>`、`ending:<id>`、`event:<id>`。
- 成就页总数 = 定义条数；未解锁的名字和描述都是 `？？？`。

## 可叠加的 debuff

```json
{
  "id": "xiaoqing_displeasure", "name": "小青的不满",
  "rules": [{ "type": "judgePenalty", "target": "stat:eq", "perLayer": -10 }],
  "stacks": {
    "durations": [5, 99],
    "descriptions": ["…第一层…", "…第二层…"],
    "overflowEndingId": "eternal_love"
  }
}
```

- 有 `stacks` 的 debuff：重复获得**加一层**而不是刷新；层数超过 `durations.length` 直接跳 `overflowEndingId`。
- 已过期的那条不算数，再次获得仍从第 1 层开始。
- `judgePenalty` 只扣**判定时的数值**，面板显示不变；`perLayer` 会乘当前层数。
- `cureAll`（万灵药）一次清空，含多层。
- 效果里写 `requiresBondId` 则只有身上有该羁绊才会中招。

## 天赋（`talents.json`）

```json
{ "kind": "talents", "talents": [
  { "id": "talent.smart", "name": "聪颖过人", "quality": "rare",
    "description": "开局智商 +5", "cost": 20,
    "effects": [{ "type": "initStat", "key": "iq", "delta": 5 }] }
]}
```

- `cost` 可以是负数：负数表示**激活反而给点**（骨质疏松 -10），取消时要把点扣回去，扣不回来就不许取消。
- 效果类型：`initStat` / `initSpiritSight` / `initCoins` / `initLuck` / `initCard` / `initHealth` / `initMaxHealth` / `initItem`（开局生效），`ageStat` / `ageItem`（到某年龄结算后生效），`slotBonus`（激活位 +N）。
- 天赋只影响「新的游戏」的开局，写进 `state.talents` 快照，不改动进行中的存档。

## 成就奖励

`baseScore`（缺省按品质：稀有10 / 史诗20 / 疯狂25 / 传说50）× `difficultyMultiplier`（缺省 1）= 可领取的天赋点。

## 羁绊

| id              | 名字               | 效果                                       | 获取                      |
| --------------- | ------------------ | ------------------------------------------ | ------------------------- |
| `child.boy`     | 孩子               | 焦虑判定 +20（激活后），每年 10 金币生活费 | 事件                      |
| `bond.mother`   | 小青               | 每年 +1 金币（卖废品，激活后）             | 序章 A；7 岁 D 移除       |
| `bond.xiaoqing` | 小青               | 情商判定 +20、每年 +10 金币（激活后）      | 待接                      |
| `bond.merchant` | 流浪商人           | 每年收入 = 年龄（激活后）                  | 商人彩蛋分支              |
| `child.boy`     | 张小三（姓+小+名） | 判定时智商 +10、焦虑 +10；生活费 10        | 33 岁 A                   |
| `child.girl`    | 小小青（固定）     | 判定时情商 +10、焦虑 +10；生活费 10        | 33 岁 B                   |
| `bond.nezha`    | 那吒俱伐罗（固定） | 判定时六维各 +5；生活费 50                 | 33 岁 D → 肉球 3 年后破开 |
| `god`           | 上帝               | 跳过本次判定（激活后，每年重开）           | 教学关                    |

所有羁绊效果都要**手动激活**才生效；生活费不激活也要付。

例外：`autoActive: true` 的羁绊（目前只有 `bond.mother`）结下时就是激活状态，省得玩家忘点导致开局卡关。

## 彩蛋线风味剧情

`worldline99.beggar.age12/15/18/20/25/30.json`：六个专属风味事件，只给世界线 99。
内容是主角和小青的日常（小学毕业 / 夜宵 / 成年 / 白头发 / 她来看你 / 三十岁生日），
**不设收益目标，只要求四个选项收益一致且为正**（12/15/18/20/25 岁各 +10，30 岁是收尾、四个选项都进 `easter_egg_ending`），只用六维和生命结算，不碰金币。

**壮年池（30-40）的额外规则**：

- 金币只值 0.5 分，所以金币变化一律写 ±10 / ±20 / ±30（否则会出现 2.5 分这种零头）；
- 判定门槛是**五维 ≥ 40**（不是 15/20），焦虑也能当门槛（「压力」事件里焦虑 ≥ 40 才有资格哭出来）；
- 财商判定只要 ≥ 15，但成功后额外收益是 **+10**（不是 +5）；
- 不写上班 / 上学相关的场景，只写生活琐事。

以小学池为例，8 个通用事件：

- 只写 `yearRange: [7, 12]` + `weight: 10`，**不设 `worldLineConditions` / `conditions`**，所以任何世界线（含彩蛋线）都能抽到；
- 引擎优先取「特殊事件」（带 `year` 或世界线/flag 条件的），通用事件只补空档；
- 只改数值，不碰羁绊 / 道具 / flag。

**收益口径**（`_meta.totalGain` 标 0 或 5）：

| 项                           | 每点分值                           |
| ---------------------------- | ---------------------------------- |
| 生命、智商、情商、体能、魅力 | ±1                                 |
| 焦虑                         | 反号，±0.5（降压 +0.5，升压 -0.5） |
| 生命上限、幸运、灵视         | ±2                                 |
| 财商                         | ±4                                 |
| 金币                         | 小学 ±2；初中 / 高中 ±1            |

- 所有数值都是 **5 的倍数**，所以焦虑只能写 ±10 / ±20（5 点只有 2.5 分，凑不出整数）；
- 财商 ±5 就是 ±20 分，这种 0/5 分的小事件里放不进去，通用池一律不写财商；
- 无门槛的选项：收益正好等于 `totalGain`；
- 带门槛的选项（门槛 15）：成功 = `totalGain + 5`，失败为负收益（-10）。
- 只有一部分事件带判定选项，不是每条都必须有。

写法约定（因为是「通用」事件，任何开局都可能抽到）：

- 不出现具体人名（不要写「小青」这类）、不写具体年级、不写只属于某条开局的生活细节；
- 只改数值，不碰羁绊 / 道具 / flag / 世界线。

`src/engine/__tests__/generic-events.test.ts` 会按上表重算一遍，改数值改漏了会直接报错。

## 藏品的「每年」与「升级」

```jsonc
"yearly": { "coinCost": 10, "produceItemId": "bitcoin", "produceCount": 4, "halveWithMarket": true },
"upgrade": { "label": "升级为中端消费级显卡", "cost": 20, "toItemId": "pc_gpu" }
```

`yearly` 从入手的下一年开始结算：每年扣 `coinCost`，产出 `produceCount` 个道具。

产量衰减有两种算法：`halveWithMarket: true` 跟**日历减半年**走（买在 10 岁，12 岁那年就掉一半，之后 16、20 岁再掉）；不写它就用 `halveEveryYears` 按持有年数算。两种都是每减半一次除以 2，向下取整，小于 1 就是 0。升级只换模板，不重置计时。

价格可以用 `{ "type": "yearLinear", "base": 20, "perYear": 5 }` 表达「每年涨价」。

`{ "type": "market", "initial": 1 }` 表示「行情价」：第一次拿到时是 `initial`，之后每年结算时掷一次（熊 25% ×0.8 / 牛 15% ×2 / 狂暴牛 5% ×5 / 黑天鹅 5% ×0.2 / 平淡 50% 不变）；产量减半那一年只掷两个档位：狂暴牛 70%、黑天鹅 30%（更刺激，作者定稿）。价格内部保留小数，展示与成交向下取整。

## 彩蛋（选项全知后换世界线）

在事件上加 `easterEgg`：当玩家把这四个选项的结果都看过（选过 + 回溯、或灵视预知），世界线会**悄悄**换掉，但页面看起来一模一样。

```jsonc
"easterEgg": {
  "worldLineId": 99,
  "returnWorldLineId": 0,
  "exitOptionId": "D",
  "variantEventId": "worldline99.beggar.age7"
}
```

- 页面正文/选项仍用这个世界线的，玩家看不出变化（UI 会伪装世界线编号）。
- 选 `exitOptionId`：退回原世界线，按原效果正常推进。
- 选其它选项：留在彩蛋线，结果文案改用 `variantEventId` 里的同名选项（所以替身事件只需要填 `successText` / 效果，`text` 用不上）。
- 彩蛋线里的事件用 `"worldLineConditions": { "worldLineId": 99 }` 正常写；只写普通结局，别把弑父 / 弑神放进来。
- `"sealFromYear": 8`：8 岁起隐藏灵视、关闭所有预知、禁用作弊卡与回溯卡（7 岁那年仍正常，玩家不会察觉换线）。

## 结局

`content/endings.json`：

```jsonc
{
  "endings": [{ "id": "my_ending", "type": "failure", "text": "结局文案" }],
  "mapping": {
    "statMax": "id_六维到100",
    "statMin": "id_六维到负100",
    "byStat": { "iq": { "max": "id_智商爆表" } }, // 可选：单维覆盖
    "healthZero": "id_死亡",
    "ageHundred": "id_百岁",
    "debtPrison": "id_负债入狱",
  },
}
```

选项里也可以直接 `{ "type": "triggerEnding", "endingId": "my_ending" }`。
`text` 留空表示未配置，游戏内会显示「内容未配置：请填写 ending id …」。

## 结果文案与姓名

选项的 `successText` / `failureText` 支持模板变量：

```
"successText": "{{fullName}} 站在雨里，手里攥着 {{coins}} 枚硬币。"
```

## 关于「不许自动编剧情」

`npm test` 里有一条 lint：事件的 `text` / `successText` / `failureText` 如果**不是** `TODO` 占位，
必须在 `_meta` 里声明 `"authoredBy": "user"`，否则测试失败。这样任何模型代写的剧情都进不了正式内容目录。

```jsonc
"_meta": { "authoredBy": "user", "note": "作者原稿" }
```
