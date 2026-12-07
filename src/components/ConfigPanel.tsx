import { useEffect, useRef, useState, type FormEvent } from 'react';
import { splitFoodInput } from '../domain/parse';
import { validateFoodName } from '../domain/state';
import {
  MAX_FOODS_PER_GROUP,
  MAX_FOOD_NAME,
  MAX_GROUP_NAME,
  type Group,
} from '../domain/types';
import { InlineEdit } from './InlineEdit';
import { GroupTabs } from './GroupTabs';

/** 批量新增的反馈：ok 绿色、error 红色，文案已包含跳过原因 */
export interface AddFoodsResult {
  kind: 'ok' | 'error';
  message: string;
}

interface ConfigPanelProps {
  group: Group;
  groups: Group[];
  groupCount: number;
  foodLimit: number;
  storageError: boolean;
  onSelectGroup(id: string): void;
  onAddGroup(): void;
  onRemoveGroup(): void;
  onRenameGroup(name: string): string | null;
  onAddFoods(raw: string): AddFoodsResult;
  onRenameFood(foodId: string, name: string): string | null;
  onRemoveFood(foodId: string): void;
}

export function ConfigPanel({
  group,
  groups,
  groupCount,
  foodLimit,
  storageError,
  onSelectGroup,
  onAddGroup,
  onRemoveGroup,
  onRenameGroup,
  onAddFoods,
  onRenameFood,
  onRemoveFood,
}: ConfigPanelProps) {
  const [groupDraft, setGroupDraft] = useState(group.name);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [foodDraft, setFoodDraft] = useState('');
  const [feedback, setFeedback] = useState<AddFoodsResult | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const foodInputRef = useRef<HTMLInputElement>(null);

  // 输入里已经能识别出多个名字时给个预览，让批量能力自己被发现
  const pendingCount = splitFoodInput(foodDraft).length;

  useEffect(() => {
    setGroupDraft(group.name);
    setGroupError(null);
    setEditingId(null);
    setFeedback(null);
  }, [group.id, group.name]);

  const commitGroupName = () => {
    const next = groupDraft.trim();
    if (next === group.name) {
      setGroupDraft(group.name);
      setGroupError(null);
      return;
    }
    const message = onRenameGroup(next);
    setGroupError(message);
    if (!message) setGroupDraft(next);
  };

  const submitFood = (event: FormEvent) => {
    event.preventDefault();
    const result = onAddFoods(foodDraft);
    setFeedback(result);
    if (result.kind !== 'ok') return;
    setFoodDraft('');
    foodInputRef.current?.focus();
  };

  return (
    <section className="config" aria-label="配置">
      {/* 在配置里也能直接切到别的分组改，不用先关抽屉再切回来 */}
      <div className="config__section">
        <span className="config__label">切换分组</span>
        <GroupTabs
          groups={groups}
          activeGroupId={group.id}
          onSelect={onSelectGroup}
          onAdd={onAddGroup}
          showAdd={false}
          label="选择要编辑的分组"
        />
      </div>

      <div className="config__row">
        <label className="config__label" htmlFor="group-name">
          当前分组
        </label>
        <input
          id="group-name"
          className="input"
          value={groupDraft}
          maxLength={MAX_GROUP_NAME}
          autoComplete="off"
          onChange={(event) => {
            setGroupDraft(event.target.value);
            if (groupError) setGroupError(null);
          }}
          onBlur={commitGroupName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              setGroupDraft(group.name);
              setGroupError(null);
              event.currentTarget.blur();
            }
          }}
        />
      </div>
      {groupError ? (
        <p className="config__error" role="status">
          {groupError}
        </p>
      ) : null}

      <div className="config__actions">
        <button type="button" className="btn btn--primary" onClick={onAddGroup}>
          新建分组
        </button>
        <button
          type="button"
          className="btn btn--danger"
          onClick={onRemoveGroup}
          disabled={groupCount <= 1}
          title={groupCount <= 1 ? '至少保留一个分组' : '删除当前分组'}
        >
          删除本组
        </button>
      </div>

      <form className="config__row" onSubmit={submitFood}>
        <label className="sr-only" htmlFor="food-name">
          添加食物
        </label>
        <input
          id="food-name"
          ref={foodInputRef}
          className="input"
          value={foodDraft}
          maxLength={200}
          placeholder="多个用逗号隔开"
          enterKeyHint="done"
          autoComplete="off"
          onChange={(event) => {
            setFoodDraft(event.target.value);
            if (feedback) setFeedback(null);
          }}
        />
        <button type="submit" className="btn btn--primary">
          添加
        </button>
      </form>
      {pendingCount >= 2 ? <p className="config__note">将添加 {pendingCount} 项</p> : null}
      {feedback ? (
        <p className={feedback.kind === 'ok' ? 'config__ok' : 'config__error'} role="status">
          {feedback.message}
        </p>
      ) : null}

      {group.foods.length === 0 ? (
        <p className="config__empty">这组还没有食物，加一个试试</p>
      ) : (
        <ul className="foods">
          {group.foods.map((food) => (
            <li key={food.id} className="food">
              {editingId === food.id ? (
                <InlineEdit
                  value={food.name}
                  maxLength={MAX_FOOD_NAME}
                  ariaLabel={`编辑 ${food.name}`}
                  validate={(next) => validateFoodName(group, next, food.id)}
                  onCommit={(next) => {
                    onRenameFood(food.id, next);
                    setEditingId(null);
                  }}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <button
                  type="button"
                  className="food__name"
                  onClick={() => setEditingId(food.id)}
                  title="点击修改"
                >
                  {food.name}
                </button>
              )}
              <button
                type="button"
                className="food__remove"
                onClick={() => onRemoveFood(food.id)}
                aria-label={`删除 ${food.name}`}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="config__hint">
        {group.foods.length >= foodLimit
          ? `本组已满 ${MAX_FOODS_PER_GROUP} 项，扇区太多会看不清，建议拆到其他分组`
          : '配置只保存在当前浏览器'}
        {storageError ? '（当前浏览器无法保存，刷新后会丢失）' : ''}
      </p>
    </section>
  );
}
