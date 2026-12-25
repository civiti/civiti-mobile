This codebase will outlive you. Every shortcut compounds into debt. The patterns you establish will be copied. Fight entropy.

Before coding any story, read in order:

1. `docs/implementation-plan.md` — story scope + acceptance criteria
2. `PRD.md` — product context for the screen/flow
3. `docs/api-reference.md` — find endpoint(s) by tag or operationId
4. `docs/openapi.json` — grep by operationId, schema name, or path for full types
5. `docs/architecture.md` — folder structure, API layer, state management
6. `docs/design-system.md` — colors, typography, spacing

---

## Styling

Read `docs/design-system.md` and copy exact hex values. Never write a color from memory.

---

## Localization

Romanian only. All strings in `constants/localization.ts` — never inline.

---

## Reporting and Editing an Issue

Read "New Report" in `docs/architecture.md` first.

1. A rule about what a report contains belongs in the reducer (`store/issue-draft.ts`), with a test. New reports and edits both use it.
2. Change the form, the place picker or the authority picker once, for both flows: `report-form.tsx`, `place-picker.tsx`, `authority-picker.tsx`.
3. Every extra tap, dialog or sentence in the new report has to earn its place. `__tests__/new-issue-flow.test.tsx` fails when a returning user needs more taps.

---

## Keyboard

Use `KeyboardAvoidingView` with `behavior="padding"` on both platforms. Android no longer resizes the window for the keyboard.

---

## Icon System

1. SF Symbol name → MaterialIcons mapping in `components/ui/icon-symbol.tsx`
2. Sizes: tab=28, inline=16-20, card=24, header=24, empty=48-64