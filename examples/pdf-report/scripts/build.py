"""Small example script: CSV in, PDF with a table and a bar chart out."""
import argparse
import csv

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.backends.backend_pdf import PdfPages  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("csv")
ap.add_argument("-o", "--output", default="report.pdf")
a = ap.parse_args()

with open(a.csv, newline="", encoding="utf-8") as fh:
    head, *rows = list(csv.reader(fh))

with PdfPages(a.output) as pdf:
    fig, ax = plt.subplots(figsize=(8.27, 11.69))
    ax.axis("off")
    ax.table(cellText=rows[:30], colLabels=head, loc="upper center")
    pdf.savefig(fig)
    fig, ax = plt.subplots(figsize=(8.27, 5))
    ax.bar([r[0] for r in rows], [float(r[1]) for r in rows])
    ax.set_title(head[1])
    pdf.savefig(fig)
