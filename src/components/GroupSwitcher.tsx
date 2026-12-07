import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MAX_GROUPS, type Group } from '../domain/types';

interface GroupSwitcherProps {
  groups: Group[];
  activeGroupId: string;
  onSelect(id: string): void;
  onAdd(): void;
}

/**
 * 分组较多时的切换方式：常态只占一行「当前分组 + 项数 + ▾」，
 * 点开向下展开两列浮层。分组再多也不会把转盘往下顶，
 * 也不用像横向 chips 那样滑好几屏去找。
 */
export function GroupSwitcher({ groups, activeGroupId, onSelect, onAdd }: GroupSwitcherProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const active = groups.find((group) => group.id === activeGroupId) ?? groups[0]!;
  const full = groups.length >= MAX_GROUPS;

  // 组很多时当前分组可能在浮层可视区外，打开就把它滚到中间
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    const current = panel.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!current) return;
    panel.scrollTop = Math.max(
      0,
      current.offsetTop - (panel.clientHeight - current.offsetHeight) / 2,
    );
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const select = (id: string) => {
    onSelect(id);
    setOpen(false);
  };

  const add = () => {
    setOpen(false);
    onAdd();
  };

  return (
    <div className={open ? 'switcher switcher--open' : 'switcher'} ref={rootRef}>
      <button
        type="button"
        className="switcher__trigger"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="switcher__name">{active.name}</span>
        <span className="switcher__count">{active.foods.length}</span>
        <span className="switcher__caret" aria-hidden="true" />
      </button>

      {/* 浮层在 DOM 里放在 ＋ 之前、但绝对定位不影响排版：
          Tab 顺序因此是「触发器 → 分组列表 → ＋」，一次 Tab 就能进列表 */}
      {open ? (
        <div className="switcher__panel" ref={panelRef} role="group" aria-label="选择分组">
          {groups.map((group) => {
            const isActive = group.id === activeGroupId;
            return (
              <button
                key={group.id}
                type="button"
                className={isActive ? 'switcher__item switcher__item--active' : 'switcher__item'}
                aria-pressed={isActive}
                onClick={() => select(group.id)}
              >
                <span className="switcher__item-name">{group.name}</span>
                <span className="switcher__item-count">{group.foods.length}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      <button
        type="button"
        className="tab tab--add switcher__add"
        onClick={add}
        disabled={full}
        title={full ? `最多 ${MAX_GROUPS} 个分组` : '新建分组'}
        aria-label="新建分组"
      >
        ＋
      </button>
    </div>
  );
}
