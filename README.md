# 📓 Notion-like Notes App

A local Flask-based note-taking app with Markdown support and slash commands.

## Setup

```bash
pip install -r requirements.txt
python app.py
```

Then open: **http://127.0.0.1:5000**

## Features

- **Home page** loads automatically on every run
- **Markdown rendering** — write MD, see formatted output
- **Slash commands** — type `/` in the editor to insert blocks
- **Sub-pages** — `/page` creates a new page and inserts a link
- **Sidebar navigation** — all pages listed, click to navigate
- **Auto-save** — Ctrl+S or click Save

## Slash Commands

| Command     | Result            |
|-------------|-------------------|
| `/h1`       | Heading 1         |
| `/h2`       | Heading 2         |
| `/h3`       | Heading 3         |
| `/bullet`   | Bullet list item  |
| `/numbered` | Numbered list     |
| `/quote`    | Blockquote        |
| `/code`     | Code block        |
| `/divider`  | Horizontal rule   |
| `/page`     | New linked page   |

## Project Structure

```
notion-app/
├── app.py               # Flask backend
├── requirements.txt
├── pages/
│   └── Home.md          # Default landing page (and all your pages)
├── static/
│   ├── css/style.css
│   └── js/editor.js
└── templates/
    └── page.html
```
