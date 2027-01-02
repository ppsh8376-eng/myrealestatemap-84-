import sys
import json
import os
import re
import html as html_lib
import base64
import urllib.parse
from datetime import datetime
from PyQt5.QtWidgets import (QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout,
                             QLabel, QLineEdit, QTableWidget, QTableWidgetItem, QHeaderView,
                             QPushButton, QFrame, QGridLayout, QItemDelegate, QStyledItemDelegate, QInputDialog, QMessageBox, QTabWidget,
                             QScrollArea, QCheckBox, QComboBox, QListWidget, QListWidgetItem, QTextEdit, QTextBrowser, QStackedWidget)
from PyQt5.QtCore import Qt, QEvent, QTimer
from PyQt5.QtGui import QColor, QFont, QPen


class AnchorRowDelegate(QStyledItemDelegate):
    def __init__(self, parent=None):
        super().__init__(parent)
        self.anchor_row = -1
        self.total_cols = 19

    def paint(self, painter, option, index):
        super().paint(painter, option, index)
        if index.row() == self.anchor_row and self.anchor_row >= 2:
            painter.save()
            pen = QPen(QColor("#ef4444"), 2)
            painter.setPen(pen)
            r = option.rect
            painter.drawLine(r.left(), r.top() + 1, r.right(), r.top() + 1)
            painter.drawLine(r.left(), r.bottom(), r.right(), r.bottom())
            if index.column() == 0:
                painter.drawLine(r.left() + 1, r.top(), r.left() + 1, r.bottom())
            if index.column() == self.total_cols - 1:
                painter.drawLine(r.right(), r.top(), r.right(), r.bottom())
            painter.restore()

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
        self.setWindowTitle("자산 성장 시뮬레이터 Rev 1.39")
        self.resize(1720, 960)
        
        QApplication.instance().installEventFilter(self)
        
        self.is_calculating = False
        self.is_db_calculating = False
        self.is_re_calculating = False
        self.table_data = {}
        self.last_nw_by_year = {}
        self.is_expense_mode = False
        self.strategy_checklist = {}
        self.monthly_reports = []
        self.current_report_idx = -1
        self.is_report_edit_mode = False
        self.primary_jump_target = ""
        self.milestone_years = {"jump": 2029, "jump_name": "티에르원 66㎡", "ob24": 2034, "ob34": 2038}
        self.real_estate_list = self.get_default_real_estate_list()
        self.bonus_db = [
            {"year": 2023, "op": 0.0, "pct": 820.0},
            {"year": 2024, "op": 0.0, "pct": 0.0},
            {"year": 2025, "op": 23.47, "pct": 2964.0},
            {"year": 2026, "op": 47.21, "pct": 3704.0},
            {"year": 2027, "op": 0.0, "pct": 0.0}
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
                font-family: 'Malgun Gothic';
                font-size: 13px;
                font-weight: bold;
                color: #64748b;
                background: #e2e8f0;
                border: 1px solid transparent;
                min-width: 155px;
                padding: 10px 26px;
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

        ver_badge = QLabel("Rev 1.39")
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
        self.tabs.setUsesScrollButtons(False)
        self.tabs.tabBar().setExpanding(False)
        main_layout.addWidget(self.tabs)
        
        self.tab1 = QWidget()
        self.tab1_layout = QVBoxLayout(self.tab1)
        self.tab1_layout.setContentsMargins(15, 15, 15, 15)
        self.tabs.addTab(self.tab1, "📊 메인 시뮬레이터")

        self.tab2 = QWidget()
        self.tab2_layout = QVBoxLayout(self.tab2)
        self.tab2_layout.setContentsMargins(20, 20, 20, 20)
        self.tabs.addTab(self.tab2, "📈 성과급 DB 설정")

        self.tab_re = QWidget()
        self.tab_re_layout = QVBoxLayout(self.tab_re)
        self.tab_re_layout.setContentsMargins(16, 16, 16, 16)
        self.tab_re_layout.setSpacing(12)
        self.tabs.addTab(self.tab_re, "🏠 부동산 예측")

        self.tab3 = QWidget()
        self.tab3_layout = QVBoxLayout(self.tab3)
        self.tab3_layout.setContentsMargins(16, 16, 16, 16)
        self.tabs.addTab(self.tab3, "🧭 통합 전략 가이드")

        self.tab_report = QWidget()
        self.tab_report_layout = QVBoxLayout(self.tab_report)
        self.tab_report_layout.setContentsMargins(16, 16, 16, 16)
        self.tab_report_layout.setSpacing(12)
        self.tabs.addTab(self.tab_report, "📋 레포트 관리")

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
        
        self.input_re_base_year = QLineEdit("2026")
        self.input_re_24 = QLineEdit("4000000000")
        self.input_re_34 = QLineEdit("5000000000")
        self.input_re_rate = QLineEdit("6")
        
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
        
        self.tab1_layout.addLayout(input_cards_layout)

        # LAG FIX: Using editingFinished instead of textChanged
        all_calc_inputs = [self.input_net_worth, self.input_salary, self.input_base_salary, self.input_salary_inc, self.input_salary_ceiling, 
                           self.input_savings, self.input_return, self.input_re_base_year, self.input_re_rate, 
                           self.input_bonus_p0, self.input_bonus_p1, self.input_bonus_p2]
        for i in all_calc_inputs:
            i.editingFinished.connect(self.calculate)
            
        info_layout = QHBoxLayout()
        info_lbl = QLabel("✎ <b>편집 가능 열 (더블클릭 수정, 빈칸 시 자동복원):</b>  영업이익 · 세전연봉 · 기본급 ｜ 당해/누적지출 · 여친저축 ｜ 투자/누적투자수입 · 누적순자산 ｜ 부동산/주식 전략   <i>(빨간 테두리 = 현재 기준 연도)</i>")
        info_lbl.setTextFormat(Qt.RichText)
        info_lbl.setStyleSheet("font-family: 'Malgun Gothic'; color: #334155; font-size: 12px; font-weight: normal;")
        info_layout.addWidget(info_lbl)
        info_layout.addStretch()
        
        self.btn_reset_anchor = QPushButton("🔄 모든 직접 입력값 초기화")
        self.btn_reset_anchor.setStyleSheet("background-color: #fff1f2; color: #be123c; border: 1px solid #fecdd3; border-radius: 7px; padding: 6px 12px; font-size: 12px; font-weight: bold;")
        self.btn_reset_anchor.clicked.connect(self.reset_anchor)
        info_layout.addWidget(self.btn_reset_anchor)
        self.tab1_layout.addLayout(info_layout)
        
        # Modern Fintech KPI Summary Strip (replaces old yellow banner)
        kpi_layout = QHBoxLayout()
        kpi_layout.setSpacing(12)

        def make_kpi_card(title, accent_hex, badge_bg, badge_fg):
            card = QFrame()
            card.setStyleSheet(
                f"QFrame {{ background-color: #ffffff; border: 1px solid #e2e8f0; border-left: 4px solid {accent_hex}; border-radius: 10px; }}"
            )
            cl = QVBoxLayout(card)
            cl.setContentsMargins(14, 10, 14, 10)
            cl.setSpacing(4)
            t_lbl = QLabel(title)
            t_lbl.setStyleSheet("font-family: 'Malgun Gothic'; font-size: 11px; font-weight: bold; color: #64748b; border: none; background: transparent;")
            v_lbl = QLabel("-")
            v_lbl.setStyleSheet("font-family: 'Malgun Gothic'; font-size: 15px; font-weight: bold; color: #0f172a; border: none; background: transparent;")
            s_lbl = QLabel("계산 중...")
            s_lbl.setStyleSheet(f"font-family: 'Malgun Gothic'; font-size: 11px; font-weight: bold; color: {badge_fg}; background: {badge_bg}; border-radius: 5px; padding: 2px 7px; border: none;")
            cl.addWidget(t_lbl)
            cl.addWidget(v_lbl)
            cl.addWidget(s_lbl, 0, Qt.AlignLeft)
            return card, v_lbl, s_lbl

        c1, self.kpi_nw_val, self.kpi_nw_sub = make_kpi_card("💎 순자산 성장 (현재 → 2029년)", "#2563eb", "#eff6ff", "#1d4ed8")
        c2, self.kpi_jump_val, self.kpi_jump_sub = make_kpi_card("🏙️ 1차 점프 (대출 활용 권장)", "#0ea5e9", "#f0f9ff", "#0369a1")
        c3, self.kpi_ob24_val, self.kpi_ob24_sub = make_kpi_card("🏠 목표 1 · 원베일리 24평", "#7c3aed", "#f5f3ff", "#6d28d9")
        c4, self.kpi_ob34_val, self.kpi_ob34_sub = make_kpi_card("👑 최종 정착 · 원베일리 34평", "#059669", "#ecfdf5", "#047857")
        for c in [c1, c2, c3, c4]:
            kpi_layout.addWidget(c, 1)
        self.tab1_layout.addLayout(kpi_layout)

        self.table = QTableWidget()
        self.table.setColumnCount(19)
        self.anchor_delegate = AnchorRowDelegate(self.table)
        self.table.setItemDelegate(self.anchor_delegate)
        self.table.horizontalHeader().setVisible(False)
        
        header = self.table.horizontalHeader()
        for i in range(17):
            header.setSectionResizeMode(i, QHeaderView.ResizeToContents)
        header.setSectionResizeMode(17, QHeaderView.Stretch)
        header.setSectionResizeMode(18, QHeaderView.Stretch)
        self.table.verticalHeader().setVisible(False)
        self.table.setShowGrid(True)
        self.tab1_layout.addWidget(self.table, 1)
        
        # --- SETUP TAB 2 ---
        t2_title = QLabel("성과급 지급 기록 데이터베이스")
        t2_title.setStyleSheet("font-size: 18px; font-weight: bold; color: #111827; margin-bottom: 5px;")
        self.tab2_layout.addWidget(t2_title)
        
        t2_desc = QLabel("과거 연도별 전년도 영업이익과 실제 지급된 성과급 파이(%)를 리스트로 관리하세요.\n데이터를 바탕으로 '영업이익 1조당 평균 배수'가 산출되어 메인 시뮬레이터에 자동 반영됩니다.")
        t2_desc.setStyleSheet("color: #4b5563; margin-bottom: 15px;")
        self.tab2_layout.addWidget(t2_desc)
        
        self.lbl_avg_mult = QLabel("📈 평균 1조당 성과급 배수: -")
        self.lbl_avg_mult.setStyleSheet("font-family: 'Malgun Gothic'; font-size: 15px; font-weight: bold; color: #1d4ed8; background: #eff6ff; padding: 12px 16px; border-radius: 10px; border: 1px solid #bfdbfe;")
        self.tab2_layout.addWidget(self.lbl_avg_mult)

        # Inline Quick-Add Bar for Bonus DB
        add_bar = QFrame()
        add_bar.setStyleSheet("QFrame { background-color: #ffffff; border: 1px solid #e2e8f0; border-left: 4px solid #2563eb; border-radius: 10px; }")
        add_bar_layout = QHBoxLayout(add_bar)
        add_bar_layout.setContentsMargins(14, 10, 14, 10)
        add_bar_layout.setSpacing(10)

        add_bar_layout.addWidget(QLabel("지급 연도:", styleSheet="border:none;background:transparent;font-weight:bold;color:#334155;"))
        self.input_db_year = QLineEdit("2028")
        self.input_db_year.setFixedWidth(80)
        add_bar_layout.addWidget(self.input_db_year)

        add_bar_layout.addWidget(QLabel("전년도 영업이익(조):", styleSheet="border:none;background:transparent;font-weight:bold;color:#334155;"))
        self.input_db_op = QLineEdit("")
        self.input_db_op.setPlaceholderText("예: 80.5")
        self.input_db_op.setFixedWidth(110)
        add_bar_layout.addWidget(self.input_db_op)

        add_bar_layout.addWidget(QLabel("지급 성과급(%):", styleSheet="border:none;background:transparent;font-weight:bold;color:#334155;"))
        self.input_db_pct = QLineEdit("")
        self.input_db_pct.setPlaceholderText("예: 5000")
        self.input_db_pct.setFixedWidth(110)
        add_bar_layout.addWidget(self.input_db_pct)

        btn_quick_add_db = QPushButton("➕ 성과급 기록 추가")
        btn_quick_add_db.setObjectName("PrimaryBtn")
        btn_quick_add_db.clicked.connect(self.quick_add_db_row)
        add_bar_layout.addWidget(btn_quick_add_db)
        add_bar_layout.addStretch()
        self.tab2_layout.addWidget(add_bar)
        
        self.db_table = QTableWidget()
        self.db_table.setColumnCount(5)
        self.db_table.setHorizontalHeaderLabels(["지급 연도(년)", "전년도 영업이익(조)", "지급 성과급(%)", "1조당 배수(%)", "작업"])
        self.db_table.horizontalHeader().setSectionResizeMode(QHeaderView.Stretch)
        self.db_table.itemChanged.connect(self.on_db_item_changed)
        self.tab2_layout.addWidget(self.db_table)
        
        btn_add_db = QPushButton("➕ 빈 행 바로 추가")
        btn_add_db.setStyleSheet("padding: 10px; font-size: 13px;")
        btn_add_db.clicked.connect(self.add_db_row)
        self.tab2_layout.addWidget(btn_add_db)

        # --- SETUP TAB 3: REAL ESTATE PREDICTION ---
        self.setup_real_estate_tab()

        # --- SETUP TAB 4: INTEGRATED STRATEGY GUIDE ---
        self.setup_strategy_tab()

        # --- SETUP TAB 5: REPORT MANAGEMENT ---
        self.setup_report_tab()
        
        self.render_bonus_db()

        self.load_data(silent=True)
        if self.table.rowCount() == 0:
            self.sync_table_rows()
            
        self.table.itemChanged.connect(self.on_item_changed)

    # --- DB Tab Logic ---
    def quick_add_db_row(self):
        try:
            y = int(self.input_db_year.text().strip())
        except:
            y = 2027 if not self.bonus_db else max(r['year'] for r in self.bonus_db) + 1
        try: op = float(self.input_db_op.text().replace(',', '').strip() or 0.0)
        except: op = 0.0
        try: pct = float(self.input_db_pct.text().replace(',', '').strip() or 0.0)
        except: pct = 0.0

        existing = next((r for r in self.bonus_db if r['year'] == y), None)
        if existing:
            existing['op'] = op
            existing['pct'] = pct
        else:
            self.bonus_db.append({"year": y, "op": op, "pct": pct})
            self.bonus_db.sort(key=lambda r: r['year'])

        self.input_db_year.setText(str(max(r['year'] for r in self.bonus_db) + 1))
        self.input_db_op.clear()
        self.input_db_pct.clear()
        self.render_bonus_db()

    def add_db_row(self):
        y = 2027 if not self.bonus_db else max(r['year'] for r in self.bonus_db) + 1
        self.bonus_db.append({"year": y, "op": 0.0, "pct": 0.0})
        if hasattr(self, 'input_db_year'):
            self.input_db_year.setText(str(y + 1))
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
        
        # Create category header row (Modern Fintech 2-tier palette: deep bold category bar + crisp soft sub-header)
        groups = [
            ("기본", 0, 2, "#1e293b", "#f1f5f9", "#ffffff", "#334155", ["연도", "나이"]),
            ("소득 및 성과급", 2, 7, "#1d4ed8", "#eff6ff", "#ffffff", "#1e3a8a", ["영업이익(조) ✎", "세전 연봉 ✎", "기본급 ✎", "성과급 비율(%)", "세전 성과급", "세전 총수입", "세후 수입"]),
            ("지출 및 저축", 9, 4, "#be123c", "#fff1f2", "#ffffff", "#9f1239", ["당해 지출액 ✎", "누적 지출액 ✎", "여친 저축액 ✎", "당해 총저축액"]),
            ("투자 및 순자산", 13, 4, "#047857", "#ecfdf5", "#ffffff", "#065f46", ["투자/외부수입 ✎", "누적 투자수입 ✎", "누적 순자산 ✎", "당해 수익률(%)"]),
            ("연도별 액션 비고 (더블클릭 수정)", 17, 2, "#6d28d9", "#f5f3ff", "#ffffff", "#5b21b6", ["부동산 전략 ✎", "주식 · 포트폴리오 전략 ✎"])
        ]
        
        self.table.setRowHeight(0, 34)
        self.table.setRowHeight(1, 34)
        for name, col, span, bg, sub_bg, fg, sub_fg, cols in groups:
            self.table.setSpan(0, col, 1, span)
            item = QTableWidgetItem(name)
            item.setTextAlignment(Qt.AlignCenter)
            font = item.font()
            font.setBold(True)
            font.setPointSize(9)
            item.setFont(font)
            item.setBackground(QColor(bg))
            item.setForeground(QColor(fg))
            item.setFlags(Qt.ItemIsEnabled)
            self.table.setItem(0, col, item)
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
                c_item.setForeground(QColor(sub_fg))
                c_item.setFlags(Qt.ItemIsEnabled)
                self.table.setItem(1, col + j, c_item)

        for i in range(2, target_rows + 2):
            self.table.setRowHeight(i, 32)
            year = start_year + i - 2
            age = year - birth_year + 1
            for col in range(19):
                item = QTableWidgetItem("")
                if col < 2:
                    item.setTextAlignment(Qt.AlignCenter)
                elif col >= 17:
                    item.setTextAlignment(Qt.AlignLeft | Qt.AlignVCenter)
                else:
                    item.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
                if col in [2, 3, 4, 9, 10, 11, 13, 14, 15, 17, 18]:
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
        
        col_keys = {2: 'op', 3: 'sal', 4: 'baseSal', 9: 'exp', 10: 'cumExp', 11: 'gf', 13: 'invInc', 14: 'cumInv', 15: 'nw', 17: 'reNote', 18: 'stNote'}
        if col in col_keys:
            key = col_keys[col]
            if year not in self.table_data: self.table_data[year] = {}
            if col in (17, 18):
                raw_txt = text.strip()
                if raw_txt == "":
                    if key in self.table_data[year]:
                        del self.table_data[year][key]
                        if not self.table_data[year]: del self.table_data[year]
                else:
                    self.table_data[year][key] = raw_txt
                return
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
        
        zebra_bg = QColor("#ffffff") if (row % 2 == 0) else QColor("#f8fafc")
        if is_anchor:
            zebra_bg = QColor("#fef2f2")
        bg_color, fg_color = zebra_bg, QColor("#0f172a")
        
        if col in [0, 1]:
            bg_color, fg_color = zebra_bg, QColor("#b91c1c") if is_anchor else QColor("#0f172a")
            if col == 0 or is_anchor: font.setBold(True)
        elif col in [2, 3, 4]: bg_color, fg_color = zebra_bg, QColor("#1e40af")
        elif col == 5: bg_color, fg_color = zebra_bg, QColor("#0369a1")
        elif col in [6, 7]: bg_color, fg_color = zebra_bg, QColor("#1e293b")
        elif col == 8:
            bg_color, fg_color = (QColor("#fef2f2") if is_anchor else QColor("#eff6ff")), QColor("#1e3a8a")
            font.setBold(True)
        elif col in [9, 10]: bg_color, fg_color = zebra_bg, QColor("#be123c")
        elif col == 11: bg_color, fg_color = zebra_bg, QColor("#9333ea")
        elif col == 12:
            bg_color, fg_color = (QColor("#fef2f2") if is_anchor else QColor("#fff1f2")), QColor("#9f1239")
            font.setBold(True)
        elif col in [13, 14]: bg_color, fg_color = zebra_bg, QColor("#047857")
        elif col == 15:
            bg_color, fg_color = (QColor("#fee2e2") if is_anchor else QColor("#d1fae5")), (QColor("#991b1b") if is_anchor else QColor("#065f46"))
            font.setBold(True)
        elif col == 16:
            bg_color, fg_color = zebra_bg, QColor("#047857")
            font.setBold(True)
        elif col == 17:
            is_star = "★" in disp
            if is_anchor:
                bg_color, fg_color = QColor("#fef2f2"), QColor("#5b21b6")
            elif is_star:
                bg_color, fg_color = QColor("#ede9fe"), QColor("#4c1d95")
                font.setBold(True)
            else:
                bg_color, fg_color = (QColor("#faf5ff") if (row % 2 == 0) else QColor("#f5f3ff")), QColor("#5b21b6")
        elif col == 18:
            is_star = "★" in disp
            bg_color, fg_color = zebra_bg, (QColor("#0f172a") if is_star else QColor("#334155"))
            if is_star: font.setBold(True)
                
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
                if db_row and (db_row['pct'] > 0 or y <= 2026):
                    base_pct_history[y] = db_row['pct']
                else:
                    base_pct_history[y] = op * self.avg_mult
                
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
            nw_by_year = {}
            bold_font = QFont(); bold_font.setBold(True)

            self.anchor_delegate.anchor_row = -1
            for r in range(2, self.table.rowCount()):
                y = start_year + r - 2
                age = y - int(self.input_birth_year.text() or 1997) + 1
                ov = self.table_data.get(y, {})
                is_anchor = (y == anchor_year)
                if is_anchor:
                    self.anchor_delegate.anchor_row = r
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
                nw_by_year[y] = current_nw
                
                actual_rr = (inv_inc / current_nw * 100) if current_nw > 0 else 0
                
                if is_past:
                    sum_ret += actual_rr; cnt_ret += 1
                    sum_exp += expense; cnt_exp += 1
                
                re24_val = re24 * ((1 + re_rate) ** (y - re_base_year))
                re34_val = re34 * ((1 + re_rate) ** (y - re_base_year))

                for c in [0, 1]:
                    itm = self.table.item(r, c)
                    row_bg = QColor("#fef2f2") if is_anchor else (QColor("#ffffff") if (r % 2 == 0) else QColor("#f8fafc"))
                    row_fg = QColor("#b91c1c") if is_anchor else QColor("#0f172a")
                    fnt = itm.font(); fnt.setItalic(False); fnt.setBold(c == 0 or is_anchor); itm.setFont(fnt)
                    itm.setBackground(row_bg); itm.setForeground(row_fg)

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

                # Auto-generated action notes (editable by user via tableData[y]['reNote'/'stNote'])
                if 'reNote' in ov:
                    re_note = str(ov['reNote'])
                else:
                    re_note = self.get_default_re_note(y, current_nw)
                if 'stNote' in ov:
                    st_note = str(ov['stNote'])
                else:
                    st_note = self.get_default_stock_note(y, current_nw)
                self.update_item_ui(r, 17, re_note, is_past, is_anchor, 'text')
                self.update_item_ui(r, 18, st_note, is_past, is_anchor, 'text')

            self.last_nw_by_year = nw_by_year

            parts = []
            if cnt_ret > 0:
                parts.append(f"📊 과거 평균 수익률: {sum_ret/cnt_ret:.2f}% ｜ 평균 연지출: {int(sum_exp/cnt_exp):,}원")
            if cnt_sal_inc > 0:
                parts.append(f"📉 평균 연봉인상: {sum_sal_inc/cnt_sal_inc:.2f}%")
                
            if parts:
                self.lbl_stats.setText(" ｜ ".join(parts))
            else:
                self.lbl_stats.setText("📊 과거 기록 없음 (표에 ✏️값을 덮어쓰면 평균이 계산됩니다)")

            self.render_real_estate_projection()
            self.refresh_dynamic_re_notes(start_year, anchor_year)
            self.update_strategy_live_summary(nw_by_year)
            self.table.viewport().update()
                
        except Exception as e: pass
        finally: self.is_calculating = False

    def refresh_dynamic_re_notes(self, start_year, anchor_year):
        for r in range(2, self.table.rowCount()):
            y = start_year + r - 2
            ov = self.table_data.get(y, {})
            is_anchor = (y == anchor_year)
            is_past = (anchor_year is not None and y <= anchor_year)
            nw = self.last_nw_by_year.get(y, 0)
            re_note = str(ov['reNote']) if 'reNote' in ov else self.get_default_re_note(y, nw)
            st_note = str(ov['stNote']) if 'stNote' in ov else self.get_default_stock_note(y, nw)
            self.update_item_ui(r, 17, re_note, is_past, is_anchor, 'text')
            self.update_item_ui(r, 18, st_note, is_past, is_anchor, 'text')

    def get_default_re_note(self, year, nw):
        jy = self.milestone_years.get("jump") or 2029
        jname = self.milestone_years.get("jump_name") or "1차 점프"
        o24 = self.milestone_years.get("ob24") or 2035
        o34 = self.milestone_years.get("ob34") or 2038
        if year < 2025: return "시드머니 적립기"
        if year == 2025: return "영통 1주택 매수 완료"
        if year == 2026: return "영통 1주택 보유 · 전세 유지"
        if year == 2027: return "영통 2년 도달(4월) · 매도 검토"
        if year == 2028 and jy > 2028: return "출산 · 기흥/처인/영통 59~84㎡ 전세"
        if year == jy: return f"★ 1차 점프 ({jname} · 주담대+사내대출)"
        if year == o24: return "★ 원베일리 24평 진입 가능"
        if year == o34: return "★ 원베일리 34평 최종 정착"
        if jy < year < o24: return "1차 점프 보유 또는 전세 유지"
        if o24 < year < o34: return "원베일리 34평 자금 축적"
        if year > o34: return "핵심지 실거주 유지 · 자산 보전"
        return "영통 매도 · 1차 점프 자금 준비"

    def get_default_stock_note(self, year, nw):
        jy = self.milestone_years.get("jump") or 2029
        o24 = self.milestone_years.get("ob24") or 2035
        o34 = self.milestone_years.get("ob34") or 2038
        if year <= 2025: return "초기 투자 · 시드 구축"
        if year < jy - 1: return "개별 성장주(빅테크·반도체) 집중"
        if year == jy - 1: return "15억+ 개별주 축소 · 계약금 SGOV 분리"
        if year == jy: return "VOO 70 / GLD 15 / SGOV 15 전환"
        if jy < year < o24: return "안정형 자산배분 + IRP/연금저축"
        if o24 <= year < o34: return "핵심지수·채권·금 방어형 복리"
        return "배당·채권·금 현금흐름 완성"

    def get_default_real_estate_list(self, re24=4000000000, re34=5000000000, rate=6.0, base_year=2026):
        adj = 1.06 ** (base_year - 2026)
        return [
            {"name": "판교 백현·봇들 84㎡", "role": "1차 점프 1순위 (2030~31)", "price": int(round(2400000000 * adj / 10000000) * 10000000), "rate": 6.0, "loan": 400000000},
            {"name": "분당 정자·수내 84㎡", "role": "1차 점프 2순위 (2029~31)", "price": int(round(2000000000 * adj / 10000000) * 10000000), "rate": 6.0, "loan": 400000000},
            {"name": "송파 헬리오시티 59㎡", "role": "강남권 이직 시 (2030~31)", "price": int(round(2450000000 * adj / 10000000) * 10000000), "rate": 6.0, "loan": 400000000},
            {"name": "반포 원베일리 24평(59㎡)", "role": "최종 목표 1 (2034~35)", "price": int(re24), "rate": float(rate), "loan": 200000000},
            {"name": "반포 원베일리 34평(84㎡)", "role": "최종 정착 (2036~38)", "price": int(re34), "rate": float(rate), "loan": 200000000},
        ]

    def setup_real_estate_tab(self):
        # Top Control Card
        ctrl_frame = QFrame()
        ctrl_frame.setStyleSheet("QFrame { background-color: #ffffff; border: 1px solid #e2e8f0; border-top: 4px solid #d97706; border-radius: 10px; }")
        ctrl_layout = QHBoxLayout(ctrl_frame)
        ctrl_layout.setContentsMargins(16, 12, 16, 12)
        ctrl_layout.setSpacing(14)

        re_title = QLabel("🏠 다중 부동산 목표 시뮬레이터")
        re_title.setStyleSheet("font-size: 15px; font-weight: 800; color: #b45309; border: none; background: transparent;")
        ctrl_layout.addWidget(re_title)

        ctrl_layout.addWidget(QLabel("가격 기준 연도(년):", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"))
        self.input_re_base_year.setFixedWidth(85)
        ctrl_layout.addWidget(self.input_re_base_year)

        ctrl_layout.addWidget(QLabel("기본 상승률(%):", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"))
        self.input_re_rate.setFixedWidth(75)
        ctrl_layout.addWidget(self.input_re_rate)

        btn_apply_rate = QPushButton("일괄 적용")
        btn_apply_rate.setStyleSheet("background-color: #fffbeb; color: #b45309; border: 1px solid #fcd34d; padding: 6px 12px;")
        btn_apply_rate.clicked.connect(self.apply_global_re_rate)
        ctrl_layout.addWidget(btn_apply_rate)

        ctrl_layout.addWidget(QLabel("1차 점프 대표 단지:", styleSheet="border:none;background:transparent;font-weight:bold;color:#0369a1;margin-left:8px;"))
        self.combo_jump_target = QComboBox()
        self.combo_jump_target.setMinimumWidth(220)
        self.combo_jump_target.setStyleSheet("QComboBox { border: 1px solid #7dd3fc; border-radius: 7px; padding: 6px 10px; font-size: 12px; font-weight: bold; background-color: #f0f9ff; color: #0c4a6e; }")
        self.combo_jump_target.currentTextChanged.connect(self.on_jump_target_changed)
        ctrl_layout.addWidget(self.combo_jump_target)

        ctrl_layout.addStretch()

        btn_add_re = QPushButton("➕ 부동산 단지 추가")
        btn_add_re.setObjectName("PrimaryBtn")
        btn_add_re.clicked.connect(self.add_real_estate_row)
        ctrl_layout.addWidget(btn_add_re)

        self.tab_re_layout.addWidget(ctrl_frame)

        # Legend
        legend_lbl = QLabel("<div style=\"font-family:'Malgun Gothic'; font-size:12px; color:#334155;\"><b>[표시 안내]</b>  <span style='color:#1d4ed8;'><b>🔑 대출 활용 달성 (권장 기준)</b> = 순자산 + 대출 &gt;= 매매가 + 취득세·복비(3.8%)</span>   ｜   <span style='color:#047857;'><b>✅ 무대출(현금) 기준</b> = 100% 순자산 참고치</span>   ｜   주담대 금리(~4%)가 투자수익률(10~13%)보다 낮으므로 <b>허용 대출 최대 활용</b>이 자산 증식에 유리합니다.</div>")
        legend_lbl.setTextFormat(Qt.RichText)
        legend_lbl.setStyleSheet("font-family: 'Malgun Gothic'; color: #334155; font-size: 12px; font-weight: normal; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 12px;")
        self.tab_re_layout.addWidget(legend_lbl)

        # Config Table (Editable list of properties)
        self.re_config_table = QTableWidget()
        self.re_config_table.setColumnCount(8)
        self.re_config_table.setHorizontalHeaderLabels([
            "단지명", "단계 / 역할", "기준가(원)", "상승률(%)", "대출 반영(원)",
            "🔑 대출 활용 달성(권장)", "✅ 무대출(현금) 기준", "작업"
        ])
        self.re_config_table.verticalHeader().setVisible(False)
        self.re_config_table.setMaximumHeight(235)
        self.re_config_table.horizontalHeader().setSectionResizeMode(0, QHeaderView.Stretch)
        self.re_config_table.horizontalHeader().setSectionResizeMode(1, QHeaderView.ResizeToContents)
        for c in range(2, 7):
            self.re_config_table.horizontalHeader().setSectionResizeMode(c, QHeaderView.ResizeToContents)
        self.re_config_table.horizontalHeader().setSectionResizeMode(7, QHeaderView.Fixed)
        self.re_config_table.setColumnWidth(7, 75)
        self.re_config_table.itemChanged.connect(self.on_re_item_changed)
        self.tab_re_layout.addWidget(self.re_config_table)

        # Year-by-year Projection Table
        self.re_proj_table = QTableWidget()
        self.re_proj_table.verticalHeader().setVisible(False)
        self.re_proj_table.setShowGrid(True)
        self.tab_re_layout.addWidget(self.re_proj_table, 1)

        self.render_re_config_table()

    def apply_global_re_rate(self):
        try: r = float(self.input_re_rate.text() or 6.0)
        except: r = 6.0
        for item in self.real_estate_list:
            item["rate"] = r
        self.render_re_config_table()
        self.render_real_estate_projection()

    def add_real_estate_row(self):
        try: r = float(self.input_re_rate.text() or 6.0)
        except: r = 6.0
        self.real_estate_list.append({
            "name": f"관심 단지 {len(self.real_estate_list) + 1}",
            "role": "후보 비교",
            "price": 2000000000,
            "rate": r,
            "loan": 400000000
        })
        self.render_re_config_table()
        self.render_real_estate_projection()

    def remove_real_estate_row(self, idx):
        if len(self.real_estate_list) <= 1:
            QMessageBox.information(self, "안내", "최소 1개 이상의 부동산 단지는 유지해야 합니다.")
            return
        if 0 <= idx < len(self.real_estate_list):
            self.real_estate_list.pop(idx)
            self.render_re_config_table()
            self.render_real_estate_projection()

    def on_jump_target_changed(self, text):
        if self.is_re_calculating or not text: return
        self.primary_jump_target = text
        self.render_real_estate_projection()

    def sync_jump_target_combo(self):
        if not hasattr(self, 'combo_jump_target'): return
        self.combo_jump_target.blockSignals(True)
        names = [str(p.get("name", "")) for p in self.real_estate_list if p.get("name")]
        self.combo_jump_target.clear()
        self.combo_jump_target.addItems(names)
        if self.primary_jump_target in names:
            self.combo_jump_target.setCurrentText(self.primary_jump_target)
        elif names:
            self.primary_jump_target = names[0]
            self.combo_jump_target.setCurrentIndex(0)
        self.combo_jump_target.blockSignals(False)

    def render_re_config_table(self):
        if not hasattr(self, 're_config_table'): return
        self.is_re_calculating = True
        self.re_config_table.blockSignals(True)
        self.re_config_table.setRowCount(len(self.real_estate_list))
        for i, prop in enumerate(self.real_estate_list):
            self.re_config_table.setRowHeight(i, 32)
            vals = [
                str(prop.get("name", "")),
                str(prop.get("role", "")),
                f"{int(prop.get('price', 0)):,}",
                f"{float(prop.get('rate', 6.0)):.2f}",
                f"{int(prop.get('loan', 0)):,}",
            ]
            for c, val in enumerate(vals):
                itm = QTableWidgetItem(val)
                itm.setTextAlignment(Qt.AlignLeft | Qt.AlignVCenter if c < 2 else Qt.AlignRight | Qt.AlignVCenter)
                if c == 0:
                    f = itm.font(); f.setBold(True); itm.setFont(f)
                self.re_config_table.setItem(i, c, itm)

            for c in [5, 6]:
                ro = QTableWidgetItem("-")
                ro.setFlags(Qt.ItemIsEnabled | Qt.ItemIsSelectable)
                ro.setTextAlignment(Qt.AlignCenter)
                self.re_config_table.setItem(i, c, ro)

            btn_del = QPushButton("삭제")
            btn_del.setStyleSheet("background-color: #fff1f2; color: #be123c; border: 1px solid #fecdd3; border-radius: 6px; padding: 3px 8px; font-size: 11px;")
            btn_del.clicked.connect(lambda checked, idx=i: self.remove_real_estate_row(idx))
            self.re_config_table.setCellWidget(i, 7, btn_del)

        self.re_config_table.blockSignals(False)
        self.is_re_calculating = False
        self.sync_jump_target_combo()

    def on_re_item_changed(self, item):
        if self.is_re_calculating: return
        r, c = item.row(), item.column()
        if not (0 <= r < len(self.real_estate_list)): return
        txt = item.text().replace(',', '').strip()
        try:
            if c == 0: self.real_estate_list[r]["name"] = item.text().strip()
            elif c == 1: self.real_estate_list[r]["role"] = item.text().strip()
            elif c == 2: self.real_estate_list[r]["price"] = max(0, int(float(txt or 0)))
            elif c == 3: self.real_estate_list[r]["rate"] = float(txt or 0)
            elif c == 4: self.real_estate_list[r]["loan"] = max(0, int(float(txt or 0)))
        except:
            pass
        self.render_re_config_table()
        self.render_real_estate_projection()

    def render_real_estate_projection(self):
        if not hasattr(self, 're_proj_table') or not self.last_nw_by_year: return
        try: start_year = int(self.input_start_year.text() or 2023)
        except: start_year = 2023
        try: ret_year = int(self.input_retirement.text() or 2050)
        except: ret_year = 2050
        try: birth_year = int(self.input_birth_year.text() or 1997)
        except: birth_year = 1997
        try: re_base_year = int(self.input_re_base_year.text() or 2026)
        except: re_base_year = 2026

        props = self.real_estate_list
        num_props = len(props)
        years = list(range(start_year, ret_year + 1))

        self.re_proj_table.blockSignals(True)
        self.re_proj_table.setColumnCount(3 + num_props)
        self.re_proj_table.setRowCount(len(years))

        headers = ["연도", "나이", "내 누적 순자산"] + [p.get("name", f"단지{i+1}") for i, p in enumerate(props)]
        self.re_proj_table.setHorizontalHeaderLabels(headers)
        for c in range(3 + num_props):
            self.re_proj_table.horizontalHeader().setSectionResizeMode(c, QHeaderView.ResizeToContents)

        cash_hit = [None] * num_props
        loan_hit = [None] * num_props
        cash_hit_yr = [None] * num_props
        loan_hit_yr = [None] * num_props
        bold_font = QFont(); bold_font.setBold(True)
        hide_nw = self.btn_toggle_nw.isChecked()

        for row_idx, y in enumerate(years):
            self.re_proj_table.setRowHeight(row_idx, 29)
            age = y - birth_year + 1
            nw = self.last_nw_by_year.get(y, 0)

            y_itm = QTableWidgetItem(f"{y}년"); y_itm.setTextAlignment(Qt.AlignCenter); y_itm.setFlags(Qt.ItemIsEnabled | Qt.ItemIsSelectable); y_itm.setFont(bold_font)
            a_itm = QTableWidgetItem(f"{age}세"); a_itm.setTextAlignment(Qt.AlignCenter); a_itm.setFlags(Qt.ItemIsEnabled | Qt.ItemIsSelectable)
            nw_txt = "🔒 숨김" if hide_nw else f"{int(nw):,}"
            nw_itm = QTableWidgetItem(nw_txt); nw_itm.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter); nw_itm.setFlags(Qt.ItemIsEnabled | Qt.ItemIsSelectable)
            nw_itm.setBackground(QColor("#d1fae5")); nw_itm.setForeground(QColor("#065f46")); nw_itm.setFont(bold_font)

            self.re_proj_table.setItem(row_idx, 0, y_itm)
            self.re_proj_table.setItem(row_idx, 1, a_itm)
            self.re_proj_table.setItem(row_idx, 2, nw_itm)

            for p_idx, p in enumerate(props):
                base_p = float(p.get("price", 0))
                rate_p = float(p.get("rate", 6.0)) / 100.0
                loan_p = float(p.get("loan", 0))
                val = base_p * ((1 + rate_p) ** (y - re_base_year))
                needed = val * 1.038  # 취득세·복비 3.8% 동일 적용 (대출/무대출 역전 방지)

                can_cash = nw >= needed
                can_loan = (nw + loan_p) >= needed

                if can_cash and cash_hit[p_idx] is None:
                    cash_hit[p_idx] = f"{y}년 ({age}세)"
                    cash_hit_yr[p_idx] = y
                if can_loan and loan_hit[p_idx] is None:
                    loan_hit[p_idx] = f"{y}년 ({age}세)"
                    loan_hit_yr[p_idx] = y

                suffix = " ✅" if can_cash else (" 🔑" if can_loan else "")
                cell = QTableWidgetItem(f"{int(val):,}{suffix}")
                cell.setTextAlignment(Qt.AlignRight | Qt.AlignVCenter)
                cell.setFlags(Qt.ItemIsEnabled | Qt.ItemIsSelectable)
                if can_cash:
                    cell.setBackground(QColor("#ecfdf5")); cell.setForeground(QColor("#047857")); cell.setFont(bold_font)
                elif can_loan:
                    cell.setBackground(QColor("#eff6ff")); cell.setForeground(QColor("#1d4ed8")); cell.setFont(bold_font)
                else:
                    cell.setBackground(QColor("#fffbeb")); cell.setForeground(QColor("#92400e"))
                self.re_proj_table.setItem(row_idx, 3 + p_idx, cell)

        self.re_proj_table.blockSignals(False)

        # Update summary columns in re_config_table & Tab 1 KPI Cards
        self.is_re_calculating = True
        self.re_config_table.blockSignals(True)
        for i, p in enumerate(props):
            if i < self.re_config_table.rowCount():
                l_itm = self.re_config_table.item(i, 5)
                c_itm = self.re_config_table.item(i, 6)
                if l_itm:
                    l_itm.setText(loan_hit[i] or "범위 밖")
                    l_itm.setForeground(QColor("#1d4ed8") if loan_hit[i] else QColor("#94a3b8"))
                    l_itm.setFont(bold_font)
                if c_itm:
                    c_itm.setText(cash_hit[i] or "범위 밖")
                    c_itm.setForeground(QColor("#047857") if cash_hit[i] else QColor("#94a3b8"))
                    c_itm.setFont(bold_font)
        self.re_config_table.blockSignals(False)
        self.is_re_calculating = False
        self.sync_jump_target_combo()

        # Update 4 modern KPI cards on Tab 1
        if hasattr(self, 'kpi_nw_val'):
            nw26 = self.last_nw_by_year.get(2026)
            nw29 = self.last_nw_by_year.get(2029)
            nw33 = self.last_nw_by_year.get(2033)
            f_eok = lambda v: f"{v/1e8:.2f}억" if v is not None else "-"
            self.kpi_nw_val.setText(f"{f_eok(nw26)} → {f_eok(nw29)}")
            self.kpi_nw_sub.setText(f"2033년 예상 {f_eok(nw33)}")

            def find_prop(keywords, fallback_idx):
                for idx, p in enumerate(props):
                    nm = p.get("name", "")
                    if any(k in nm for k in keywords):
                        return idx, p
                return (fallback_idx, props[fallback_idx]) if fallback_idx < len(props) else (None, None)

            j_idx, j_p = None, None
            if self.primary_jump_target:
                for idx, p in enumerate(props):
                    if p.get("name", "") == self.primary_jump_target:
                        j_idx, j_p = idx, p
                        break
            if j_idx is None:
                j_idx, j_p = find_prop(["판교", "분당", "헬리오", "옥수"], 0)
            if j_idx is not None:
                snm = j_p.get("name", "").replace("송파 ", "")
                short_j = snm.replace("정자 ", "").replace("더샵분당", "")
                self.kpi_jump_val.setText(loan_hit[j_idx] or "범위 밖")
                self.kpi_jump_sub.setText(f"{snm} · 대출 {j_p.get('loan',0)/1e8:.1f}억 기준")
                self.milestone_years["jump"] = loan_hit_yr[j_idx]
                self.milestone_years["jump_name"] = short_j

            o24_idx, _ = find_prop(["원베일리 24", "24평"], 3)
            if o24_idx is not None:
                self.kpi_ob24_val.setText(loan_hit[o24_idx] or cash_hit[o24_idx] or "범위 밖")
                self.kpi_ob24_sub.setText(f"무대출 {cash_hit[o24_idx] or '범위 밖'}")
                self.milestone_years["ob24"] = loan_hit_yr[o24_idx] or cash_hit_yr[o24_idx]

            o34_idx, _ = find_prop(["원베일리 34", "34평"], 4)
            if o34_idx is not None:
                self.kpi_ob34_val.setText(loan_hit[o34_idx] or cash_hit[o34_idx] or "범위 밖")
                self.kpi_ob34_sub.setText(f"무대출 {cash_hit[o34_idx] or '범위 밖'}")
                self.milestone_years["ob34"] = loan_hit_yr[o34_idx] or cash_hit_yr[o34_idx]

            anchor_y = max((y for y, d in self.table_data.items() if 'nw' in d), default=None)
            self.refresh_dynamic_re_notes(start_year, anchor_y)

    def setup_strategy_tab(self):
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setStyleSheet("QScrollArea { border: none; background: transparent; }")
        container = QWidget()
        container.setStyleSheet("background: transparent;")
        layout = QVBoxLayout(container)
        layout.setContentsMargins(6, 4, 12, 16)
        layout.setSpacing(14)

        # Live Status Banner (Synced with Tab 1)
        self.lbl_strategy_live = QLabel("🧭 시뮬레이터 실시간 연동 계산 중...")
        self.lbl_strategy_live.setWordWrap(True)
        self.lbl_strategy_live.setStyleSheet(
            "background: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #eff6ff, stop:0.5 #ecfdf5, stop:1 #fffbeb);"
            "color: #0f172a; border: 1px solid #bfdbfe; border-radius: 12px; padding: 14px 18px; font-size: 13px; font-weight: 700;"
        )
        layout.addWidget(self.lbl_strategy_live)

        def make_card(title, accent_hex, title_hex, body_html):
            card = QFrame()
            card.setStyleSheet(
                f"QFrame {{ background-color: #ffffff; border: 1px solid #e2e8f0; border-top: 4px solid {accent_hex}; border-radius: 10px; }}"
            )
            cl = QVBoxLayout(card)
            cl.setContentsMargins(18, 15, 18, 15)
            cl.setSpacing(10)
            tl = QLabel(title)
            tl.setStyleSheet(f"font-family: 'Malgun Gothic'; font-size: 15px; font-weight: bold; color: {title_hex}; border: none; background: transparent;")
            cl.addWidget(tl)
            bl = QLabel(f"<div style=\"font-family:'Malgun Gothic'; font-size:13px; color:#334155; line-height:160%;\">{body_html}</div>")
            bl.setWordWrap(True)
            bl.setTextFormat(Qt.RichText)
            bl.setStyleSheet("font-family: 'Malgun Gothic'; font-size: 13px; font-weight: normal; color: #334155; border: none; background: transparent;")
            cl.addWidget(bl)
            return card

        # Row 1: Core Philosophy & Step-by-Step Upgrade Roadmap to One Bailey
        row1 = QHBoxLayout()
        row1.setSpacing(14)

        re_html = """
        <p style='margin:0 0 8px 0;'><b>[핵심 철학]</b> "본인 SK하이닉스 분당 + 여자친구 용인 다보스병원(교대·정자역 820번 버스) 출퇴근을 지키며, <b>계단식 평수 전략(66㎡ → 원베일리 59㎡ → 84㎡)</b>으로 정착"</p>
        <ul style='margin:0; padding-left:18px;'>
          <li style='margin-bottom:6px;'><b>[2027~2028] 임장 완료 · 영통 비과세 확인 · 저비용 전세 복리</b>
            <br>- 2027년 핵심지 7곳(서초·송파·분당·용산·과천·성동·광진) 임장 완료 (현재 17개 앞마당, <b>서초·송파 진행중</b>).
            <br>- 영통포레파크원(계약 25.04.28 / <b>잔금·취득 25.06.27</b>): 등기부 기준 비과세 2년 기산일 확인 필수(양도세 1.02억 절세 직결). 제값 가능 시 2027 매도, 갱신 시 <b>2029 만기 제값 매도</b>.
            <br>- 2028년 출산 전 <b>기흥·처인·영통 59~84㎡ 저비용 전세</b> 이동 → 보증금 절감분 주식 복리 투입.</li>
          <li style='margin-bottom:4px;'><b>[2029] 1차 점프 → [2035 / 2038] 반포 원베일리 정착</b>
            <br>- <b>1차 점프 대표 타깃: 정자 더샵분당티에르원(느티3) 66㎡</b> (27.10 준공, 29년 하반기 일반분양 비과세 매물 확대 + 토허제 실거주·영통 처분 충족). 2029 예상가 28.35억(필요 29.42억) vs 예상 순자산 25.85억+대출 5.5억=<b>31.35억 달성</b>.
            <br>- <b>최종 정착(취득세·복비 3.8% 반영):</b> <b>반포 원베일리 24평(2035년) → 34평(2038년)</b>.</li>
        </ul>
        """
        row1.addWidget(make_card("🏠 1. 분당·다보스 맞춤 원베일리 로드맵 (2027/01 업데이트)", "#d97706", "#b45309", re_html), 1)

        stock_html = """
        <p style='margin:0 0 8px 0;'><b>[운용 원칙]</b> 연 13% 복리 엔진 + <b>반도체 이중 노출(현재 59.6%)</b> 점진 완화 + 대출 DSR 방어</p>
        <ul style='margin:0; padding-left:18px;'>
          <li style='margin-bottom:6px;'><b>주식·연금 현황(26.12 마감):</b> 주식·ETF(1.66억) 중 <b>반도체+삼성전자 59.6%(9,873만)</b> 편중, 채권(SGOV)·금(GLD) 0%. <b>한화 개인연금(733.9만)·IRP(116.2만) 원화 대기분 850만 원</b> 즉시 S&amp;P500 ETF 전환 필요.</li>
          <li style='margin-bottom:6px;'><b>2-Bucket 전환:</b> 2028년 계약금 SGOV 분리·개별주 축소 → 2029년 <b>VOO 70% + GLD 15% + SGOV 15%</b> (또는 VAA Balanced) + 연금저축·IRP S&amp;P500 매년 적립.</li>
          <li style='margin-bottom:4px;'><b>2029 대출 조달 전략 &amp; 리스크 점검:</b>
            <br>- <b>[최적 5.5억]</b> 은행 주담대 4억 선실행 → 잔금일 후 3개월 내(전액 보증보험) <b>사내 매입대출 1.5억</b>(기혼 2억−전세 0.5억, 본인 1.5%/세후 ~2.5~3.0%) 후취 실행으로 DSR 방어.
            <br>- <b>[보수적 리스크]</b> 기존 전세대출(잔액 4,361만) 유주택 전환 이력으로 사내 추가대출 불가 시에도 주담대 4억 단독(29.85억, 버퍼 0.43억)으로 2029 매수 가능 → <b>복지 담당자 사전 확인 필수</b>.</li>
        </ul>
        """
        row1.addWidget(make_card("📈 2. 주식 복리 엔진 & 주담대·사내대출 전략", "#2563eb", "#1e40af", stock_html), 1)
        layout.addLayout(row1)

        # Row 2: Lego Strategy & Financial Diagnosis
        row2 = QHBoxLayout()
        row2.setSpacing(14)

        lego_html = """
        <p style='margin:0 0 8px 0;'><b>[2026~2027 집행 현황]</b> 2026년 총 <b>59.8만 원</b>(캡 내 안정) ｜ <b>2027-01-01 모듈러 4종 64.6만 원</b> 선집행 → <b>2027 잔여 캡 약 185~235만 원</b></p>
        <ul style='margin:0; padding-left:18px;'>
          <li style='margin-bottom:5px;'><b>연간 예산 캡:</b> <b>연 250~300만 원(월 20~25만 원)</b> 한도 → 원베일리 도달 시점에 영향 0% + 장기 레이스 번아웃 방지.</li>
          <li style='margin-bottom:5px;'><b>전세·이동 구간 실행 룰:</b> 예산 시트 상시품·장식장(모던 클래식 800, 나홀로집에 등)은 2028 전세 이동 전까지 보류, <b>단종 임박·꾸삐카페 급매 1순위 모듈러만 미개봉(MISB) 보관</b>.</li>
          <li style='margin-bottom:4px;'><b>정착 집 입주 후:</b> 아기 손이 닿지 않는 <b>상단 잠금 유리 장식장</b> 설치 후 하나씩 개봉·조립.</li>
        </ul>
        """
        row2.addWidget(make_card("🧱 3. 레고 취미 예산 & 이사·육아 실행 룰", "#9333ea", "#6b21a8", lego_html), 1)

        diag_html = """
        <p style='margin:0 0 8px 0;'><b>[2026년 12월 마감 재무 진단]</b> 순자산 <b>5.11억</b> (510,929,787원, 전월비 +2.15% · 시뮬레이터 일치)</p>
        <ul style='margin:0; padding-left:18px;'>
          <li style='margin-bottom:5px;'><b>자산·부채 구성(총자산 8.55억 − 총부채 3.44억):</b> 부동산 순지분 <b>3.08억</b>(영통 세후 5.68억+보증금 0.40억−세입자전세 3.00억, 청약 410만) + 주식·연금 <b>1.78억</b>(주식 1.69억+연금 929만) + 현금성 <b>0.64억</b> / 전세대출 잔액 <b>-4,361만</b>.</li>
          <li style='margin-bottom:5px;'><b>초고속 저축 체력:</b> 2026년 지출 <b>1,417만 원</b>(월 118만) · 누적 저축률 <b>76.6%</b>. 2월 PS 확정 후 2027년 앵커 재점검 필요.</li>
          <li style='margin-bottom:4px;'><b>2027년 1월 핵심 액션 3가지:</b> ① <b>서초구 단임·매임 완료</b>(1월 앞마당 확정) ② <b>한화 연금·IRP 850만 S&amp;P500 전환</b> + 2월 PS VOO/GLD/SGOV 분산 ③ <b>영통 비과세 기산일(4/28 vs 6/27) &amp; 사내 매입대출 가능 여부</b> 사전 확인.</li>
        </ul>
        """
        row2.addWidget(make_card("🩺 4. 최신 재무 진단 & 월간 핵심 액션 (2027/01 기준)", "#059669", "#065f46", diag_html), 1)
        layout.addLayout(row2)

        # Row 3: Interactive Long-Term Roadmap Checklist (Persisted in JSON)
        chk_card = QFrame()
        chk_card.setStyleSheet("QFrame { background-color: #ffffff; border: 1px solid #e2e8f0; border-top: 4px solid #0f172a; border-radius: 10px; }")
        chk_layout = QVBoxLayout(chk_card)
        chk_layout.setContentsMargins(18, 15, 18, 15)
        chk_layout.setSpacing(10)

        chk_hdr = QHBoxLayout()
        chk_title = QLabel("🗓️ 5. 원베일리 정착 통합 실행 체크리스트 (로컬 저장 시 상태 자동 보관)")
        chk_title.setStyleSheet("font-family: 'Malgun Gothic'; font-size: 15px; font-weight: bold; color: #0f172a; border: none; background: transparent;")
        chk_hdr.addWidget(chk_title)
        chk_hdr.addStretch()
        self.lbl_chk_progress = QLabel("진행률: 0 / 10 (0%)")
        self.lbl_chk_progress.setStyleSheet("font-family: 'Malgun Gothic'; font-size: 12px; font-weight: bold; color: #1d4ed8; background: #eff6ff; border: 1px solid #bfdbfe; padding: 4px 10px; border-radius: 8px;")
        chk_hdr.addWidget(self.lbl_chk_progress)
        chk_layout.addLayout(chk_hdr)

        phases = [
            ("1단계: 2027~2028 (임장 완료 & 저비용 전세)", "#2563eb", [
                ("chk_0", "2027년 핵심지 임장 완료 (서초·송파·분당·용산·과천·성동·광진) & 영통 2년 도달(4월)"),
                ("chk_1", "출산 전 기흥·처인·영통 59~84㎡ 저비용 전세 이동 (회사지원 전세대출 유지 · 보증금 절감)"),
                ("chk_2", "자산 10억+ 도달 시 반도체 편중 완화 → VOO 70 / GLD 15 / SGOV 15 점진 전환"),
                ("chk_3", "레고 1순위 단종 임박 모듈러만 미개봉(MISB) 매수 (연 250~300만 한도)"),
            ]),
            ("2단계: 2029~2031 (판교·분당 1차 점프 or 직행)", "#d97706", [
                ("chk_4", "영통 1주택 제값 매도(2027 or 2029 만기) & 판교·분당 84㎡(이직 시 송파) vs 원베일리 직행 결정"),
                ("chk_5", "매수 결정 시: 계약 1년 전 잔금용 자금 SGOV·파킹 이동 + 직전 전세대출 DSR 정리"),
                ("chk_6", "입주 시 아기 손 닿지 않는 상단 잠금 유리 장식장 설치 후 레고 조립 개시"),
            ]),
            ("3단계: 2033~2038 (원베일리 최종 정착)", "#059669", [
                ("chk_7", "연금저축·IRP 매년 세액공제 한도(600~900만) 미국 S&P500 ETF 꾸준 적립"),
                ("chk_8", "아이 초등 입학 전후: 반포 래미안원베일리 24평(59㎡) 진입 또는 34평(84㎡) 직행"),
                ("chk_9", "원베일리 정착 이후 잔여 현금흐름으로 주식+채권+금 자동 복리 완성"),
            ]),
        ]

        self.strategy_checkboxes = {}
        cols_layout = QHBoxLayout()
        cols_layout.setSpacing(14)
        for p_title, p_color, items in phases:
            p_box = QFrame()
            p_box.setStyleSheet("QFrame { background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; }")
            pl = QVBoxLayout(p_box)
            pl.setContentsMargins(14, 12, 14, 12)
            pl.setSpacing(8)
            pt = QLabel(p_title)
            pt.setStyleSheet(f"font-family: 'Malgun Gothic'; font-size: 13px; font-weight: bold; color: {p_color}; border: none; background: transparent;")
            pl.addWidget(pt)
            for key, text in items:
                cb = QCheckBox(text)
                cb.setStyleSheet("QCheckBox { font-family: 'Malgun Gothic'; font-size: 12px; color: #1e293b; font-weight: normal; spacing: 8px; background: transparent; } QCheckBox::indicator { width: 16px; height: 16px; }")
                cb.stateChanged.connect(lambda state, k=key: self.on_strategy_check_changed(k, state))
                self.strategy_checkboxes[key] = cb
                pl.addWidget(cb)
            pl.addStretch()
            cols_layout.addWidget(p_box, 1)

        chk_layout.addLayout(cols_layout)
        layout.addWidget(chk_card)
        layout.addStretch()

        scroll.setWidget(container)
        self.tab3_layout.addWidget(scroll)

    def on_strategy_check_changed(self, key, state):
        self.strategy_checklist[key] = (state == Qt.Checked)
        self.update_checklist_progress()

    def update_checklist_progress(self):
        if not hasattr(self, 'strategy_checkboxes') or not self.strategy_checkboxes:
            return
        total = len(self.strategy_checkboxes)
        done = sum(1 for cb in self.strategy_checkboxes.values() if cb.isChecked())
        pct = int(done / total * 100) if total else 0
        self.lbl_chk_progress.setText(f"진행률: {done} / {total} ({pct}%)")

    def update_strategy_live_summary(self, nw_by_year):
        if not hasattr(self, 'lbl_strategy_live'):
            return
        nw26 = nw_by_year.get(2026)
        nw29 = nw_by_year.get(2029)
        nw33 = nw_by_year.get(2033)
        def fmt_eok(v):
            return f"{v/1e8:.2f}억" if v is not None else "-"
        self.lbl_strategy_live.setText(
            f"🧭 메인 시뮬레이터 실시간 연동 ｜ 2026년: {fmt_eok(nw26)}  →  2029년 예상(1차 점프): {fmt_eok(nw29)}  →  2033년 예상: {fmt_eok(nw33)}   ｜   월간 상세 리포트는 [📋 레포트 관리] 탭에서 확인!"
        )

    # --- TAB 5: REPORT MANAGEMENT ---
    def setup_report_tab(self):
        top_banner = QLabel("📋 매월 정기 자산·통합전략 점검 리포트를 아카이브하고 관리합니다. (로컬 저장 시 JSON에 함께 보관)")
        top_banner.setStyleSheet(
            "background: #f8fafc; color: #334155; border: 1px solid #e2e8f0; border-left: 4px solid #2563eb;"
            "border-radius: 10px; padding: 10px 14px; font-size: 12px; font-weight: 600;"
        )
        self.tab_report_layout.addWidget(top_banner)

        body_layout = QHBoxLayout()
        body_layout.setSpacing(14)

        # Left Panel: Report List
        left_frame = QFrame()
        left_frame.setFixedWidth(290)
        left_frame.setStyleSheet("QFrame { background-color: #ffffff; border: 1px solid #e2e8f0; border-top: 4px solid #2563eb; border-radius: 10px; }")
        left_layout = QVBoxLayout(left_frame)
        left_layout.setContentsMargins(14, 14, 14, 14)
        left_layout.setSpacing(10)

        l_hdr = QHBoxLayout()
        l_title = QLabel("📚 저장된 레포트")
        l_title.setStyleSheet("font-size: 14px; font-weight: 800; color: #1e40af; border: none; background: transparent;")
        l_hdr.addWidget(l_title)
        l_hdr.addStretch()
        self.lbl_report_count = QLabel("0건")
        self.lbl_report_count.setStyleSheet("font-size: 11px; font-weight: bold; color: #1d4ed8; background: #eff6ff; padding: 2px 8px; border-radius: 8px; border: none;")
        l_hdr.addWidget(self.lbl_report_count)
        left_layout.addLayout(l_hdr)

        self.btn_add_report = QPushButton("➕ 새 월간 레포트 추가")
        self.btn_add_report.setObjectName("PrimaryBtn")
        self.btn_add_report.clicked.connect(self.add_new_report)
        left_layout.addWidget(self.btn_add_report)

        self.report_list_widget = QListWidget()
        self.report_list_widget.setStyleSheet("""
            QListWidget { border: 1px solid #e2e8f0; border-radius: 8px; background: #f8fafc; padding: 4px; font-size: 12px; }
            QListWidget::item { padding: 10px 10px; border-radius: 6px; margin-bottom: 4px; color: #1e293b; background: #ffffff; border: 1px solid #e2e8f0; }
            QListWidget::item:selected { background: #eff6ff; color: #1d4ed8; border: 1px solid #93c5fd; font-weight: bold; }
            QListWidget::item:hover:!selected { background: #f1f5f9; }
        """)
        self.report_list_widget.currentRowChanged.connect(self.on_report_selected)
        left_layout.addWidget(self.report_list_widget, 1)
        body_layout.addWidget(left_frame)

        # Right Panel: Viewer / Editor
        right_frame = QFrame()
        right_frame.setStyleSheet("QFrame { background-color: #ffffff; border: 1px solid #e2e8f0; border-top: 4px solid #0f172a; border-radius: 10px; }")
        right_layout = QVBoxLayout(right_frame)
        right_layout.setContentsMargins(16, 14, 16, 14)
        right_layout.setSpacing(10)

        meta_bar = QHBoxLayout()
        meta_bar.setSpacing(8)
        meta_bar.addWidget(QLabel("제목:", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"))
        self.input_report_title = QLineEdit()
        self.input_report_title.setPlaceholderText("예: 2027/01 Report")
        meta_bar.addWidget(self.input_report_title, 2)

        meta_bar.addWidget(QLabel("작성일:", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"))
        self.input_report_date = QLineEdit()
        self.input_report_date.setFixedWidth(115)
        self.input_report_date.setPlaceholderText("YYYY-MM-DD")
        meta_bar.addWidget(self.input_report_date)

        self.btn_toggle_report_mode = QPushButton("✏️ 편집 모드")
        self.btn_toggle_report_mode.clicked.connect(self.toggle_report_mode)
        meta_bar.addWidget(self.btn_toggle_report_mode)

        self.btn_save_report = QPushButton("💾 레포트 저장")
        self.btn_save_report.setObjectName("PrimaryBtn")
        self.btn_save_report.clicked.connect(self.save_current_report)
        meta_bar.addWidget(self.btn_save_report)

        self.btn_del_report = QPushButton("🗑️ 삭제")
        self.btn_del_report.setStyleSheet("background-color: #fff1f2; color: #be123c; border: 1px solid #fecdd3; border-radius: 8px; padding: 8px 12px;")
        self.btn_del_report.clicked.connect(self.delete_current_report)
        meta_bar.addWidget(self.btn_del_report)
        right_layout.addLayout(meta_bar)

        sum_bar = QHBoxLayout()
        sum_bar.setSpacing(8)
        sum_bar.addWidget(QLabel("한줄 요약:", styleSheet="border:none;background:transparent;font-weight:bold;color:#475569;"))
        self.input_report_summary = QLineEdit()
        self.input_report_summary.setPlaceholderText("핵심 요약 (목록에 참고용으로 표시)")
        sum_bar.addWidget(self.input_report_summary, 1)
        right_layout.addLayout(sum_bar)

        self.report_stack = QStackedWidget()
        self.report_viewer = QTextBrowser()
        self.report_viewer.setOpenExternalLinks(True)
        self.report_viewer.setStyleSheet("QTextBrowser { border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; background: #ffffff; font-family: 'Malgun Gothic'; font-size: 13px; color: #1e293b; }")
        self.report_editor = QTextEdit()
        self.report_editor.setStyleSheet("QTextEdit { border: 1px solid #93c5fd; border-radius: 8px; padding: 12px; background: #f8fafc; font-family: 'Malgun Gothic', 'Consolas'; font-size: 13px; color: #0f172a; }")
        self.report_stack.addWidget(self.report_viewer)
        self.report_stack.addWidget(self.report_editor)
        right_layout.addWidget(self.report_stack, 1)

        body_layout.addWidget(right_frame, 1)
        self.tab_report_layout.addLayout(body_layout, 1)

    def markdown_to_html(self, md_text):
        def fmt_inline(s):
            s = html_lib.escape(s)
            s = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', s)
            s = re.sub(r'\*(.+?)\*', r'<i>\1</i>', s)
            s = re.sub(r'`(.+?)`', r"<code style='background:#f1f5f9;color:#0f172a;padding:1px 5px;border-radius:4px;'>\1</code>", s)
            return s

        lines = (md_text or "").splitlines()
        out = ["<div style=\"font-family:'Malgun Gothic'; font-size:13px; color:#1e293b; line-height:170%;\">"]
        in_ul = False
        in_ol = False

        def close_lists():
            nonlocal in_ul, in_ol
            if in_ul:
                out.append("</ul>")
                in_ul = False
            if in_ol:
                out.append("</ol>")
                in_ol = False

        for raw in lines:
            line = raw.rstrip()
            stripped = line.strip()
            if not stripped:
                close_lists()
                continue
            if stripped == "---":
                close_lists()
                out.append("<hr style='border:none; border-top:1px solid #e2e8f0; margin:14px 0;'/>")
            elif stripped.startswith("## "):
                close_lists()
                out.append(f"<h2 style='font-size:15px; font-weight:800; color:#1e40af; margin:14px 0 6px 0; padding-bottom:4px; border-bottom:2px solid #dbeafe;'>{fmt_inline(stripped[3:])}</h2>")
            elif stripped.startswith("### "):
                close_lists()
                out.append(f"<h3 style='font-size:14px; font-weight:800; color:#047857; margin:12px 0 4px 0;'>{fmt_inline(stripped[4:])}</h3>")
            elif re.match(r'^[-*]\s+', stripped):
                if in_ol:
                    out.append("</ol>"); in_ol = False
                if not in_ul:
                    out.append("<ul style='margin:4px 0 8px 0; padding-left:20px;'>")
                    in_ul = True
                indent = len(line) - len(line.lstrip())
                style = "margin-left:16px; list-style-type:circle;" if indent >= 2 else "margin-bottom:4px;"
                item_txt = fmt_inline(re.sub(r'^[-*]\s+', '', stripped))
                out.append(f"<li style='{style}'>{item_txt}</li>")
            elif re.match(r'^\d+\.\s+', stripped):
                if in_ul:
                    out.append("</ul>"); in_ul = False
                if not in_ol:
                    out.append("<ol style='margin:4px 0 8px 0; padding-left:22px;'>")
                    in_ol = True
                item_txt = fmt_inline(re.sub(r'^\d+\.\s+', '', stripped))
                out.append(f"<li style='margin-bottom:5px;'>{item_txt}</li>")
            else:
                close_lists()
                out.append(f"<p style='margin:4px 0 8px 0;'>{fmt_inline(stripped)}</p>")

        close_lists()
        out.append("</div>")
        return "\n".join(out)

    def render_report_list(self, select_idx=0):
        if not hasattr(self, 'report_list_widget'):
            return
        self.report_list_widget.blockSignals(True)
        self.report_list_widget.clear()
        for rep in self.monthly_reports:
            title = rep.get("title", "제목 없음")
            dt = rep.get("date", "")
            item = QListWidgetItem(f"📄 {title}\n    {dt}" if dt else f"📄 {title}")
            self.report_list_widget.addItem(item)
        self.lbl_report_count.setText(f"{len(self.monthly_reports)}건")
        self.report_list_widget.blockSignals(False)

        if self.monthly_reports:
            idx = max(0, min(select_idx, len(self.monthly_reports) - 1))
            self.report_list_widget.setCurrentRow(idx)
            self.on_report_selected(idx)
        else:
            self.current_report_idx = -1
            self.input_report_title.clear()
            self.input_report_date.clear()
            self.input_report_summary.clear()
            self.report_editor.clear()
            self.report_viewer.setHtml("<p style='color:#94a3b8;'>저장된 월간 레포트가 없습니다. [➕ 새 월간 레포트 추가] 버튼으로 생성하세요.</p>")

    def on_report_selected(self, row):
        if row < 0 or row >= len(self.monthly_reports):
            self.current_report_idx = -1
            return
        self.current_report_idx = row
        rep = self.monthly_reports[row]
        self.input_report_title.setText(str(rep.get("title", "")))
        self.input_report_date.setText(str(rep.get("date", "")))
        self.input_report_summary.setText(str(rep.get("summary", "")))
        content = str(rep.get("content", ""))
        self.report_editor.setPlainText(content)
        self.report_viewer.setHtml(self.markdown_to_html(content))
        self.is_report_edit_mode = False
        self.report_stack.setCurrentIndex(0)
        self.btn_toggle_report_mode.setText("✏️ 편집 모드")

    def toggle_report_mode(self):
        if self.current_report_idx < 0:
            return
        self.is_report_edit_mode = not self.is_report_edit_mode
        if self.is_report_edit_mode:
            self.report_stack.setCurrentIndex(1)
            self.btn_toggle_report_mode.setText("📖 보기 모드")
        else:
            self.report_viewer.setHtml(self.markdown_to_html(self.report_editor.toPlainText()))
            self.report_stack.setCurrentIndex(0)
            self.btn_toggle_report_mode.setText("✏️ 편집 모드")

    def add_new_report(self):
        now = datetime.now()
        default_title = f"{now.strftime('%Y/%m')} Report"
        title, ok = QInputDialog.getText(self, "새 월간 레포트", "레포트 제목을 입력하세요:", text=default_title)
        if not ok or not title.strip():
            return
        new_rep = {
            "id": now.strftime("%Y-%m"),
            "title": title.strip(),
            "date": now.strftime("%Y-%m-%d"),
            "summary": "",
            "content": "## ① 전월 마감 순자산 vs 시뮬레이터 궤적 비교\n\n- \n\n## ② 임장·부동산 진행 현황 및 체크리스트 점검\n\n- \n\n## ③ 주식·대출·레고 전략 코멘트 및 이번 달 핵심 액션\n\n1. "
        }
        self.monthly_reports.insert(0, new_rep)
        self.render_report_list(0)
        self.is_report_edit_mode = True
        self.report_stack.setCurrentIndex(1)
        self.btn_toggle_report_mode.setText("📖 보기 모드")

    def save_current_report(self):
        if self.current_report_idx < 0 or self.current_report_idx >= len(self.monthly_reports):
            return
        rep = self.monthly_reports[self.current_report_idx]
        rep["title"] = self.input_report_title.text().strip() or rep.get("title", "Report")
        rep["date"] = self.input_report_date.text().strip()
        rep["summary"] = self.input_report_summary.text().strip()
        rep["content"] = self.report_editor.toPlainText()
        self.report_viewer.setHtml(self.markdown_to_html(rep["content"]))
        self.render_report_list(self.current_report_idx)
        self.save_data()

    def delete_current_report(self):
        if self.current_report_idx < 0 or self.current_report_idx >= len(self.monthly_reports):
            return
        title = self.monthly_reports[self.current_report_idx].get("title", "")
        ans = QMessageBox.question(self, "레포트 삭제", f"'{title}' 레포트를 삭제하시겠습니까?", QMessageBox.Yes | QMessageBox.No)
        if ans == QMessageBox.Yes:
            self.monthly_reports.pop(self.current_report_idx)
            self.render_report_list(max(0, self.current_report_idx - 1))
            self.save_data()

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
            "bonusDB": self.bonus_db,
            "realEstateList": self.real_estate_list,
            "primaryJumpTarget": self.primary_jump_target,
            "strategyChecklist": self.strategy_checklist,
            "monthlyReports": self.monthly_reports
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
            {"year": 2026, "op": 47.21, "pct": 3704.0},
            {"year": 2027, "op": 0.0, "pct": 0.0}
        ])
        if not any(r.get("year") == 2027 for r in self.bonus_db):
            self.bonus_db.append({"year": 2027, "op": 0.0, "pct": 0.0})

        re_list = data.get("realEstateList")
        if re_list and isinstance(re_list, list):
            self.real_estate_list = re_list
        else:
            try: r24 = float(str(data.get("re24", "4000000000")).replace(',', ''))
            except: r24 = 4000000000
            try: r34 = float(str(data.get("re34", "5000000000")).replace(',', ''))
            except: r34 = 5000000000
            try: rr = float(str(data.get("reRate", "6")).replace(',', ''))
            except: rr = 6.0
            try: rby = int(str(data.get("reBaseYear", "2026")).replace(',', ''))
            except: rby = 2026
            self.real_estate_list = self.get_default_real_estate_list(r24, r34, rr, rby)
        self.primary_jump_target = str(data.get("primaryJumpTarget", "") or "")
        self.render_re_config_table()

        self.strategy_checklist = data.get("strategyChecklist", {})
        if hasattr(self, 'strategy_checkboxes'):
            for k, cb in self.strategy_checkboxes.items():
                cb.blockSignals(True)
                cb.setChecked(bool(self.strategy_checklist.get(k, False)))
                cb.blockSignals(False)
            self.update_checklist_progress()

        reports = data.get("monthlyReports", [])
        self.monthly_reports = reports if isinstance(reports, list) else []
        self.render_report_list(0)
        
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
