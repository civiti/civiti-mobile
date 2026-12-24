import { useEffect, useRef, useState } from 'react';

import { Localization } from '@/constants/localization';
import {
  MAX_ISSUE_DESCRIPTION_LENGTH,
  MAX_ISSUE_NOTE_LENGTH,
  MIN_ISSUE_DESCRIPTION_LENGTH,
} from '@/constants/validation';
import { ApiError } from '@/services/errors';
import { enhanceText } from '@/services/issues';
import { useAuth } from '@/store/auth-context';
import type { DraftFields, DraftTexts } from '@/store/issue-draft';
import type { EnhanceTextResponse } from '@/types/issues';
import { ensureAiConsent } from '@/utils/ai-consent';

const text = Localization.newIssue;

const MAX_LENGTHS: Record<keyof DraftTexts, number> = {
  description: MAX_ISSUE_DESCRIPTION_LENGTH,
  desiredOutcome: MAX_ISSUE_NOTE_LENGTH,
  communityImpact: MAX_ISSUE_NOTE_LENGTH,
};
const TEXT_NAMES = Object.keys(MAX_LENGTHS) as (keyof DraftTexts)[];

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
    return improved && improved.length <= MAX_LENGTHS[name] ? improved : sent[name];
  });
}

type EnhanceTextOptions = {
  fields: DraftFields;
  /** The user asked for another text, also when the question about consent still comes first. */
  onRequest?: () => void;
  /** Must leave alone what is no longer as in `from`: the user can type in the meantime. */
  onReplace: (from: DraftTexts, to: DraftTexts) => void;
};

/** Lets the AI reword what a report says, after asking for consent, and puts the old text back. */
export function useEnhanceText({ fields, onRequest, onReplace }: EnhanceTextOptions) {
  const userId = useAuth().user?.id;
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [change, setChange] = useState<{ before: DraftTexts; improved: DraftTexts } | null>(null);

  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const stop = () => {
    running.current?.abort();
    running.current = null;
    setIsEnhancing(false);
  };

  const enhance = async () => {
    if (!userId || running.current) return;
    onRequest?.();
    const run = new AbortController();
    running.current = run;
    setIsEnhancing(true);
    setFailure(null);
    const sent = mapTexts((name) => fields[name]);
    try {
      const isAllowed = await ensureAiConsent(userId, { askAgain: true });
      if (!isAllowed || run.signal.aborted) return;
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
      // The second time in a row, the way back still leads to what was there before the first.
      const before = mapTexts((name) =>
        change?.improved[name] === sent[name] ? change.before[name] : sent[name],
      );
      setChange({ before, improved });
      onReplace(sent, improved);
    } catch (err) {
      if (run.signal.aborted) return;
      console.warn('[enhanceText] Failed:', err);
      const isOverLimit = err instanceof ApiError && err.status === 429;
      setFailure(isOverLimit ? Localization.errors.tooManyRequests : text.enhanceFailed);
    } finally {
      if (running.current === run) {
        running.current = null;
        setIsEnhancing(false);
      }
    }
  };

  const reworded = TEXT_NAMES.filter((name) => change?.improved[name] !== change?.before[name]);
  const canUndo = !isEnhancing && reworded.some((name) => fields[name] === change?.improved[name]);
  const undo = () => {
    if (!change) return;
    onRequest?.();
    onReplace(change.improved, change.before);
  };

  // Nobody looks into the closed part by themselves.
  const hasDetails = reworded.some((name) => name !== 'description');
  const success = hasDetails ? text.enhancedWithDetails : text.enhanced;

  return {
    canEnhance: fields.description.trim().length >= MIN_ISSUE_DESCRIPTION_LENGTH,
    isEnhancing,
    /** How the last time ended, while that still matters. */
    note: failure ?? (canUndo ? success : null),
    canUndo,
    enhance,
    undo,
    /** What is on the screen now stays, whatever the AI still answers. */
    stop,
  };
}
