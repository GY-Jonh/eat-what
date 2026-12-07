import { useEffect, useRef, useState } from 'react';
import { ConfigDrawer } from './components/ConfigDrawer';
import { ConfigPanel, type PanelFeedback } from './components/ConfigPanel';
import { GroupSwitcher } from './components/GroupSwitcher';
import { GroupTabs } from './components/GroupTabs';
import { Wheel } from './components/Wheel';
import { planBatchAdd } from './domain/batch';
import { getActiveGroup, validateFoodName, validateGroupName } from './domain/state';
import { MAX_FOODS_PER_GROUP, MAX_FOOD_NAME, MAX_INLINE_GROUPS } from './domain/types';
import { playStop, playTick, setSoundEnabled, unlockAudio, vibrate } from './fx/feedback';
import { useAppState } from './hooks/useAppState';
import { useIsMobile } from './hooks/useIsMobile';
import { useWheelSpin } from './hooks/useWheelSpin';
import { countContents, parseTransfer, serializeState } from './storage/transfer';

interface SpinResult {
  index: number;
  name: string;
  seq: number;
}

const prefersReducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function App() {
  const { state, dispatch, storageError } = useAppState();
  const activeGroup = getActiveGroup(state);
  const [result, setResult] = useState<SpinResult | null>(null);
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion);
  const rotorRef = useRef<HTMLDivElement>(null);
  // 手机端配置收进右侧抽屉，桌面端仍在页内
  const isMobile = useIsMobile();
  const [configOpen, setConfigOpen] = useState(false);
  const configBtnRef = useRef<HTMLButtonElement>(null);

  const { spinning, spin } = useWheelSpin({
    count: activeGroup.foods.length,
    rotorRef,
    reducedMotion,
    onTick: playTick,
    onStop: (index, reason) => {
      if (reason === 'interrupted') {
        setResult(null);
        return;
      }
      if (reason === 'natural') {
        playStop();
        if (state.settings.sound) vibrate([0, 18, 40, 24]);
      }
      const food = activeGroup.foods[index];
      if (!food) {
        setResult(null);
        return;
      }
      // 结果来自「抽中的索引」，与轮盘最终角度无关
      setResult({ index, name: food.name, seq: performance.now() });
    },
  });

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    setSoundEnabled(state.settings.sound);
  }, [state.settings.sound]);

  // 切分组 / 增删改食物都会改变扇区布局，旧结果不再对应当前转盘
  useEffect(() => {
    setResult(null);
  }, [activeGroup.id, activeGroup.foods]);

  // 跨过断点时把抽屉收起来，避免桌面端残留一个看不见的打开态
  useEffect(() => {
    setConfigOpen(false);
  }, [isMobile]);

  const handleSpin = () => {
    if (spinning || activeGroup.foods.length === 0) return;
    unlockAudio();
    if (state.settings.sound) vibrate(12);
    setResult(null);
    spin();
  };

  const toggleSound = () => {
    const next = !state.settings.sound;
    if (next) unlockAudio();
    dispatch({ type: 'settings/sound', on: next });
  };

  const addGroup = () => dispatch({ type: 'group/add' });

  const selectGroup = (id: string) => dispatch({ type: 'group/select', id });

  const removeGroup = () => {
    if (state.groups.length <= 1) return;
    const total = activeGroup.foods.length;
    if (total > 0 && !window.confirm(`删除分组「${activeGroup.name}」及其中 ${total} 项？`)) return;
    dispatch({ type: 'group/remove', id: activeGroup.id });
  };

  const renameGroup = (name: string): string | null => {
    const message = validateGroupName(state.groups, name, activeGroup.id);
    if (message) return message;
    dispatch({ type: 'group/rename', id: activeGroup.id, name });
    return null;
  };

  const addFoods = (raw: string): PanelFeedback => {
    const plan = planBatchAdd(activeGroup, raw);
    if (plan.error) return { kind: 'error', message: plan.error };
    dispatch({ type: 'food/addMany', groupId: activeGroup.id, names: plan.accepted });
    const parts = [`已添加 ${plan.accepted.length} 项`];
    if (plan.duplicates.length > 0) parts.push(`${plan.duplicates.length} 项重复已跳过`);
    if (plan.tooLong.length > 0) {
      parts.push(`「${plan.tooLong[0]}」超过 ${MAX_FOOD_NAME} 字未加入`);
    }
    if (plan.overflow > 0) parts.push(`${plan.overflow} 项超出每组 ${MAX_FOODS_PER_GROUP} 项上限`);
    return { kind: 'ok', message: parts.join('，') };
  };

  const renameFood = (foodId: string, name: string): string | null => {
    const message = validateFoodName(activeGroup, name, foodId);
    if (message) return message;
    dispatch({ type: 'food/rename', groupId: activeGroup.id, foodId, name });
    return null;
  };

  const removeFood = (foodId: string) =>
    dispatch({ type: 'food/remove', groupId: activeGroup.id, foodId });

  const exportData = (): string => serializeState(state);

  const importData = (raw: string): PanelFeedback | null => {
    const parsed = parseTransfer(raw);
    if (!parsed.ok) return { kind: 'error', message: parsed.message };

    // 覆盖前把两边规模都报出来，避免误操作清掉本机配置
    const current = countContents(state);
    const incoming = countContents(parsed.state);
    const confirmed = window.confirm(
      `导入将用 ${incoming.groups} 个分组、${incoming.foods} 项食物覆盖当前的 ${current.groups} 个分组、${current.foods} 项食物，确定？`,
    );
    if (!confirmed) return null;

    dispatch({ type: 'state/replace', state: parsed.state });
    return { kind: 'ok', message: `已导入 ${incoming.groups} 个分组、${incoming.foods} 项食物` };
  };

  const canSpin = !spinning && activeGroup.foods.length > 0;

  // 分组多时收成一行下拉，少时直接平铺 chips（平铺不会横向滚动）
  const groupNav =
    state.groups.length > MAX_INLINE_GROUPS ? (
      <GroupSwitcher
        groups={state.groups}
        activeGroupId={state.activeGroupId}
        onSelect={selectGroup}
        onAdd={addGroup}
      />
    ) : (
      <GroupTabs
        groups={state.groups}
        activeGroupId={state.activeGroupId}
        onSelect={selectGroup}
        onAdd={addGroup}
      />
    );

  // 同一份元素只会在一个分支里挂载：手机进抽屉，桌面留在页内
  const configPanel = (
    <ConfigPanel
      group={activeGroup}
      groups={state.groups}
      groupCount={state.groups.length}
      foodLimit={MAX_FOODS_PER_GROUP}
      storageError={storageError}
      onSelectGroup={selectGroup}
      onAddGroup={addGroup}
      onRemoveGroup={removeGroup}
      onRenameGroup={renameGroup}
      onAddFoods={addFoods}
      onRenameFood={renameFood}
      onRemoveFood={removeFood}
      onExportData={exportData}
      onImportData={importData}
    />
  );

  return (
    <>
      <div className="app" inert={configOpen || undefined}>
        <header className="app__header">
          <h1 className="app__title">
            今天吃<span>什么</span>
          </h1>
          <div className="app__header-actions">
            {isMobile ? (
              <button
                ref={configBtnRef}
                type="button"
                className="config-btn"
                onClick={() => setConfigOpen(true)}
                aria-haspopup="dialog"
              >
                配置
              </button>
            ) : null}
            <button
              type="button"
              className={state.settings.sound ? 'sound sound--on' : 'sound'}
              onClick={toggleSound}
              aria-pressed={state.settings.sound}
            >
              {state.settings.sound ? '音效开' : '音效关'}
            </button>
          </div>
        </header>

        {groupNav}

        <main className="stage">
          <Wheel
            foods={activeGroup.foods}
            rotorRef={rotorRef}
            resultIndex={result?.index ?? null}
            spinning={spinning}
          />

          <button
            type="button"
            className="spin"
            onClick={handleSpin}
            disabled={!canSpin}
            aria-busy={spinning}
          >
            {spinning ? '转着呢…' : result ? '再转一次' : '开始转'}
          </button>

          <div className="result" aria-live="polite">
            {result ? (
              <p key={result.seq} className="result__text">
                今天就吃<strong>{result.name}</strong>
              </p>
            ) : (
              <p className="result__hint">
                {activeGroup.foods.length === 0
                  ? '先添加你想吃的'
                  : spinning
                    ? '转盘转动中…'
                    : '点一下按钮，让命运决定'}
              </p>
            )}
          </div>
        </main>

        {isMobile ? null : configPanel}

        <footer className="app__footer">
          配置只保存在当前浏览器，换设备可用「复制本机数据」迁移
        </footer>
      </div>

      {isMobile ? (
        <ConfigDrawer
          open={configOpen}
          onClose={() => setConfigOpen(false)}
          triggerRef={configBtnRef}
        >
          {configPanel}
        </ConfigDrawer>
      ) : null}
    </>
  );
}
