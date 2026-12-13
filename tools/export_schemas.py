import json
from pathlib import Path

from forgetwin.api import app
from forgetwin.messages import TOPICS

DOCS = Path(__file__).parent.parent / "docs"


def save(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content, indent=2) + "\n")
    print(path.name)


if __name__ == "__main__":
    for model in TOPICS.values():
        save(DOCS / "schemas" / f"{model.__name__}.json", model.model_json_schema())
    save(DOCS / "openapi.json", app.openapi())
