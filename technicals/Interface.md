# Interface and learning features

## Layout

The interface is the original one (`Toolbar`, `Sidebar`, canvas, code editor, timing diagram). The newer features are added on top by `src/components/app/Features.tsx`:

- `FeatureButtons`: a small bar above the canvas with the circuit menu, Tutor, Analyze and account.
- `FeaturePanel`: the Tutor / Analyze panel, which takes the code editor's column while open. Below 900px wide, the right-hand column replaces the canvas.
- `ImportBanner`: offers to move browser data into a new account.

`TutorPanel.tsx`, `AnalyzePanel.tsx` and `AccountDialog.tsx` sit beside it. Panel state lives in `store/uiStore.ts`.

## State and data

- `store/projectStore.ts`: saved circuits and autosave.
- `store/chatStore.ts`: tutor conversations.
- `store/accountStore.ts`: sign-in and moving browser data into an account.
- `data/repo.ts`: one storage interface, backed by `localStorage` or the server API.
- `server/`: accounts and documents (Node `http` and `node:sqlite`).

## Learning logic

- `analysis/logic.ts`: truth tables, Quine–McCluskey minimisation, Karnaugh layout. Circuits with a clock, sequential part or feedback loop get no truth table.
- `tutor/prompt.ts`: builds each stateless tutor request. `tutor/Markdown.tsx` renders replies without injecting HTML.
- Tests: `tests/learning.test.ts`, `tests/server.test.ts`, run with `npm run test:js`.
