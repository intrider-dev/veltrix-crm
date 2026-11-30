# VeltrixCRM design system

**Status: implemented and evolving during active development.**

Direction: **Perspective v2** (Veltrix brand)

Last updated: 2026-11-30

This document defines the interface rules for VeltrixCRM. The source of truth for visuals is the Perspective v2 Figma file: variables, text styles, components and screens. The code mirrors its variable names one to one, so a value seen in Dev Mode is the same `var(--…)` in the stylesheet.

## 1. Product experience

VeltrixCRM is an action-centered sales workspace, not a database browser and not a collection of dashboard cards.

Every primary screen must answer four questions:

1. What changed?
2. What needs attention?
3. What is the next useful action?
4. Who owns it?

The default workflow is:

`workspace -> saved view -> list or board -> preview drawer -> full record`

Use progressive disclosure. A seller should be able to scan and act without opening a full record; complex editing, relationships, files, discussion, and history belong on the full record route.

## 2. Visual direction

### Character

Quiet neutral surfaces, ink text and one mint accent. Hierarchy comes from type and spacing, not from boxes and color.

- One big number per screen at most (`numeric/display` 48 px for a deal amount, for example).
- The page header is a title plus one sentence of fact from the data; a second line in red appears only when something is overdue.
- The primary button is a mint fill with ink text. There are no other colored buttons except the red destructive one.
- Mint never appears as a thin line, a lone dot or text on a light background: its contrast there is too low. It is a fill under ink or a mark with an ink outline.
- Status is solid and never color alone: a badge always has an icon and a word. Attention is amber, critical is red, positive is mint. No pastel backgrounds.
- Red is only for errors and overdue items.

### Visual hierarchy

Create hierarchy in this order:

1. typography and content order;
2. spacing and alignment;
3. tonal surface change;
4. border;
5. shadow only for overlays and true elevation.

Do not wrap every section in an outlined card. Related content is grouped by proximity and section titles over a rule.

## 3. Design tokens

Tokens live in `apps/web/src/styles/_tokens.scss` and follow the Figma collections:

| Layer      | What it holds                                              | Used by              |
| ---------- | ---------------------------------------------------------- | -------------------- |
| Primitives | 60 raw colors (neutral, graphite, mint, red, amber, alpha) | Theme values only    |
| Brand      | Veltrix font weight, radii, control heights, paddings      | Theme and components |
| Theme      | 52 semantic roles for light and dark                       | Components           |
| Components | Buttons, badges, tables, rail, sheets                      | Screens              |

Feature styles use only semantic roles and sizes; no hex values, raw shadows or ad hoc radii. Older variable names (`--surface-raised`, `--text-muted`, `--brand`) remain as aliases of the new roles while screens are migrated.

### Color roles

Main roles (light / dark):

| Token                      | Light     | Dark      | Use                                 |
| -------------------------- | --------- | --------- | ----------------------------------- |
| `--color-bg-canvas`        | `#e8ece9` | `#0d100e` | Application background              |
| `--color-bg-surface`       | `#fafbfa` | `#141816` | Rows, cards, inputs                 |
| `--color-bg-sunken`        | `#dce1de` | `#080a09` | Segment tracks, the navigation rail |
| `--color-bg-inverse`       | `#141816` | `#f1f4f2` | Selected item, selected card        |
| `--color-text-primary`     | `#141816` | `#f1f4f2` | Primary text                        |
| `--color-text-secondary`   | `#49504c` | `#cad0cc` | Secondary text, captions            |
| `--color-text-tertiary`    | `#606863` | `#b2b9b5` | Placeholders, counters              |
| `--color-action-primary`   | `#3ce89e` | `#3ce89e` | Primary button fill                 |
| `--color-text-critical`    | `#bd1f34` | `#ff9ca8` | Overdue and error text              |
| `--color-status-attention` | `#ffc54d` | `#ffc247` | Attention badge fill                |
| `--color-border-default`   | `#cad0cc` | `#2a2f2c` | Control borders                     |
| `--color-border-strong`    | `#78807b` | `#78807b` | Table header rule, search fields    |
| `--color-data-series-1`    | `#3ce89e` | `#3ce89e` | Highlighted data (current month)    |

The full list is in the token file. The rail is always dark: it sets the dark theme explicitly in both page themes. Normal text must reach 4.5:1 contrast; large text, icons, focus rings and control boundaries at least 3:1.

### Typography

Golos Text, self-hosted: weights 400, 500 and 600, latin and cyrillic subsets, `font-display: swap`. No remote fonts.

Text styles are global classes named after the Figma styles (`heading/lg` -> `.t-heading-lg`):

| Style             | Size / line-height | Weight | Use                           |
| ----------------- | ------------------ | ------ | ----------------------------- |
| `display/md`      | `40 / 44`          | 600    | Page title                    |
| `heading/lg`      | `20 / 28`          | 600    | Panel and sheet titles        |
| `heading/md`      | `16 / 24`          | 600    | Section titles                |
| `body/lg-strong`  | `16 / 24`          | 500    | The one-sentence page summary |
| `body/md`         | `14 / 20`          | 400    | Default UI text               |
| `label/md`        | `14 / 20`          | 500    | Buttons, navigation           |
| `caption/md`      | `12 / 16`          | 400    | Secondary lines, table heads  |
| `numeric/display` | `48 / 48`          | 600    | The one big number            |

All amounts, dates and counters use `font-variant-numeric: tabular-nums`. Sentence case everywhere, no letter-spacing on captions, nothing smaller than 12 px; inputs on iOS are 16 px.

### Spacing and sizing

Base unit 4 px (`--space-1` … `--space-20`, plus `--space-0-5` = 2 px). Every size and coordinate is a whole number.

- Controls: 32 / 40 / 48 px (`--size-control-sm|md|lg`); compact density lowers the default to 32 px.
- Icon-only targets: at least 40 px on desktop and 44 px on touch.
- Desktop grid: 12 columns of 82 px with 16 px gutters inside the 1208 px work area (after the 232 px rail), 24 px page padding.
- Tablet 768: 8 columns, the rail becomes a 64 px icon rail. Phone 390: 6 columns, 16 px margins.
- Avatars are squares with 4 px corners: 24 / 32 / 40 px.

### Shape and depth

| Token              | Value | Use                        |
| ------------------ | ----- | -------------------------- |
| `--radius-chip`    | 2 px  | Badges, keyboard hints     |
| `--radius-control` | 4 px  | Buttons, inputs, nav items |
| `--radius-panel`   | 6 px  | Cards, panels              |
| `--radius-overlay` | 8 px  | Menus, dialogs, sheets     |

Shadows: `--shadow-raised` for lifted cards, `--shadow-overlay` for menus and the deal sheet, `--shadow-modal` for dialogs, `--shadow-drag` for a dragged card. Static page sections use tonal contrast or a hairline.

### Icons

Lucide, outline, stroke 1.5, at 16 / 20 / 24 px, colored by the surrounding text. `scripts/generate-icons.mjs` builds the set from `lucide-static`; add a mapping there for a new icon.

## 4. Application shell

### Desktop

- The left rail is 232 px wide and always dark. Top: logo mark, product name and the current workspace; the chevron opens the workspace menu (list of workspaces, create, workspace settings).
- Items follow the design order: Dashboard, Deals, Projects, Leads, Contacts, Companies, Tasks, Calendar; a divider; Mail, Reports, Automations; Settings at the bottom; the signed-in member at the very bottom opens the account menu (profile, notifications, shortcuts, theme, sign out).
- The selected item is an inverse block, not a tinted pill, and carries `aria-current="page"`. Counters on the right show open deals, active projects, open leads, the member's open tasks and unread mail.
- The rail can collapse to the 64 px icon rail.
- Above the content, a 64 px top bar holds global search (Ctrl K) and notifications, over a subtle rule. Content uses the full width of the work area.

### Tablet and mobile

- At 821–1023 px the rail is the 64 px icon rail.
- Below that the rail becomes an off-canvas drawer with a scrim; the top bar keeps the menu button, search and notifications.
- Record layouts collapse to stacked sections. Tables become a designed mobile list, never squeezed columns.
- The deal opens as a bottom sheet on the phone.

## 5. Page anatomy

### Index pages

Every list page follows the same order:

1. page header: 40 px title, one sentence of fact from the data, a red line when something is overdue, one primary action on the right;
2. toolbar: secondary filter buttons with icons (pipeline, owner, status, type), a view switch when there are several views, the search field on the right;
3. content: table, board, calendar or timeline;
4. a floating bulk bar at the bottom when rows are selected.

Tables have a caption header over a strong rule and surface rows split by subtle lines. A row is a link or opens the side panel. Summary numbers that come from a loaded page say so; the app never presents them as workspace totals.

### Semantic view matrix

| Entity    | Default        | Additional views        | Explicit exclusion             |
| --------- | -------------- | ----------------------- | ------------------------------ |
| Contacts  | Table          | Saved filtered lists    | Kanban and Gantt               |
| Companies | Table          | Saved filtered lists    | Kanban and Gantt               |
| Leads     | Table          | Stage board, Gantt      | Decorative charts              |
| Deals     | Pipeline board | List, Gantt             | Project-style dependency Gantt |
| Projects  | Table          | Project page with tasks | Sales pipeline semantics       |
| Tasks     | Table          | Calendar                | Revenue forecast semantics     |

The chosen view, selected record and filters live in the URL (`?view=kanban`, `?deal=…`) so switching views does not reset the user's work.

### Deals

- The board shows four 278 px stage lanes; further stages scroll horizontally. A stage header carries the count, compact sum, probability and a value bar whose dark part is the weighted sum.
- Cards have no stage select. The stage changes by dragging the card or, with the keyboard, Space to pick it up, arrows to move, Space or Enter to drop. Every move can be undone from the toast and rolls back on error.
- A click opens the deal in a 400 px panel on the right without a scrim; the board stays usable and the selected card turns inverse. Esc and the close button return focus to the card. Ctrl/Cmd-click on the title opens the full page in a new tab.
- The list view shares the board's selection, keeps its header sticky and shows the bulk bar for checked rows. The Gantt view runs bars from planned start to expected close at 16 px per day, with a Today line and overdue bars in red.
- The deal page puts the next stage on the primary button and "Lost" beside it, shows the stage track with days in each stage and an activity feed with quick input.
- A new deal is created in a modal; the company field is a searchable combobox with "Create company".

### Record pages

Contacts, companies, leads, deals and projects share one record layout:

- a ghost back link, secondary and primary actions, a "…" menu;
- the 40 px name and a row of four facts over a strong rule;
- underline tabs (arrow keys move between them) with the activity feed first;
- a details column on the right with an "Edit" action that opens the side drawer.

Structured activity, discussion and audit history stay separate.

### Settings

`/settings` is one frame: the title, the workspace line and a left sub-navigation grouped into Workspace, Sales, Integrations and Control, with the selected item inverse. Each section has a title, one line of description, its action button and a table or form. Create and edit forms open in the right drawer.

### Sign-in and onboarding

Sign-in, registration, password reset, the new workspace form and invitations use a single 400 px column on the canvas, with the mark and product name in the corner and the language menu on the right. Labels sit above fields, errors appear when a field is left, and there is one primary button per screen.

## 6. Components

### Buttons

Variants: primary, secondary, ghost, danger, icon.

- Primary is the mint fill with ink text, one per screen. Secondary is surface with a default border, ghost has no fill, danger is red with white text.
- Icon and label use an 8 px gap; icon-only buttons are 40 px and always have an `aria-label`.
- Pressing scales to 0.97 for 120 ms. Loading keeps the width and sets `aria-busy`.
- Links that look like buttons use the same classes (`.c-button`), mutations use `<button>`.

### Inputs, selects and comboboxes

- Material form fields and selects only; no native `<select>`.
- The label stays visible above the field; placeholders are examples.
- Focus is a 2 px ink ring; errors appear below the field, are linked with `aria-describedby` and never rely on color alone.
- People and departments are picked with a searchable combobox.

### Segmented controls

- Two to five views or filters inside a toolbar.
- The track is the sunken surface with 2 px padding; the selected item is a raised surface with ink text.

### Badges

Solid fill, an icon and a word: neutral, positive (mint), attention (amber), critical (red), brand. Badges are not interactive.

### Side panel and drawers

The deal panel and every create or edit drawer slide in from the right (320 ms in, 200 ms out). Panels that show a record keep the page usable; forms that change data trap focus and close with Esc, returning focus to their trigger.

### Assignment editor

1. Existing participants are a compact list with avatar, name, department, role, primary marker and an overflow action.
2. "Add participant" opens a popover on desktop and a sheet on mobile.
3. The form has a searchable user or department combobox, role choice and a "Primary responsible" switch where it applies.
4. Saving is explicit; errors stay in the overlay; focus returns to "Add participant".

### Custom fields

- Administrator-defined fields render with the same field primitives as system fields.
- Required custom fields show in create forms; optional ones sit under "More details".
- Record pages group custom fields into named sections with permission-aware editing.

## 7. Messenger and record discussions

The team chat is a right-side dock with direct and group conversations, pins, reactions, voice and video messages and calls when a call provider is configured. Lead and deal pages have their own discussion tab. Both use the shared tokens: square controls, the mint send button and ink focus ring. Messages, media and calls stay outside the initial bundle.

## 8. Feedback and motion

- Short successful operations use toasts; a toast with "Undo" follows reversible moves such as a stage change.
- Validation, permissions, conflicts and unsaved state stay next to the affected content.
- When a refresh fails, the page keeps the last data and shows a red banner with the time of the last successful load and "Retry".
- Loading uses skeletons in the shape of the final layout, with `aria-busy` on the container.

Motion follows the handoff table:

| Event             | Duration            | Curve                       | What changes                   |
| ----------------- | ------------------- | --------------------------- | ------------------------------ |
| Press             | 120 ms              | `cubic-bezier(.23,1,.32,1)` | `scale(0.97)` at once          |
| Hover             | 160 ms              | `ease`                      | Background, hover devices only |
| Menu, tooltip     | 160–220 ms          | `ease-out`                  | Opacity and scale 0.96 → 1     |
| Deal panel, sheet | 320 ms, close 200   | `cubic-bezier(.32,.72,0,1)` | Translate                      |
| Card drag         | follows the pointer | spring on release           | Drag shadow, no tilt           |
| Focus             | instant             | -                           | The focus ring appears         |

Only `transform` and `opacity` animate. `prefers-reduced-motion` removes movement and scaling; keyboard actions on the board are not animated.

## 9. Accessibility

Meet WCAG 2.2 AA.

- All workflows are operable by keyboard.
- Focus is visible, not hidden behind sticky UI, and restored logically after overlays close.
- Dialogs trap focus and expose a labeled close action.
- Combobox, grid, tabs, menus, and dialogs follow WAI-ARIA Authoring Practices.
- Pointer targets are at least 24x24px with spacing; important and touch controls target 44x44px.
- Drag operations have single-pointer and keyboard alternatives.
- Status is never communicated only by color, shape, or position.
- At 200% zoom, core workflows remain usable; at 400%, content reflows without losing actions.
- Forced-colors and high-contrast states retain boundaries, focus, and selection.

## 10. Localization

- Every visible label, tooltip, accessible name, validation message, status, empty state, notification, and server-error mapping uses a translation key.
- English is the source locale; Russian completeness is enforced.
- Components must tolerate at least 35% text expansion.
- Avoid fixed widths for labels and action groups.
- Dates, numbers, currency, plural forms, locale, and timezone use native locale-aware formatting.
- Truncation is allowed only when the complete value remains available through an accessible name, tooltip, or details view.

## 11. Implementation boundaries

- Angular Material/CDK/Aria remain the behavioral foundation.
- Use Material public APIs, theme variables, host classes, and documented styling hooks. Never depend on private `.mdc-*` DOM structure.
- Icons come from `lucide-static` through `scripts/generate-icons.mjs` and the local `<app-icon>` component; no icon fonts.
- Feature pages consume shared primitives instead of duplicating form, toolbar, card, or message CSS.
- AG Grid remains lazy and Community-only on complex list routes.
- Messenger, media, calls, reports, and AG Grid stay outside the initial bundle.
- No external font or image request is required for the application shell; Golos Text ships with the app.

## 12. Quality gate

A component is incomplete until relevant states are verified:

- default, hover, focus-visible, active, selected;
- disabled and permission denied;
- loading, empty, success, warning, error, conflict;
- compact and comfortable density;
- light, dark, forced colors, reduced motion;
- English and Russian at realistic lengths;
- desktop, tablet, and mobile;
- keyboard and screen-reader semantics.

Visual acceptance uses real application data and the existing key viewports: 1440x900, 1024x768, and 390x844. Screenshots are evidence, not the source of truth; component and interaction tests remain mandatory.
