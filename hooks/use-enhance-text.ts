import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard } from 'react-native';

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
  const [isEnhancing, setIsEnhancing] = useState(false);
  /** Why there is no new text. */
  const [problem, setProblem] = useState<string | null>(null);

  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const abort = () => {
    running.current?.abort();
    running.current = null;
    setIsEnhancing(false);
  };

  const enhance = async () => {
    if (running.current) return;
    // It would hide the result, and a text must not change while the keyboard corrects it.
    Keyboard.dismiss();
    onRequest?.();
    const run = new AbortController();
    running.current = run;
    setProblem(null);
    const sent = mapTexts((name) => fields[name]);
    try {
      if (!userId) throw new Error('Nobody is signed in');
      const isAllowed = await ensureAiConsent(userId, { askAgain: true });
      if (!isAllowed || run.signal.aborted) return;
      setIsEnhancing(true);
      const answer = await enhanceText(
        {
          description: sent.description,
          desiredOutcome: sent.desiredOutcome || null,
          communityImpact: sent.communityImpact || null,
          category: fields.category ?? 'Other',
        },
        run.signal,
      );
      if (run.signal.aborted) return;
      const improved = getImproved(sent, answer);
      if (answer.usedOriginalText || TEXT_NAMES.every((name) => improved[name] === sent[name])) {
        throw new Error(answer.warning ?? 'Nothing was improved');
      }
      onReplace(sent, improved);
    } catch (err) {
      if (run.signal.aborted) return;
      console.warn('[enhanceText] Failed:', err);
      const isOverLimit = err instanceof ApiError && err.status === 429;
      setProblem(isOverLimit ? Localization.errors.tooManyRequests : text.enhanceFailed);
    } finally {
      if (running.current === run) {
        running.current = null;
        setIsEnhancing(false);
      }
    }
  };

  const canEnhance = fields.description.trim().length >= MIN_ISSUE_DESCRIPTION_LENGTH;
  // Nobody looks into the closed part by themselves.
  const hasDetails = textsBefore?.desiredOutcome != null || textsBefore?.communityImpact != null;
  const success = hasDetails ? text.enhancedWithDetails : text.enhanced;
  const result = (canEnhance ? problem : null) ?? (textsBefore ? success : null);

  return {
    canEnhance,
    isEnhancing,
    /** What is going on, or how the last time ended while that still matters. */
    note: isEnhancing ? text.enhancing : result,
    canUndo: textsBefore != null && !isEnhancing,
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
        abort();
        setProblem(text.enhanceInterrupted);
      } else if (problem !== text.enhanceInterrupted) {
        setProblem(null);
      }
    },
    /** What is on the screen now stays, whatever the AI still answers. */
    stop: () => {
      abort();
      setProblem(null);
    },
  };
}
