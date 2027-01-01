# Automatic grammar transformation and editor consolidation

## Using the maintained editor

Open `AV/OpenFLAP/grammarEditor.html`. Enter or import a context-free grammar,
then choose **Convert → Transform Grammar Automatically**. The command runs
nullable, unit and useless-production removal in sequence, then converts to CNF.
It uses the maintained helpers in `grammarEditor.js`, rather than loading an old
editor/controller alongside the current one.

The converted rules replace the editable grammar. **Restore Original Grammar**
returns to the rules before conversion, including a pending cell edit. Repeating
conversion on an already converted grammar does not discard that snapshot.
Opening another file, clearing the grammar, entering a different workflow,
switching exercises or resetting an exercise clears the snapshot. This is one
conversion restore point, not a general editing history.

Use **File → Save Grammar** to download the result, or **Input → CYK Parse** to
test the converted grammar. **Convert → Transform Grammar** still opens the
existing guided workflow.

Variables must be single uppercase A–Z letters. A right side is a string of
single-character symbols, or `λ`/an empty cell for the empty string. The first
rule's left side determines the start variable. A new start variable is introduced
when the start occurs on a right side. Empty-string membership is preserved by
a start-to-`λ` rule, even though intermediate nullable removal excludes empty
rules. Temporary CNF variable names are renamed as whole tokens. An empty
language produces an empty editable table with an explanatory message.

Conversion refuses more than 128 input productions, more than 2,048 total RHS
characters, an estimated nullable expansion above 10,000, exhausted A–Z names,
unsupported symbols, or a helper iteration limit (500). Limits/errors leave the
working grammar intact. The nullable estimate is conservative and can refuse
an input whose deduplicated output would be smaller. These are conversion limits,
unrelated to derivation-exercise search depth or grading.

## Exercise availability

The standalone editor enables the command by default. A host can disable it:

```html
<body data-allow-automatic-transform="false">
```

Grammar **construction** exercises (`h1#grammarexercise`) disable it by default.
An author can explicitly enable it on the actual outer exercise page:

```html
<body data-allow-automatic-transform="true">
```

For example, put the attribute on the body of `GramIntro3str.html`, not on the
fragment loaded from `GrammarExTemplate.html`. No existing exercise is opted in
by this change. The command guard enforces the same policy as the displayed
controls. Existing language/type grading is retained; converting an answer does
not itself award credit.

Guided **transformation** exercises use a separate matrix and grade the student's
transformation steps. They keep their current workflow; this attribute does not
enable automatic replacement in those exercises. Integrating automatic help
with their step grader would require a separate grading design.

## Archive migration

Six retired editor/prototype files moved from `AV/OpenFLAP/` to
`Obsolete/OpenFLAP/`: `grammarEditor_dev.html/js`,
`grammarEditor_no_interactable_transform.html/js`, `grammarEditor_matrix.html`
and `GrammarMatrix_dev.js`. The maintained `DataStructures/FLA/GrammarMatrix.js`
remains in place for exercises and textbook frame sets.

The existing 172-file archive was located at `Obsolete/AV/FLA`, not
`Obsolete/FLA`. It moved in full to `Obsolete/OpenFLAP/FLA`. The existing Mealy
link on the OpenFLAP index points to the new location. Archived files retain
their original bytes and historical resource references; they are not maintained
standalone entry points. See `Obsolete/OpenFLAP/README.md`.

## Checks

Run from the repository root with Node and Playwright available:

```sh
node tools/regression/grammar-auto-transform.cjs .
BROWSER_CHANNEL=chrome node tools/regression/grammar-auto-transform-ui.cjs .
node tools/regression/grammar-editor-archive.cjs .
node tools/regression/grammar-nullable.cjs .
node tools/regression/grammar-unit-undefined.cjs .
node tools/regression/grammar-useless-start.cjs .
BROWSER_CHANNEL=chrome node tools/regression/grammar-cnf-export-ui.cjs
BROWSER_CHANNEL=chrome node tools/regression/grammar-initialization.cjs .
```

The pure conversion test compares bounded language enumeration for 15 grammars,
checks CNF shape/start-variable rules, input preservation and rejected limits.
This is regression evidence, not a proof of equivalence for every CFG.

The browser test uses real file input, menus, downloads, save/reopen, CYK and
exercise grading. It covers nullable recursion, restore, repeated conversion,
pending edits, policy enable/disable and Reset. Only the test server injects
exercise policy fixtures; production pages have no query-string policy bypass.
All requests are confined to a private loopback server. No live LMS or archived
editor runtime is certified by these tests.
