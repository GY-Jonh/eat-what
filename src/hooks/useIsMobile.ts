import { useEffect, useState } from 'react';

/** 与 styles.css 里的断点保持一致：< 768px 视为手机 */
const QUERY = '(max-width: 767.98px)';

const getMatches = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia(QUERY).matches;

/**
 * 手机端把配置收进侧边抽屉，桌面端仍在页内。
 * 用 JS 而不是纯 CSS 隐藏其中一个，是为了避免 ConfigPanel 被挂载两次
 * （它内部有固定的 input id 和编辑草稿状态，两份会互相打架）。
 */
export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(getMatches);

  useEffect(() => {
    const query = window.matchMedia(QUERY);
    const onChange = () => setIsMobile(query.matches);
    onChange();
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}
