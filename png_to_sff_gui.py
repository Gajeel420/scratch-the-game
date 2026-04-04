#!/usr/bin/env python3
"""Drag-and-drop GUI for png_to_sff — converts PNG files to MUGEN SFF/DEF.

Dependencies: pip install Pillow PyQt6
"""

import sys
import os
import threading
from pathlib import Path

try:
    from PyQt6.QtWidgets import (
        QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout,
        QLabel, QLineEdit, QPushButton, QCheckBox, QSpinBox, QListWidget,
        QListWidgetItem, QTextEdit, QFileDialog, QFrame, QSplitter,
        QSizePolicy, QMessageBox,
    )
    from PyQt6.QtCore import Qt, QThread, pyqtSignal, QMimeData, QUrl
    from PyQt6.QtGui import QColor, QFont, QPalette, QDragEnterEvent, QDropEvent
except ImportError:
    print("ERROR: PyQt6 is required. Install it with: pip install PyQt6", file=sys.stderr)
    sys.exit(1)

# Add the script's directory to sys.path so we can import png_to_sff
sys.path.insert(0, str(Path(__file__).parent))
try:
    from png_to_sff import load_sprites, write_sff, write_def
except ImportError:
    print("ERROR: png_to_sff.py not found. Place it in the same directory.", file=sys.stderr)
    sys.exit(1)


# ---------------------------------------------------------------------------
# Worker thread
# ---------------------------------------------------------------------------

class ConvertWorker(QThread):
    """Runs the conversion in a background thread to keep the GUI responsive."""

    log_line = pyqtSignal(str)
    finished  = pyqtSignal(bool, str)   # (success, message)

    def __init__(self, png_paths, output_name, group, axisx, axisy,
                 display_name, stage_mode):
        super().__init__()
        self.png_paths    = png_paths
        self.output_name  = output_name
        self.group        = group
        self.axisx        = axisx
        self.axisy        = axisy
        self.display_name = display_name
        self.stage_mode   = stage_mode

    def run(self):
        # Redirect stdout so load_sprites / write_sff print calls reach the log
        import io as _io
        import builtins

        original_print = builtins.print

        def captured_print(*args, file=None, **kwargs):
            text = " ".join(str(a) for a in args)
            if file is None or file is sys.stdout:
                self.log_line.emit(text)
            else:
                original_print(*args, file=file, **kwargs)

        builtins.print = captured_print
        try:
            entries = load_sprites(
                self.png_paths, self.group, self.axisx, self.axisy
            )
            sff_path = self.output_name + ".sff"
            write_sff(entries, sff_path)
            write_def(
                self.output_name,
                Path(sff_path).name,
                self.display_name,
                self.stage_mode,
            )
            self.finished.emit(True, f"Created {sff_path} and {self.output_name}.def")
        except SystemExit as exc:
            self.finished.emit(False, f"Conversion failed (exit code {exc.code})")
        except Exception as exc:
            self.finished.emit(False, f"Error: {exc}")
        finally:
            builtins.print = original_print


# ---------------------------------------------------------------------------
# Drop zone widget
# ---------------------------------------------------------------------------

class DropZone(QLabel):
    """A labelled rectangle that accepts dropped PNG files."""

    files_dropped = pyqtSignal(list)   # list of file path strings

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setAcceptDrops(True)
        self.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.setMinimumHeight(110)
        self.setText("Drop PNG files here\nor click Browse")
        self._set_idle_style()

    def _set_idle_style(self):
        self.setStyleSheet("""
            QLabel {
                border: 2px dashed #666;
                border-radius: 8px;
                color: #aaa;
                font-size: 14px;
                background: #1e1e1e;
            }
        """)

    def _set_hover_style(self):
        self.setStyleSheet("""
            QLabel {
                border: 2px dashed #5b9bd5;
                border-radius: 8px;
                color: #5b9bd5;
                font-size: 14px;
                background: #1a2a3a;
            }
        """)

    def dragEnterEvent(self, event: QDragEnterEvent):
        if event.mimeData().hasUrls():
            urls = event.mimeData().urls()
            if any(u.toLocalFile().lower().endswith(".png") for u in urls):
                event.acceptProposedAction()
                self._set_hover_style()
                return
        event.ignore()

    def dragLeaveEvent(self, event):
        self._set_idle_style()

    def dropEvent(self, event: QDropEvent):
        self._set_idle_style()
        paths = [
            u.toLocalFile()
            for u in event.mimeData().urls()
            if u.toLocalFile().lower().endswith(".png")
        ]
        if paths:
            self.files_dropped.emit(paths)
        event.acceptProposedAction()


# ---------------------------------------------------------------------------
# Main window
# ---------------------------------------------------------------------------

class MainWindow(QMainWindow):

    def __init__(self):
        super().__init__()
        self.setWindowTitle("PNG → SFF/DEF Converter")
        self.setMinimumSize(640, 680)
        self._build_ui()
        self._worker = None

    # ------------------------------------------------------------------
    # UI construction
    # ------------------------------------------------------------------

    def _build_ui(self):
        central = QWidget()
        self.setCentralWidget(central)
        root = QVBoxLayout(central)
        root.setSpacing(10)
        root.setContentsMargins(16, 16, 16, 16)

        # Title
        title = QLabel("PNG → SFF / DEF Converter")
        title.setFont(QFont("sans-serif", 16, QFont.Weight.Bold))
        title.setAlignment(Qt.AlignmentFlag.AlignCenter)
        root.addWidget(title)

        subtitle = QLabel("MUGEN SFF v2.1 · PNG32 format · MUGEN 1.1+")
        subtitle.setAlignment(Qt.AlignmentFlag.AlignCenter)
        subtitle.setStyleSheet("color: #888; font-size: 11px;")
        root.addWidget(subtitle)

        root.addSpacing(4)

        # Drop zone
        self._drop_zone = DropZone()
        self._drop_zone.files_dropped.connect(self._add_files)
        root.addWidget(self._drop_zone)

        # Browse button
        browse_btn = QPushButton("Browse PNG Files…")
        browse_btn.clicked.connect(self._browse_files)
        browse_btn.setFixedHeight(32)
        root.addWidget(browse_btn)

        # File list + controls
        list_label = QLabel("PNG files to convert:")
        list_label.setStyleSheet("font-weight: bold;")
        root.addWidget(list_label)

        list_row = QHBoxLayout()
        self._file_list = QListWidget()
        self._file_list.setSelectionMode(
            QListWidget.SelectionMode.ExtendedSelection
        )
        self._file_list.setMinimumHeight(100)
        list_row.addWidget(self._file_list)

        list_btns = QVBoxLayout()
        list_btns.setSpacing(4)
        remove_btn = QPushButton("Remove")
        remove_btn.setFixedWidth(80)
        remove_btn.clicked.connect(self._remove_selected)
        clear_btn = QPushButton("Clear")
        clear_btn.setFixedWidth(80)
        clear_btn.clicked.connect(self._file_list.clear)
        list_btns.addWidget(remove_btn)
        list_btns.addWidget(clear_btn)
        list_btns.addStretch()
        list_row.addLayout(list_btns)
        root.addLayout(list_row)

        # Options
        opts_label = QLabel("Options:")
        opts_label.setStyleSheet("font-weight: bold;")
        root.addWidget(opts_label)

        grid = QVBoxLayout()
        grid.setSpacing(6)

        # Output name
        out_row = QHBoxLayout()
        out_row.addWidget(QLabel("Output name:"))
        self._output_edit = QLineEdit()
        self._output_edit.setPlaceholderText("e.g. mychar  (no extension)")
        out_row.addWidget(self._output_edit)
        out_browse = QPushButton("…")
        out_browse.setFixedWidth(30)
        out_browse.setToolTip("Choose output location")
        out_browse.clicked.connect(self._browse_output)
        out_row.addWidget(out_browse)
        grid.addLayout(out_row)

        # Display name
        name_row = QHBoxLayout()
        name_row.addWidget(QLabel("Display name:"))
        self._name_edit = QLineEdit()
        self._name_edit.setPlaceholderText("Defaults to output name")
        name_row.addWidget(self._name_edit)
        grid.addLayout(name_row)

        # Group + axis
        ga_row = QHBoxLayout()
        ga_row.addWidget(QLabel("Default group:"))
        self._group_spin = QSpinBox()
        self._group_spin.setRange(0, 9999)
        self._group_spin.setFixedWidth(70)
        ga_row.addWidget(self._group_spin)
        ga_row.addSpacing(16)
        ga_row.addWidget(QLabel("Axis X:"))
        self._axisx_spin = QSpinBox()
        self._axisx_spin.setRange(-9999, 9999)
        self._axisx_spin.setFixedWidth(70)
        ga_row.addWidget(self._axisx_spin)
        ga_row.addWidget(QLabel("Y:"))
        self._axisy_spin = QSpinBox()
        self._axisy_spin.setRange(-9999, 9999)
        self._axisy_spin.setFixedWidth(70)
        ga_row.addWidget(self._axisy_spin)
        ga_row.addStretch()
        grid.addLayout(ga_row)

        # Stage mode checkbox
        self._stage_check = QCheckBox("Stage mode  (generates [BGdef] DEF)")
        grid.addWidget(self._stage_check)

        root.addLayout(grid)

        # Convert button
        self._convert_btn = QPushButton("Convert")
        self._convert_btn.setFixedHeight(40)
        self._convert_btn.setStyleSheet("""
            QPushButton {
                background: #2e7d32;
                color: white;
                font-size: 14px;
                font-weight: bold;
                border-radius: 6px;
            }
            QPushButton:hover  { background: #388e3c; }
            QPushButton:pressed { background: #1b5e20; }
            QPushButton:disabled { background: #444; color: #888; }
        """)
        self._convert_btn.clicked.connect(self._run_conversion)
        root.addWidget(self._convert_btn)

        # Log
        log_label = QLabel("Log:")
        log_label.setStyleSheet("font-weight: bold;")
        root.addWidget(log_label)
        self._log = QTextEdit()
        self._log.setReadOnly(True)
        self._log.setMinimumHeight(120)
        self._log.setFont(QFont("monospace", 10))
        self._log.setStyleSheet("background: #111; color: #ccc;")
        root.addWidget(self._log)

    # ------------------------------------------------------------------
    # File handling
    # ------------------------------------------------------------------

    def _add_files(self, paths: list):
        existing = {
            self._file_list.item(i).data(Qt.ItemDataRole.UserRole)
            for i in range(self._file_list.count())
        }
        for path in paths:
            if path not in existing:
                item = QListWidgetItem(Path(path).name)
                item.setData(Qt.ItemDataRole.UserRole, path)
                item.setToolTip(path)
                self._file_list.addItem(item)
                existing.add(path)
        # Auto-fill output name from first file's parent directory + stem
        if self._output_edit.text() == "" and self._file_list.count() > 0:
            first = self._file_list.item(0).data(Qt.ItemDataRole.UserRole)
            parent = Path(first).parent
            self._output_edit.setText(str(parent / "output"))

    def _browse_files(self):
        paths, _ = QFileDialog.getOpenFileNames(
            self, "Select PNG files", "", "PNG Images (*.png *.PNG)"
        )
        if paths:
            self._add_files(paths)

    def _remove_selected(self):
        for item in self._file_list.selectedItems():
            self._file_list.takeItem(self._file_list.row(item))

    def _browse_output(self):
        path, _ = QFileDialog.getSaveFileName(
            self, "Choose output base name", "", "All Files (*)"
        )
        if path:
            # Strip any extension the user typed
            self._output_edit.setText(str(Path(path).with_suffix("")))

    # ------------------------------------------------------------------
    # Conversion
    # ------------------------------------------------------------------

    def _run_conversion(self):
        if self._worker and self._worker.isRunning():
            return

        # Collect inputs
        paths = [
            self._file_list.item(i).data(Qt.ItemDataRole.UserRole)
            for i in range(self._file_list.count())
        ]
        if not paths:
            QMessageBox.warning(self, "No files", "Add at least one PNG file first.")
            return

        output_name = self._output_edit.text().strip()
        if not output_name:
            QMessageBox.warning(self, "No output name", "Enter an output base name.")
            return

        display_name = self._name_edit.text().strip() or Path(output_name).name
        group  = self._group_spin.value()
        axisx  = self._axisx_spin.value()
        axisy  = self._axisy_spin.value()
        stage  = self._stage_check.isChecked()

        self._log.clear()
        self._log_line(f"Starting conversion of {len(paths)} file(s)...")
        self._convert_btn.setEnabled(False)

        self._worker = ConvertWorker(
            paths, output_name, group, axisx, axisy, display_name, stage
        )
        self._worker.log_line.connect(self._log_line)
        self._worker.finished.connect(self._on_finished)
        self._worker.start()

    def _log_line(self, text: str):
        self._log.append(text)
        sb = self._log.verticalScrollBar()
        sb.setValue(sb.maximum())

    def _on_finished(self, success: bool, message: str):
        self._convert_btn.setEnabled(True)
        if success:
            self._log_line(f"\n✓ {message}")
        else:
            self._log_line(f"\n✗ {message}")
            QMessageBox.critical(self, "Conversion failed", message)


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def main():
    app = QApplication(sys.argv)
    app.setStyle("Fusion")

    # Dark palette
    palette = QPalette()
    palette.setColor(QPalette.ColorRole.Window,          QColor(30, 30, 30))
    palette.setColor(QPalette.ColorRole.WindowText,      QColor(220, 220, 220))
    palette.setColor(QPalette.ColorRole.Base,            QColor(20, 20, 20))
    palette.setColor(QPalette.ColorRole.AlternateBase,   QColor(40, 40, 40))
    palette.setColor(QPalette.ColorRole.ToolTipBase,     QColor(20, 20, 20))
    palette.setColor(QPalette.ColorRole.ToolTipText,     QColor(220, 220, 220))
    palette.setColor(QPalette.ColorRole.Text,            QColor(220, 220, 220))
    palette.setColor(QPalette.ColorRole.Button,          QColor(50, 50, 50))
    palette.setColor(QPalette.ColorRole.ButtonText,      QColor(220, 220, 220))
    palette.setColor(QPalette.ColorRole.BrightText,      QColor(255, 50, 50))
    palette.setColor(QPalette.ColorRole.Link,            QColor(91, 155, 213))
    palette.setColor(QPalette.ColorRole.Highlight,       QColor(91, 155, 213))
    palette.setColor(QPalette.ColorRole.HighlightedText, QColor(0, 0, 0))
    app.setPalette(palette)

    win = MainWindow()
    win.show()
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
