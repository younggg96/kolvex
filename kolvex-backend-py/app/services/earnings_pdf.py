"""Short-lived PDF text reader. Input and output are passed through pipes."""

import io
import resource
import sys


def main():
    resource.setrlimit(resource.RLIMIT_CPU, (4, 5))
    if sys.platform.startswith("linux"):
        limit = 512 * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(sys.stdin.buffer.read(12000000)))
    for page in reader.pages[:8]:
        text = page.extract_text(extraction_mode="layout")
        sys.stdout.buffer.write((text[:20000] + "\n").encode("utf-8"))


if __name__ == "__main__":
    main()
