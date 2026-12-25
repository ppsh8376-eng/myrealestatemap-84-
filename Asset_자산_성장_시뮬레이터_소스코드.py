import sys
import json
import os
import base64
import urllib.parse
from PyQt5.QtWidgets import (QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout,
                             QLabel, QLineEdit, QTableWidget, QTableWidgetItem, QHeaderView,
                             QPushButton, QFrame, QGridLayout, QItemDelegate, QInputDialog, QMessageBox, QTabWidget)
from PyQt5.QtCore import Qt, QEvent, QTimer
from PyQt5.QtGui import QColor, QFont

BASE_DIR = os.path.dirname(sys.executable) if getattr(sys, 'frozen', False) else os.path.dirname(os.path.abspath(__file__))
CONFIG_FILE = os.path.join(BASE_DIR, "Asset_simulator_config.json")
LEGACY_CONFIG_FILE = os.path.join(BASE_DIR, "asset_simulator_config.json")

def calc_after_tax(gross_income):
    pension = min(gross_income, 77880000) * 0.045
    health = gross_income * 0.03545
    long_term_care = health * 0.1295
    employment = gross_income * 0.009
    
    deductions = pension + health + long_term_care + employment
    taxable_income = gross_income - deductions
    
    if taxable_income <= 14000000:
        income_tax = taxable_income * 0.06
    elif taxable_income <= 50000000:
        income_tax = 840000 + (taxable_income - 14000000) * 0.15
    elif taxable_income <= 88000000:
        income_tax = 6240000 + (taxable_income - 50000000) * 0.24
    elif taxable_income <= 150000000:
        income_tax = 15360000 + (taxable_income - 88000000) * 0.35
    elif taxable_income <= 300000000:
        income_tax = 37060000 + (taxable_income - 150000000) * 0.38
    elif taxable_income <= 500000000:
        income_tax = 94060000 + (taxable_income - 300000000) * 0.40
    elif taxable_income <= 1000000000:
        income_tax = 174060000 + (taxable_income - 500000000) * 0.42
    else:
        income_tax = 384060000 + (taxable_income - 1000000000) * 0.45
        
    local_tax = income_tax * 0.1
    
    total_tax_and_ins = deductions + income_tax + local_tax
    return max(0, gross_income - total_tax_and_ins)


class SimulatorApp(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("자산 성장 시뮬레이터 Rev 1.30")
        self.resize(1720, 960)
        
        QApplication.instance().installEventFilter(self)
        
        self.is_calculating = False
        self.is_db_calculating = False
        self.table_data = {}
        self.is_expense_mode = False
        self.bonus_db = [
            {"year": 2023, "op": 0.0, "pct": 820.0},
            {"year": 2024, "op": 0.0, "pct": 0.0},
            {"year": 2025, "op": 23.47, "pct": 2964.0},
            {"year": 2026, "op": 47.21, "pct": 3704.0}
        ]
        self.avg_mult = 78.4853

        self.setStyleSheet("""
            QMainWindow { background-color: #f1f5f9; }
            QWidget { font-family: 'Malgun Gothic', 'Segoe UI', sans-serif; }
            QLabel { font-size: 12px; color: #475569; font-weight: 600; }
            QLineEdit {
                border: 1px solid #cbd5e1;
                border-radius: 7px;
                padding: 7px 10px;
                font-size: 13px;
                font-weight: 600;
                background-color: #f8fafc;
                color: #0f172a;
            }
            QLineEdit:hover { border: 1px solid #94a3b8; background-color: #ffffff; }
            QLineEdit:focus { border: 2px solid #2563eb; background-color: #ffffff; }
            QPushButton {
                background-color: #ffffff;
                border: 1px solid #cbd5e1;
                border-radius: 8px;
                padding: 8px 15px;
                font-size: 12px;
                color: #334155;
                font-weight: bold;
            }
            QPushButton:hover { background-color: #f8fafc; border: 1px solid #94a3b8; color: #0f172a; }
            QPushButton:pressed { background-color: #e2e8f0; }
            QPushButton#PrimaryBtn {
                background-color: #2563eb;
                border: 1px solid #1d4ed8;
                color: #ffffff;
            }
            QPushButton#PrimaryBtn:hover { background-color: #1d4ed8; }
            QPushButton#PrimaryBtn:pressed { background-color: #1e40af; }
            QTableWidget {
                background-color: #ffffff;
                border: 1px solid #cbd5e1;
                border-radius: 10px;
                font-size: 12px;
                color: #0f172a;
                gridline-color: #e2e8f0;
                selection-background-color: #dbeafe;
                selection-color: #1e3a8a;
            }
            QTableWidget::item:selected { background-color: #bfdbfe; color: #1e3a8a; }
            QHeaderView::section {
                background-color: #f8fafc;
                border: none;
                border-bottom: 1px solid #cbd5e1;
                padding: 10px;
                font-size: 12px;
                color: #475569;
                font-weight: bold;
            }
            QTabWidget::pane {
                border: 1px solid #e2e8f0;
                border-radius: 12px;
                background: #ffffff;
                top: -1px;
            }
            QTabBar::tab {
                font-size: 13px;
                font-weight: bold;
                color: #64748b;
                background: #e2e8f0;
                border: 1px solid transparent;
                padding: 10px 22px;
                border-top-left-radius: 10px;
                border-top-right-radius: 10px;
                margin-right: 4px;
            }
            QTabBar::tab:selected {
                background: #ffffff;
                color: #1d4ed8;
                border: 1px solid #e2e8f0;
                border-bottom: 2px solid #ffffff;
            }
            QTabBar::tab:hover:!selected { background: #cbd5e1; color: #1e293b; }
            QScrollBar:vertical {
                background: #f8fafc;
                width: 10px;
                border-radius: 5px;
            }
            QScrollBar::handle:vertical {
                background: #cbd5e1;
                border-radius: 5px;
                min-height: 28px;
            }
            QScrollBar::handle:vertical:hover { background: #94a3b8; }
            QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical { height: 0px; }
            QScrollBar:horizontal {
                background: #f8fafc;
                height: 10px;
                border-radius: 5px;
            }
            QScrollBar::handle:horizontal {
                background: #cbd5e1;
                border-radius: 5px;
                min-width: 28px;
            }
            QScrollBar::handle:horizontal:hover { background: #94a3b8; }
            QScrollBar::add-line:horizontal, QScrollBar::sub-line:horizontal { width: 0px; }
        """)

        main_widget = QWidget()
        self.setCentralWidget(main_widget)
        main_layout = QVBoxLayout(main_widget)
        main_layout.setContentsMargins(20, 16, 20, 16)
        main_layout.setSpacing(12)

        # Top Bar
        top_bar = QHBoxLayout()
        top_bar.setSpacing(10)
        title_lbl = QLabel("💎 자산 성장 시뮬레이터")
        title_lbl.setStyleSheet("font-size: 22px; font-weight: 800; color: #0f172a; letter-spacing: -0.5px;")
        top_bar.addWidget(title_lbl)

        ver_badge = QLabel("Rev 1.30")
        ver_badge.setStyleSheet("font-size: 11px; font-weight: bold; color: #1d4ed8; background-color: #dbeafe; padding: 4px 10px; border-radius: 10px;")
        top_bar.addWidget(ver_badge)
        
        self.lbl_stats = QLabel("📊 과거 기록 없음")
        self.lbl_stats.setStyleSheet("color: #0369a1; font-weight: bold; font-size: 13px; background-color: #ffffff; border: 1px solid #bae6fd; padding: 7px 14px; border-radius: 10px; margin-left: 10px;")
        top_bar.addWidget(self.lbl_stats)
        
        top_bar.addStretch()
        
        self.btn_copy = QPushButton("📱 텍스트 내보내기")
        self.btn_copy.clicked.connect(self.copy_sync_code)
        self.btn_paste = QPushButton("📥 텍스트 불러오기")
        self.btn_paste.clicked.connect(self.paste_sync_code)
        self.btn_load = QPushButton("로컬 불러오기")
        self.btn_load.clicked.connect(self.load_data)
        self.btn_save = QPushButton("로컬 저장")
        self.btn_save.setObjectName("PrimaryBtn")
        self.btn_save.clicked.connect(self.save_data)
        
        top_bar.addWidget(self.btn_copy)
        top_bar.addWidget(self.btn_paste)
        top_bar.addWidget(self.btn_load)
        top_bar.addWidget(self.btn_save)
        main_layout.addLayout(top_bar)

        self.tabs = QTabWidget()
        main_layout.addWidget(self.tabs)
        
        self.tab1 = QWidget()
        self.tab1_layout = QVBoxLayout(self.tab1)
        self.tab1_layout.setContentsMargins(15, 15, 15, 15)
        self.tabs.addTab(self.tab1, "📊 메인 시뮬레이터")

        self.tab2 = QWidget()
        self.tab2_layout = QVBoxLayout(self.tab2)
        self.tab2_layout.setContentsMargins(20, 20, 20, 20)
        self.tabs.addTab(self.tab2, "📈 성과급 DB 설정")

        # --- SETUP TAB 1 ---
        self.input_salary = QLineEdit("54060000")
        self.input_base_salary = QLineEdit("2700000")
        self.input_salary_inc = QLineEdit("8")
        self.input_salary_ceiling = QLineEdit("150000000")
        self.input_bonus_p0 = QLineEdit("80")
        self.input_bonus_p1 = QLineEdit("10")
        self.input_bonus_p2 = QLineEdit("10")
        
        self.input_birth_year = QLineEdit("1997")
        self.input_start_year = QLineEdit("2023")
        self.input_net_worth = QLineEdit("10000000")
        self.input_savings = QLineEdit("18000000")
        self.input_return = QLineEdit("15")
        self.input_retirement = QLineEdit("2050")
        
        self.input_re_base_year = QLineEdit("2024")
        self.input_re_24 = QLineEdit("2800000000")
        self.input_re_34 = QLineEdit("4000000000")
        self.input_re_rate = QLineEdit("4")
        
        for e in [self.input_birth_year, self.input_start_year, self.input_retirement]:
            e.editingFinished.connect(self.sync_table_rows)

        input_cards_layout = QHBoxLayout()
        input_cards_layout.setSpacing(16)

        # Group 1: Career
        g1_frame = QFrame()
        g1_frame.setStyleSheet("QFrame { background-color: #ffffff; border: 1px solid #e2e8f0; border-top: 4px solid #2563eb; border-radius: 10px; }")
        g1_layout = QVBoxLayout(g1_frame)
        g1_layout.setContentsMargins(16, 14, 16, 14)
        g1_layout.setSpacing(10)
        g1_title = QLabel("🏢 직장 및 소득 설정")
        g1_title.setStyleSheet("font-weight: 800; font-size: 14px; color: #1e40af; padding-bottom: 4px; border: none; background: transparent;")
        g1_layout.addWidget(g1_title)
        
        g1_grid1 = QGridLayout()
        g1_grid1.setHorizontalSpacing(12)
        g1_grid1.setVerticalSpacing(6)
        g1_grid1.addWidget(QLabel("초기 연봉(원)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 0, 0)
        g1_grid1.addWidget(self.input_salary, 1, 0)
        g1_grid1.addWidget(QLabel("초기 기본급(원)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 0, 1)
        g1_grid1.addWidget(self.input_base_salary, 1, 1)
        
        g1_grid1.addWidget(QLabel("연봉 인상률(%)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 2, 0)
        g1_grid1.addWidget(self.input_salary_inc, 3, 0)
        g1_grid1.addWidget(QLabel("연봉 상한선(원)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 2, 1)
        g1_grid1.addWidget(self.input_salary_ceiling, 3, 1)
        g1_layout.addLayout(g1_grid1)
        
        g1_grid2 = QGridLayout()
        g1_grid2.setHorizontalSpacing(10)
        g1_grid2.setVerticalSpacing(6)
        g1_grid2.addWidget(QLabel("당해 성과급 비율(%)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 0, 0)
        g1_grid2.addWidget(self.input_bonus_p0, 1, 0)
        g1_grid2.addWidget(QLabel("1년 이연 성과급(%)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 0, 1)
        g1_grid2.addWidget(self.input_bonus_p1, 1, 1)
        g1_grid2.addWidget(QLabel("2년 이연 성과급(%)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 0, 2)
        g1_grid2.addWidget(self.input_bonus_p2, 1, 2)
        g1_layout.addLayout(g1_grid2)
        g1_layout.addStretch()
        input_cards_layout.addWidget(g1_frame)

        # Group 2: Asset
        g2_frame = QFrame()
        g2_frame.setStyleSheet("QFrame { background-color: #ffffff; border: 1px solid #e2e8f0; border-top: 4px solid #059669; border-radius: 10px; }")
        g2_layout = QVBoxLayout(g2_frame)
        g2_layout.setContentsMargins(16, 14, 16, 14)
        g2_layout.setSpacing(10)
        g2_title = QLabel("📈 자산 및 투자 설정")
        g2_title.setStyleSheet("font-weight: 800; font-size: 14px; color: #065f46; padding-bottom: 4px; border: none; background: transparent;")
        g2_layout.addWidget(g2_title)
        
        g2_grid = QGridLayout()
        g2_grid.setHorizontalSpacing(12)
        g2_grid.setVerticalSpacing(6)
        g2_grid.addWidget(QLabel("출생 연도(년)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 0, 0)
        g2_grid.addWidget(self.input_birth_year, 1, 0)
        g2_grid.addWidget(QLabel("시작 연도(년)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 0, 1)
        g2_grid.addWidget(self.input_start_year, 1, 1)
        
        nw_layout = QHBoxLayout()
        nw_label = QLabel("초기 자산(원)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;")
        self.btn_toggle_nw = QPushButton("👁️ 숨기기")
        self.btn_toggle_nw.setCheckable(True)
        self.btn_toggle_nw.setStyleSheet("color: #059669; font-weight: bold; font-size: 11px; border: none; background: transparent; padding: 0;")
        self.btn_toggle_nw.setCursor(Qt.PointingHandCursor)
        self.btn_toggle_nw.clicked.connect(self.toggle_nw)
        nw_layout.addWidget(nw_label)
        nw_layout.addStretch()
        nw_layout.addWidget(self.btn_toggle_nw)
        nw_layout.setContentsMargins(0, 0, 0, 0)
        nw_widget = QWidget(styleSheet="background:transparent;")
        nw_widget.setLayout(nw_layout)
        
        g2_grid.addWidget(nw_widget, 2, 0)
        g2_grid.addWidget(self.input_net_worth, 3, 0)
        
        sav_layout = QHBoxLayout()
        self.lbl_savings = QLabel("저축률(%)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;")
        self.btn_toggle_exp = QPushButton("🔄 전환")
        self.btn_toggle_exp.setStyleSheet("color: #059669; font-weight: bold; font-size: 11px; border: none; background: transparent; padding: 0;")
        self.btn_toggle_exp.setCursor(Qt.PointingHandCursor)
        self.btn_toggle_exp.clicked.connect(self.toggle_expense_mode)
        sav_layout.addWidget(self.lbl_savings)
        sav_layout.addStretch()
        sav_layout.addWidget(self.btn_toggle_exp)
        sav_layout.setContentsMargins(0, 0, 0, 0)
        sav_widget = QWidget(styleSheet="background:transparent;")
        sav_widget.setLayout(sav_layout)
        
        g2_grid.addWidget(sav_widget, 2, 1)
        g2_grid.addWidget(self.input_savings, 3, 1)
        
        g2_grid.addWidget(QLabel("투자 수익률(%)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 4, 0)
        g2_grid.addWidget(self.input_return, 5, 0)
        g2_grid.addWidget(QLabel("은퇴 연도(년)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 4, 1)
        g2_grid.addWidget(self.input_retirement, 5, 1)
        
        g2_layout.addLayout(g2_grid)
        g2_layout.addStretch()
        input_cards_layout.addWidget(g2_frame)

        # Group 3: Real Estate
        g3_frame = QFrame()
        g3_frame.setStyleSheet("QFrame { background-color: #ffffff; border: 1px solid #e2e8f0; border-top: 4px solid #d97706; border-radius: 10px; }")
        g3_layout = QVBoxLayout(g3_frame)
        g3_layout.setContentsMargins(16, 14, 16, 14)
        g3_layout.setSpacing(10)
        g3_title = QLabel("🏠 부동산 설정")
        g3_title.setStyleSheet("font-weight: 800; font-size: 14px; color: #b45309; padding-bottom: 4px; border: none; background: transparent;")
        g3_layout.addWidget(g3_title)
        
        g3_grid = QGridLayout()
        g3_grid.setHorizontalSpacing(12)
        g3_grid.setVerticalSpacing(6)
        g3_grid.addWidget(QLabel("가격 기준 연도(년)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 0, 0)
        g3_grid.addWidget(self.input_re_base_year, 1, 0)
        g3_grid.addWidget(QLabel("부동산 상승률(%)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 0, 1)
        g3_grid.addWidget(self.input_re_rate, 1, 1)
        
        g3_grid.addWidget(QLabel("원베일리 24평(원)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 2, 0)
        g3_grid.addWidget(self.input_re_24, 3, 0)
        g3_grid.addWidget(QLabel("원베일리 34평(원)", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"), 2, 1)
        g3_grid.addWidget(self.input_re_34, 3, 1)
        
        g3_layout.addLayout(g3_grid)
        g3_layout.addStretch()
        input_cards_layout.addWidget(g3_frame)
        
        self.tab1_layout.addLayout(input_cards_layout)

        # LAG FIX: Using editingFinished instead of textChanged
        all_calc_inputs = [self.input_net_worth, self.input_salary, self.input_base_salary, self.input_salary_inc, self.input_salary_ceiling, 
                           self.input_savings, self.input_return, self.input_re_base_year, self.input_re_24, self.input_re_34, self.input_re_rate, 
                           self.input_bonus_p0, self.input_bonus_p1, self.input_bonus_p2]
        for i in all_calc_inputs:
            i.editingFinished.connect(self.calculate)
            
        info_layout = QHBoxLayout()
        info_lbl = QLabel("💡 <b>누적 순자산/지출/수입 직접 입력(덮어쓰기):</b> 엑셀처럼 ✏️표시된 셀을 수정하면 해당 연도가 과거 데이터로 확정됩니다.")
        info_lbl.setStyleSheet("color: #334155; font-size: 12px; font-weight: 500;")
        info_layout.addWidget(info_lbl)
        info_layout.addStretch()
        
        self.btn_reset_anchor = QPushButton("🔄 모든 직접 입력값 초기화")
        self.btn_reset_anchor.setStyleSheet("background-color: #fff1f2; color: #be123c; border: 1px solid #fecdd3; border-radius: 7px; padding: 6px 12px; font-size: 12px; font-weight: bold;")
        self.btn_reset_anchor.clicked.connect(self.reset_anchor)
        info_layout.addWidget(self.btn_reset_anchor)
        self.tab1_layout.addLayout(info_layout)
        
        self.lbl_affordability = QLabel("🎯 원베일리 매수 시점 계산 중...")
        self.lbl_affordability.setStyleSheet("background: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #fffbeb, stop:0.5 #fef3c7, stop:1 #ffedd5); color: #92400e; border: 1px solid #fcd34d; font-weight: 800; padding: 10px 16px; border-radius: 10px; font-size: 14px; margin-bottom: 4px;")
        self.lbl_affordability.setAlignment(Qt.AlignCenter)
        self.tab1_layout.addWidget(self.lbl_affordability)

        self.table = QTableWidget()
        self.table.setColumnCount(19)
        self.table.horizontalHeader().setVisible(False)
        
        header = self.table.horizontalHeader()
        for i in range(19):
            header.setSectionResizeMode(i, QHeaderView.ResizeToContents)
        self.table.verticalHeader().setVisible(False)
        self.table.setShowGrid(True)
        self.tab1_layout.addWidget(self.table)
        
        # --- SETUP TAB 2 ---
        t2_title = QLabel("성과급 지급 기록 데이터베이스")
        t2_title.setStyleSheet("font-size: 18px; font-weight: bold; color: #111827; margin-bottom: 5px;")
        self.tab2_layout.addWidget(t2_title)
        
        t2_desc = QLabel("과거 연도별 전년도 영업이익과 실제 지급된 성과급 파이(%)를 리스트로 관리하세요.\n데이터를 바탕으로 '영업이익 1조당 평균 배수'가 산출되어 메인 시뮬레이터에 자동 반영됩니다.")
        t2_desc.setStyleSheet("color: #4b5563; margin-bottom: 15px;")
        self.tab2_layout.addWidget(t2_desc)
        
        self.lbl_avg_mult = QLabel("📈 평균 1조당 성과급 배수: -")
        self.lbl_avg_mult.setStyleSheet("font-size: 16px; font-weight: bold; color: #1d4ed8; background: #eff6ff; padding: 12px; border-radius: 8px; border: 1px solid #bfdbfe;")
        self.tab2_layout.addWidget(self.lbl_avg_mult)
        
        self.db_table = QTableWidget()
        self.db_table.setColumnCount(5)
        self.db_table.setHorizontalHeaderLabels(["지급 연도(년)", "전년도 영업이익(조)", "지급 성과급(%)", "1조당 배수(%)", "작업"])
        self.db_table.horizontalHeader().setSectionResizeMode(QHeaderView.Stretch)
        self.db_table.itemChanged.connect(self.on_db_item_changed)
        self.tab2_layout.addWidget(self.db_table)
        
        btn_add_db = QPushButton("➕ 새로운 기록 추가")
        btn_add_db.setStyleSheet("padding: 10px; font-size: 14px;")
        btn_add_db.clicked.connect(self.add_db_row)
        self.tab2_layout.addWidget(btn_add_db)
        
        self.render_bonus_db()

        self.load_data(silent=True)
        if self.table.rowCount() == 0:
            self.sync_table_rows()
            
        self.table.itemChanged.connect(self.on_item_changed)

    # --- DB Tab Logic ---
    def add_db_row(self):
        y = 2027 if not self.bonus_db else self.bonus_db[-1]['year'] + 1
        self.bonus_db.append({"year": y, "op": 0.0, "pct": 0.0})
        self.render_bonus_db()

    def remove_db_row(self, idx):
        if 0 <= idx < len(self.bonus_db):
            self.bonus_db.pop(idx)
            self.render_bonus_db()

    def on_db_item_changed(self, item):
        if self.is_db_calculating: return
        row, col = item.row(), item.column()
        if row >= len(self.bonus_db): return
        
        try:
            val = float(item.text().replace(',', ''))
            if col == 0: self.bonus_db[row]['year'] = int(val)
            elif col == 1: self.bonus_db[row]['op'] = val
            elif col == 2: self.bonus_db[row]['pct'] = val
        except: pass
        self.render_bonus_db()

    def render_bonus_db(self):
        self.is_db_calculating = True
        self.db_table.setRowCount(len(self.bonus_db))
        sum_mult, cnt_mult = 0, 0
        for i, row in enumerate(self.bonus_db):
            mult = (row['pct'] / row['op']) if row['op'] > 0 else 0
            if row['op'] > 0:
                sum_mult += mult
                cnt_mult += 1
            
            self.db_table.setItem(i, 0, QTableWidgetItem(str(row['year'])))
            self.db_table.setItem(i, 1, QTableWidgetItem(str(row['op'])))
            self.db_table.setItem(i, 2, QTableWidgetItem(str(row['pct'])))
            
            for c in range(3): self.db_table.item(i, c).setTextAlignment(Qt.AlignCenter)
            
            mult_item = QTableWidgetItem(f"{mult:.2f}%" if mult > 0 else "-")
            mult_item.setFlags(Qt.ItemIsEnabled)
            mult_item.setTextAlignment(Qt.AlignCenter)
            mult_item.setForeground(QColor("#1d4ed8") if mult > 0 else QColor("#9ca3af"))
            font = mult_item.font(); font.setBold(True); mult_item.setFont(font)
            self.db_table.setItem(i, 3, mult_item)
            
            btn_del = QPushButton("❌")
            btn_del.setCursor(Qt.PointingHandCursor)
            btn_del.setStyleSheet("border: none; color: red;")
            btn_del.clicked.connect(lambda ch, idx=i: self.remove_db_row(idx))
            self.db_table.setCellWidget(i, 4, btn_del)
            
        self.avg_mult = (sum_mult / cnt_mult) if cnt_mult > 0 else 78.4853
        self.lbl_avg_mult.setText(f"📈 평균 1조당 성과급 배수: {self.avg_mult:.2f}%")
        self.is_db_calculating = False
        self.calculate()

    # --- Main Tab Logic ---
    def toggle_nw(self):
        if self.btn_toggle_nw.isChecked():
            self.btn_toggle_nw.setText("👁️ 보기")
            self.input_net_worth.setEchoMode(QLineEdit.Password)
        else:
            self.btn_toggle_nw.setText("👁️ 숨기기")
            self.input_net_worth.setEchoMode(QLineEdit.Normal)
        self.calculate()

    def toggle_expense_mode(self):
        self.is_expense_mode = not self.is_expense_mode
        self.lbl_savings.setText("연간 지출(원)" if self.is_expense_mode else "저축률(%)")
        self.input_savings.setText("30000000" if self.is_expense_mode else "70")
        self.calculate()

    def reset_anchor(self):
        self.table_data = {}
        self.sync_table_rows()

    def sync_table_rows(self):
        if self.is_calculating: return
        self.is_calculating = True
        self.table.blockSignals(True)
        self.table.setRowCount(0)
        
        try: start_year = int(self.input_start_year.text())
        except: start_year = 2023
        try: ret_year = int(self.input_retirement.text())
        except: ret_year = 2050
        try: birth_year = int(self.input_birth_year.text())
        except: birth_year = 1997
            
        target_rows = max(1, ret_year - start_year + 1)
        self.table.setRowCount(target_rows + 2) # +2 for header rows
        
        # Create category header row (2-tier fintech palette: deep category tier + crisp column tier)
        groups = [
            ("기본", 0, 2, "#e2e8f0", "#f8fafc", "#1e293b", ["연도", "나이"]),
            ("소득 및 성과급", 2, 7, "#bfdbfe", "#eff6ff", "#1e3a8a", ["전년 영업이익(조)✏️", "세전 연봉✏️", "기본급✏️", "성과급 비율(%)", "세전 성과급", "세전 총수입", "세후 수입"]),
            ("지출 및 저축", 9, 4, "#fecdd3", "#fff1f2", "#9f1239", ["당해 지출액✏️", "누적 지출액✏️", "여친 저축액✏️", "당해 총저축액"]),
            ("투자 및 순자산", 13, 4, "#a7f3d0", "#ecfdf5", "#065f46", ["투자/외부수입✏️", "누적 투자수입✏️", "누적 순자산✏️", "당해 수익률(%)"]),
            ("부동산 예측", 17, 2, "#fed7aa", "#fff7ed", "#9a3412", ["원베일리 24평", "원베일리 34평"])
        ]
        
        self.table.setRowHeight(0, 32)
        self.table.setRowHeight(1, 34)
        for name, col, span, bg, sub_bg, fg, cols in groups:
            self.table.setSpan(0, col, 1, span)
            item = QTableWidgetItem(name)
            item.setTextAlignment(Qt.AlignCenter)
            font = item.font()
            font.setBold(True)
            font.setPointSize(10)
            item.setFont(font)
            item.setBackground(QColor(bg))
            item.setForeground(QColor(fg))
            item.setFlags(Qt.ItemIsEnabled)
            self.table.setItem(0, col, item)
            # Fill spanned cells with empty items to apply background color
            for c in range(col + 1, col + span):
                empty_item = QTableWidgetItem("")
                empty_item.setBackground(QColor(bg))
                empty_item.setFlags(Qt.ItemIsEnabled)
                self.table.setItem(0, c, empty_item)
                
            for j, c_name in enumerate(cols):
                c_item = QTableWidgetItem(c_name)
                c_item.setTextAlignment(Qt.AlignCenter)
                c_font = c_item.font()
                c_font.setBold(True)
                c_font.setPointSize(9)
                c_item.setFont(c_font)
                c_item.setBackground(QColor(sub_bg))
                c_item.setForeground(QColor(fg))
                c_item.setFlags(Qt.ItemIsEnabled)
                self.table.setItem(1, col + j, c_item)

        for i in range(2, target_rows + 2):
            self.table.setRowHeight(i, 30)
            year = start_year + i - 2
            age = year - birth_year + 1
            for col in range(19):
                item = QTableWidgetItem("")
                item.setTextAlignment(Qt.AlignCenter if col < 2 else Qt.AlignRight | Qt.AlignVCenter)
                if col in [2, 3, 4, 9, 10, 11, 13, 14, 15]:
                    item.setFlags(Qt.ItemIsEnabled | Qt.ItemIsSelectable | Qt.ItemIsEditable)
                else:
                    item.setFlags(Qt.ItemIsEnabled | Qt.ItemIsSelectable)
                self.table.setItem(i, col, item)
            self.table.item(i, 0).setText(f"{year}년")
            self.table.item(i, 1).setText(f"{age}세")
            
        self.table.blockSignals(False)
        self.is_calculating = False
        self.calculate()

    def eventFilter(self, obj, event):
        if event.type() == QEvent.KeyPress:
            if event.key() in (Qt.Key_Return, Qt.Key_Enter) and (event.modifiers() & Qt.ControlModifier):
                active_widget = QApplication.focusWidget()
                if isinstance(active_widget, QLineEdit) and active_widget.parent() == self.table.viewport():
                    text = active_widget.text()
                    selected_ranges = self.table.selectedRanges()
                    self.table.commitData(active_widget)
                    self.table.closeEditor(active_widget, QItemDelegate.NoHint)
                    
                    self.is_calculating = True
                    for r in selected_ranges:
                        for row in range(r.topRow(), r.bottomRow() + 1):
                            for col in range(r.leftColumn(), r.rightColumn() + 1):
                                item = self.table.item(row, col)
                                if item and (item.flags() & Qt.ItemIsEditable):
                                    if col == 14 and text in ("*****", "🔒 숨김"): continue
                                    item.setText(text)
                                    self.handle_item_change(row, col, text)
                    self.is_calculating = False
                    self.calculate()
                    return True
        return super().eventFilter(obj, event)

    def on_item_changed(self, item):
        if self.is_calculating: return
        self.is_calculating = True
        self.handle_item_change(item.row(), item.column(), item.text())
        self.is_calculating = False
        self.calculate()
        
    def handle_item_change(self, row, col, text):
        if row <= 1: return
        try: start_year = int(self.input_start_year.text())
        except: start_year = 2023
        year = start_year + row - 2
        
        col_keys = {2: 'op', 3: 'sal', 4: 'baseSal', 9: 'exp', 10: 'cumExp', 11: 'gf', 13: 'invInc', 14: 'cumInv', 15: 'nw'}
        if col in col_keys:
            key = col_keys[col]
            if year not in self.table_data: self.table_data[year] = {}
            text = text.replace(',', '').strip()
            if text in ("", "*****", "🔒 숨김"):
                if key in self.table_data[year]:
                    del self.table_data[year][key]
                    if not self.table_data[year]: del self.table_data[year]
            else:
                try: self.table_data[year][key] = float(text)
                except: pass

    def update_item_ui(self, row, col, n, is_past, is_anchor, format_type='currency'):
        item = self.table.item(row, col)
        if not item: return
        
        if format_type == 'currency': disp = f"{int(n):,}"
        elif format_type == 'float': disp = f"{n:.2f}"
        else: disp = str(n)
            
        if col == 15 and self.btn_toggle_nw.isChecked(): disp = "🔒 숨김"
            
        self.table.blockSignals(True)
        item.setText(disp)
        
        font = item.font()
        font.setBold(False)
        font.setItalic(False)
        
        bg_color, fg_color = QColor("#ffffff"), QColor("#111827")
        
        if is_past and not is_anchor:
            fg_color, bg_color = QColor("#94a3b8"), QColor("#f1f5f9")
            font.setItalic(True)
        else:
            if col in [0, 1]:
                bg_color, fg_color = QColor("#ffffff"), QColor("#0f172a")
                if col == 0: font.setBold(True)
            elif col in [2, 3, 4]: bg_color, fg_color = QColor("#f8fbff"), QColor("#1d4ed8")
            elif col == 5: bg_color, fg_color = QColor("#f0f9ff"), QColor("#0369a1")
            elif col in [6, 7]: bg_color, fg_color = QColor("#eff6ff"), QColor("#1e3a8a")
            elif col == 8:
                bg_color, fg_color = QColor("#e0f2fe"), QColor("#0c4a6e")
                font.setBold(True)
            elif col in [9, 10]: bg_color, fg_color = QColor("#fff5f5"), QColor("#be123c")
            elif col == 11: bg_color, fg_color = QColor("#fdf4ff"), QColor("#a21caf")
            elif col == 12:
                bg_color, fg_color = QColor("#eef2ff"), QColor("#3730a3")
                font.setBold(True)
            elif col in [13, 14]: bg_color, fg_color = QColor("#f0fdf4"), QColor("#047857")
            elif col == 15: 
                if is_anchor: bg_color, fg_color = QColor("#fef08a"), QColor("#b45309")
                else: bg_color, fg_color = QColor("#d1fae5"), QColor("#065f46")
                font.setBold(True)
            elif col == 16:
                bg_color, fg_color = QColor("#ecfdf5"), QColor("#047857")
                font.setBold(True)
            elif col in [17, 18]: bg_color, fg_color = QColor("#fffbeb"), QColor("#b45309")
                
        item.setBackground(bg_color)
        item.setForeground(fg_color)
        item.setFont(font)
        self.table.blockSignals(False)

    def calculate(self):
        if self.is_calculating or self.table.rowCount() == 0: return
        self.is_calculating = True
        
        try:
            start_year = int(self.input_start_year.text() or 2023)
            ret_year = int(self.input_retirement.text() or 2050)
            
            init_nw = float(self.input_net_worth.text().replace(',','') or 0)
            init_salary = float(self.input_salary.text().replace(',','') or 0)
            init_base_sal = float(self.input_base_salary.text().replace(',','') or 0)
            salary_inc = float(self.input_salary_inc.text() or 0) / 100.0
            salary_ceil = float(self.input_salary_ceiling.text().replace(',','') or 0)
            
            savings_input = float(self.input_savings.text().replace(',','') or 0)
            return_rate = float(self.input_return.text() or 0) / 100.0
            re_base_year = int(self.input_re_base_year.text() or 2024)
            re24 = float(self.input_re_24.text().replace(',','') or 0)
            re34 = float(self.input_re_34.text().replace(',','') or 0)
            re_rate = float(self.input_re_rate.text() or 0) / 100.0
            p0 = float(self.input_bonus_p0.text() or 0) / 100.0
            p1 = float(self.input_bonus_p1.text() or 0) / 100.0
            p2 = float(self.input_bonus_p2.text() or 0) / 100.0

            anchor_year = None
            has_override = False
            for y, d in self.table_data.items():
                if 'nw' in d:
                    if anchor_year is None or y > anchor_year: anchor_year = y
                if len(d) > 0: has_override = True
                    
            self.btn_reset_anchor.setVisible(has_override)

            salary_history = {}
            base_sal_history = {}
            base_pct_history = {}
            temp_sal = init_salary
            temp_base_sal = init_base_sal
            sum_sal_inc, cnt_sal_inc = 0, 0

            for y in range(start_year, ret_year + 1):
                ov = self.table_data.get(y, {})
                
                if 'sal' in ov: current_sal = ov['sal']
                else:
                    if y == start_year: current_sal = init_salary
                    else: current_sal = min(temp_sal * (1 + salary_inc), salary_ceil)
                
                if 'baseSal' in ov: current_base_sal = ov['baseSal']
                else:
                    if y == start_year: current_base_sal = init_base_sal
                    else: current_base_sal = temp_base_sal * (1 + salary_inc)
                    
                salary_history[y] = current_sal
                base_sal_history[y] = current_base_sal
                
                is_anchor = (y == anchor_year)
                is_past = (anchor_year is not None and y <= anchor_year)
                
                if y > start_year and is_past:
                    if salary_history[y-1] > 0:
                        sum_sal_inc += (current_sal - salary_history[y-1]) / salary_history[y-1] * 100
                        cnt_sal_inc += 1
                        
                temp_sal = current_sal
                temp_base_sal = current_base_sal
                
                op = ov.get('op', 47.2)
                db_row = next((r for r in self.bonus_db if r['year'] == y), None)
                if db_row: base_pct_history[y] = db_row['pct']
                else: base_pct_history[y] = op * self.avg_mult
                
            for i in range(1, 4):
                salary_history[start_year - i] = init_salary / ((1 + salary_inc)**i)
                base_sal_history[start_year - i] = init_base_sal / ((1 + salary_inc)**i)
                base_pct_history[start_year - i] = base_pct_history.get(start_year, 0)

            cum_exp = 0
            cum_inv = 0
            current_nw = init_nw
            sum_ret, cnt_ret = 0, 0
            sum_exp, cnt_exp = 0, 0
            
            aff24, aff34 = None, None
            bold_font = QFont(); bold_font.setBold(True)

            for r in range(2, self.table.rowCount()):
                y = start_year + r - 2
                age = y - int(self.input_birth_year.text() or 1997) + 1
                ov = self.table_data.get(y, {})
                is_anchor = (y == anchor_year)
                is_past = (anchor_year is not None and y <= anchor_year)
                
                op_val = ov.get('op', 47.2)
                bp_val = base_pct_history[y]
                
                # REVISED BONUS CALC USING BASE SALARY
                b0 = base_sal_history[y-1] * (base_pct_history[y] / 100) * p0
                b1 = base_sal_history[y-2] * (base_pct_history[y-1] / 100) * p1
                b2 = base_sal_history[y-3] * (base_pct_history.get(y-2, 0) / 100) * p2
                bonus_amount = b0 + b1 + b2
                
                gross = salary_history[y] + bonus_amount
                net = calc_after_tax(gross)
                
                if 'cumExp' in ov: expense = ov['cumExp'] - cum_exp; cum_exp = ov['cumExp']
                elif 'exp' in ov: expense = ov['exp']; cum_exp += expense
                else:
                    expense = savings_input if self.is_expense_mode else net * (1 - (savings_input/100))
                    cum_exp += expense
                    
                gf = ov.get('gf', 0)
                tot_sav = net - expense + gf
                
                base_for_roi = current_nw + tot_sav
                
                if 'cumInv' in ov: inv_inc = ov['cumInv'] - cum_inv; cum_inv = ov['cumInv']
                elif 'invInc' in ov: inv_inc = ov['invInc']; cum_inv += inv_inc
                else: 
                    rr_c = min(return_rate, 0.9999)
                    inv_inc = base_for_roi * (rr_c / (1 - rr_c))
                    cum_inv += inv_inc
                
                if 'nw' in ov: current_nw = ov['nw']
                else: current_nw = base_for_roi + inv_inc
                
                actual_rr = (inv_inc / current_nw * 100) if current_nw > 0 else 0
                
                if is_past:
                    sum_ret += actual_rr; cnt_ret += 1
                    sum_exp += expense; cnt_exp += 1
                
                re24_val = re24 * ((1 + re_rate) ** (y - re_base_year))
                re34_val = re34 * ((1 + re_rate) ** (y - re_base_year))

                for c in [0, 1]:
                    itm = self.table.item(r, c)
                    bg, fg, it = (QColor("#e5e7eb"), QColor("#9ca3af"), True) if (is_past and not is_anchor) else (QColor("#ffffff"), QColor("#111827"), False)
                    fnt = itm.font(); fnt.setItalic(it); itm.setFont(fnt)
                    itm.setBackground(bg); itm.setForeground(fg)

                self.update_item_ui(r, 2, op_val, is_past, is_anchor, 'float')
                self.update_item_ui(r, 3, salary_history[y], is_past, is_anchor)
                self.update_item_ui(r, 4, base_sal_history[y], is_past, is_anchor)
                self.update_item_ui(r, 5, bp_val, is_past, is_anchor, 'float')
                
                self.update_item_ui(r, 6, bonus_amount, is_past, is_anchor)
                self.update_item_ui(r, 7, gross, is_past, is_anchor)
                self.update_item_ui(r, 8, net, is_past, is_anchor)
                
                self.update_item_ui(r, 9, expense, is_past, is_anchor)
                self.update_item_ui(r, 10, cum_exp, is_past, is_anchor)
                
                self.update_item_ui(r, 11, gf, is_past, is_anchor)
                self.update_item_ui(r, 12, tot_sav, is_past, is_anchor)
                
                self.update_item_ui(r, 13, inv_inc, is_past, is_anchor)
                self.update_item_ui(r, 14, cum_inv, is_past, is_anchor)
                
                self.update_item_ui(r, 15, current_nw, is_past, is_anchor)
                self.update_item_ui(r, 16, actual_rr, is_past, is_anchor, 'float')
                
                self.update_item_ui(r, 17, re24_val, False, False)
                if current_nw >= re24_val:
                    if not aff24: aff24 = f"{y}년 ({age}세)"
                    itm = self.table.item(r, 17)
                    itm.setText(f"{int(re24_val):,} ✅")
                    itm.setForeground(QColor("#166534"))
                    itm.setFont(bold_font)
                    
                self.update_item_ui(r, 18, re34_val, False, False)
                if current_nw >= re34_val:
                    if not aff34: aff34 = f"{y}년 ({age}세)"
                    itm = self.table.item(r, 18)
                    itm.setText(f"{int(re34_val):,} ✅")
                    itm.setForeground(QColor("#166534"))
                    itm.setFont(bold_font)

            self.lbl_affordability.setText(f"🎯 목표 달성 시점 ｜ 원베일리 24평: {aff24 or '계산 범위 밖'} ｜ 34평: {aff34 or '계산 범위 밖'}")

            parts = []
            if cnt_ret > 0:
                parts.append(f"📊 과거 평균 수익률: {sum_ret/cnt_ret:.2f}% ｜ 평균 연지출: {int(sum_exp/cnt_exp):,}원")
            if cnt_sal_inc > 0:
                parts.append(f"📉 평균 연봉인상: {sum_sal_inc/cnt_sal_inc:.2f}%")
                
            if parts:
                self.lbl_stats.setText(" ｜ ".join(parts))
            else:
                self.lbl_stats.setText("📊 과거 기록 없음 (표에 ✏️값을 덮어쓰면 평균이 계산됩니다)")
                
        except Exception as e: pass
        finally: self.is_calculating = False

    def get_data_dict(self):
        return {
            "birthYear": self.input_birth_year.text().replace(',', ''),
            "startYear": self.input_start_year.text().replace(',', ''),
            "netWorth": self.input_net_worth.text().replace(',', ''),
            "salary": self.input_salary.text().replace(',', ''),
            "baseSalary": self.input_base_salary.text().replace(',', ''),
            "salaryInc": self.input_salary_inc.text().replace(',', ''),
            "salaryCeil": self.input_salary_ceiling.text().replace(',', ''),
            "savingsRate": self.input_savings.text().replace(',', ''),
            "returnRate": self.input_return.text().replace(',', ''),
            "reBaseYear": self.input_re_base_year.text().replace(',', ''),
            "re24": self.input_re_24.text().replace(',', ''),
            "re34": self.input_re_34.text().replace(',', ''),
            "reRate": self.input_re_rate.text().replace(',', ''),
            "retYear": self.input_retirement.text().replace(',', ''),
            "bonusP0": self.input_bonus_p0.text().replace(',', ''),
            "bonusP1": self.input_bonus_p1.text().replace(',', ''),
            "bonusP2": self.input_bonus_p2.text().replace(',', ''),
            "hideNw": self.btn_toggle_nw.isChecked(),
            "isExpenseMode": self.is_expense_mode,
            "tableData": self.table_data,
            "bonusDB": self.bonus_db
        }

    def load_data_dict(self, data):
        self.is_calculating = True
        
        self.input_birth_year.setText(str(data.get("birthYear", "1997")))
        self.input_start_year.setText(str(data.get("startYear", "2023")))
        self.input_net_worth.setText(str(data.get("netWorth", "10000000")))
        self.input_salary.setText(str(data.get("salary", "53060000")))
        self.input_base_salary.setText(str(data.get("baseSalary", "2700000")))
        self.input_salary_inc.setText(str(data.get("salaryInc", "3")))
        self.input_salary_ceiling.setText(str(data.get("salaryCeil", "150000000")))
        
        self.is_expense_mode = bool(data.get("isExpenseMode", False))
        self.lbl_savings.setText("연간 지출(원)" if self.is_expense_mode else "저축률(%)")
        self.input_savings.setText(str(data.get("savingsRate", "30000000" if self.is_expense_mode else "70")))
        
        self.input_return.setText(str(data.get("returnRate", "15")))
        self.input_re_base_year.setText(str(data.get("reBaseYear", "2024")))
        self.input_re_24.setText(str(data.get("re24", "2800000000")))
        self.input_re_34.setText(str(data.get("re34", "4000000000")))
        self.input_re_rate.setText(str(data.get("reRate", "4")))
        self.input_retirement.setText(str(data.get("retYear", "2050")))
        self.input_bonus_p0.setText(str(data.get("bonusP0", "80")))
        self.input_bonus_p1.setText(str(data.get("bonusP1", "10")))
        self.input_bonus_p2.setText(str(data.get("bonusP2", "10")))

        hide_nw = bool(data.get("hideNw", False))
        if hide_nw != self.btn_toggle_nw.isChecked():
            self.btn_toggle_nw.setChecked(hide_nw)
            self.btn_toggle_nw.setText("👁️ 보기" if hide_nw else "👁️ 숨기기")
            self.input_net_worth.setEchoMode(QLineEdit.Password if hide_nw else QLineEdit.Normal)

        td = data.get("tableData", {})
        self.table_data = {int(k): v for k, v in td.items()}
        
        self.bonus_db = data.get("bonusDB", [
            {"year": 2023, "op": 0.0, "pct": 820.0},
            {"year": 2024, "op": 0.0, "pct": 0.0},
            {"year": 2025, "op": 23.47, "pct": 2964.0},
            {"year": 2026, "op": 47.21, "pct": 3704.0}
        ])
        
        self.is_calculating = False
        self.render_bonus_db() # implicitly calls sync_table_rows/calculate

    def copy_sync_code(self):
        QApplication.clipboard().setText(base64.b64encode(urllib.parse.quote(json.dumps(self.get_data_dict(), ensure_ascii=False)).encode('utf-8')).decode('utf-8'))
        self.btn_copy.setText("복사 완료! ✓")
        QTimer.singleShot(2000, lambda: self.btn_copy.setText("📱 텍스트 내보내기"))

    def paste_sync_code(self):
        t, ok = QInputDialog.getMultiLineText(self, "코드 붙여넣기", "영문 코드를 아래에 붙여넣어 주세요:")
        if ok and t.strip():
            try:
                self.load_data_dict(json.loads(urllib.parse.unquote(base64.b64decode(t.strip()).decode('utf-8'))))
                self.btn_paste.setText("성공! ✓")
                QTimer.singleShot(2000, lambda: self.btn_paste.setText("📥 텍스트 불러오기"))
            except: QMessageBox.warning(self, "오류", "잘못된 코드입니다.")

    def save_data(self):
        with open(CONFIG_FILE, 'w', encoding='utf-8') as f: json.dump(self.get_data_dict(), f, ensure_ascii=False, indent=4)
        self.btn_save.setText("저장 완료! ✓"); self.btn_save.setStyleSheet("background-color: #10b981; color: white; border: none;")
        QTimer.singleShot(2000, lambda: [self.btn_save.setText("로컬 저장"), self.btn_save.setStyleSheet("")])

    def load_data(self, silent=False):
        target_file = CONFIG_FILE if os.path.exists(CONFIG_FILE) else LEGACY_CONFIG_FILE
        if not os.path.exists(target_file): return
        try:
            with open(target_file, 'r', encoding='utf-8') as f: self.load_data_dict(json.load(f))
            if not silent:
                self.btn_load.setText("완료! ✓"); self.btn_load.setStyleSheet("background-color: #10b981; color: white; border: none;")
                QTimer.singleShot(2000, lambda: [self.btn_load.setText("로컬 불러오기"), self.btn_load.setStyleSheet("")])
        except: pass

if __name__ == '__main__':
    app = QApplication(sys.argv)
    window = SimulatorApp()
    window.show()
    sys.exit(app.exec_())
