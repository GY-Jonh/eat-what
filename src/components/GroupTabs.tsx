import { MAX_GROUPS, type Group } from '../domain/types';

interface GroupTabsProps {
  groups: Group[];
  activeGroupId: string;
  onSelect(id: string): void;
  onAdd(): void;
  /** 配置面板里「新建分组」已有独立按钮，不需要再放一个 ＋ */
  showAdd?: boolean;
  /** 页面上可能同时存在两处分组列表，用不同 label 区分 */
  label?: string;
}

export function GroupTabs({
  groups,
  activeGroupId,
  onSelect,
  onAdd,
  showAdd = true,
  label = '食物分组',
}: GroupTabsProps) {
  const full = groups.length >= MAX_GROUPS;

  return (
    <nav className="tabs" aria-label={label}>
      {groups.map((group) => {
        const active = group.id === activeGroupId;
        return (
          <button
            key={group.id}
            type="button"
            className={active ? 'tab tab--active' : 'tab'}
            aria-pressed={active}
            onClick={() => onSelect(group.id)}
          >
            {/* 名字单独包一层：组名很长时只截显示，项数始终可见 */}
            <span className="tab__name">{group.name}</span>
            <span className="tab__count">{group.foods.length}</span>
          </button>
        );
      })}
      {showAdd ? (
        <button
          type="button"
          className="tab tab--add"
          onClick={onAdd}
          disabled={full}
          title={full ? `最多 ${MAX_GROUPS} 个分组` : '新建分组'}
          aria-label="新建分组"
        >
          ＋
        </button>
      ) : null}
    </nav>
  );
}
