import subprocess
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from qge.pdf_extract import PdfExtractionError, extract_pdf


class PdfExtractionTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.path = Path(self.directory.name) / "book.pdf"
        self.path.write_bytes(b"%PDF-1.4 test")
        self.addCleanup(self.directory.cleanup)

    def fake_run(self, args, **kwargs):
        if args[0] == "pdfinfo":
            return SimpleNamespace(stdout="Pages: 2\n")
        return SimpleNamespace(stdout=(b"A real page contains enough text to check against the original.\f"
                                       b"Another page has sufficient content for the teacher to review.\f"))

    def test_extracts_page_provenance_and_requires_review(self):
        result = extract_pdf(self.path, 1, 2, run=self.fake_run)
        self.assertEqual([c["pdf_page"] for c in result["chunks"]], [1, 2])
        self.assertTrue(result["review_required"])
        self.assertIsNone(result["chunks"][0]["printed_page"])

    def test_rejects_page_overflow_and_scans(self):
        with self.assertRaises(PdfExtractionError):
            extract_pdf(self.path, 1, 3, run=self.fake_run)
        def blank(args, **kwargs):
            return SimpleNamespace(stdout="Pages: 1\n" if args[0] == "pdfinfo" else b"\f")
        with self.assertRaises(PdfExtractionError):
            extract_pdf(self.path, 1, 1, run=blank)

    def test_reports_subprocess_failure(self):
        def broken(*args, **kwargs):
            raise subprocess.TimeoutExpired("pdftotext", 45)
        with self.assertRaises(PdfExtractionError):
            extract_pdf(self.path, 1, 1, run=broken)
