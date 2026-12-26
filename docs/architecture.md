# Architecture

Technical decisions for Civiti-Mobile. See `PRD.md` for product context.

## Folder Structure

```
app/
  _layout.tsx                 # Root: QueryClientProvider → AuthProvider → ThemeProvider → Stack
  (auth)/                     # Modal stack (login, register, register-profile, forgot/reset-password)
  (tabs)/
    _layout.tsx               # 4 tabs: Probleme, Creează, Ale mele, Profil
    index.tsx                 # Tab 1: Issues list (card + map toggle)
    create.tsx                # Tab 2: only the tab button. A tap opens new-issue/ over the tabs
    my-issues.tsx             # Tab 3: User's issues
    profile.tsx               # Tab 4: Profile + gamification
  new-issue/                  # New report: index (camera), place, details, authorities, success
  issues/[id]/index.tsx       # Issue detail
  issues/[id]/edit/           # Edit issue: index (form), place, authorities
  onboarding.tsx              # First-launch slides
  badges.tsx | achievements.tsx | leaderboard.tsx | settings.tsx | edit-profile.tsx

components/
  ui/                         # Primitives (button, text-input, status-badge, category-badge,
                              #   urgency-badge, chip-selector, progress-bar, avatar, bottom-sheet)
  themed-text.tsx | themed-view.tsx
  issue-card.tsx | issue-mini-card.tsx | comment-card.tsx | activity-item.tsx
  vote-button.tsx | photo-gallery.tsx | photo-grid.tsx | authority-card.tsx
  stat-card.tsx | badge-card.tsx | achievement-card.tsx | leaderboard-entry.tsx
  empty-state.tsx | error-state.tsx | loading-skeleton.tsx
  email-prompt.tsx | filter-sheet.tsx | legal-link.tsx
  report-form.tsx | issue-fields.tsx | enhance-text.tsx | place-picker.tsx | authority-picker.tsx | authority-sheet.tsx
                              # Shared by new-issue/ and issues/[id]/edit/
  new-issue/                  # Used only by the new report: camera, photo strip, map, autofill notes

constants/
  theme.ts                    # Colors (light/dark), Fonts
  spacing.ts                  # Spacing, BorderRadius, Shadows
  api.ts                      # API_BASE_URL, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY
  enums.ts                    # IssueStatus, IssueCategory, UrgencyLevel value maps
  localization.ts             # Romanian labels

hooks/                        # One hook per data concern
  use-auth.ts                 # AuthContext consumer (session, login, logout, requireAuth)
  use-issues.ts               # useInfiniteQuery: paginated issues
  use-issue-detail.ts         # useQuery: single issue
  use-my-issues.ts            # useQuery: user's issues
  use-comments.ts             # useInfiniteQuery + mutations
  use-vote.ts                 # useMutation: optimistic vote toggle
  use-email-tracking.ts       # useMutation: track email
  use-user-profile.ts         # useQuery: profile
  use-gamification.ts         # useQuery: points, badges, achievements
  use-leaderboard.ts          # useQuery: leaderboard
  use-categories.ts           # useQuery: categories
  use-authorities.ts          # useQuery: filtered authorities
  use-create-issue.ts         # useMutation: send a new report
  use-enhance-text.ts         # AI rewording of a report, with consent, stop and undo
  use-update-issue.ts         # useMutation: save an edited one
  use-suggested-authorities.ts # useQuery: authorities that fit the problem + keeps the draft in line
  use-place-search.ts         # useQuery: address search and the address at a point
  use-announcement.ts         # VoiceOver reads a message when it appears
  use-navigate-when-focused.ts # Leaves a screen only while it is the one on top

services/
  api-client.ts               # Fetch wrapper (base URL, auth headers, error mapping)
  auth.ts                     # Supabase Auth (signIn, signUp, signOut, getSession, onAuthStateChange)
  issues.ts | comments.ts | user.ts | activity.ts | authorities.ts | categories.ts | gamification.ts
  places.ts | autofill.ts     # Addresses in București | fields read from the photos by AI
  errors.ts                   # ApiError, AuthError, NetworkError

types/
  api.ts                      # PagedResult<T>, ApiErrorResponse
  issues.ts | comments.ts | user.ts | auth.ts | gamification.ts
  enums.ts                    # Union types: IssueStatus, IssueCategory, UrgencyLevel, ActivityType

store/
  auth-context.tsx            # AuthProvider + useAuth
  query-client.tsx            # QueryClient config + provider
  issue-draft.ts              # The rules of a report being written: one pure reducer
  issue-draft-context.tsx     # New report: draft, saving, uploads, autofill
  issue-edit-context.tsx      # Edited issue: the same reducer, nothing saved on the phone
```

## Navigation

```
Root Stack
├── onboarding                      # First launch only (AsyncStorage flag)
├── (tabs)                          # Always accessible (progressive auth)
│   ├── index (Probleme)            # Public
│   ├── create (Creează)            # Opens new-issue, auth required
│   ├── my-issues (Ale mele)        # Auth required
│   └── profile (Profil)            # Auth required
├── new-issue Stack (full screen)   # index (camera) → place → details → success, authorities (sheet)
├── issues/[id]
│   └── edit Stack                  # index (form), place, authorities (sheet)
├── leaderboard | badges | achievements | settings | edit-profile
└── (auth) Modal Stack              # login, register, register-profile, forgot/reset-password
```

**Progressive auth**: Browse without login. Protected actions → `(auth)/login` modal → dismiss on success → resume action. A new report passes `next=new-issue` through login and sign-up, so both end at the camera.

## State Management

| Data | Solution |
|---|---|
| Auth session | React Context (`AuthProvider`) |
| Server data | TanStack Query (`staleTime: 30s`, `gcTime: 5min`, `retry: 2`) |
| New report | Reducer + Context (`IssueDraftProvider`), saved in AsyncStorage per account |
| Edited issue | The same reducer + Context (`IssueEditProvider`), not saved |
| Form state | Local `useState` |
| Theme | `useColorScheme` hook |
| Onboarding flag | AsyncStorage boolean |

**Provider stack** (root layout): `QueryClientProvider → AuthProvider → ThemeProvider → Stack`

## New Report

Three screens for someone standing in the street: **camera → place → details**. A returning user with 3 photos needs 7 taps and no typing: the tab, 3 photos, "Gata", "Confirmă locul", "Trimite". `__tests__/new-issue-flow.test.tsx` counts them.

- **One draft.** The screens change the draft only through the actions of `useIssueDraft()`. The rules are in the reducer, for example that a field the user edited is never overwritten by the AI, that suggested authorities follow the sector and the category until the user chooses, and that a place and a text of the AI go away together with the photos they came from.
- **Nothing waits for the network.** A photo is saved at once and gets its position later. The AI reads the photos while the user confirms the place. Uploads start with the details screen, so photos of a report that was abandoned earlier never leave the phone. A tap on "Trimite" during an upload sends the report as soon as the upload ends. Going back or changing something calls it off. A screen opened on top, for example from a notification, does not: the report goes out, and `useNavigateWhenFocused()` shows that once the user is back. An upload is given up after three minutes with all its attempts, so it ends as "failed" and can be repeated. A shorter limit would fail on slow connections.
- **What was sent is what was on the screen.** "Trimite" stops the AI, and a change after the tap calls it off.
- **Improving the text.** "Îmbunătățește cu AI" under the description rewords the description, the desired outcome and the community impact, in new reports and in edits (`useEnhanceText()`). It has its own action, `textReplaced`: it replaces a text only while it is still the one that was sent, and it does not change who wrote it, so a reworded text of the AI still goes away with its photos. The old texts stay in the draft as `textsBefore`, so "Revino la textul dinainte" also works after the user looked at the map or closed the app. An edit of any text ends that, and typing during a request stops the request. A button that works with what was just typed first waits for `closeKeyboard()`, because iOS corrects the last word only when the field loses the focus.
- **Consent.** Photos and texts go to the AI only after `ensureAiConsent()`. Without it, everything works by hand. The question promises that the name and the chosen place are not sent, so a request to the AI must not contain them. When it has to cover more, `AI_CONSENT_KEY` gets a new value, so that everyone is asked again.
- **Lost connection or server error while sending.** The report may have arrived, so the draft stays, the user is told to check "Ale mele", and the uploaded photos are marked `isSent`: the app never deletes those from storage. The mark is saved before the request goes out, so it survives closing the app. It comes off only when the report was clearly not taken: a 4xx answer except 408, or nobody signed in. Once the server has the report, `markArrived()` deletes the saved draft at once.
- **No answer about the place.** The user can choose the sector and type the address. The choice goes as soon as the pin moves or the server answers.
- **Screen readers.** Android reads a new message from `accessibilityLiveRegion`. iOS does not, so messages that matter also use `useAnnouncement()`.
- **Notifications.** `useNotifications()` asks only once the report is sent or the flow is closed.
- **Deleted account.** `deleteSavedDraft()` deletes its draft and photos from the phone, and tries to delete the photos already uploaded for it from storage. That needs the session, so it runs before the sign-out.
- **Editing** uses the same form and pickers. It starts from one version of the issue, sends that version's `updatedAt`, and the server refuses the edit if the issue has changed since.

## API Layer

```
Screen → TanStack Query hook → Service function → apiClient → Backend (.NET)
```

**apiClient** (`services/api-client.ts`):
- Wraps `fetch()` with base URL, JSON headers, query param serialization
- `authenticated` option (default `true`) — reads JWT from Supabase session
- Throws `ApiError(status, message, requestId)` on non-2xx
- Throws `AuthError` when no session and `authenticated: true`
- Returns `undefined` on 204

**Service pattern**: Each service file exports functions that call `apiClient<ResponseType>(path, options)`. Public endpoints pass `authenticated: false`.

## Auth Flow

1. App launch → Supabase checks session in SecureStore
2. No session → tabs accessible for browsing, auth modal on protected actions
3. Login: Google OAuth | Apple Sign-In (iOS, required by App Store) | Email+Password
4. New user → register (account) → register-profile (`POST /api/user/profile`)
5. Session in `expo-secure-store`, auto-refreshed by Supabase client
6. API calls read token from Supabase session
7. 401 → clear session, present login modal
8. Logout → Supabase signOut, clear SecureStore, invalidate all queries

## Types Strategy

- Manual types in `types/` derived from `docs/openapi.json` — never hardcode response shapes
- `PagedResult<T>` generic for all paginated responses
- Enums as union types (not TS enums): `type IssueStatus = 'Draft' | 'Submitted' | ...`
- `type` keyword (not `interface`) everywhere

## Error Handling

Three error classes in `services/errors.ts`:
- `ApiError(status, message, requestId?)` — non-2xx API responses
- `AuthError(message)` — missing/expired session
- `NetworkError()` — no connectivity

| HTTP | UI |
|---|---|
| Offline | Banner: "Fără conexiune la internet" |
| 401 | Auth modal |
| 403 | "Nu ai permisiunea necesară" |
| 404 | Empty state: "Nu a fost găsit" |
| 400 | Inline field errors |
| 429 | Toast: "Prea multe cereri. Încearcă mai târziu." |
| 500 | Error state with retry + requestId |

## Image Handling

1. `expo-camera` (new report) or `expo-image-picker` (gallery, edit) → max 8 photos (`MAX_ISSUE_PHOTOS`)
2. `expo-image-manipulator` → resize max 1920px, JPEG 85%, without metadata. The original temporary file is deleted
3. Photos of a draft are kept in the documents folder by file name, because iOS moves the app's folder on every update
4. Upload to Supabase Storage → get public URLs
5. Display: `expo-image` with caching. Cards: 180px cover. Detail: 250px carousel.

## Deep Linking

```
civitimobile://                    → Tab 1
civitimobile://issues/{id}         → Issue detail
civitimobile://new-issue           → New report (camera)
civitimobile://my-issues           → Tab 3
civitimobile://profile             → Tab 4
civitimobile://leaderboard         → Leaderboard
civitimobile://auth/callback       → Supabase OAuth, or a password reset link

A reset link opens /reset-password (app/+native-intent.tsx). On Android a Google sign-in ends with
the same address. It is left to services/auth.ts while that sign-in is running.
```

## Environment

```
EXPO_PUBLIC_API_URL=https://civiti-server-production.up.railway.app/api
EXPO_PUBLIC_SUPABASE_URL=https://xxx.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

`.env.local` (gitignored). Defaults in `constants/api.ts`.

## Dependencies

```
@supabase/supabase-js    @tanstack/react-query    expo-secure-store
expo-image-picker        expo-image-manipulator    expo-camera
expo-location            expo-file-system
expo-notifications       expo-updates              expo-image
react-native-maps        @gorhom/bottom-sheet      expo-font
```

## Screen → Endpoint Map

| Screen | Route | Endpoints | Auth? |
|---|---|---|---|
| Issues List | `/(tabs)/` | `GetIssues`, `GetCategories` | No |
| Issue Detail | `/issues/[id]` | `GetIssueById`, `GetIssueComments` | No (view) / Yes (actions) |
| New Report | `/new-issue/*` | `/places/*`, `/issues/draft-from-photos`, `EnhanceText`, `/authorities/suggested`, `GetAuthorities`, `CreateIssue` | Yes |
| My Issues | `/(tabs)/my-issues` | `GetUserIssues` | Yes |
| Edit Issue | `/issues/[id]/edit` | `GetIssueById`, `EnhanceText`, `/places/*`, `/authorities/suggested`, `GetAuthorities`, `UpdateUserIssue` | Yes |
| Profile | `/(tabs)/profile` | `GetUserProfile`, `GetUserGamification` | Yes |
| Leaderboard | `/leaderboard` | `GetGamificationLeaderboard` | Yes |
| Badges/Achievements | `/badges`, `/achievements` | `GetUserBadges`, `GetUserAchievements` | Yes |
| Settings | `/settings` | `UpdateUserProfile`, `DeleteUserAccount` | Yes |
| Login/Register | `/(auth)/*` | Supabase Auth, `CreateUserProfile` | No |
