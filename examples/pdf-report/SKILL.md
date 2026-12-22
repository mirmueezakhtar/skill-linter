---
name: pdf-report
description: Builds a PDF report from a CSV file with a title page, a table and a chart. Use when the user wants to turn data into a report they can print or send.
license: MIT
compatibility: Needs Python 3.10 or newer with matplotlib
metadata:
  author: example
  version: "1.0"
---

# PDF report

1. Look at the first rows of the CSV and ask which column goes on the x axis if it is not clear.
2. Run `python scripts/build.py data.csv -o report.pdf`.
3. Open the PDF and check that no text is cut off.

Read [the layout notes](references/layout.md) only when the user asks for a different design.
