"""
Builds the made-up exam timetable fixtures in test/fixtures/exams/ (never commit real timetables:
they contain real names). Run from schoolmate-src with: python3 scripts/make-exam-fixtures.py
Needs: pip install xlwt openpyxl python-docx

- mock-day-blocks.xls / .xlsx: the "whole school" layout (day headings, morning and afternoon side by
  side, one row per course, "units in bold print are 11:00 AM-1:00 PM", "(11-1)" notes next to rooms).
- mock-list.xlsx: one exam per row (Date | Time | Unit Code | Unit Title | Venue | Class), real date cells.
- mock-list.docx: the same idea as a Word table.
"""
import datetime
import os

import docx
import openpyxl
import xlwt
from openpyxl.styles import Font

OUT = os.path.join(os.path.dirname(__file__), "..", "test", "fixtures", "exams")
os.makedirs(OUT, exist_ok=True)

AM, PM = "MORNING - 8:30 -10:30 AM", "AFTERNOON- 2:00- 4:00 PM"
HEAD = ["COURSE", "SUBJECT", "INVIGILATORS", "ROOM"]

# (course, (subject, invigilators, room, bold) for the morning or None, same for the afternoon)
DAYS = [
    ("DAY ONE -  MONDAY  18TH JANUARY, 2027", [
        ("DEPARTMENT OF COMPUTING", None, None),
        ("Bsc (IT) Y1 S1", ("UCU 100 Communication Skills", "Achieng / Barasa", "QB1L1 (58)", False), None),
        ("Bsc (Comp) Y1 S1", ("UCU 100 Communication Skills", "Chebet / Duncan", "QB1L2 (68)", False), None),
        ("Bsc (Comp) Y2 S1", None, ("SCS 210 Object Oriented Programming", "Ekirapa / Faith", "QB3L11 (65)", False)),
    ]),
    ("DAY TWO -  TUESDAY   19TH JANUARY, 2027", [
        ("DEPARTMENT OF COMPUTING", None, None),
        ("Bsc (IT) Y1 S1", None, ("SIT 120 Programming Methodology", "Gathoni / Hassan", "QB2L4 (50)", False)),
        ("Bsc (Comp) Y1 S1", ("SCS 111 Discrete Structures", "Imani / Juma", "QB3L8 (11-1)(70)", True),
         ("SCS 113 Computer Organization", "Kamau / Lilian", "QB3L1(70)", False)),
        ("Bsc (Comp) Y2 S1", ("SCS 213 Digital Electronics", "Mwende / Njoroge", "QBX6 (70)", True), None),
    ]),
    ("DAY THREE- WEDNESDAY 20TH JANUARY, 2027", [
        ("DEPARTMENT OF COMPUTING", None, None),
        ("Bsc (IT) Y1 S1", ("SIT 101 Intro to IT", "Ochieng / Pendo", "QB1L1 (58)", False), None),
        ("Bsc (Comp) Y1 S1", ("SCS 112 Intro to Electronics", "Quincy / Rehema", "QB2L9 (60)", True),
         ("SMA110/SMA102 Discrete Maths", "Sang / Tabitha", "QB2L10/11 (B100)", False)),
        ("DEPARTMENT OF MATHEMATICS", None, None),
        ("Bsc (Maths) Y1 S1", ("SMA 110 Discrete Maths", "Umoja / Vera", "LT 1 (120)", False), None),
    ]),
    ("DAY FOUR - THURSDAY 21ST JANUARY, 2027", [
        ("DEPARTMENT OF COMPUTING", None, None),
        ("Bsc (Comp) Y1 S1", None, ("SCS 114 Maths found for Computer", "Wanjiru / Xavier", "QB3L11 (70)", False)),
        ("Bsc (Comp) Y2 S1", None, ("SCS 221 Data Structures", "Yatich / Zawadi", "QB3L2 (65)", False)),
    ]),
]


def day_block_rows():
    """[(row, col, text, bold)] for the whole-school layout."""
    cells, r = [], 0
    cells += [(r, 7, "SECOND DRAFT", True)]
    r += 2
    cells += [(r, 2, "KILIMANI VALLEY UNIVERSITY", True), (r + 1, 2, "UNIVERSITY EXAMINATIONS DRAFT TIMETABLE", True),
              (r + 2, 2, "UNITS IN BOLD PRINT WILL BE TAKEN BETWEEN 11:00 AM AND 1:00 PM", True)]
    r += 4
    for heading, rows in DAYS:
        cells.append((r, 2, heading, True))
        r += 2
        cells += [(r, 2, AM, True), (r, 6, PM, True)]
        r += 1
        cells += [(r, 2 + i, h, True) for i, h in enumerate(HEAD)] + [(r, 6 + i, h, True) for i, h in enumerate(HEAD)]
        r += 1
        for course, am, pm in rows:
            if am is None and pm is None:
                cells.append((r, 2, course, True))
            else:
                cells += [(r, 2, course, False), (r, 6, course, False)]
                for col, ex in ((3, am), (7, pm)):
                    if ex:
                        subject, inv, room, bold = ex
                        cells += [(r, col, subject, bold), (r, col + 1, inv, False), (r, col + 2, room, False)]
            r += 1
        r += 1
    return cells


def write_xls(path, cells):
    wb = xlwt.Workbook()
    sh = wb.add_sheet("Sheet1")
    plain, bold = xlwt.easyxf(""), xlwt.easyxf("font: bold on")
    for r, c, text, b in cells:
        sh.write(r, c, text, bold if b else plain)
    sh.write_merge(1, 1, 2, 9, "")  # a merged (empty) heading area, like the real thing
    wb.save(path)


def write_xlsx(path, cells):
    wb = openpyxl.Workbook()
    sh = wb.active
    sh.title = "Sheet1"
    for r, c, text, b in cells:
        cell = sh.cell(row=r + 1, column=c + 1, value=text)
        if b:
            cell.font = Font(bold=True)
    wb.save(path)


LIST_HEAD = ["DATE", "TIME", "UNIT CODE", "UNIT TITLE", "VENUE", "CLASS"]
LIST_ROWS = [
    (datetime.date(2027, 1, 18), "9:00am - 12:00pm", "BIT 1101", "Introduction to Computing", "Hall A", "BBIT 1.1"),
    (None, "2:00pm - 5:00pm", "BIT 1102", "Discrete Mathematics", "Hall B", "BBIT 1.1"),
    (datetime.date(2027, 1, 19), "9.00-12.00", "BCM 1101", "Communication Skills", "LR 4", "BBIT 1.1"),
    ("20/01/2027", "0900-1200", "BIT 1205", "Web Design", "Lab 2 (40)", "BBIT 1.2"),
]


def write_list_xlsx(path):
    wb = openpyxl.Workbook()
    sh = wb.active
    sh.append(["RIVERSIDE INSTITUTE - END OF TRIMESTER EXAMINATIONS"])
    sh.append([])
    sh.append(LIST_HEAD)
    for row in LIST_ROWS:
        sh.append(list(row))
    for row in sh.iter_rows(min_row=4, max_col=1):
        for cell in row:
            if isinstance(cell.value, datetime.date):
                cell.number_format = "dd-mmm-yy"
    wb.save(path)


def write_list_docx(path):
    d = docx.Document()
    d.add_paragraph("Nyiro Valley University: Examination timetable (made-up)")
    t = d.add_table(rows=1, cols=4)
    for i, h in enumerate(["Date", "Time", "Unit", "Venue"]):
        t.rows[0].cells[i].text = h
    for row in [
        ("Mon 18 Jan 2027", "8:00am-10:00am", "BIT 1101 Introduction to Computing", "Hall A"),
        ("Mon 18 Jan 2027", "11:00am-1:00pm", "BIT 1103 Computer Applications", "Lab 3"),
        ("Wed 20 Jan 2027", "2:00pm-4:00pm", "BCM 1101 Communication Skills", "LR 4"),
    ]:
        cells = t.add_row().cells
        for i, v in enumerate(row):
            cells[i].text = v
    d.save(path)


cells = day_block_rows()
write_xls(os.path.join(OUT, "mock-day-blocks.xls"), cells)
write_xlsx(os.path.join(OUT, "mock-day-blocks.xlsx"), cells)
write_list_xlsx(os.path.join(OUT, "mock-list.xlsx"))
write_list_docx(os.path.join(OUT, "mock-list.docx"))
print("wrote", sorted(os.listdir(OUT)))
