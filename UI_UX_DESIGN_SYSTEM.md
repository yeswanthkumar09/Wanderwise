# Wanderwise — UI/UX Design System

## 1. Design Direction

**Aesthetic:** Premium Editorial Travel + Modern Intelligence SaaS  
**Qualities:** Nature-inspired, spacious, calm, minimal, high-contrast, and editorial—resembling a modern travel journal paired with precision planning tools.  
**Anti-Patterns Avoided:** Neon accents, heavy drop shadows, excessive glassmorphism, dense cluttered widget grids, decorative gradients, and unstyled raw tables.

---

## 2. Color System

All colors are centralized in `frontend/src/styles/tokens.css` and `frontend/src/styles/tokens.js` and mapped into `frontend/tailwind.config.js`.

### Light Theme (Warm Ivory & Forest Green)

| Token Name | Hex | CSS Variable | Intended Usage |
| --- | --- | --- | --- |
| Forest Green | `#173F35` | `--ww-primary` | Primary CTAs, active nav, high-emphasis brand elements |
| Pine Green | `#285B49` | `--ww-primary-hover` | Primary hover states, secondary interactive highlights |
| Sage | `#DDE8D9` | `--ww-secondary` | Soft button fills, active pill highlights, subtle badges |
| Warm Ivory | `#F5F2E9` | `--ww-bg` | Main page canvas background |
| Warm Sand | `#E7DFD0` | `--ww-soft` | Secondary soft surfaces, hover backgrounds, tags |
| Terracotta | `#D88956` | `--ww-accent` | Warm editorial accents, highlight indicators |
| Charcoal | `#242A27` | `--ww-text-primary` | Primary body copy and headings |
| Muted Gray Green | `#78827B` | `--ww-text-secondary` | Captions, metadata, secondary labels |
| Soft Border | `#E3E6E0` | `--ww-border` | Card borders, dividers, input borders |

*(Card surfaces in Light Theme use `#FAF8F3` and `#FFFFFF` for subtle layered depth over `#F5F2E9`.)*

### Dark Theme (Deep Woodland)

| Token Name | Hex | CSS Variable | Intended Usage |
| --- | --- | --- | --- |
| Main Background | `#111714` | `--ww-bg` | Primary app canvas |
| Sidebar | `#161F1B` | `--ww-sidebar` | Persistent navigation sidebar |
| Card | `#1C2721` | `--ww-card` | Standard container cards |
| Elevated Card | `#24312A` | `--ww-elevated` | Modals, dropdowns, raised panels, inputs |
| Primary Green | `#82B69A` | `--ww-primary` | Primary CTAs & active indicators on dark surfaces |
| Secondary Green | `#426C56` | `--ww-secondary` | Soft action backgrounds & active pills |
| Primary Text | `#F0F3EF` | `--ww-text-primary` | High-contrast primary copy |
| Secondary Text | `#A6B3AA` | `--ww-text-secondary` | Secondary labels & metadata |
| Border | `#2D3932` | `--ww-border` | Hairline borders & dividers |
| Accent | `#D99A70` | `--ww-accent` | Warm dark-mode terracotta accent |

### Semantic Status Colors

| Status | Hex | Usage |
| --- | --- | --- |
| Success | `#38835B` | Verified seller, confirmed booking, valid form state |
| Warning | `#D59A42` | Estimated cost flags, pending review, feasibility caution |
| Error | `#C95B54` | Validation failures, API errors, destructive actions |
| Information | `#527FA8` | AI suggestions, system notices, blueprint metadata |

### Theme Persistence
Supported modes: `light`, `dark`, and `system`. Preferences persist in `localStorage` (`wanderwise-theme`) via `useThemeStore`, which also listens to `prefers-color-scheme` changes when set to `system`.

---

## 3. Typography

- **Display / Editorial Headings:** `DM Serif Display` — used for hero titles, destination names, modal titles, and major editorial page headings (`h1`, `h2`, `.font-editorial`).
- **Interface & Body:** `Manrope` — used for navigation, body copy, forms, buttons, tables, badges, and workspace headers.

| Role | Size | Line Height | Weight | Font |
| --- | --- | --- | --- | --- |
| Display Hero | `clamp(2.25rem, 4vw, 3.25rem)` | `1.10` | 400 | DM Serif Display |
| Editorial Page Title | `clamp(1.75rem, 2.8vw, 2.35rem)` | `1.15` | 400 | DM Serif Display |
| Section Heading | `1.375rem` (22px) | `1.25` | 400 | DM Serif Display |
| Card Title | `1.0625rem` (17px) | `1.35` | 600 | Manrope |
| Body | `0.9375rem–1rem` | `1.60` | 400–500 | Manrope |
| Caption / Helper | `0.75rem–0.8125rem` | `1.45` | 500–600 | Manrope |

---

## 4. Spacing, Radii, Elevation & Z-Index

- **Spacing Base Unit:** `4px` increments (`4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96`).
- **Border Radii:**
  - Buttons & Form Controls: `12px` (`rounded-control`)
  - Small Cards / Dropdowns: `14px` (`rounded-card-sm`)
  - Standard Cards: `18px` (`rounded-card-md`)
  - Feature Cards & Modals: `22px` (`rounded-card-lg`)
- **Container Widths:** Narrow (`640px`), Content (`1120px`), Wide (`1360px`), Shell (`1440px`).
- **Breakpoints:** `sm` (`640px`), `md` (`768px`), `lg` (`1024px`), `xl` (`1280px`), `2xl` (`1536px`).
- **Z-Index Hierarchy:** Base (`0`), Dropdown (`20`), Sticky Header (`30`), Sidebar (`40`), Drawer Overlay (`50`), Modal (`60`), Toast (`70`).

---

## 5. Core Component Specifications

- **Button (`Button.jsx`):** `12px` radius, `44px` (`md`) or `48px` (`lg`) height. Variants: `primary`, `secondary`, `soft`, `danger`, `ghost`. Includes `loading` spinner and `aria-busy`.
- **Inputs (`Input.jsx`, `Select.jsx`, `Textarea.jsx`):** `12px` radius, explicit `<label>` linked via `htmlFor`, `aria-invalid`, `aria-describedby`, helper text, success/error feedback icons and `role="alert"` messages.
- **Cards (`Card.jsx`):** `14–22px` radius, 1px hairline border, soft shadow, `CardHeader` / `CardBody` / `CardFooter` subcomponents, subtle 2px hover lift when `interactive`.
- **Modal (`Modal.jsx`):** `22px` radius, `role="dialog"`, `aria-modal="true"`, Escape key close, backdrop dismissal, and scrollable body.
- **Feedback States (`StateFeedback.jsx`, `Skeleton.jsx`):** Every page must render standardized `LoadingState` (skeletons), `EmptyState`, `ErrorState` (with retry), and inline validation feedback.

---

## 6. Motion & Accessibility

- **Framer Motion:** Wrapped globally in `<MotionConfig reducedMotion="user">` so OS reduced-motion preferences automatically disable non-essential motion.
- **Transitions:** Fast (`150ms`), Normal (`220ms`), Slow (`320ms`).
- **Accessibility:** Visible 2px focus-visible outlines in primary brand green, semantic landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`, `<aside>`), keyboard-dismissible drawers/modals, and high-contrast light/dark ink pairings.
