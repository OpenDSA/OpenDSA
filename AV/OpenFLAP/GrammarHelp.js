/* Shared instructions for the grammar editor and grammar construction exercises. */
document.getElementById('content').innerHTML = `
<h1>Grammar Editor Help</h1>
<h2>Enter and edit productions</h2>
<p>Click the left or right cell of a production to edit it. The middle arrow is not editable.
Use uppercase letters for variables and enter the right side without the arrow.
Tab and Shift+Tab move between editable cells and save your input.</p>
<p>For an empty production, leave the right cell blank and click outside it; it is displayed as λ.
Click Add Row (under Edit in the standalone editor) to append a row and focus its left cell.</p>
<h2>Editing modes</h2>
<p>Edit Grammar is selected by default. Click Delete Row to select deletion mode, then click one row.
After deleting or cancelling the confirmation, the editor returns to Edit Grammar.
Click Delete Row again, or Edit Grammar, to cancel deletion mode without deleting a row.
The selected mode button is highlighted and marked with a check.</p>
<h2>Settings and help</h2>
<p>The settings gear is at the upper-right of the grammar workspace. When narration is available, its Sound button is immediately to the left of settings. Open Help in a separate page
while keeping your grammar open.</p>
<h2>Standalone editor</h2>
<p>Use File → Open Grammar to load a JFLAP .jff file and File → Save Grammar to download your grammar.
Input provides single and multiple Brute Force Parse, User Control Parse, LL(1), SLR(1), and CYK parsing.
Test identifies the grammar type. Convert provides grammar transformations and automaton conversions.</p>
<h2>Automatic grammar conversion</h2>
<p>Convert → Transform Grammar Automatically removes nullable, unit and useless productions,
then converts a context-free grammar to Chomsky Normal Form. The result replaces the editable
grammar. Restore Original Grammar returns to the grammar before conversion. You can also save
the result or use it with the parsing tools. The empty string is retained when it belongs to the
original language; a new start variable is used when needed.</p>
<p>Use single uppercase letters for variables. If a grammar is unsupported or exceeds a conversion
limit, the original grammar is kept. Transform Grammar continues to provide the guided workflow.</p>
<h2>Grammar construction exercises</h2>
<p>Follow the exercise's language and grammar-type requirements. Grade tests your grammar;
results appear below the workspace. Show Test Cases lists available tests; some tests may be hidden.
Reset starts the exercise again. These exercise controls differ from the standalone editor menus.</p>
`;
