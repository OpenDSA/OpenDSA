# Grammar XML file round trips

The shared Grammar Editor controller now reads an empty `<right/>`,
`<right></right>`, or empty CDATA right side as λ. It reads the complete
element text, including split text/CDATA nodes and entity references. Grammar
serialization escapes XML text on both sides of every production. Editing a
loaded cell uses a DOM value property so quotes and spaces are preserved.

Malformed XML, a missing/wrong grammar type, or an incomplete production produces
one error message without replacing the working grammar. A missing `<right>` is
an invalid production; an existing empty `<right>` denotes the empty string.
Valid empty grammars retain an editable blank row.

## Run

Install/use Playwright and Chrome through the existing development environment:

```sh
NODE_PATH=/path/to/node_modules BROWSER_CHANNEL=chrome node tools/regression/grammar-xml-roundtrip-ui.cjs
```

The test creates a temporary loopback server, launches an isolated headless
Chrome context, and aborts external requests. It imports through the real file
input/FileReader, clicks File → Save Grammar, writes the actual download to a
temporary disk file, opens that file in a fresh editor page, saves again, and
compares production text using an independent browser XML parser. Temporary
files and the Playwright-owned browser/server are cleaned up. The host must
allow starting a loopback server and Chrome.

Coverage:

- Self-closing, explicit-empty, and empty-CDATA right sides.
- Ordinary and mixed nullable grammars, an empty grammar, non-S starts,
  multi-symbol left sides, Unicode, and `& < > " '` on production sides.
- Literal entity-looking text, split text/CDATA, and repeat-save stability.
- Editing a loaded right side containing quotes/spaces, then saving/reimporting.
- Eight malformed/wrong-type/incomplete files preserving the existing rules.
- Multiple Grammars navigation and its saved XML wrapper.
- The exercise-XML initialization path using the actual controller and a small
  local XML response fixture; no parser/grader methods are stubbed.

The comparisons establish imported grammar data and downloaded XML content.
They do not certify every parser/transformation or legacy editor copy. The
fixture does not replace a complete textbook exercise or LMS test.

`--baseline` confirms the original empty-RHS exception and invalid special-
character download. To reproduce against the original revision, set
`GRAMMAR_TEST_ROOT` to an unmodified checkout of the base revision while running
the new test runner.
