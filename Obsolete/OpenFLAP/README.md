# Archived OpenFLAP implementations

The maintained Grammar Editor is `AV/OpenFLAP/grammarEditor.html`, using the
shared `AV/OpenFLAP/grammarEditor.js` controller. Its Convert menu includes
guided transformation and **Transform Grammar Automatically**.

The following older implementations were moved here unchanged for historical
reference, following Professor Shaffer's consolidation request:

| Former location under `AV/OpenFLAP/` | Archived files here |
| --- | --- |
| `grammarEditor_dev.html`, `grammarEditor_dev.js` | Same filenames |
| `grammarEditor_no_interactable_transform.html`, `grammarEditor_no_interactable_transform.js` | Same filenames |
| `grammarEditor_matrix.html`, `GrammarMatrix_dev.js` | Same filenames |

The automatic sequential conversion behavior from the non-interactive variant
is integrated in the maintained controller using the current transformation
helpers. The archived algorithms are not loaded by active editor/exercise pages.
The maintained shared matrix component remains `DataStructures/FLA/GrammarMatrix.js`.

`FLA/` contains the existing legacy FLA archive, moved in full from
`Obsolete/AV/FLA/`. The requested `Obsolete/FLA/` source path did not exist in
this checkout; `Obsolete/AV/FLA/` was its actual location. The OpenFLAP index's
existing Mealy link now points to the moved file.

These are historical source snapshots, not maintained replacement entry points.
Relative resource references inside the archived files are preserved; moving
them does not certify that all historical pages run from the new location.
