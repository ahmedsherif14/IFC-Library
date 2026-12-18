using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

namespace IfcLibraryExport.Revit
{
    /// <summary>The export window: four choices and an Export button. Built in code, no designer file.</summary>
    sealed class ExportForm : Form
    {
        public ExportChoice Choice { get; private set; }

        readonly RadioButton _view, _whole;
        readonly ComboBox _phase;
        readonly CheckBox _links;
        readonly TextBox _folder, _name;
        readonly List<KeyValuePair<long, string>> _phases;

        public ExportForm(string viewName, List<KeyValuePair<long, string>> phases, bool hasLinks, string folder, string fileName)
        {
            _phases = phases;
            Text = "IFC Library Export";
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.Dpi;
            Font = new Font("Segoe UI", 9f);
            ClientSize = new Size(480, 330);

            int y = 14;
            Label Head(string t) { var l = new Label { Text = t, Left = 14, Top = y, AutoSize = true, Font = new Font(Font, FontStyle.Bold) }; Controls.Add(l); y += 22; return l; }

            Head("1. What to export");
            _view = new RadioButton { Left = 24, Top = y, Width = 440, Checked = viewName != null, Enabled = viewName != null,
                Text = viewName != null ? "Active 3D view (only what it shows): " + viewName : "Active 3D view (open a 3D view to use this)" };
            Controls.Add(_view); y += 24;
            _whole = new RadioButton { Left = 24, Top = y, Width = 440, Text = "Whole model", Checked = viewName == null };
            Controls.Add(_whole); y += 32;

            Head("2. Phase (whole model only; a view uses its own phase)");
            _phase = new ComboBox { Left = 24, Top = y, Width = 300, DropDownStyle = ComboBoxStyle.DropDownList };
            foreach (var p in phases) _phase.Items.Add(p.Value);
            if (_phase.Items.Count > 0) _phase.SelectedIndex = _phase.Items.Count - 1;   // latest phase
            Controls.Add(_phase); y += 34;

            Head("3. Linked models");
            _links = new CheckBox { Left = 24, Top = y, Width = 440, Enabled = hasLinks,
                Text = hasLinks ? "Export each linked model as its own IFC in the same folder" : "No linked models in this project" };
            Controls.Add(_links); y += 32;

            Head("4. Save to");
            _folder = new TextBox { Left = 24, Top = y, Width = 340, Text = folder };
            var browse = new Button { Left = 372, Top = y - 1, Width = 90, Text = "Browse…" };
            browse.Click += (s, e) =>
            {
                using (var d = new FolderBrowserDialog { SelectedPath = _folder.Text })
                    if (d.ShowDialog(this) == DialogResult.OK) _folder.Text = d.SelectedPath;
            };
            Controls.Add(_folder); Controls.Add(browse); y += 30;
            _name = new TextBox { Left = 24, Top = y, Width = 340, Text = fileName };
            Controls.Add(_name);
            Controls.Add(new Label { Left = 370, Top = y + 3, AutoSize = true, Text = ".ifc" });

            var ok = new Button { Text = "Export", Left = 286, Top = 290, Width = 85, DialogResult = DialogResult.OK };
            var cancel = new Button { Text = "Cancel", Left = 377, Top = 290, Width = 85, DialogResult = DialogResult.Cancel };
            Controls.Add(ok); Controls.Add(cancel);
            AcceptButton = ok; CancelButton = cancel;

            void Sync() { _phase.Enabled = _whole.Checked && _phases.Count > 0; }
            _view.CheckedChanged += (s, e) => Sync();
            _whole.CheckedChanged += (s, e) => Sync();
            Sync();

            FormClosing += (s, e) =>
            {
                if (DialogResult != DialogResult.OK) return;
                string name = Naming.Safe(_name.Text ?? "");
                if (name.Length == 0 || !Directory.Exists(_folder.Text))
                {
                    MessageBox.Show(this, "Pick a folder that exists and a file name.", Text);
                    e.Cancel = true;
                    return;
                }
                Choice = new ExportChoice
                {
                    Scope = _view.Checked ? ExportScope.ActiveView : ExportScope.WholeModel,
                    PhaseId = _phase.SelectedIndex >= 0 ? _phases[_phase.SelectedIndex].Key : -1,
                    Links = _links.Checked ? LinkHandling.SeparateFiles : LinkHandling.Skip,
                    Folder = _folder.Text,
                    FileName = name.EndsWith(".ifc", StringComparison.OrdinalIgnoreCase) ? name.Substring(0, name.Length - 4) : name,
                };
            };
        }
    }
}
