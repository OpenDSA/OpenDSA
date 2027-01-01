"""Regression tests for the OpenDSA module heading preprocessor.

Run from the repository root with:
    python tools/regression/test_rst_headings.py
"""

import ast
import contextlib
import io
import os
from pathlib import Path
import re
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ODSA_RST_Module import ODSA_RST_Module


class TestRSTHeadings(unittest.TestCase):
    """Exercise the real module preprocessor using fictional source modules."""

    def render(self, body, headings):
        """Return generated module sections and diagnostics from a local build."""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            rst = root / 'RST' / 'en'
            rst.mkdir(parents=True)
            out = root / 'build'
            out.mkdir()
            source = '.. avmetadata::\n   :author: Synthetic fixture\n\n'
            source += 'Example module\n==============\n\n'
            source += 'Main section\n------------\n\nIntroductory text.\n\n'
            source += body
            (rst / 'example.rst').write_text(source, encoding='utf-8')
            config = SimpleNamespace(
                odsa_dir=str(root) + '/', lang='en', dispModComp=False,
                glob_mod_options={}, build_cmap=False, book_src_dir=str(out) + '/'
            )
            module = {'long_name': 'Example module', 'exercises': {},
                      'sections': {heading: {} for heading in headings}}
            warnings = io.StringIO()
            with patch.dict(os.environ, {'SLIDES': 'no'}), contextlib.redirect_stderr(warnings):
                ODSA_RST_Module(config, 'example', module)
            generated = (out / 'example.rst').read_text(encoding='utf-8')
            sections = re.search(r'window\.ODSA\.SETTINGS\.MODULE_SECTIONS = (\[.*?\]);', generated)
            self.assertIsNotNone(sections)
            return ast.literal_eval(sections.group(1)), warnings.getvalue(), generated

    def test_tilde_subsection(self):
        sections, warnings, _ = self.render(
            'Tilde heading\n~~~~~~~~~~~~~\n\nText.\n', ['Main section', 'Tilde heading'])
        self.assertEqual(sections, ['main-section', 'tilde-heading'])
        self.assertNotIn('not found in module', warnings)

    def test_caret_subsection(self):
        sections, warnings, generated = self.render(
            'Caret heading\n^^^^^^^^^^^^^\n\nText.\n', ['Main section', 'Caret heading'])
        self.assertEqual(sections, ['main-section', 'caret-heading'])
        self.assertNotIn('not found in module', warnings)
        self.assertIn('Caret heading\n^^^^^^^^^^^^^\n', generated)

    def test_nested_tilde_and_caret(self):
        body = ('Subsection\n~~~~~~~~~~\n\nText.\n\n'
                'Deeper heading\n^^^^^^^^^^^^^^\n\nText.\n')
        sections, warnings, generated = self.render(
            body, ['Main section', 'Subsection', 'Deeper heading'])
        self.assertEqual(sections, ['main-section', 'subsection', 'deeper-heading'])
        self.assertNotIn('not found in module', warnings)
        self.assertIn(body, generated)

    def test_caret_transition_is_not_a_heading(self):
        sections, _, generated = self.render(
            'Paragraph.\n\n^^^^\n\nFollowing paragraph.\n', ['Main section'])
        self.assertEqual(sections, ['main-section'])
        self.assertIn('\n^^^^\n', generated)

    def test_tilde_transition_is_not_a_heading(self):
        sections, _, generated = self.render(
            'Paragraph.\n\n~~~~\n\nFollowing paragraph.\n', ['Main section'])
        self.assertEqual(sections, ['main-section'])
        self.assertIn('\n~~~~\n', generated)

    def test_indented_caret_is_not_a_heading(self):
        sections, _, generated = self.render(
            'Literal example::\n\n   Not a heading\n   ^^^^^^^^^^^^^\n', ['Main section'])
        self.assertEqual(sections, ['main-section'])
        self.assertIn('   ^^^^^^^^^^^^^\n', generated)


if __name__ == '__main__':
    unittest.main()
