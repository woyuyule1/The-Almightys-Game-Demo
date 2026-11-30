import { useEffect, useMemo, useRef, useState } from 'react';
import { contentBundle } from '../data/contentBundle';
import { formatIssues, hasBlockingIssues } from '../data/contentLoader';
import { advanceYear, getView, selectOption, startGame, useRewind } from '../engine/game';
import { toggleBondActive } from '../engine/bondActions';
import { buyItem, sellItem, unlockMysteryItem, upgradeItem, useItem } from '../engine/itemActions';
import { readSaveSummary } from '../engine/save';
import { contentHealthPolicy } from '../engine/state';
import type { DifficultyConfig, GameState, PlayerIdentity } from '../engine/types';
import { DEFAULT_DIFFICULTY } from '../engine/state';
import { resolveBackAction, type Screen } from './backAction';
import { ResultSheet } from './components/ResultSheet';
import type { GameTab } from './components/TabBar';
import { GameScreen } from './screens/GameScreen';
import { MainMenu } from './screens/MainMenu';
import { NameEntry } from './screens/NameEntry';
import { RulesScreen } from './screens/RulesScreen';
import { mergeAchievementStore, newlyUnlocked } from './achievementToasts';
import { buildRunRecord, endingTalentPoints, type RunRecord } from './settlement';
import { HistoryScreen } from './screens/HistoryScreen';
import type { NotifySettings } from './storage';
import { TalentScreen } from './screens/TalentScreen';
import { activateTalent, deactivateTalent, resetTalents, talentList, talentSlotsOf } from './talents';
import { achievementReward } from '../engine/achievements';
import { AchievementsScreen } from './screens/AchievementsScreen';
import { qualityLabel } from './components/achievementQuality';
import { achievementPanel } from '../engine/achievements';
import {
  clearSave,
  loadAchievements,
  loadActiveTalents,
  loadClaimedRewards,
  loadNotifySettings,
  loadRuns,
  pushRun,
  loadTalentPoints,
  saveNotifySettings,
  saveActiveTalents,
  saveClaimedRewards,
  saveTalentPoints,
  loadLastName,
  loadSaveRaw,
  mergeAchievements,
  readSave,
  saveAchievements,
  saveLastName,
  writeSave,
} from './storage';
import type { AchievementQuality } from '../engine/types';

export default function App() {
  const { pack, issues } = contentBundle;
  const blocked = hasBlockingIssues(issues);

  const [screen, setScreen] = useState<Screen>('menu');
  const [state, setState] = useState<GameState | null>(null);
  const [cheatActive, setCheatActive] = useState(false);
  const [tab, setTab] = useState<GameTab>('story');
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [itemMessage, setItemMessage] = useState<string | null>(null);
  const [bondMessage, setBondMessage] = useState<string | null>(null);
  const [saveRaw, setSaveRaw] = useState<string | null>(() => loadSaveRaw());
  // 教学关：独立的一局，不写入正式存档
  const [tutorial, setTutorial] = useState(false);
  // 成就解锁提示：{key, name, quality}
  const [toasts, setToasts] = useState<
    {
      key: number;
      kind: 'achievement' | 'bond' | 'item';
      name: string;
      quality?: AchievementQuality;
      count?: number;
    }[]
  >([]);
  const [notify, setNotify] = useState<NotifySettings>(() => loadNotifySettings());
  const [runs, setRuns] = useState<RunRecord[]>(() => loadRuns<RunRecord>());
  // 天赋：累计点数 / 已激活 / 已领取的成就奖励
  const [talentPoints, setTalentPoints] = useState<number>(() => loadTalentPoints());
  const [activeTalents, setActiveTalents] = useState<string[]>(() => loadActiveTalents());
  const [claimedRewards, setClaimedRewards] = useState<string[]>(() => loadClaimedRewards());
  const [talentMessage, setTalentMessage] = useState<string | null>(null);
  // 开局难度：默认「凡人」，没有 presets 时退回内容里的默认档
  const difficulties = useMemo<DifficultyConfig[]>(
    () => (pack.difficulties?.length ? pack.difficulties : [pack.difficulty ?? DEFAULT_DIFFICULTY]),
    [pack],
  );
  const [difficultyId, setDifficultyId] = useState<string>(() => {
    const presets = pack.difficulties ?? [];
    return (presets.find((item) => item.id === 'normal') ?? presets[0])?.id ?? 'default';
  });

  const saveSummary = useMemo(() => readSaveSummary(saveRaw), [saveRaw]);
  const lastName = useMemo(() => loadLastName(), []);

  // 视图完全由状态推导：装填作弊卡时选项可选性会实时变化
  const view = useMemo(
    () => (state ? getView(state, pack, { useCheat: cheatActive }) : null),
    [state, pack, cheatActive],
  );

  // 成就提示 4 秒后自动消失
  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = window.setTimeout(() => setToasts((list) => list.slice(1)), 4000);
    return () => window.clearTimeout(timer);
  }, [toasts]);

  const commit = (next: GameState, persist = !tutorial) => {
    // 成就：只弹「这次真正新解锁」的（基准含历史存档，见 newlyUnlocked 的注释）
    const unlocked = newlyUnlocked(state?.achievements ?? [], loadAchievements(), next.achievements ?? []);
    if (unlocked.length > 0) {
      const defs = pack.achievements ?? [];
      setToasts((list) => [
        ...list,
        ...unlocked.map((id) => {
          const def = defs.find((item) => item.id === id);
          return {
            key: Date.now() + Math.random(),
            kind: 'achievement' as const,
            name: def?.name ?? id,
            quality: def?.quality ?? 'rare',
          };
        }),
      ]);
    }
    // 新羁绊 / 新藏品：只在这一局第一次拿到时提醒
    const gained: { key: number; kind: 'bond' | 'item'; name: string; count?: number }[] = [];
    if (notify.bond) {
      const before = new Set((state?.bonds ?? []).map((bond) => bond.bondId));
      for (const bond of next.bonds ?? []) {
        if (!before.has(bond.bondId)) {
          gained.push({ key: Date.now() + Math.random(), kind: 'bond', name: bond.name });
        }
      }
    }
    if (notify.item) {
      const before = new Map((state?.items ?? []).map((item) => [item.itemId, item.count]));
      for (const item of next.items ?? []) {
        if (!before.has(item.itemId)) {
          const called = (pack.items ?? []).find((def) => def.id === item.itemId)?.name ?? item.itemId;
          gained.push({
            key: Date.now() + Math.random(),
            kind: 'item',
            name: called,
            count: item.count > 1 ? item.count : undefined,
          });
        }
      }
    }
    if (gained.length > 0) setToasts((list) => [...list, ...gained]);
    // 只增不减：教学关或新开局的空列表绝不能把攒下的成就冲掉
    saveAchievements(mergeAchievementStore(loadAchievements(), next.achievements ?? []));
    setState(next);
    setCheatActive(false);
    if (persist) {
      writeSave(next);
      setSaveRaw(loadSaveRaw());
    }
  };

  const handleStart = (player: PlayerIdentity) => {
    saveLastName({ surname: player.surname, givenName: player.givenName });
    const next = startGame(pack, {
      player,
      difficulty: difficulties.find((item) => item.id === difficultyId) ?? difficulties[0],
      seed: (Date.now() ^ (player.fullName.length << 16)) >>> 0 || 1,
      talents: activeTalents,
    });
    setTutorial(false);
    commit(mergeAchievements(next), true);
    setTab('story');
    setExpandedItemId(null);
    setItemMessage(null);
    setScreen('game');
  };

  /** 试玩教学关：世界线 -1，固定种子，不写正式存档 */
  const handleStartTutorial = () => {
    const next = startGame(pack, {
      player: { surname: '实', givenName: '习生', fullName: '实习生' },
      difficulty: { cheatCards: 1, rewindCards: 1 },
      seed: 20260101,
      worldLineId: -1,
    });
    setTutorial(true);
    setState(mergeAchievements(next));
    setCheatActive(false);
    setTab('story');
    setExpandedItemId(null);
    setItemMessage(null);
    setScreen('game');
  };

  const handleContinue = () => {
    const saved = readSave();
    if (!saved) {
      setSaveRaw(null);
      return;
    }
    setTutorial(false);
    // 生命曲线这类「规则」以当前内容为准，别被老存档里带过来的旧策略压住
    setState(mergeAchievements({ ...saved, healthPolicy: contentHealthPolicy(pack) }));
    setCheatActive(false);
    setTab('story');
    setExpandedItemId(null);
    setItemMessage(null);
    setScreen('game');
  };

  const handleSelect = (optionId: string) => {
    if (!state) return;
    const next = selectOption(state, pack, { optionId, useCheat: cheatActive });
    if (next !== state) {
      commit(next);
      setItemMessage(null);
    }
  };

  const handleAdvance = () => {
    if (!state) return;
    const next = advanceYear(state, pack);
    if (next !== state) commit(next);
  };

  const handleRewind = () => {
    if (!state) return;
    const next = useRewind(state, pack);
    if (next !== state) commit(next);
  };

  const handleUseItem = (itemId: string) => {
    if (!state) return;
    const result = useItem(state, pack, itemId);
    setItemMessage(result.message);
    if (result.ok) {
      commit(result.state);
      if (!result.state.items.some((item) => item.itemId === itemId)) setExpandedItemId(null);
    }
  };

  const handleToggleBond = (uid: string) => {
    if (!state) return;
    const result = toggleBondActive(state, uid);
    setBondMessage(result.message);
    if (result.ok) commit(result.state);
  };

  const handleUpgradeItem = (itemId: string) => {
    if (!state) return;
    const result = upgradeItem(state, pack, itemId);
    setItemMessage(result.message);
    if (result.ok) {
      commit(result.state);
      if (!result.state.items.some((item) => item.itemId === itemId)) setExpandedItemId(null);
    }
  };

  const handleUnlockItem = (itemId: string) => {
    if (!state) return;
    const result = unlockMysteryItem(state, pack, itemId);
    setItemMessage(result.message);
    if (result.ok) {
      commit(result.state);
      setExpandedItemId(null);
    }
  };

  const handleSellItem = (itemId: string) => {
    if (!state) return;
    const result = sellItem(state, pack, itemId);
    setItemMessage(result.message);
    if (result.ok) {
      commit(result.state);
      if (!result.state.items.some((item) => item.itemId === itemId)) setExpandedItemId(null);
    }
  };

  const handleBuyItem = (itemId: string) => {
    if (!state) return;
    const result = buyItem(state, pack, itemId);
    setItemMessage(result.message);
    if (result.ok) commit(result.state);
  };

  const handleSaveExit = () => {
    const ending = state?.ending;
    if (ending && !tutorial) {
      // 结算：天赋点 += 年龄 × 结局倍率，然后这一局就结束了（存档清掉，避免重复结算）
      const gained = endingTalentPoints(
        state!.age,
        ending.type,
        state!.difficulty?.talentMultiplier ?? 1,
        state!.assets.coins,
      );
      const nextPoints = talentPoints + gained;
      setTalentPoints(nextPoints);
      saveTalentPoints(nextPoints);
      // 回顾：留最近十局
      setRuns((list) => pushRun(buildRunRecord(state!, gained), list));
      clearSave();
      setSaveRaw(null);
      setState(null);
      setTutorial(false);
      setScreen('menu');
      return;
    }
    if (state && !tutorial) {
      writeSave(state);
      setSaveRaw(loadSaveRaw());
    }
    setTutorial(false);
    setScreen('menu');
  };

  const claimReward = (id: string) => {
    if (claimedRewards.includes(id)) return;
    const def = (pack.achievements ?? []).find((item) => item.id === id);
    if (!def) return;
    const gained = achievementReward(def);
    const nextPoints = talentPoints + gained;
    const nextClaimed = [...claimedRewards, id];
    setTalentPoints(nextPoints);
    saveTalentPoints(nextPoints);
    setClaimedRewards(nextClaimed);
    saveClaimedRewards(nextClaimed);
  };

  const claimAllRewards = () => {
    const panel = achievementPanel(state?.achievements ?? loadAchievements(), pack, claimedRewards);
    const pending = panel.items.filter((item) => item.unlocked && !item.claimed);
    if (pending.length === 0) return;
    const gained = pending.reduce((sum, item) => sum + item.reward, 0);
    const nextPoints = talentPoints + gained;
    const nextClaimed = [...claimedRewards, ...pending.map((item) => item.id)];
    setTalentPoints(nextPoints);
    saveTalentPoints(nextPoints);
    setClaimedRewards(nextClaimed);
    saveClaimedRewards(nextClaimed);
  };

  const handleToggleTalent = (id: string) => {
    const current = { points: talentPoints, active: activeTalents };
    const result = activeTalents.includes(id)
      ? deactivateTalent(id, current, pack)
      : activateTalent(id, current, pack);
    if (!result.ok) {
      setTalentMessage(result.message ?? '操作失败');
      return;
    }
    setTalentPoints(result.points);
    saveTalentPoints(result.points);
    setActiveTalents(result.active);
    saveActiveTalents(result.active);
    setTalentMessage(null);
  };

  const handleToggleNotify = (kind: 'bond' | 'item') => {
    const next = { ...notify, [kind]: !notify[kind] };
    setNotify(next);
    saveNotifySettings(next);
  };

  const handleResetTalents = () => {
    const result = resetTalents({ points: talentPoints, active: activeTalents }, pack);
    if (!result.ok) {
      setTalentMessage(result.message ?? '操作失败');
      return;
    }
    setTalentPoints(result.points);
    saveTalentPoints(result.points);
    setActiveTalents(result.active);
    saveActiveTalents(result.active);
    setTalentMessage(null);
  };

  /**
   * 系统返回：只做页面级的「返回」，不直接退出。
   * 主菜单放行（真正的退出点只有那里）。
   */
  const handleSystemBack = () => {
    const action = resolveBackAction(screen);
    if (action === 'leave') return;
    if (action === 'saveAndExit') {
      handleSaveExit();
      return;
    }
    setScreen('menu');
  };

  const screenRef = useRef(screen);
  screenRef.current = screen;
  const backRef = useRef(handleSystemBack);
  backRef.current = handleSystemBack;
  const droppingGuardRef = useRef(false);

  // 子页面里压一条哨兵，让手机返回键 / 侧滑先落到应用内而不是直接退出去
  useEffect(() => {
    if (screen === 'menu') return;
    if (!window.history.state?.__appGuard) {
      window.history.pushState({ __appGuard: true }, '');
    }
  }, [screen]);

  // 回到主菜单时把哨兵退掉：这样在主菜单按返回才是真正的退出
  useEffect(() => {
    if (screen !== 'menu') {
      droppingGuardRef.current = false;
      return;
    }
    if (droppingGuardRef.current || !window.history.state?.__appGuard) return;
    droppingGuardRef.current = true;
    window.history.back();
  }, [screen]);

  useEffect(() => {
    const onPop = () => {
      if (screenRef.current === 'menu') return; // 主菜单：交给浏览器
      backRef.current();
      // 动作可能把玩家送回主菜单；这里统一补一条哨兵，
      // 若已回到主菜单，上面的 effect 会再把它退掉。
      if (!window.history.state?.__appGuard) {
        window.history.pushState({ __appGuard: true }, '');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const handleExit = () => {
    setScreen('exit');
    try {
      window.close();
    } catch {
      /* 浏览器通常不允许脚本关闭页面，退化为提示页 */
    }
  };

  if (blocked) {
    return (
      <div className="app">
        <div className="page-head">
          <h2>内容配置错误</h2>
        </div>
        <div className="content-issue">{formatIssues(issues.filter((i) => i.level === 'error'))}</div>
        <div className="menu-foot">修正 content/ 下的 JSON 后刷新页面。</div>
      </div>
    );
  }

  const showResult = screen === 'game' && tab === 'story' && view && (view.resolution || view.ending);

  return (
    <div className={`app${screen === 'game' ? ' with-tabbar' : ''}`}>
      {screen === 'menu' ? (
        <MainMenu
          save={saveSummary}
          onContinue={handleContinue}
          onNewGame={() => setScreen('naming')}
          onRules={() => setScreen('rules')}
          onAchievements={() => setScreen('achievements')}
          onTalents={() => {
            setTalentMessage(null);
            setScreen('talents');
          }}
          onHistory={() => setScreen('history')}
          onExit={handleExit}
        />
      ) : null}

      {screen === 'achievements' ? (
        <AchievementsScreen
          {...achievementPanel(state?.achievements ?? loadAchievements(), pack, claimedRewards)}
          claimable={
            achievementPanel(state?.achievements ?? loadAchievements(), pack, claimedRewards).items.filter(
              (item) => item.unlocked && !item.claimed,
            ).length
          }
          onClaim={claimReward}
          onClaimAll={claimAllRewards}
          onBack={() => setScreen('menu')}
        />
      ) : null}

      {screen === 'talents' ? (
        <TalentScreen
          points={talentPoints}
          slots={talentSlotsOf(activeTalents, pack)}
          usedSlots={activeTalents.length}
          items={talentList({ points: talentPoints, active: activeTalents }, pack)}
          message={talentMessage}
          onToggle={handleToggleTalent}
          onReset={handleResetTalents}
          onBack={() => setScreen('menu')}
        />
      ) : null}

      {screen === 'history' ? (
        <HistoryScreen runs={runs} onBack={() => setScreen('menu')} />
      ) : null}

      {screen === 'rules' ? (
        <RulesScreen onBack={() => setScreen('menu')} onTutorial={handleStartTutorial} />
      ) : null}

      {screen === 'naming' ? (
        <NameEntry
          pools={pack.names}
          difficulties={difficulties}
          difficultyId={difficultyId}
          onDifficultyChange={setDifficultyId}
          initial={lastName}
          onBack={() => setScreen('menu')}
          onStart={handleStart}
        />
      ) : null}

      {screen === 'game' && view ? (
        <GameScreen
          view={view}
          tab={tab}
          cheatActive={cheatActive}
          expandedItemId={expandedItemId}
          itemMessage={itemMessage}
          onTabChange={(next) => {
            setTab(next);
            if (next !== 'collection') setItemMessage(null);
            if (next !== 'bonds') setBondMessage(null);
          }}
          onToggleCheat={() => setCheatActive((prev) => !prev)}
          onSelect={handleSelect}
          onSaveExit={handleSaveExit}
          onToggleItem={(itemId) => setExpandedItemId((prev) => (prev === itemId ? null : itemId))}
          onUseItem={handleUseItem}
          onSellItem={handleSellItem}
          onBuyItem={handleBuyItem}
          onUpgradeItem={handleUpgradeItem}
          onUnlockItem={handleUnlockItem}
          bondMessage={bondMessage}
          onToggleBond={handleToggleBond}
          notify={notify}
          onToggleNotify={handleToggleNotify}
        />
      ) : null}

      {screen === 'exit' ? (
        <div className="center-box">
          <div>
            <div style={{ fontSize: 40, marginBottom: 8 }}>✦</div>
            <h2 style={{ margin: '0 0 6px', color: '#1b1a22' }}>已退出游戏</h2>
            <div style={{ fontSize: 12.5 }}>这个页面可以直接关闭了。</div>
            <button className="btn btn-ghost" style={{ marginTop: 16 }} onClick={() => setScreen('menu')}>
              返回主菜单
            </button>
          </div>
        </div>
      ) : null}

      {toasts.length > 0 ? (
        <div className="toast-stack">
          {toasts.map((toast) => (
            <div
              key={toast.key}
              className={`ach-toast${toast.quality ? ` q-${toast.quality}` : ' q-rare'}${
                toast.kind === 'achievement' ? '' : ' pickup'
              }`}
              onClick={() => setToasts((list) => list.filter((item) => item.key !== toast.key))}
            >
              {toast.kind === 'achievement' ? (
                <>
                  <span className="ach-toast-title">你已达成[</span>
                  <span className={`ach-toast-name q-${toast.quality}`}>{toast.name}</span>
                  <span className="ach-toast-title">]</span>
                  <span className={`badge q-${toast.quality}`}>{qualityLabel(toast.quality ?? 'rare')}</span>
                </>
              ) : (
                <>
                  <span className="ach-toast-title">{toast.kind === 'bond' ? '获得新羁绊[' : '获得新藏品['}</span>
                  <span className="ach-toast-name">{toast.name}</span>
                  <span className="ach-toast-title">]</span>
                  {toast.count && toast.count > 1 ? <span className="ach-toast-count">×{toast.count}</span> : null}
                  <button
                    className="btn toast-go"
                    onClick={(event) => {
                      event.stopPropagation();
                      setTab(toast.kind === 'bond' ? 'bonds' : 'collection');
                      setToasts((list) => list.filter((item) => item.key !== toast.key));
                    }}
                  >
                    去查看
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      ) : null}

      {showResult && view ? (
        <ResultSheet
          view={view}
          onRewind={handleRewind}
          onAdvance={handleAdvance}
          onSaveExit={handleSaveExit}
        />
      ) : null}
    </div>
  );
}
