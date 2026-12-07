import { useEffect, useRef, useState } from 'react';

interface InlineEditProps {
  value: string;
  maxLength: number;
  ariaLabel: string;
  /** 返回错误文案表示不允许提交 */
  validate?(value: string): string | null;
  onCommit(value: string): void;
  onCancel(): void;
}

/**
 * 原地编辑：Enter 提交、Esc 取消、失焦提交。
 * 校验失败时 Enter 保持编辑并显示错误；失焦则直接放弃，避免把用户困在输入框里。
 */
export function InlineEdit({
  value,
  maxLength,
  ariaLabel,
  validate,
  onCommit,
  onCancel,
}: InlineEditProps) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const closedRef = useRef(false);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);

  const close = () => {
    closedRef.current = true;
    onCancel();
  };

  const commit = (): boolean => {
    const next = draft.trim();
    if (!next) {
      setError('不能为空');
      return false;
    }
    if (next === value) {
      close();
      return true;
    }
    const message = validate?.(next) ?? null;
    if (message) {
      setError(message);
      return false;
    }
    onCommit(next);
    return true;
  };

  return (
    <span className="inline-edit">
      <input
        ref={inputRef}
        className="inline-edit__input"
        value={draft}
        maxLength={maxLength}
        aria-label={ariaLabel}
        enterKeyHint="done"
        autoComplete="off"
        onChange={(event) => {
          setDraft(event.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            close();
          }
        }}
        onBlur={() => {
          if (closedRef.current) return;
          if (!commit()) close();
        }}
      />
      {error ? (
        <span className="inline-edit__error" role="status">
          {error}
        </span>
      ) : null}
    </span>
  );
}
