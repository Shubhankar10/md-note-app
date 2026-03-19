import os
import re
from flask import Flask, render_template, request, jsonify, redirect, url_for
import markdown
from markdown.extensions import fenced_code, tables, nl2br

app = Flask(__name__)

PAGES_DIR = os.path.join(os.path.dirname(__file__), "pages")
os.makedirs(PAGES_DIR, exist_ok=True)


def get_all_pages():
    pages = []
    for fname in sorted(os.listdir(PAGES_DIR)):
        if fname.endswith(".md"):
            name = fname[:-3]
            pages.append(name)
    # Ensure Home is first
    if "Home" in pages:
        pages.remove("Home")
        pages.insert(0, "Home")
    return pages


def read_page(name):
    path = os.path.join(PAGES_DIR, f"{name}.md")
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            return f.read()
    return ""


def write_page(name, content):
    path = os.path.join(PAGES_DIR, f"{name}.md")
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)


def render_md(content):
    extensions = [
        "fenced_code",
        "tables",
        "nl2br",
        "sane_lists",
        "attr_list",
        "md_in_html",
    ]
    return markdown.markdown(content, extensions=extensions)


@app.route("/")
def index():
    return redirect(url_for("page", name="Home"))


@app.route("/page/<name>")
def page(name):
    pages = get_all_pages()
    if name not in pages:
        return redirect(url_for("index"))
    raw = read_page(name)
    rendered = render_md(raw)
    return render_template(
        "page.html",
        page_name=name,
        raw_content=raw,
        rendered_content=rendered,
        pages=pages,
    )


@app.route("/api/save", methods=["POST"])
def save_page():
    data = request.get_json()
    name = data.get("name", "").strip()
    content = data.get("content", "")
    if not name:
        return jsonify({"error": "No page name"}), 400
    write_page(name, content)
    rendered = render_md(content)
    return jsonify({"success": True, "rendered": rendered})


@app.route("/api/new-page", methods=["POST"])
def new_page():
    data = request.get_json()
    name = data.get("name", "").strip()
    # Sanitize
    name = re.sub(r"[^\w\s\-]", "", name).strip()
    name = re.sub(r"\s+", " ", name)
    if not name:
        return jsonify({"error": "Invalid page name"}), 400
    pages = get_all_pages()
    if name not in pages:
        write_page(name, f"# {name}\n\nStart writing here...\n")
    return jsonify({"success": True, "name": name, "url": url_for("page", name=name)})


@app.route("/api/pages")
def list_pages():
    return jsonify(get_all_pages())


@app.route("/api/delete/<name>", methods=["DELETE"])
def delete_page(name):
    if name == "Home":
        return jsonify({"error": "Cannot delete Home"}), 400
    path = os.path.join(PAGES_DIR, f"{name}.md")
    if os.path.exists(path):
        os.remove(path)
    return jsonify({"success": True})


if __name__ == "__main__":
    app.run(debug=True)
