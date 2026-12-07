import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

interface ConfigDrawerProps {
  open: boolean;
  onClose(): void;
  /** 关闭后把焦点还给触发按钮，键盘用户不会丢失位置 */
  triggerRef: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}

/**
 * 手机端的配置侧边栏：右侧滑入 + 遮罩。
 *
 * 必须渲染在 .app 之外（兄弟节点），因为抽屉打开时会给 .app 加 inert，
 * 挂在里面会把自己一起禁用掉。
 */
export function ConfigDrawer({ open, onClose, triggerRef, children }: ConfigDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // 只聚焦容器：聚焦输入框会让手机立刻弹出键盘，把刚滑出来的面板顶掉
    panelRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      triggerRef.current?.focus();
    };
  }, [open, triggerRef]);

  return (
    <div className={open ? 'drawer drawer--open' : 'drawer'} inert={!open}>
      <div className="drawer__mask" onClick={onClose} aria-hidden="true" />
      <div
        className="drawer__panel"
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="config-drawer-title"
      >
        <div className="drawer__head">
          <h2 className="drawer__title" id="config-drawer-title">
            配置
          </h2>
          <button type="button" className="drawer__done" onClick={onClose}>
            完成
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
