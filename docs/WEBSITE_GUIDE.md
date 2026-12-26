# Study Buddy frontend guide

Last checked against the current main source: 23 November 2026.
Accessibility behaviour updated against source: 12 November 2026.

This is the public contributor map for the website. It describes code in this
checkout, not a guarantee that every feature is deployed. Notifications and
their migration are present in source; deployment and live acceptance are
tracked in the restricted release record. Production access, credentials and
operational procedures do not belong here.

## Start here

- [README](../README.md): overview and local setup.
- [Codebase breakdown](../CODEBASE_BREAKDOWN.md): responsibility boundaries.
- [Frontend change process](FRONTEND_CHANGE_PROCESS.md): scope, implementation, verification, documentation and staging-first handoff.
- [Performance and low-data rules](PERFORMANCE_AND_LOW_DATA_RULEBOOK.md): implementation requirements, not a declaration that every check has passed.
- [UI review checklist](DMCTN_UI_TASTE_GATE.md): responsive, accessibility and state checks.
- [Frontend bug and fix history](FRONTEND_BUG_AND_FIX_HISTORY.md): recovered reports, corrections, regression evidence and unresolved items.
- [AI experience guide](../AI_FEATURES_GUIDE.md): chat, rendering and marking.
- [Client API reference](../app/api/v1/README.md): integration contracts.

## Stack and shell

The frontend uses Next.js 16 App Router, React 18, TypeScript and Tailwind CSS 3.
Use [package.json](../package.json) and the lockfile for exact dependencies. Read
the installed Next.js guides under `node_modules/next/dist/docs/` before changing
framework conventions; do not assume older examples still apply.

- [app/layout.tsx](../app/layout.tsx) owns global styles, metadata and initial authentication state.
- [ClientLayoutWrapper](../app/ClientLayoutWrapper.tsx) composes the header, page-content `<main>`, footer and mobile navigation.
- [AuthStateProvider](../components/AuthStateProvider.tsx) synchronises the visible shell with login/logout. It is not an authorisation boundary.
- [NotificationProvider](../components/NotificationProvider.tsx) supplies the unread count.
- [app/loading.tsx](../app/loading.tsx) uses the SB equalizer loading animation.

Keep metadata in server pages/layouts. Use client components where interaction
requires them, and pass only the data a screen needs. Dynamic route params and
search params use the async conventions supported by this Next.js version.

The shell supplies the main landmark and a keyboard-visible skip link. New page
content should use a `div`, `section` or `article`, not another `main`.
Account/settings duplicates were removed in the 12 November accessibility
cleanup; a source regression test guards ownership. This is not site-wide certification.

## Navigation and responsive behaviour

- [NavBar](../components/NavBar.tsx) shows desktop product links at **1110px and wider**.
- Below 1110px, authenticated learners use the six-tab [BottomNav](../components/BottomNav.tsx): Home, Materials, Exams, Progress, Chat and Profile. Do not restore the legacy mobile menu.
- The mobile homepage offers a direct **Log In** link. Signed-in learners can use **Log Out** in Profile on mobile or in the header on desktop.
- The approved profile SVG remains in both navigation variants. Settings is reached through Profile, not an extra bottom-nav tab.
- [NotificationBell](../components/NotificationBell.tsx) preserves the existing bell and opens the inbox on mobile and desktop. Unknown counts must not be presented as zero.
- The mobile bar includes the device safe area; the shell reserves footer clearance.
- [Footer](../components/Footer.tsx) uses two columns up to 768px and wrapping links from 769px.
- Root horizontal padding drops to **7.5px only at 320px or narrower**. This is not a blanket padding rule for nested cards.
- Home calls to action stack at 425px and below, becoming horizontal from 426px.

Test 320, 375, 425, 426, 634, 768, 769, 852, 1024, 1109, 1110 and 1440 CSS-pixel
viewports. These are regression checkpoints, not universal breakpoints. Also
check long text, browser zoom, the on-screen keyboard and safe-area spacing.

## Brand and shared UI

The approved small brand mark is **SB**, not the old cube. The home illustration
is a separate brand illustration, not a navigation logo. Preserve the approved
profile avatar and bell rather than applying a blanket icon swap.

- [LogoName](../components/LogoName.tsx): Study Buddy wordmark in `#6C3483`.
- [StudyBuddyIcon](../components/StudyBuddyIcon.tsx): contextual illustration-style SVG icons.
- [SbSequentialFillPreview](../components/SbSequentialFillPreview.tsx): despite its historical filename, named exports supply live SB animations. Equalizer/volume bars serve loading; login/signup use splash motion; reset-link error presentation uses diagonal brushing.
- [app/favicon.svg](../app/favicon.svg) and [public/logo-icon.svg](../public/logo-icon.svg): SB on rounded white backing.

The old Logo/LogoIcon components remain in source but are not the current
navigation implementation. Temporary icon-audit and logo-preview pages are not
current product routes; do not recreate them as shipped pages.

Use the existing palettes, not a new brighter purple:

- Brand/icon purple: `#6C3483`; illustration deep purple: `#3B2A56`.
- Icon lavender: `#E9E6ED`; warm brown: `#895033`; gold: `#F6CE46`.
- UI `primary-500`: `#6247AA`; UI `primary-700`: `#4A3480`.
- Background: `#FFFFFF`; foreground: `#171717`.

Brand colours and the UI primary scale are related but **not identical**.
[globals.css](../app/globals.css), [tailwind.config.js](../tailwind.config.js) and
the icon component are the source of truth. Preserve full SVG view boxes and use
containment when illustrations must not be cropped.

The system font stack avoids separate font downloads. At the default 16px root,
Tailwind `text-xs` is 15px and `text-sm` is 16px. Explicit component sizes can
differ; this is not a blanket minimum-size or accessibility guarantee. Prefer
comfortable text, visible focus indicators and 44px interaction targets.

Reuse the existing Button, form, Card, Badge, ProgressBar, heading/text components,
[FormErrorMessage](../components/FormErrorMessage.tsx),
[LocalDateTime](../components/LocalDateTime.tsx) and
[PolicyDocumentPage](../components/PolicyDocumentPage.tsx).
Icon-only controls need accessible names; decorative images should not repeat adjacent text.

Shared fields associate errors with their controls. Custom choice cards retain
native keyboard-operable inputs, and the multi-select uses a disclosure button
with checkboxes, Tab navigation and Escape-to-close. Settings switches are
named and described. Use `Button href="..."` for a button-styled link, never a
Button nested inside Link. The global keyboard-focus treatment uses purple and
white to remain visible on light and dark surfaces.

### Accessibility behaviour to preserve

- The skip link targets the shell's focusable `main-content`; header/footer
  remain outside it. Keep one primary page heading and a logical heading order,
  using the heading components' `as` prop when semantics and typography differ.
- Shared text/select fields connect labels and errors to their inputs and expose
  required/invalid state. Password visibility controls have descriptive names
  and a 44px target. Do not replace labels with placeholder-only instructions.
- Multi-select opens with Enter/Space, uses Tab and native checkbox keys for
  choices, and closes with Escape while returning focus to its trigger. Choice
  cards keep native inputs visually hidden, not removed with `display: none`.
- Clickable Cards support Enter/Space without also activating from a child
  control's keypress. Static Cards do not enter the keyboard order. Prefer a
  real link for navigation; a disabled/loading Button with `href` does not navigate.
- Global focus styling pairs a primary-700 outline with white separation, and
  scroll clearance accounts for the bottom navigation. Inactive mobile labels
  now use gray-500. Feedback shades are recorded in the
  [colour guide](UI_COLOUR_GUIDE.md); do not revert them to low-contrast variants.
- Fade-in text remains visible with reduced motion enabled. Chat auto-scroll
  and practice wrong-answer scrolling respect that preference. Global loading
  exposes a named status while its SB artwork is decorative.
- Use scoped table headers and distinct names for scrollable regions. The
  cookie table and progress daily-data area are keyboard-focusable; progress
  carousel regions have names distinct from their enclosing sections.
  Their mobile edge fades indicate the directions with more cards. Keyboard
  focus and forced colours turn the fades off. The dot buttons still work
  with touch and keyboard. Account and guardian panels use a dynamic minimum
  height so browser controls can resize without clipping longer content.

These are implemented behaviours, not proof that every page/state has passed
assistive-technology testing. The [fix history](FRONTEND_BUG_AND_FIX_HISTORY.md#verification-for-the-accessibility-cleanup)
records the actual verification scope and remaining work.

## Page map and behaviour

### Public information and account journeys

[The landing page](../app/ClientLanding.tsx) has an illustrated hero and uncropped,
alternating feature rows. **Get Started** opens signup and **Learn More** goes
straight to the feature overview. About and Contact introduce the product and support.
When `APP_ORIGIN` is set, public pages with a canonical link use a shared
1200 × 630 preview. Regenerate it after changing the logo or students artwork
with `node scripts/render-share-preview.mjs` from the repository root after
installing the Playwright Chromium browser. Inspect the PNG before committing.
The footer links to Privacy, Terms, Refunds, Student Privacy, AI Safety, Cookies,
Accessibility and Content Policy. Do not claim official WAEC affiliation,
guaranteed grades or licensed content solely because a route or illustration exists.

Login/signup use inline errors, not browser `alert()` popups. Account journeys
include email verification, age/guardian decisions, password reset, security
alert/recovery, deletion confirmation, deactivation and deletion-pending views.
Login, signup, reset requests and password updates accept Enter when the form
is ready. Login and signup show field errors after leaving a field. A busy
button describes the work and blocks repeat submission. A failed request keeps
the form available for correction. If the password changed but account recovery
could not finish, the page directs the learner to security support.
Provide distinct checking, incomplete-link, working, success and failure states.
Never include a real recovery URL or token in screenshots or public examples.

### Dashboard

[DashboardClient](../app/dashboard/DashboardClient.tsx) presents continuation,
today's tasks, weekly activity and focus topics. Its
[server page](../app/dashboard/page.tsx) loads current-user data and the dashboard
summary; it does not generate AI recommendations on every visit. Resume choices
can incorporate local practice drafts.

### Materials and practice

[MaterialsClient](../app/materials/MaterialsClient.tsx) provides featured entry
points and subject/topic navigation. Routes include past questions, flashcards,
textbooks and topic practice. Route existence does not establish that a content
catalogue is populated or approved for publication.
[TopicPracticeClient](../app/materials/practice/[topicId]/TopicPracticeClient.tsx)
handles practice, feedback and drafts. Preserve pagination and low-data preferences.
Answer fields and low-data image buttons have contextual names. Practice diagrams
now identify the question they belong to, but still need author-reviewed text
describing their mathematical content; generic identification is not equivalent
access to the diagram.

### Mock exams, marking and reviews

[MockExamsHub](../app/exams/MockExamsHub.tsx) groups sessions into Full WAEC Mock
Exam, Quick Practice, Standard Practice and Exam Readiness Practice. Each opens
a category page before the selected attempt. Current template choices are
Mathematics-focused; do not imply equivalent papers exist for every subject.

[ExamInstanceClient](../app/exams/ExamInstanceClient.tsx) handles answers, saving,
submission and results. Written Paper 2 requires **5 AI credits per new attempt**,
including a repeat of the same template. Use server-supplied availability/balance;
the browser must not decide credit accounting or promise successful admission.

[MarkingReviewPanel](../app/exams/MarkingReviewPanel.tsx) reports a specific answer
without asking the learner to re-enter the question. `/marking-reviews` lists
cases; `/marking-reviews/[id]` shows the question, submitted answer, original/current
marks and support decision, with an exact-answer link into the paper. These are
practice marks, not official examination grades.

### Progress

[ProgressClient](../app/progress/ProgressClient.tsx) separates coverage, practice
accuracy and mock performance. An attempt is not mastery. Multiple next actions
can be shown, with evidence requirements for weak-topic recommendations.

- Range controls use **Last [7] [30] [90] days** with calendar-style links.
- Subject/topic filters and mock-history pagination are preserved in the URL.
- Trend data has one point per day, not multi-day bars. The responsive chart
  shows activity and has an expandable daily-data alternative for all users;
  daily grouping uses UTC. Explanatory copy calls mock markers navy.
- Progress help appears on hover or keyboard focus, can be dismissed with
  Escape, and has no click-to-toggle state.
- Honest overview, Recommended next actions and Subject goals use swipeable
  cards **below 769px**, with centred keyboard-reachable dot controls and no arrows.
  Wider screens use grids.
- Mock results use a compact mobile list below 769px and a table above it.
- No-data, insufficient-evidence and request-failure states are distinct.

### Profile and settings

[Profile](../app/profile/page.tsx) shows study/account details, plan/credits and
a centred mobile avatar with fitted white backing. Edit profile is a primary
action; All settings is separate from Quick actions.

`/settings` links to profile details, study preferences and account management.
If study preferences fail to load, choose **Try again** before changing them.
A failed save restores the previous choice. **Try again** repeats only the
failed change, including when the learner was enabling Low Data Mode.
Profile-origin links use `from=profile` so child screens say **Back to profile**;
otherwise they return to Settings. There is no additional Password and security
card in the current settings hub.

### Chat

[ChatClient](../app/chat/ChatClient.tsx) is a saved-chat experience with thread
selection, title editing, history, generation status, retry and deletion
confirmation. It is not the legacy stateless quick-chat endpoint. Save/delete
use familiar white pencil/bin icons.

The conversation workspace was redesigned on 22 November 2026 using a
ChatGPT-inspired layout with Study Buddy branding. A centred reading column
shows pale-lilac learner bubbles and unboxed tutor answers, with the approved
tutor avatar and a copy-response action. The rounded, growing composer stays
below the independently scrollable transcript. Empty chats offer prompts that
prepare a draft without sending it.

Each completed tutor response has **Report response** beside Copy. Its dialog
attaches that response and its question, collects a reason and optional details,
and shows a saved reference/status. Failures keep the draft available for retry.
Reopening Report shows any support review note. The restricted review workspace
includes a chat-report queue; see [report operations](CHAT_RESPONSE_REPORTS.md)
for the migration and release prerequisites.

While a conversation loads, the SB logo fills and clears through purple splash
spots, with a small grey **Loading screen…** caption underneath. With reduced
motion, the logo remains fully filled. The title-search field draws its keyboard-focus indicator
around the outer frame, including the search and clear icons.

The tutor SVG sits in a compact circular frame with a 3px black border in the
welcome state (64px, rising to 80px from 640px) and beside replies (56px, rising
to 64px from 640px). The artwork uses 90% of the inner width and sits 2px higher
to reduce the gap above the head while keeping the figure close to its previous
size. The frame clips the outer background/shoulder corners, not the head.
Pending replies use
the approved animated SB volume-bar mark beside **Thinking through your
question…**. The mark stays still for reduced-motion users. While
sending or retrying, the disabled composer shows a grey
background, a disabled cursor, a replying placeholder and **Replying — input
paused** status. Loading/saving states have matching explanations; the normal
composer returns when the request finishes, including after failure.

History is collapsible on desktop and opens in a native modal drawer below
1024px. This chat-specific breakpoint does not change the site's 1110px mobile
navigation breakpoint. The toolbar's **Chat settings** opens title/save/delete
and subject/topic controls; subject/topic remain fixed after the first message.
The visible **AI Chat** toolbar heading is removed; an off-screen primary heading
retains the accessible page name. Tutor names, composer labels, pending status
and demo copy use **AI Study Buddy Tutor**.
Opening/closing history uses a purple Study Buddy panel-and-chevron illustration.
Both desktop history and the mobile drawer include **New chat** and **Search
chats**. Search finds saved titles case-insensitively across the learner's entire
history, with paginated matches, loading/empty feedback, retry on failure and a
clear control. From 768px, **Search chats** opens a centred modal popup with its
own input and results, without a visible title above the field. Before typing,
the popup groups up to three chats opened today under **Last opened**, then the
remaining conversations under **Recent chats**, without duplicates. Opening
times use the browser's local day and are remembered per account in that browser;
only chat IDs and timestamps are stored. Typing shows title matches, and clearing
the field restores the groups. Below 768px, search remains in the history drawer. The
popup focuses the input, contains keyboard focus and restores focus when closed
with Escape, its close button or the backdrop. An inline search moves into the
popup if the viewport grows to tablet width, preserving its query and results.
Selecting an older result closes search and opens its conversation and settings.
Changing the query cancels the previous search so late responses cannot replace
the current matches. The drawer's keyboard focus containment includes its search
input.
The **Settings** button displays its label beside the icon at every width. **New chat**
opens a local draft without writing a chat record or adding a history entry.
Without a custom title, greetings and vague openings keep **New chat**. AI uses
recent learner messages to choose a short title once a topic becomes clear,
including on a later turn after reopening the conversation. Naming failure leaves
the placeholder and can recover on a later message. Once named, the title stays
stable; manual titles take precedence and answer retries do not trigger naming.
Title, subject and topic choices also stay local until the first send; leaving
or refreshing an unsent draft does not save it. Saved chats retain their normal
rename/delete controls.
History selection and new-chat actions are disabled during an active send or
retry. Scrolling up pauses automatic following; **Jump to latest message**
returns to the bottom.

The delete confirmation is a native modal dialog with Escape handling and focus
return. Escape/backdrop dismissal is blocked during deletion; failed-delete
feedback stays inside the dialog. Tab/Shift+Tab stay among its available actions,
and closing returns focus to the previous control or, if removed, the composer.
Message input and the scrollable transcript have accessible names; automatic
scrolling respects reduced motion.

The history drawer also contains keyboard focus, closes with Escape and returns
focus to its trigger. Repeated Markdown tables use named, focusable groups
instead of duplicate region landmarks. Synthetic Chromium/WebKit browser
coverage lives in [chat-workspace.spec.ts](../tests/browser/chat-workspace.spec.ts)
and [chat-dialog.spec.ts](../tests/browser/chat-dialog.spec.ts), with title search,
pagination and sidebar draft actions in
[chat-search.spec.ts](../tests/browser/chat-search.spec.ts); this does not
establish live account/API operation or physical mobile-keyboard behaviour.

[ChatMarkdown](../components/ChatMarkdown.tsx) uses Streamdown, KaTeX and syntax
highlighting, with [math normalisation](../lib/markdown-math.ts). Keep formulas,
code and tables readable on small screens. Handling incomplete Markdown does
not imply token-streamed transport: the current renderer uses static mode and
the client waits for message responses. See the [AI guide](../AI_FEATURES_GUIDE.md).

### Read-aloud and restricted support

When read-aloud is enabled, a completed tutor reply exposes
**Read response aloud** and a stop control. Select **British English** or **American English** in
**Chat settings → Read-aloud voice**. The preference is saved per account.
The separate opening-preparation checkbox starts enabled each time the chat
page loads. Check that preparing the latest reply never starts playback and
that switching it off does not disable manual playback.
Exercise loading, stopping, retry, repeat playback and preference persistence
in the fixture suite. For real audio, use the provisioned local harness and
human listening checks in the [speech guide](../scripts/speech/README.md#local-verification).

Learners open their own marking decisions from the review page or inbox and
report a chat answer from its response controls. Authorised staff use the
separate support workspaces for [marking decisions](MARKING_REVIEW_OPERATIONS.md),
[chat reports](CHAT_RESPONSE_REPORTS.md) and
[verified guardian withdrawal](compliance/PARENTAL_AUTHORIZATION_RECORD.md#withdrawal-and-disputes).
The workflows use their own server-side access checks and private case records.

### Notifications

The source [inbox](../app/notifications/NotificationsClient.tsx)
has pagination, refresh, read/unread actions and bulk read marking. Opening a
decision marks its notification read after mounting, not during link prefetch.
Save failures are retryable. Decisions include both upheld and adjusted marks;
copy must describe decreases honestly too.

The bell refreshes on visible-page entry/focus and periodically while visible.
This is in-app notification delivery, not browser push or email. Release notes
must use the live acceptance status from the restricted release record rather
than infer deployment from this source guide.

## Metadata, accessibility and verification

Use [createPageMetadata](../lib/site-metadata.ts) for titles/descriptions and
matching social metadata. A page or its route-specific layout owns this metadata.
Public pages are listed in the sitemap; account/product pages use non-indexing
metadata. Robots directives are indexing hints, **not access control**.

Check focus order, headings/landmarks, labels, contrast, zoom, reduced motion
and error announcements. Do not claim WCAG or Apple-guideline conformance without
an appropriately scoped review. The [UI checklist](DMCTN_UI_TASTE_GATE.md) separates
automated checks from browser evidence and records frontend follow-up work.
