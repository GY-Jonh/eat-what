import { useEffect, useReducer, useState, type Dispatch } from 'react';
import { reducer, type Action } from '../domain/state';
import type { AppState } from '../domain/types';
import { loadState, saveState } from '../storage/persistence';

export interface AppStateApi {
  state: AppState;
  dispatch: Dispatch<Action>;
  /** 写不进 localStorage（隐私模式、配额满）时为 true */
  storageError: boolean;
}

export function useAppState(): AppStateApi {
  // 惰性初始化：StrictMode 双渲染下也只读一次盘
  const [state, dispatch] = useReducer(reducer, undefined, loadState);
  const [storageError, setStorageError] = useState(false);

  useEffect(() => {
    if (!saveState(state)) setStorageError(true);
  }, [state]);

  return { state, dispatch, storageError };
}
