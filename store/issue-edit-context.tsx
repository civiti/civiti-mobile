import { createContext, use, useMemo, useReducer } from 'react';
import type { Dispatch, ReactNode } from 'react';

import type { IssueDetailResponse } from '@/types/issues';
import { toDraft } from '@/utils/build-update-request';

import { draftReducer, type DraftAction, type IssueDraft } from './issue-draft';

type IssueEditContextValue = {
  /** The version the edit started from, and that a save replaces. */
  issue: IssueDetailResponse;
  /** Starts again from the version that is on the server now. */
  reload: () => void;
  draft: IssueDraft;
  dispatch: Dispatch<DraftAction>;
};

const IssueEditContext = createContext<IssueEditContextValue | null>(null);

type IssueEditProviderProps = Pick<IssueEditContextValue, 'issue' | 'reload'> & {
  children: ReactNode;
};

/** The edited fields, shared by the form and the screens it opens. Reads `issue` once. */
export function IssueEditProvider({ issue, reload, children }: IssueEditProviderProps) {
  const [draft, dispatch] = useReducer(draftReducer, issue, toDraft);
  const value = useMemo(() => ({ issue, reload, draft, dispatch }), [issue, reload, draft]);

  return <IssueEditContext value={value}>{children}</IssueEditContext>;
}

export function useIssueEdit(): IssueEditContextValue {
  const context = use(IssueEditContext);
  if (!context) throw new Error('useIssueEdit must be used within an IssueEditProvider');
  return context;
}
