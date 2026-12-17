"""
Builds the made-up exam timetable fixtures in test/fixtures/exams/ (never commit real timetables:
they contain real names). Run from schoolmate-src with: python3 scripts/make-exam-fixtures.py
Needs: pip install xlwt openpyxl python-docx reportlab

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


# ---------------------------------------------------------------- messy mocks


def pdf_table(rows, bold_cells=(), spans=(), widths=None):
    """A reportlab table with drawn borders (the PDF reader rebuilds cells from them)."""
    from reportlab.lib import colors
    from reportlab.platypus import Table, TableStyle

    style = [("GRID", (0, 0), (-1, -1), 0.6, colors.black), ("FONTSIZE", (0, 0), (-1, -1), 7.5), ("VALIGN", (0, 0), (-1, -1), "TOP")]
    style += [("FONTNAME", (c, r), (c, r), "Helvetica-Bold") for r, c in bold_cells]
    style += [("SPAN", a, b) for a, b in spans]
    t = Table(rows, colWidths=widths)
    t.setStyle(TableStyle(style))
    return t


def write_day_blocks_pdf(path):
    """1. The whole-school layout as a PDF, split over 2 pages, with the bold note OUTSIDE the table."""
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate

    ss = getSampleStyleSheet()
    story = [Paragraph("KILIMANI VALLEY UNIVERSITY - EXAMINATIONS DRAFT TIMETABLE", ss["Title"]),
             Paragraph("<b>NB: UNITS IN BOLD PRINT WILL BE TAKEN BETWEEN 11:00 AM AND 1:00 PM</b>", ss["Normal"])]
    widths = [70, 150, 70, 70, 150, 70]

    def page(days):
        rows, bold, spans = [], [], []
        for heading, entries in days:
            rows.append([heading, "", "", "", "", ""])
            spans.append(((0, len(rows) - 1), (5, len(rows) - 1)))
            rows.append(["MORNING - 8:30 -10:30 AM", "", "", "AFTERNOON- 2:00- 4:00 PM", "", ""])
            spans += [((0, len(rows) - 1), (2, len(rows) - 1)), ((3, len(rows) - 1), (5, len(rows) - 1))]
            rows.append(["COURSE", "SUBJECT", "ROOM", "COURSE", "SUBJECT", "ROOM"])
            for course, am, pm in entries:
                if am is None and pm is None:
                    rows.append([course, "", "", "", "", ""])
                    spans.append(((0, len(rows) - 1), (5, len(rows) - 1)))
                    continue
                row = [course, "", "", course, "", ""]
                for base, ex in ((1, am), (4, pm)):
                    if ex:
                        row[base], row[base + 1] = ex[0], ex[2]
                        if ex[3]:
                            bold.append((len(rows), base))
                rows.append(row)
        return pdf_table(rows, bold, spans, widths)

    story += [page(DAYS[:2]), PageBreak(), page(DAYS[2:])]
    SimpleDocTemplate(path, pagesize=landscape(A4)).build(story)


def tidy_sheet(sh, widths):
    """Column widths, wrapped text and thin borders, like a real timetable sheet."""
    from openpyxl.styles import Alignment, Border, Side
    from openpyxl.utils import get_column_letter
    thin = Side(style="thin", color="000000")
    sh.page_setup.orientation = "landscape"
    sh.sheet_properties.pageSetUpPr.fitToPage = True
    sh.page_setup.fitToWidth, sh.page_setup.fitToHeight = 1, 0
    for i, w in enumerate(widths, start=1):
        sh.column_dimensions[get_column_letter(i)].width = w
    for row in sh.iter_rows():
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical="top")
            if c.row >= 3:
                c.border = Border(left=thin, right=thin, top=thin, bottom=thin)


def write_days_down_xlsx(path):
    """2. Days down the side, sessions across the top. No course column: "BBIT 1.1:" labels inside cells,
    several units per cell (new lines or ";"), rooms in brackets."""
    wb = openpyxl.Workbook()
    sh = wb.active
    sh.append(["LAKESIDE COLLEGE - END OF SEMESTER EXAMINATIONS"])
    sh.append([])
    sh.append(["DAY / DATE", "8:00 - 10:00 AM", "11:00 AM - 1:00 PM", "2:00 - 4:00 PM"])
    sh.append(["Mon 18/01/2027", "BBIT 1.1: BIT 1101 Intro to Computing (Hall A)\nBBIT 2.1: BIT 2105 Databases (Hall B)", "BBIT 1.1: BCM 1101 Communication Skills (LR 4)", None])
    sh.append(["Tue 19/01/2027", None, "BBIT 1.1: BIT 1102 Discrete Maths (Hall A); BBIT 2.1: BIT 2101 Networks (Lab 2)", "BBIT 1.1: BIT 1104 Statistics (Hall C)"])
    sh.append(["Wed 20/01/2027", "BBIT 2.1: BIT 2103 Systems Analysis (Hall B)", None, "BBIT 1.1: BIT 1103 Computer Applications (Lab 3)"])
    for row in sh.iter_rows(min_row=3, max_row=3):
        for c in row:
            c.font = Font(bold=True)
    tidy_sheet(sh, [18, 42, 42, 42])
    wb.save(path)


def write_messy_list_xlsx(path):
    """3. A list with merged date cells, a "Session" column explained by a legend line, times like
    "9.00 a.m. – 12.00 noon", two different exams in one cell, and group rooms."""
    wb = openpyxl.Workbook()
    sh = wb.active
    sh.append(["SUNRISE UNIVERSITY - DECEMBER 2026 / JANUARY 2027 EXAMINATIONS"])
    sh.append(["Session 1: 8.30 a.m. - 10.30 a.m.    Session 2: 11.00 a.m. - 1.00 p.m.    Session 3: 2.00 p.m. - 4.00 p.m."])
    sh.append([])
    sh.append(["DATE", "SESSION", "UNIT CODE & TITLE", "VENUE", "CLASS"])
    rows = [
        ("Monday 18th January 2027", "Session 1", "DIT 101 Computer Fundamentals", "Grp A: LT1, Grp B: LT2", "DIT Y1"),
        (None, "2", "DIT 102 Programming I / DIT 106 Office Tools", "Lab 1", "DIT Y1"),
        (None, "Session 3", "DCM 101 Communication Skills", "Main Hall", "DIT Y1"),
        ("19.01.2027", "9.00 a.m. – 12.00 noon", "DIT 103 Maths for IT", "LT3", "DIT Y1"),
        ("Wednesday 20th January 2027", "Session 2", "DIT 104 Networking Basics", "Lab 2", "DIT Y1"),
        (None, "Session 1", "DIT 201 Databases", "Lab 1", "DIT Y2"),
    ]
    for r in rows:
        sh.append(list(r))
    sh.merge_cells("A5:A7")  # Monday covers three rows
    sh.merge_cells("A9:A10")  # Wednesday covers two
    tidy_sheet(sh, [28, 22, 44, 24, 10])
    wb.save(path)


def write_list_pdf(path):
    """4. A list that runs over 2 pages: the header repeats and a date carries over the page break."""
    from reportlab.lib.pagesizes import A4
    from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate
    from reportlab.lib.styles import getSampleStyleSheet

    head = ["Date", "Time", "Course Code", "Course Title", "Venue"]
    p1 = [head, ["18/01/2027", "8:00-10:00am", "HRM 1101", "Principles of Management", "Hall 1"],
          ["", "11:00am-1:00pm", "HRM 1102", "Business Mathematics", "Hall 2"]]
    p2 = [head, ["", "2:00-4:00pm", "HRM 1103", "Communication Skills", "Hall 1"],
          ["19/01/2027", "8:00-10:00am", "HRM 1104", "Introduction to Economics", "Hall 3"]]
    ss = getSampleStyleSheet()
    story = [Paragraph("Eastgate Business School - Examination Timetable", ss["Title"]),
             pdf_table(p1, [(0, c) for c in range(5)]), PageBreak(), pdf_table(p2, [(0, c) for c in range(5)])]
    SimpleDocTemplate(path, pagesize=A4).build(story)


def write_days_down_docx(path):
    """5. Word, days down the side, sessions as "Morning (9:00am - 12:00pm)", one exam per line in a cell,
    rooms after a dash."""
    d = docx.Document()
    d.add_paragraph("Highridge University - Examinations (made-up)")
    t = d.add_table(rows=1, cols=3)
    for i, h in enumerate(["Day", "Morning (9:00am - 12:00pm)", "Afternoon (2:00pm - 5:00pm)"]):
        t.rows[0].cells[i].text = h
    for day, am, pm in [
        ("Monday 18 January 2027", ["ACC 101 Financial Accounting – Hall A", "ECO 101 Microeconomics – Hall B"], ["MKT 101 Principles of Marketing – LT 2"]),
        ("Tuesday 19 January 2027", [], ["ACC 102 Cost Accounting – Hall A"]),
    ]:
        cells = t.add_row().cells
        cells[0].text = day
        for cell, lines in ((cells[1], am), (cells[2], pm)):
            for i, line in enumerate(lines):
                (cell.paragraphs[0] if i == 0 else cell.add_paragraph()).text = line
    d.save(path)


def write_quirks_xlsx(path):
    """6. Quirks found in a real whole-school sheet (reproduced with made-up data): a code typed in lowercase,
    an exam with no code, a room with a cut-off bracket, a number-only bracket in a name, one course typed
    two ways, and the same exam listed twice."""
    wb = openpyxl.Workbook()
    sh = wb.active
    rows = [
        (2, "NOTE: UNITS IN BOLD PRINT WILL BE TAKEN BETWEEN 11:00 AM AND 1:00 PM"),
    ]
    sh.cell(row=1, column=3, value="RIVERBEND UNIVERSITY - EXAMINATIONS DRAFT TIMETABLE")
    sh.cell(row=2, column=3, value=rows[0][1])
    sh.cell(row=4, column=3, value="DAY ONE - MONDAY 18TH JANUARY, 2027")
    sh.cell(row=6, column=3, value="MORNING - 8:30 -10:30 AM")
    sh.cell(row=6, column=7, value="AFTERNOON- 2:00- 4:00 PM")
    for i, h in enumerate(HEAD + HEAD):
        sh.cell(row=7, column=3 + i, value=h)
    data = [
        ("Bsc (Comp) Y2 S1", ("Bcs 207 Web Development", "Odhiambo / Pili", "QB1L5/6 (40)"), None),
        ("B. Com Y3 S1", None, ("Entrepreneurship Skills", "Rotich / Sila", "QB2L1/2/3 (120)")),
        ("Bsc (Nutrition) Y2 S1", ("HFX 244 Primary Healthcare", "Tumaini / Usawa", "QDB 102 (10"), None),
        ("Bsc (Agric) Y3 S1", None, ("AEX 301 (341) Agric Extension", "Vuguza / Wairimu", "S TENT (B90)")),
        ("Bach of Arts (E)Y4 S1", ("AKX 401 Second Language Learning", "Xiao / Yego", "QBF6 (180)"), None),
        ("Bach of Arts(E) Y4 S1", None, ("AEX 400 Literary Theory", "Zuri / Abdi", "QBF6 (B200)")),
        ("Bach of Arts (E)Y4 S1", ("AKX 401 Second Language Learning", "Xiao / Yego", "QBF6 (180)"), None),
    ]
    r = 8
    for course, am, pm in data:
        sh.cell(row=r, column=3, value=course)
        sh.cell(row=r, column=7, value=course)
        for col, ex in ((4, am), (8, pm)):
            if ex:
                for k, v in enumerate(ex):
                    sh.cell(row=r, column=col + k, value=v)
        r += 1
    wb.save(path)


def write_rooms_down_pdf(path):
    """7. Rooms down the side, sessions across ("8:30 AM→10:30AM", with real arrows), one block per day,
    the ROOM header repeated after a page break in the middle of a day. Each cell lists exams as
    "UNIT 123-SECTION-CLASS (count)": no unit names, students know their class code (EB1B, AB5...).
    Also: one exam split over several rooms and sections, class lists ("AB1/CB1/EB1B"), a 5-digit code,
    a cross-listed unit, a subject-combination tag ("-BIO-"), and a group label ("F4(H)")."""
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate

    pdfmetrics.registerFont(TTFont("DejaVu", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
    ss = getSampleStyleSheet()
    head = ["ROOM", "8:30 AM→10:30AM", "11:30 AM→1:30PM", "2:30 PM→4:30PM"]

    from reportlab.lib.styles import ParagraphStyle
    cell_style = ParagraphStyle("cell", fontName="DejaVu", fontSize=7.5, leading=9)

    def table(rows):
        # Paragraphs wrap inside their cell, like a real exported timetable.
        wrapped = [[Paragraph(c.replace("\n", "<br/>"), cell_style) if c else "" for c in r] for r in rows]
        spans = [((0, i), (3, i)) for i, r in enumerate(rows) if r[0].endswith("/2027")]
        return pdf_table(wrapped, spans=spans, widths=[70, 150, 150, 150])

    day1a = [["MONDAY 11/01/2027", "", "", ""], head,
             ["LH 001\n(80)", "COSC 103-A-EB1B (60), MATH 110-CB4A (20)", "STAT 201-EB1B (80)", "EDUC 203-A-AB5 (80)"],
             ["LH 002\n(80)", "COSC 103-B-EB1B (80)", "STAT 201-EB1B (40)", "EDUC 203-B-AB5 (70)"]]
    day1b = [head,
             ["SCI 101\n(120)", "ENGL 101-AB1/CB1/EB1B\n(95)", "", "COMS 101-F4(H)(120), COMS 101-N(60)"],
             ["HALL A", "PHIL 104-C-BPLM (300), PHIL 104-D-\nEB1B (120)", "", ""]]
    day2 = [["TUESDAY 12/01/2027", "", "", ""], head,
            ["LH 001\n(80)", "CDEV 00100-CC5 (3)", "COSC 210-EB1B (80)", ""],
            ["LH 002\n(80)", "", "COSC 210-EB1B (40), BCOM 221/BCOM 220-A-BPLM (43)", "PHYS 161-BIO-B-EB1B (50)"]]
    story = [Paragraph("Kilimani Hills University - January 2027 Examinations Timetable (made-up)", ss["Title"]),
             table(day1a), PageBreak(), table(day1b), PageBreak(), table(day2)]
    SimpleDocTemplate(path, pagesize=A4).build(story)


write_day_blocks_pdf(os.path.join(OUT, "messy-day-blocks.pdf"))
write_rooms_down_pdf(os.path.join(OUT, "messy-rooms-down.pdf"))
write_quirks_xlsx(os.path.join(OUT, "messy-quirks.xlsx"))
write_days_down_xlsx(os.path.join(OUT, "messy-days-down.xlsx"))
write_messy_list_xlsx(os.path.join(OUT, "messy-list.xlsx"))
write_list_pdf(os.path.join(OUT, "messy-list-2pages.pdf"))
write_days_down_docx(os.path.join(OUT, "messy-days-down.docx"))

cells = day_block_rows()
write_xls(os.path.join(OUT, "mock-day-blocks.xls"), cells)
write_xlsx(os.path.join(OUT, "mock-day-blocks.xlsx"), cells)
write_list_xlsx(os.path.join(OUT, "mock-list.xlsx"))
write_list_docx(os.path.join(OUT, "mock-list.docx"))
print("wrote", sorted(os.listdir(OUT)))
