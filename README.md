# Built For Life — refactored frontend

Eight existing pages use **one shared CSS file**, **three shared JavaScript modules**, and **one page-specific JavaScript module per page**.

## Open in VS Code

1. Open the entire `bfl_refactored_complete` folder (rather than an individual HTML file).
2. Run VS Code **Live Server**, or from the project root run `python -m http.server 5500`.
3. Visit `http://localhost:5500/` and use the navigation links to move between pages.
4. Do not use `file://` to open pages: browser ES modules require a web server.

## Folder layout

```
index.html
pages/
  account.html
  curriculum.html
  weekly-playbook.html
  progress-goals.html
  huddle.html
  billing.html
  plans-membership.html (legacy link to public pricing)
  help-faqs.html
assets/
  css/bfl.css
  js/
    common.js
    navigation.js
    storage.js
    pages/
      dashboard.js
      account.js
      curriculum.js
      weekly-playbook.js
      progress-goals.js
      huddle.js
      billing.js
      help-faqs.js
```

## How each page loads JavaScript

- `index.html`: `<script type="module" src="assets/js/pages/dashboard.js"></script>`
- Files inside `pages/`: `<script type="module" src="../assets/js/pages/FILENAME.js"></script>`
- Shared helpers are imported by page modules (`../navigation.js`, `../common.js`, `../storage.js`).
- Bootstrap's CDN bundle is still loaded by each page before the ES module.

## Member data

The browser client uses the publishable key for the Supabase development project `built-for-life-dev`. Serve the site over localhost or HTTPS. Existing members sign in on Account. Guest activity uses the original localStorage keys and stays separate from member accounts.

Account displays the member profile and assigned roles. Dashboard, Curriculum, and Progress & Goals share goal records. Weekly Playbook and Dashboard share lesson completion and reflections. Members can also save their pathway, grades, latest check-in, and private Huddle practice. The playbook uses the sample release schedule.

The public site lists program options and sample pricing at `/#pricing`. Get Started joins the interest list. Invited parents can visit Billing in the member portal for current billing availability and a link to contact Built For Life.

The migrations in `supabase/migrations` extend the existing project, which already provides Auth, `profiles`, and `user_roles`. Row-level security restricts member records to their owner. Each write checks the previously loaded version so a stale tab must reload before it can overwrite a change. Members can submit feedback for administrators to read in `member_feedback`.
