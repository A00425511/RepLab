# RepLab homepage — JSX conversion

Converted from the `replab-homepage` mockup. Tailwind v4, React + Vite.
Branch: `agFrontend`. This is the homepage (S1-T09) plus the auth pages (S1-T07).

## Requires PR #4 merged first

The auth pages (`LoginPage`, `SignupPage`) call `useAuth()` from Mo's PR #4
(S1-T08 role-based routing) — that PR provides `src/context/AuthContext.js`,
`src/context/AuthProvider.jsx`, `src/hooks/useAuth.js`, and `src/services/`
(`api.js`, `authService.js`). Merge PR #4 before dropping these pages in, or
the `useAuth` import will fail. `main.jsx` (from PR #4) wraps the app in
`AuthProvider`, which is what makes the hook work.

Auth now rides on the cookie dj-rest-auth sets — no token is saved to
localStorage. The CSRF fetch + header is handled inside Mo's `authService`,
so the pages just call `login()` / `register()` and the context keeps the
session + role in sync for `ProtectedRoute`. After login/signup the pages
redirect to `/dashboard`, which is Mo's role redirect (athlete/coach/admin).

This replaces Mo's `Login.jsx`, `Register.jsx`, and `Home.jsx` — those are
superseded by these pages and by `HomePage.jsx`. The route stays `/signup`
(not Mo's `/register`).

## Files — mirror this layout under `src/`

```
src/
  App.jsx                  <- MERGED version: Mo's protected routes + Adrien's
                              HomePage/LoginPage/SignupPage + /exercises.
                              Use this AFTER PR #4 merges.
  theme.js                 <- light / dark / system helpers (localStorage + .dark on <html>)
  components/
    Nav.jsx
    Hero.jsx               <- two-column: text left, carousel right
    Carousel.jsx           <- 5 captioned photos (mockup style), auto-advance 5s, arrows + dots
    About.jsx
    Footer.jsx
    ThemeToggle.jsx        <- cycles Light -> Dark -> System
  pages/
    HomePage.jsx
    LoginPage.jsx          <- useAuth().login(), redirects to /dashboard
    SignupPage.jsx         <- useAuth().register(), redirects to /dashboard
    ExerciseLibrary.jsx    <- from exercise-library-jsx.zip — copy it here too
```

`src/index.css` is NOT included here — you already committed it (Tailwind import +
`@custom-variant dark`). `src/main.jsx` needs no change beyond PR #4's
`AuthProvider` wrapper.

## Drop-in steps (cmd, from the repo root)

```
cd C:\Users\Dunks\Desktop\5510_Proj
git checkout main
git pull origin main        <- PR #4 merged (AuthProvider, useAuth, services, routes)
git checkout agFrontend
git merge main              <- expect conflicts in package.json + App.jsx
```

Resolve the merge:
- **package.json** — keep BOTH: Tailwind (`tailwindcss`, `@tailwindcss/vite`)
  AND `react-router-dom ^7.18.7`. Then `npm install`.
- **App.jsx** — take the merged `App.jsx` from this folder (it already has
  Mo's routes + your pages + `/exercises`).
- **Delete Mo's superseded pages** (your pages replace them):
  `src\pages\auth\Login.jsx`, `src\pages\auth\Register.jsx`, `src\pages\Home.jsx`
- Copy the files above into `src/` (same folder layout), including
  `ExerciseLibrary.jsx` from `exercise-library-jsx.zip`.
- Then add 5 photos to `public\images\` named `training-1.jpg` … `training-5.jpg`
  (or rename them and update the `src` values in `components/Carousel.jsx`).

Backend — the two new Exercise fields (`laterality`, `contraction_type`):
see `exercise-library-jsx/README.md` for the model + serializer diff, then
`uv run python manage.py makemigrations` + `uv run python manage.py migrate`.

## Run it

```
cd backend
uv run python manage.py runserver
```

In a second cmd window:

```
cd C:\Users\Dunks\Desktop\5510_Proj
npm run dev
```

Open the Vite URL. Check: light mode white + dark purple, toggle to dark
(black + purple), carousel sits to the right of the hero text and
auto-advances every 5s with arrows/dots,
sign up a test user then log in — should land on the dashboard.

## App.jsx merge — DONE

`App.jsx` in this folder is the merged version: Mo's protected routes
(`/dashboard`, `/profile`, `/athlete/dashboard`, `/coach/dashboard`,
`/admin/dashboard`, `/unauthorized`, `*`) + your `HomePage` as `/`,
`LoginPage` at `/login`, `SignupPage` at `/signup`, and `/exercises`
(ExerciseLibrary, behind login, outside the dashboard layout since it has
its own Nav). Mo's `Login.jsx` / `Register.jsx` / `Home.jsx` are superseded —
delete them in the follow-up after PR #4 merges.

## Notes / differences from the mockup

- Login/signup are **pages** (`/login`, `/signup` via react-router-dom), not
  modals — that's what the homepage plan and the sprint tasks call for.
- The theme toggle is a button in the nav (sun / moon / monitor + label),
  cycling Light -> Dark -> System. System follows your OS setting.
- The hero/About words are close to the mockup — tweak the copy if you want
  different wording.
- Exercise library is NOT here — it stays behind login, super basic, later.
