import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { Localization } from '@/constants/localization';
import {
  MAX_ISSUE_DESCRIPTION_LENGTH,
  MAX_ISSUE_NOTE_LENGTH,
  MIN_ISSUE_DESCRIPTION_LENGTH,
} from '@/constants/validation';
import { ApiError } from '@/services/errors';
import { enhanceText } from '@/services/issues';
import { useAuth } from '@/store/auth-context';
import {
  hasText,
  TEXT_NAMES,
  type DraftFields,
  type DraftTexts,
  type IssueDraft,
} from '@/store/issue-draft';
import type { EnhanceTextResponse } from '@/types/issues';
import { ensureAiConsent } from '@/utils/ai-consent';
import { closeKeyboard } from '@/utils/close-keyboard';

const text = Localization.newIssue;

const MAX_LENGTHS: Record<keyof DraftTexts, number> = {
  description: MAX_ISSUE_DESCRIPTION_LENGTH,
  desiredOutcome: MAX_ISSUE_NOTE_LENGTH,
  communityImpact: MAX_ISSUE_NOTE_LENGTH,
};

const mapTexts = (getText: (name: keyof DraftTexts) => string) =>
  Object.fromEntries(TEXT_NAMES.map((name) => [name, getText(name)])) as DraftTexts;

/** The proposed texts, and the ones that were sent where the server has none that fits. */
function getImproved(sent: DraftTexts, answer: EnhanceTextResponse): DraftTexts {
  const proposed = {
    description: answer.enhancedDescription,
    desiredOutcome: answer.enhancedDesiredOutcome,
    communityImpact: answer.enhancedCommunityImpact,
  };
  return mapTexts((name) => {
    const improved = proposed[name]?.trim();
    const isUsable =
      improved && improved !== sent[name].trim() && improved.length <= MAX_LENGTHS[name];
    return isUsable ? improved : sent[name];
  });
}

type EnhanceTextOptions = {
  draft: IssueDraft;
  /** The user asked for another text, also when the question about consent still comes first. */
  onRequest?: () => void;
  onReplace: (from: DraftTexts, to: DraftTexts) => void;
  onRestore: () => void;
};

/** Lets the AI reword what a report says, after asking for consent, and puts the old text back. */
export function useEnhanceText({ draft, onRequest, onReplace, onRestore }: EnhanceTextOptions) {
  const { fields, textsBefore } = draft;
  const userId = useAuth().user?.id;
  /** 'asking' until the keyboard is closed and the user has agreed. */
  const [phase, setPhase] = useState<'idle' | 'asking' | 'enhancing'>('idle');
  /** Why there is no new text. */
  const [problem, setProblem] = useState<string | null>(null);
  /** The note of an earlier visit is no news. */
  const [hasNews, setHasNews] = useState(false);
  const reportProblem = (message: string) => {
    setHasNews(true);
    setProblem(message);
  };

  const running = useRef<{ controller: AbortController; hasReadTexts: boolean } | null>(null);
  useEffect(() => () => running.current?.controller.abort(), []);

  const latestFields = useRef(fields);
  useEffect(() => {
    latestFields.current = fields;
  }, [fields]);

  const abort = () => {
    running.current?.controller.abort();
    running.current = null;
    setPhase('idle');
  };

  const enhance = async () => {
    if (running.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    const run = { controller, hasReadTexts: false };
    running.current = run;
    setPhase('asking');
    setProblem(null);
    onRequest?.();
    try {
      // It would also hide the result.
      await closeKeyboard();
      if (signal.aborted) return;
      const current = latestFields.current;
      const sent = mapTexts((name) => current[name]);
      run.hasReadTexts = true;
      if (!userId) throw new Error('Nobody is signed in');
      const isAllowed = await ensureAiConsent(userId, { askAgain: true });
      if (!isAllowed || signal.aborted) return;
      setHasNews(true);
      setPhase('enhancing');
      const answer = await enhanceText(
        {
          description: sent.description,
          desiredOutcome: sent.desiredOutcome || null,
          communityImpact: sent.communityImpact || null,
          category: current.category ?? 'Other',
        },
        signal,
      );
      if (signal.aborted) return;
      if (answer.usedOriginalText) throw new Error(answer.warning ?? 'No answer from the AI');
      const improved = getImproved(sent, answer);
      if (TEXT_NAMES.some((name) => improved[name] !== sent[name])) {
        onReplace(sent, improved);
      } else if (answer.enhancedDescription?.trim() === sent.description.trim()) {
        setProblem(text.enhanceUnchanged);
      } else {
        throw new Error('No text that fits');
      }
    } catch (err) {
      if (signal.aborted) return;
      console.warn('[enhanceText] Failed:', err);
      const isOverLimit = err instanceof ApiError && err.status === 429;
      reportProblem(isOverLimit ? Localization.errors.tooManyRequests : text.enhanceFailed);
    } finally {
      if (running.current === run) {
        running.current = null;
        setPhase('idle');
      }
    }
  };

  const canEnhance = fields.description.trim().length >= MIN_ISSUE_DESCRIPTION_LENGTH;
  // Nobody looks into the closed part by themselves.
  const hasDetails = textsBefore?.desiredOutcome != null || textsBefore?.communityImpact != null;
  const success = hasDetails ? text.enhancedWithDetails : text.enhanced;
  const result = (canEnhance ? problem : null) ?? (textsBefore ? success : null);
  const notes = { idle: result, asking: null, enhancing: text.enhancing };

  return {
    canEnhance,
    isEnhancing: phase === 'enhancing',
    /** What is going on, or how the last time ended while that still matters. */
    note: notes[phase],
    hasNews,
    canUndo: textsBefore != null && phase === 'idle',
    enhance,
    undo: () => {
      onRequest?.();
      setProblem(null);
      onRestore();
      AccessibilityInfo.announceForAccessibility(text.enhanceUndone);
    },
    /** Call when the user changes a field: the answer would be about another text. */
    noticeEdit: (change: Partial<DraftFields>) => {
      if (!hasText(change)) return;
      if (running.current) {
        // Until then it may be the keyboard, and the text it leaves behind is the one sent.
        if (!running.current.hasReadTexts) return;
        abort();
        reportProblem(text.enhanceInterrupted);
      } else {
        // This one stays, for the user who goes on typing.
        setProblem((last) => (last === text.enhanceInterrupted ? last : null));
      }
    },
    /** What is on the screen now stays, whatever the AI still answers. */
    stop: () => {
      abort();
      setProblem(null);
    },
  };
}
