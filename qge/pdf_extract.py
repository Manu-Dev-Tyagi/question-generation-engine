"""Extract text from a bounded range of a text-based PDF using Poppler."""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

MAX_PDF_BYTES = 25 * 1024 * 1024
MAX_PAGES = 50
PARSER_VERSION = "poppler-layout-v1"


class PdfExtractionError(ValueError):
    """The source could not be safely extracted for review."""


def extract_pdf(path, first_page, last_page, *, run=subprocess.run):
    """Return page-aligned passages requiring human source verification."""
    path = Path(path)
    if type(first_page) is not int or type(last_page) is not int or first_page < 1 or last_page < first_page or last_page - first_page + 1 > MAX_PAGES:
        raise PdfExtractionError("Choose a valid range of at most 50 PDF pages.")
    if not path.is_file() or path.stat().st_size > MAX_PDF_BYTES:
        raise PdfExtractionError("Choose a PDF file no larger than 25 MB.")
    try:
        with path.open("rb") as stream:
            if stream.read(5) != b"%PDF-":
                raise PdfExtractionError("The selected file is not a PDF.")
        info = run(["pdfinfo", str(path)], capture_output=True, text=True, timeout=20, check=True)
        match = re.search(r"^Pages:\s+(\d+)\s*$", info.stdout, re.MULTILINE)
        if not match or last_page > int(match.group(1)):
            raise PdfExtractionError("The requested range exceeds the PDF page count.")
        result = run(["pdftotext", "-f", str(first_page), "-l", str(last_page), "-layout", "-enc", "UTF-8", str(path), "-"],
                     capture_output=True, timeout=45, check=True)
        pages = result.stdout.decode("utf-8").split("\f")
    except (OSError, subprocess.SubprocessError, UnicodeError) as exc:
        raise PdfExtractionError("PDF extraction failed; check Poppler and the file.") from exc
    expected = last_page - first_page + 1
    if len(pages) == expected + 1 and not pages[-1].strip():
        pages.pop()
    if len(pages) != expected:
        raise PdfExtractionError("The extracted page count did not match the requested range.")
    chunks = []
    for index, text in enumerate(pages, first_page):
        text = text.strip()
        if len(text) < 40:
            raise PdfExtractionError(f"PDF page {index} has too little text; scanned pages need OCR and are unsupported.")
        if len(text) > 10000:
            raise PdfExtractionError(f"PDF page {index} exceeds the 10,000-character limit.")
        chunks.append({"content": text, "pdf_page": index, "printed_page": None})
    return {"format": "qge-source-v1", "title": path.stem, "parser_version": PARSER_VERSION,
            "review_required": True, "chunks": chunks}


def main():
    parser = argparse.ArgumentParser(description="Extract text-based PDF pages for teacher review.")
    parser.add_argument("pdf", type=Path)
    parser.add_argument("--first-page", type=int, required=True)
    parser.add_argument("--last-page", type=int, required=True)
    args = parser.parse_args()
    try:
        result = extract_pdf(args.pdf, args.first_page, args.last_page)
    except PdfExtractionError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
