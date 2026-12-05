"""Propose an editable blueprint using a preinstalled local model."""

import argparse
import json
import sys
from pathlib import Path

from .blueprint import build_blueprint, preflight_blueprint
from .core import ValidationError
from .local_generate import local_blueprint_proposer


def main():
    parser = argparse.ArgumentParser(description="Suggest a blueprint with a local Ollama model.")
    parser.add_argument("input", type=Path, help="JSON file containing blueprint requirements")
    parser.add_argument("--model", required=True, help="model already installed on the local runtime")
    args = parser.parse_args()
    try:
        request = json.loads(args.input.read_text(encoding="utf-8"))
        result = build_blueprint(request, lambda payload: local_blueprint_proposer(payload, model=args.model))
        result["preflight"] = preflight_blueprint(result)
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return 0 if result["preflight"]["valid"] else 1
    except (OSError, ValueError, ValidationError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
