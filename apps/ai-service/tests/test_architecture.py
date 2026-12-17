"""Chặn import ngược tầng khi bổ sung DTO, provider hoặc agent về sau."""

import ast
import sys
from importlib.util import resolve_name
from pathlib import Path

APP = Path(__file__).parents[1] / "app"
PROVIDER_MODULES = {"fastapi", "starlette", "google", "qdrant_client", "sqlalchemy", "aio_pika"}


def imports_in(path: Path) -> list[str]:
    package = ".".join(path.relative_to(APP.parent).with_suffix("").parts[:-1])
    imports = []
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            imports.extend(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            module = node.module or ""
            if node.level:
                module = resolve_name("." * node.level + module, package)
            imports.extend(f"{module}.{alias.name}" for alias in node.names)
    return imports


def test_domain_depends_only_on_domain_and_standard_library() -> None:
    violations = [
        f"{path.relative_to(APP)} imports {module}"
        for path in (APP / "domain").rglob("*.py")
        for module in imports_in(path)
        if not module.startswith("app.domain.")
        and module.split(".")[0] not in sys.stdlib_module_names
    ]
    assert not violations, "\n".join(violations)


def test_application_has_no_transport_or_provider_imports() -> None:
    forbidden = ("app.api", "app.infrastructure", "app.main", "tests")
    violations = [
        f"{path.relative_to(APP)} imports {module}"
        for path in (APP / "application").rglob("*.py")
        for module in imports_in(path)
        if any(module == prefix or module.startswith(prefix + ".") for prefix in forbidden)
        or module.split(".")[0] in PROVIDER_MODULES
    ]
    assert not violations, "\n".join(violations)
