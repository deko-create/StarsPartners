from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from PIL import Image


ROOT = Path('/Users/denyskozyr/qa-assistant')
SHOTS = ROOT / 'output' / 'playwright'
OUT = ROOT / 'A2E_AI_Full_QA_Report.docx'


BUGS = [
    {
        'id': 'BUG-01',
        'title': 'Зображення 100 x 100 px приймається всупереч мінімуму 240 px',
        'severity': 'Medium',
        'area': 'Reference Images',
        'precondition': 'Користувач авторизований; у блоці Reference Images є вільний слот.',
        'steps': [
            'Натиснути Add More.',
            'Вибрати валідний PNG розміром 100 x 100 px.',
            'Дочекатися завершення завантаження.',
        ],
        'expected': 'Файл відхилено. Користувач бачить повідомлення про допустимий розмір 240-6000 px.',
        'actual': 'Файл успішно додано як референс номер 2; доступні Preview та Remove.',
        'impact': 'Некоректний вхідний файл може спричинити помилку бекенду, зайву витрату кредитів або неочікувано низьку якість результату.',
        'images': [('07_too_small_accepted.png', 'Фактичний результат: файл too_small.png прийнято як другий референс.')],
    },
    {
        'id': 'BUG-02',
        'title': 'History перекриває клікабельну область Add More',
        'severity': 'Medium',
        'area': 'Reference Images UI',
        'precondition': 'Додано один reference image.',
        'steps': [
            'Навести курсор на картку Add More.',
            'Натиснути на центр картки або текст Add More.',
        ],
        'expected': 'File picker відкривається після натискання в будь-якій частині картки Add More.',
        'actual': 'Елемент History перехоплює pointer event. File picker відкривається лише через окрему іконку плюс.',
        'impact': 'Користувач може вирішити, що додавання другого референсу не працює.',
        'images': [('06_add_more_overlap.png', 'Фактичний результат: кнопка History візуально перекриває область Add More.')],
    },
    {
        'id': 'BUG-03',
        'title': 'Непідтримуваний файл відхиляється без повідомлення',
        'severity': 'Low',
        'area': 'Upload validation',
        'precondition': 'Користувач авторизований; є вільний слот reference image.',
        'steps': [
            'Натиснути Add More.',
            'Вибрати файл з розширенням TXT.',
            'Перевірити стан форми після закриття file picker.',
        ],
        'expected': 'Файл не додається; показано inline error або toast із підтримуваними форматами JPG, PNG, WEBP.',
        'actual': 'Файл не додається, але повідомлення про причину відсутнє.',
        'impact': 'Користувач не розуміє, чи сталася помилка, і не знає, як її виправити.',
        'images': [('04_configured_with_reference.png', 'Стан форми після upload-перевірок: валідаційне повідомлення відсутнє.')],
    },
    {
        'id': 'BUG-04',
        'title': 'Вбудований Guide не відповідає поточному продукту',
        'severity': 'Medium',
        'area': 'Documentation',
        'precondition': 'Сторінка Text to Image відкрита.',
        'steps': [
            'Відкрити вкладку Guide.',
            'Переглянути Basic Usage та Model Information.',
            'Порівняти текст зі списком моделей і доступними параметрами у формі.',
        ],
        'expected': 'Guide містить актуальні назви моделей, доступні параметри та назву вкладки результатів.',
        'actual': 'Guide описує Seedream V4 та 4K. Dropdown містить Seedream 4.5, 5.0, 5.0 Pro, 5.5 та інші моделі. Guide використовує My Results, а вкладка має назву My Result.',
        'impact': 'Користувач обирає модель і план на основі застарілої інформації.',
        'images': [
            ('08_outdated_guide.png', 'Guide містить Seedream V4 і згадку про 4K.'),
            ('03_model_list.png', 'Поточний список моделей у продукті.'),
        ],
    },
    {
        'id': 'BUG-05',
        'title': 'Paid only моделі не позначені у списку',
        'severity': 'Medium',
        'area': 'Model selection',
        'precondition': 'Користувач має free account.',
        'steps': [
            'Відкрити список Model.',
            'Переглянути доступні options.',
            'Вибрати Seedream 5.5.',
        ],
        'expected': 'Недоступні моделі мають lock, Paid badge або disabled state до вибору.',
        'actual': 'Усі options виглядають доступними. Лише після вибору з’являється Paid User Only; вибір повертається до A2E.AI.',
        'impact': 'Непрозоре обмеження перериває основний сценарій та створює зайві дії.',
        'images': [('03_model_list.png', 'Список моделей без позначок Paid або lock.')],
    },
    {
        'id': 'BUG-06',
        'title': 'Текст credit modal некоректний для балансу 0',
        'severity': 'Low',
        'area': 'Credits UX',
        'precondition': 'Баланс дорівнює 0; форма генерації валідна.',
        'steps': [
            'Заповнити prompt та обрати валідні параметри.',
            'Натиснути Generate.',
        ],
        'expected': 'Повідомлення прямо вказує, що кредити закінчилися, та показує required/current balance.',
        'actual': 'Модальне вікно каже running out і almost out, хоча баланс дорівнює 0.',
        'impact': 'Текст суперечить фактичному стану акаунта та не пояснює дефіцит кредитів.',
        'images': [('05_zero_credits_modal.png', 'Баланс 0 і модальне вікно з формулюванням almost out of credits.')],
    },
]


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn('w:shd'))
    if shd is None:
        shd = OxmlElement('w:shd')
        tc_pr.append(shd)
    shd.set(qn('w:fill'), fill)


def set_cell_margins(cell, top=110, start=130, bottom=110, end=130):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in('w:tcMar')
    if tc_mar is None:
        tc_mar = OxmlElement('w:tcMar')
        tc_pr.append(tc_mar)
    for name, value in [('top', top), ('start', start), ('bottom', bottom), ('end', end)]:
        node = tc_mar.find(qn(f'w:{name}'))
        if node is None:
            node = OxmlElement(f'w:{name}')
            tc_mar.append(node)
        node.set(qn('w:w'), str(value))
        node.set(qn('w:type'), 'dxa')


def set_repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement('w:tblHeader')
    tbl_header.set(qn('w:val'), 'true')
    tr_pr.append(tbl_header)


def set_table_borders_and_layout(table):
    tbl_pr = table._tbl.tblPr
    layout = tbl_pr.find(qn('w:tblLayout'))
    if layout is None:
        layout = OxmlElement('w:tblLayout')
        tbl_pr.append(layout)
    layout.set(qn('w:type'), 'fixed')
    borders = tbl_pr.find(qn('w:tblBorders'))
    if borders is None:
        borders = OxmlElement('w:tblBorders')
        tbl_pr.append(borders)
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        node = borders.find(qn(f'w:{edge}'))
        if node is None:
            node = OxmlElement(f'w:{edge}')
            borders.append(node)
        node.set(qn('w:val'), 'single')
        node.set(qn('w:sz'), '6')
        node.set(qn('w:color'), 'D9D9D9')


def add_page_number(paragraph):
    paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = paragraph.add_run('Сторінка ')
    run.font.size = Pt(9)
    fld_char1 = OxmlElement('w:fldChar')
    fld_char1.set(qn('w:fldCharType'), 'begin')
    instr_text = OxmlElement('w:instrText')
    instr_text.set(qn('xml:space'), 'preserve')
    instr_text.text = ' PAGE '
    fld_char2 = OxmlElement('w:fldChar')
    fld_char2.set(qn('w:fldCharType'), 'end')
    run._r.append(fld_char1)
    run._r.append(instr_text)
    run._r.append(fld_char2)


def add_label_paragraph(doc, label, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(5)
    p.paragraph_format.line_spacing = 1.12
    p.paragraph_format.keep_together = True
    r = p.add_run(label + ': ')
    r.bold = True
    p.add_run(text)
    return p


def add_figure(doc, image_name, caption):
    path = SHOTS / image_name
    with Image.open(path) as image:
        width_px, height_px = image.size
    max_w, max_h = 6.7, 4.8
    ratio = min(max_w / width_px, max_h / height_px)
    width_in = width_px * ratio
    height_in = height_px * ratio
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.space_before = Pt(8)
    p.paragraph_format.space_after = Pt(3)
    picture = p.add_run().add_picture(str(path), width=Inches(width_in), height=Inches(height_in))
    picture._inline.docPr.set('descr', caption)
    picture._inline.docPr.set('title', caption)
    cap = doc.add_paragraph(caption)
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap.paragraph_format.space_after = Pt(8)
    cap.paragraph_format.keep_together = True
    for run in cap.runs:
        run.italic = True
        run.font.size = Pt(9)
        run.font.color.rgb = RGBColor(80, 80, 80)


doc = Document()
section = doc.sections[0]
section.page_width = Inches(8.5)
section.page_height = Inches(11)
section.top_margin = Inches(0.72)
section.bottom_margin = Inches(0.65)
section.left_margin = Inches(0.82)
section.right_margin = Inches(0.82)

styles = doc.styles
normal = styles['Normal']
normal.font.name = 'Arial'
normal._element.rPr.rFonts.set(qn('w:ascii'), 'Arial')
normal._element.rPr.rFonts.set(qn('w:hAnsi'), 'Arial')
normal.font.size = Pt(10.5)
normal.font.color.rgb = RGBColor(0, 0, 0)
normal.paragraph_format.space_after = Pt(6)

for name, size, before, after in [
    ('Title', 26, 0, 18),
    ('Heading 1', 18, 18, 8),
    ('Heading 2', 14, 14, 6),
    ('Heading 3', 11.5, 10, 4),
]:
    style = styles[name]
    style.font.name = 'Arial'
    style._element.rPr.rFonts.set(qn('w:ascii'), 'Arial')
    style._element.rPr.rFonts.set(qn('w:hAnsi'), 'Arial')
    style.font.size = Pt(size)
    style.font.bold = name != 'Title' or True
    style.font.color.rgb = RGBColor(0, 0, 0)
    style.paragraph_format.space_before = Pt(before)
    style.paragraph_format.space_after = Pt(after)
    style.paragraph_format.keep_with_next = True

# Remove the decorative border inherited by some Word/LibreOffice Title styles.
title_ppr = styles['Title']._element.get_or_add_pPr()
title_border = title_ppr.find(qn('w:pBdr'))
if title_border is not None:
    title_ppr.remove(title_border)

footer = section.footer
footer_p = footer.paragraphs[0]
footer_p.text = ''
add_page_number(footer.add_paragraph())

# Flow
doc.add_heading('Флоу генерації зображення', level=1)
flow_intro = doc.add_paragraph(
    'Перевірений маршрут охоплює вхід, налаштування запиту, запуск, перегляд результату та стан нульового балансу.'
)
flow_intro.paragraph_format.space_after = Pt(10)

flow_steps = [
    ('Вхід', 'Авторизація через Google OAuth. Для цього акаунта password login недоступний: продукт просить продовжити через Google.'),
    ('Вибір моделі', 'У dropdown відображаються A2E.AI, A2E.AI V2, A2E.AI V3, Z-image, Seedream 4.5, Seedream 5.0, Seedream 5.0 Pro та Seedream 5.5.'),
    ('Назва та prompt', 'Name можна редагувати. Prompt обов’язковий; без нього Generate disabled. Лічильник показує максимум 2500 символів.'),
    ('Налаштування', 'Для A2E.AI доступні 1080P і 2K; пропорції 1:1, 16:9, 9:16, 4:3, 3:4, 2:3, 3:2; кількість outputs від 1 до 8.'),
    ('Reference images', 'Опційно до 2 файлів. UI заявляє JPG, PNG, WEBP, до 20 MiB і 240-6000 px. Є Preview, Remove та History.'),
    ('Генерація', 'Кнопка показує кредитну вартість. Для A2E.AI 1080P перевірено 10 кредитів за 1 output і 20 за 2; 2K показує 25 кредитів за 1 output.'),
    ('My Result', 'Результати з’являються у My Result. Перевірено preview, prompt, дату, модель, aspect ratio, resolution, Download, Share і batch actions.'),
    ('Кредити закінчилися', 'При балансі 0 Generate не запускає task. Відкривається modal з Maybe Later та Add Credits. Maybe Later закриває modal і зберігає форму.'),
]
for number, (name, description) in enumerate(flow_steps, 1):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Inches(0.28)
    p.paragraph_format.first_line_indent = Inches(-0.28)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_together = True
    lead = p.add_run(f'{number}. {name}. ')
    lead.bold = True
    p.add_run(description)

doc.add_heading('Стани та правила', level=2)
for text in [
    'Empty prompt: Generate disabled; показано Enter a prompt first.',
    'Valid form: Generate enabled; на кнопці видно потрібну кількість кредитів.',
    'Paid restriction: A2E.AI 2K та частина моделей блокуються для free account окремим повідомленням.',
    'Reference upload: максимум 2 файли; після першого reference aspect ratio автоматично змінився з 1:1 на 3:2 без пояснення.',
    'Insufficient credits: task не створюється, показано credit modal; параметри форми зберігаються після Maybe Later.',
    'Result retention: UI повідомляє Result data is only kept for 3 days; картки мають Exp. 3 days.',
    'Обмеження перевірки: на акаунті було 0 кредитів, тому кінцевий стан нової генерації перевірено на 10 наявних результатах.',
]:
    p = doc.add_paragraph(style='List Bullet')
    p.paragraph_format.space_after = Pt(4)
    p.add_run(text)

# Checklist
doc.add_page_break()
doc.add_heading('Чек лист', level=1)
checklist_groups = [
    ('Авторизація', [
        ('x', 'Google sign-in для існуючого акаунта'),
        ('x', 'Відображення email та балансу після входу'),
        ('x', 'Повідомлення для Google-only акаунта при password login'),
        (' ', 'Нова реєстрація та первинне нарахування free credits'),
        (' ', 'Logout, повторний login і відкликання OAuth-сесії'),
    ]),
    ('Модель і prompt', [
        ('x', 'Відкриття списку моделей'),
        ('x', 'Реакція на paid-only модель'),
        ('x', 'Порожній і валідний prompt'),
        ('x', 'Лічильник і заявлений максимум 2500 символів'),
        (' ', '2501 символ, Unicode, emoji, Chinese, лише пробіли та HTML-рядок'),
        (' ', 'Prompt History та Rewrite with AI'),
    ]),
    ('Налаштування', [
        ('x', 'Resolution 1080P і 2K для A2E.AI'),
        ('x', 'Aspect ratios і outputs 1-8'),
        ('x', 'Перерахунок 10, 20 і 25 кредитів'),
        ('x', 'Paid restriction для A2E.AI 2K'),
        ('x', 'Збереження форми після закриття credit modal'),
        (' ', 'Повна матриця параметрів для кожної моделі'),
        (' ', 'Реальна дія Disable face enhancement'),
    ]),
    ('Reference images', [
        ('x', 'Валідний PNG і два reference images'),
        ('x', 'Preview, Remove і максимум 2'),
        ('x', 'Непідтримуваний TXT'),
        ('x', 'PNG 100 x 100 px нижче заявленого мінімуму'),
        (' ', 'Файл понад 20 MiB, понад 6000 px, corrupted JPG і WEBP'),
        (' ', 'Порядок і пріоритет двох references'),
    ]),
    ('Генерація і кредити', [
        ('x', 'Відображення вартості до запуску'),
        ('x', 'Баланс 0: запуск заблоковано, credit modal показано'),
        ('x', 'Maybe Later не веде до оплати та зберігає форму'),
        (' ', 'Успішна нова генерація, progress, queue, retry і cancel'),
        (' ', 'Списання при success, error, cancel і refund'),
        (' ', 'Паралельні запити при граничному балансі'),
    ]),
    ('My Result', [
        ('x', 'Відображення 10 наявних результатів'),
        ('x', 'Preview і metadata'),
        ('x', 'Download, Share, Select All і disabled batch actions'),
        ('x', 'Позначка Exp. 3 days'),
        (' ', 'Фактичний download, share link, delete і restore'),
        (' ', 'Поведінка після 3 днів, empty state, pagination і sort'),
    ]),
]
for group_name, items in checklist_groups:
    if group_name == 'Reference images':
        doc.add_page_break()
    doc.add_heading(group_name, level=2)
    for _mark, text in items:
        p = doc.add_paragraph()
        p.paragraph_format.left_indent = Inches(0.18)
        p.paragraph_format.space_after = Pt(2)
        p.add_run(text)

# Test cases
doc.add_page_break()
doc.add_heading('Тест кейси', level=1)
doc.add_paragraph('Негативні сценарії включено до TC-02, TC-05, TC-09, TC-10, TC-11, TC-12, TC-14 і TC-17.')

test_cases = [
    ('TC-01', 'Google OAuth для існуючого акаунта', 'Вхід успішний; видно акаунт і баланс', 'Email і баланс 0 відображені', 'Pass'),
    ('TC-02', 'Залишити prompt порожнім', 'Generate disabled; причина пояснена', 'Enter a prompt first', 'Pass'),
    ('TC-03', 'A2E.AI, 1080P, 1 output', 'Вартість 10 кредитів', 'Generate 10', 'Pass'),
    ('TC-04', 'Змінити outputs на 2', 'Вартість 20 кредитів', 'Generate 20', 'Pass'),
    ('TC-05', 'A2E.AI, 2K, 1 output на free account', '25 кредитів; paid restriction пояснено', 'Generate 25; toast про paid plan', 'Pass'),
    ('TC-06', 'Відкрити Aspect Ratio', 'Показано всі підтримувані формати', '7 форматів від 1:1 до 3:2', 'Pass'),
    ('TC-07', 'Відкрити Number of Outputs', 'Значення 1-8', 'Значення 1-8', 'Pass'),
    ('TC-08', 'Завантажити валідний PNG', 'Preview, Remove і номер reference', 'Працює', 'Pass'),
    ('TC-09', 'Додати другий reference', 'Файл додається через всю Add More card', 'History перекриває card', 'Fail'),
    ('TC-10', 'Завантажити TXT', 'Файл відхилено з конкретною помилкою', 'Файл мовчки не додано', 'Fail'),
    ('TC-11', 'Завантажити PNG 100 x 100 px', 'Відхилено через мінімум 240 px', 'Файл прийнято', 'Fail'),
    ('TC-12', 'Валідна форма, баланс 0, Generate', 'Task не стартує; чітке повідомлення про 0', 'Старт заблоковано; текст каже almost out', 'Issue'),
    ('TC-13', 'У credit modal натиснути Maybe Later', 'Modal закрита; форма збережена', 'Працює', 'Pass'),
    ('TC-14', 'Вибрати Seedream 5.5 на free account', 'Paid state видно до вибору', 'Paid User Only лише після вибору', 'Issue'),
    ('TC-15', 'Відкрити картку у My Result', 'Preview з prompt і параметрами', 'Metadata та actions показані', 'Pass'),
    ('TC-16', 'Не вибирати картки My Result', 'Batch Download і Delete disabled', 'Disabled', 'Pass'),
    ('TC-17', 'Порівняти Guide з фактичним UI', 'Документація актуальна', 'Seedream V4 і 4K не відповідають UI', 'Fail'),
    ('TC-18', 'Додати reference при ratio 1:1', 'Ratio не змінюється або зміна пояснена', 'Автоматично змінився на 3:2', 'Clarify'),
]

tc_table = doc.add_table(rows=1, cols=5)
tc_table.alignment = WD_TABLE_ALIGNMENT.CENTER
tc_table.autofit = False
set_table_borders_and_layout(tc_table)
tc_widths = [Inches(0.58), Inches(1.75), Inches(1.7), Inches(1.75), Inches(0.72)]
for cell, header, width in zip(tc_table.rows[0].cells, ['ID', 'Сценарій', 'Очікувано', 'Фактично', 'Статус'], tc_widths):
    cell.width = width
    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    set_cell_margins(cell, top=65, bottom=65, start=80, end=80)
    set_cell_shading(cell, '17365D')
    p = cell.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run(header)
    run.bold = True
    run.font.color.rgb = RGBColor(255, 255, 255)
    run.font.size = Pt(8)
set_repeat_table_header(tc_table.rows[0])

for row_index, case in enumerate(test_cases):
    row = tc_table.add_row()
    for col_index, (cell, value, width) in enumerate(zip(row.cells, case, tc_widths)):
        cell.width = width
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_margins(cell, top=45, bottom=45, start=70, end=70)
        if row_index % 2 == 1:
            set_cell_shading(cell, 'EEF3F8')
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER if col_index in (0, 4) else WD_ALIGN_PARAGRAPH.LEFT
        run = p.add_run(value)
        run.font.size = Pt(7.7)
        if col_index == 0:
            run.bold = True

# Bug pages
doc.add_page_break()
doc.add_heading('Баги', level=1)
for index, bug in enumerate(BUGS):
    if index > 0:
        doc.add_page_break()
    id_paragraph = doc.add_paragraph()
    id_paragraph.paragraph_format.space_after = Pt(4)
    id_paragraph.paragraph_format.keep_with_next = True
    id_run = id_paragraph.add_run(bug['id'])
    id_run.font.size = Pt(13)
    id_run.bold = True
    heading = doc.add_paragraph(style='Heading 1')
    heading.paragraph_format.space_before = Pt(0)
    title_run = heading.add_run(bug['title'])
    title_run.font.size = Pt(17)
    title_run.bold = True
    heading.paragraph_format.keep_with_next = True

    meta = doc.add_table(rows=1, cols=3)
    meta.alignment = WD_TABLE_ALIGNMENT.CENTER
    meta.autofit = False
    set_table_borders_and_layout(meta)
    set_repeat_table_header(meta.rows[0])
    for cell, value, width in zip(
        meta.rows[0].cells,
        [f"Severity\n{bug['severity']}", f"Область\n{bug['area']}", 'Статус\nOpen'],
        [Inches(1.55), Inches(3.35), Inches(1.55)],
    ):
        cell.width = width
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_margins(cell, top=120, bottom=120)
        set_cell_shading(cell, 'E8EEF5')
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        first, second = value.split('\n', 1)
        r1 = p.add_run(first + '\n')
        r1.bold = True
        r1.font.size = Pt(9)
        r2 = p.add_run(second)
        r2.font.size = Pt(10)

    add_label_paragraph(doc, 'Передумови', bug['precondition'])
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(2)
    p.add_run('Кроки відтворення').bold = True
    for step_no, step in enumerate(bug['steps'], 1):
        p = doc.add_paragraph()
        p.paragraph_format.left_indent = Inches(0.22)
        p.paragraph_format.first_line_indent = Inches(-0.22)
        p.paragraph_format.space_after = Pt(2)
        p.add_run(f'{step_no}.  {step}')
    add_label_paragraph(doc, 'Очікуваний результат', bug['expected'])
    add_label_paragraph(doc, 'Фактичний результат', bug['actual'])
    add_label_paragraph(doc, 'Вплив', bug['impact'])
    add_label_paragraph(doc, 'Середовище', 'Google Chrome 158.0.0.0, macOS, viewport 1200 x 734, DPR 2')

    for image_name, caption in bug['images']:
        add_figure(doc, image_name, caption)

doc.add_page_break()
doc.add_heading('Що незрозуміло в продукті та питання до розробника', level=1)
developer_questions = [
    'Який точний обсяг free credits для нового користувача, чи мають вони строк дії та чи нараховуються повторно? На існуючому акаунті баланс уже був 0.',
    'Які моделі та resolutions доступні на free і paid plans, і скільки коштує кожна комбінація? У UI немає повної матриці до вибору.',
    'Чи навмисно reference image автоматично змінює aspect ratio на пропорції файлу? Якщо так, яке правило діє для двох references із різними пропорціями?',
    'Для чого використовується поле Name, де воно відображається в My Result, чи має бути унікальним і який має max length?',
    'Exp. 3 days означає рівно 72 години чи календарні дні? Що відбувається з download і share link після expiry?',
    'У який момент списуються кредити та коли вони повертаються при moderation error, timeout, cancel або backend failure?',
    'Чи можна запускати паралельні tasks при балансі, достатньому лише для одного, і чи можливий negative balance?',
    'Що саме робить Disable face enhancement, для яких моделей він доступний і що відбувається, коли обличчя на зображенні відсутнє?',
    'Які semantics у двох reference images: порядок, вага, дублікати та різні aspect ratios?',
    'Чи є watermark та комерційне використання очікуваними для free plan? У наявних результатах видно watermark A2E.',
    'Чи підтримуються 4K і seed для reproducibility, згадані у Guide? Якщо так, для яких моделей і де розміщені ці controls?',
    'Чи повинні upload-validation errors перевірятися на client side, server side або на обох рівнях?',
]
for number, question in enumerate(developer_questions, 1):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Inches(0.28)
    p.paragraph_format.first_line_indent = Inches(-0.28)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_together = True
    p.add_run(f'{number}. {question}')

doc.save(OUT)
print(OUT)
