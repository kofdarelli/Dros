# Dros

Dros is a local React study app for building and practicing multiple-choice question banks. It supports importing questions, validating them before adding them to a bank, practicing by topic and difficulty, reviewing due questions, flashcards, analytics, and local persistence in the browser.

## Requirements

- Node.js 20 or newer
- npm

Check your installed versions:

```bash
node -v
npm -v
```

## Install

From the project directory:

```bash
cd /Users/johnkofdarelli/Dros
npm install
```

This installs the dependencies listed in `package-lock.json`.

## Run In Development

Start the Vite development server:

```bash
npm run dev
```

The app runs on:

```text
http://127.0.0.1:5173/
```

If port `5173` is already in use, Vite may choose the next available port. Use the URL printed in the terminal.

## Build For Production

Create a production build:

```bash
npm run build
```

The compiled files are written to:

```text
dist/
```

The build command runs TypeScript first, then Vite:

```text
tsc -b && vite build --configLoader native
```

## Preview The Production Build

After building, preview the production output locally:

```bash
npm run preview
```

The preview server runs on `127.0.0.1` and prints the exact URL in the terminal.

## First Visit and Adding Questions

On first visit, Dros asks whether you know how it works. Choose the hands-on walkthrough or explore independently. The sidebar's **How Dros works** action opens the guide again. Close a spotlight or press Escape to pause; use **Resume walkthrough** to continue. Your preference and unfinished setup are saved in this browser.

The main navigation is Home, Add questions, My banks, Practice, Review, and Progress. Notebook, Calendar, Flashcards, Editor, exports, and Settings live under **More tools**.

**Add questions** keeps setup in one continuous flow:

1. Copy the prompt for use with your notes in an external AI tool, or skip this step if you already have questions.
2. Create a named bank or choose an existing one. Organizing into a course is optional.
3. Paste questions or drop/select a CSV, TXT, JSON, or GIFT file. A labeled two-question sample is available.
4. Validate, inspect answers and explanations, fix errors, and explicitly save the questions.
5. Start practicing the bank you just filled.

The Driver.js guide advances when these real actions succeed, then asks you to answer a question and read its explanation. It does not automatically create banks or import samples. Clipboard failures offer a manual-copy fallback. Invalid and empty imports cannot be saved. After saving, reloading the page does not repeat the import.

## CSV Format

The CSV importer expects a header row. The built-in template uses:

```csv
question,option_a,option_b,option_c,option_d,correct_answer,explanation,topic,difficulty
```

Example:

```csv
question,option_a,option_b,option_c,option_d,correct_answer,explanation,topic,difficulty
What is 2+2?,3,4,5,6,B,Because 2+2 equals 4,Math,Easy
```

## JSON Format

Use an array of question objects:

```json
[
  {
    "question": "What is 2+2?",
    "options": ["3", "4", "5", "6"],
    "correctAnswer": "B",
    "explanation": "Because 2+2 equals 4.",
    "topic": "Math",
    "difficulty": "Easy"
  }
]
```

## GIFT Format

Example:

```text
::Math::
What is 2+2? {
~3
=4
~5
~6
####Because 2+2 equals 4.
}
```

## Data Storage

Dros stores app data locally in the browser. It uses IndexedDB when available and falls back to `localStorage`.

Data is tied to the browser and origin you use to run the app. Clearing browser site data can remove saved banks, questions, settings, imports, and practice history.

## Useful Commands

```bash
npm install
npm run dev
npm run build
npm run preview
```

## Project Structure

```text
index.html
package.json
vite.config.js
tsconfig.json
src/
  App.tsx
  data.ts
  importers.ts
  localDatabase.ts
  main.tsx
  styles.css
  types.ts
```

Important files:

- `src/App.tsx` contains the main app UI and workflows.
- `src/QuestionSetup.tsx` contains the continuous question setup workflow.
- `src/onboarding.tsx` contains the first-visit dialog and action-driven Driver.js spotlight.
- `src/importers.ts` contains CSV, TXT, JSON, and GIFT parsing.
- `src/localDatabase.ts` handles local browser persistence.
- `src/styles.css` contains the app styling.

## Code Documentation

Source files use `SECTION:` comments to explain the responsibility of each major block. These comments are meant to make the code easier to scan without repeating what every individual line already says.

When adding new code, follow the same style:

- Add a section comment when introducing a new page, workflow, helper group, or stylesheet area.
- Add a short responsibility comment for non-obvious state, event handlers, parsing, persistence, or browser behavior.
- Keep comments focused on intent and ownership, not literal restatements of simple code.

## Troubleshooting

If dependencies are missing or the app will not start, reinstall:

```bash
npm install
```

If the development server is already running, use the existing browser URL or stop the old process before starting a new one.

If imported questions do not appear in practice, make sure they were added to a bank after validation. Import preview alone does not commit questions to a bank.
