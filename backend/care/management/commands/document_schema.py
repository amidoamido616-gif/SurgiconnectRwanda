from pathlib import Path
from django.apps import apps
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    def handle(self, **kwargs):
        diagram = ["# Database relationships", "", "```mermaid", "erDiagram"]
        dictionary = ["# Application data dictionary", "", "Django field types and declared relationships. Framework-owned tables are omitted."]
        for model in apps.get_app_config("care").get_models():
            name = model.__name__
            dictionary.extend(["", f"## {name} — {model._meta.db_table}", "",
                "| Field | Type | Nullable | Unique | References |", "|---|---|---|---|---|"])
            diagram.append(f"    {name} {{")
            edges = []
            for field in (*model._meta.fields, *model._meta.many_to_many):
                kind = field.get_internal_type()
                target = field.related_model.__name__ if field.is_relation else ""
                if target:
                    cardinality = "}o" if field.many_to_many else ("|o" if field.null else "||")
                    edges.append(f'    {target} {cardinality}--{"o|" if field.unique else "o{"} {name} : {field.name}')
                keys = []
                if field.primary_key:
                    keys.append("PK")
                elif field.unique:
                    keys.append("UK")
                if target and not field.many_to_many:
                    keys.append("FK")
                if not field.many_to_many:
                    diagram.append(f"        {kind} {field.column} {', '.join(keys)}".rstrip())
                dictionary.append(f"| {field.name} | {kind} | {field.null} | {field.unique} | {target} |")
            diagram.extend(["    }", *edges])
        diagram.append("```")
        folder = Path(__file__).resolve().parents[4] / "docs"
        folder.mkdir(exist_ok=True)
        for path, lines in (("dictionary.md",dictionary),("relationships.md",diagram)):
            (folder / path).write_text("\n".join(lines)+"\n",encoding="utf-8")
