# MicroPile Hub 2.3

Field calculator for [BASEco](https://github.com/Eduar89D/Micropile-Hub) (St. George, Utah). It runs in the browser, including iPhone Safari, with no server. Projects stay on the phone. Supervision uses the calculator. Crews record installed micropiles in the separate Micropile Log app.

- Calculator: https://eduar89d.github.io/Micropile-Hub/
- Micropile Log: https://eduar89d.github.io/Micropile-Hub/micropile-log/

## Use

- Open the site, or on iPhone use Share → Add to Home Screen.
- Enter the number of micropiles, the depth, whether the pile has casing, and the project type.
- The main list is what to buy. Batch, density, bar length, and geometry sit in Settings.
- The purchase reserve defaults to 3% for simple, standard ground. Medium and hard ground factors are still coming.
- Save projects on the phone and export a project or the comparison to PDF. On iPhone, Print / Save as PDF uses the on-screen sheet if the file download does not open.

## Develop

```bash
npm install
npm test
npm run dev
npm run build
```

The Vite base path is `/Micropile-Hub/` so the production build matches GitHub Pages.

## Deploy

Pushes to `main` run `.github/workflows/pages.yml` (test, build, GitHub Pages). The workflow calls `actions/configure-pages` with `enablement: true`. The Actions token cannot create a Pages site by itself. If the deploy fails because Pages is off, a repository owner has to:

1. Open the repository on GitHub.
2. Click **Settings**. If the tab is hidden, open the repository menu and click **Settings**.
3. In the left sidebar, under **Code, planning, and automation**, click **Pages**.
4. Under **Build and deployment**, set **Source** to **GitHub Actions**.
5. Skip the suggested workflow templates. `pages.yml` is already the publisher.
6. Open the **Actions** tab, select **Deploy GitHub Pages**, and **Re-run all jobs**.

Calculator footer: v2.3 — developed by ED. Micropile Log footer: v1.0 — developed by ED.
