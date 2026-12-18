using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Windows.Forms;

namespace IfcLibraryExport.AutoCAD
{
    /// <summary>The export window: four choices and an Export button.</summary>
    sealed class ExportForm : Form
    {
        public ExportChoice Choice { get; private set; }

        public static readonly (string name, double metres)[] Units =
        {
            ("Millimetres", 0.001), ("Centimetres", 0.01), ("Metres", 1.0), ("Inches", 0.0254), ("Feet", 0.3048)
        };

        public ExportForm(bool hasSelection, int detectedUnit, string folder, string fileName)
        {
            Text = "IFC Library Export";
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.Dpi;
            Font = new Font("Segoe UI", 9f);
            ClientSize = new Size(500, 400);

            int y = 14;
            void Head(string t) { Controls.Add(new Label { Text = t, Left = 14, Top = y, AutoSize = true, Font = new Font(Font, FontStyle.Bold) }); y += 22; }

            Head("1. What to export");
            var all = new RadioButton { Left = 24, Top = y, Width = 460, Text = "Everything in model space", Checked = !hasSelection };
            Controls.Add(all); y += 24;
            var sel = new RadioButton { Left = 24, Top = y, Width = 460, Checked = hasSelection,
                Text = hasSelection ? "The selected objects" : "Objects I pick next" };
            Controls.Add(sel); y += 32;

            Head("2. Levels (name = elevation in drawing units, one per line; empty = one level)");
            var levels = new TextBox { Left = 24, Top = y, Width = 460, Height = 72, Multiline = true, ScrollBars = ScrollBars.Vertical,
                Text = "Ground = 0" };
            Controls.Add(levels); y += 82;

            Head("3. Drawing units");
            var unit = new ComboBox { Left = 24, Top = y, Width = 200, DropDownStyle = ComboBoxStyle.DropDownList };
            foreach (var u in Units) unit.Items.Add(u.name);
            unit.SelectedIndex = Math.Max(0, Math.Min(Units.Length - 1, detectedUnit));
            Controls.Add(unit);
            Controls.Add(new Label { Left = 232, Top = y + 3, AutoSize = true, ForeColor = SystemColors.GrayText, Text = "Read from INSUNITS; change only if it is wrong." });
            y += 34;

            Head("4. Save to");
            var dir = new TextBox { Left = 24, Top = y, Width = 360, Text = folder };
            var browse = new Button { Left = 392, Top = y - 1, Width = 92, Text = "Browse…" };
            browse.Click += (s, e) => { using (var d = new FolderBrowserDialog { SelectedPath = dir.Text }) if (d.ShowDialog(this) == DialogResult.OK) dir.Text = d.SelectedPath; };
            Controls.Add(dir); Controls.Add(browse); y += 30;
            var name = new TextBox { Left = 24, Top = y, Width = 360, Text = fileName };
            Controls.Add(name);
            Controls.Add(new Label { Left = 390, Top = y + 3, AutoSize = true, Text = ".ifc" });

            var ok = new Button { Text = "Export", Left = 306, Top = 360, Width = 85, DialogResult = DialogResult.OK };
            var cancel = new Button { Text = "Cancel", Left = 397, Top = 360, Width = 85, DialogResult = DialogResult.Cancel };
            Controls.Add(ok); Controls.Add(cancel);
            AcceptButton = ok; CancelButton = cancel;

            FormClosing += (s, e) =>
            {
                if (DialogResult != DialogResult.OK) return;
                string n = name.Text.Trim();
                foreach (char c in Path.GetInvalidFileNameChars()) n = n.Replace(c, '_');
                if (n.EndsWith(".ifc", StringComparison.OrdinalIgnoreCase)) n = n.Substring(0, n.Length - 4);
                if (n.Length == 0 || !Directory.Exists(dir.Text)) { MessageBox.Show(this, "Pick a folder that exists and a file name.", Text); e.Cancel = true; return; }
                var parsed = ParseLevels(levels.Text, out string bad);
                if (bad != null) { MessageBox.Show(this, "Could not read this level line:\n" + bad + "\n\nWrite it as  Name = elevation", Text); e.Cancel = true; return; }
                var c2 = new ExportChoice { SelectionOnly = sel.Checked, Folder = dir.Text, FileName = n,
                    UnitScale = Units[unit.SelectedIndex].metres, UnitName = Units[unit.SelectedIndex].name };
                c2.Levels.AddRange(parsed);
                Choice = c2;
            };
        }

        /// <summary>"Ground = 0", "Level 1 = 3500" ... One per line. Returns the levels sorted by elevation.</summary>
        public static List<KeyValuePair<string, double>> ParseLevels(string text, out string badLine)
        {
            badLine = null;
            var list = new List<KeyValuePair<string, double>>();
            foreach (var raw in (text ?? "").Split('\n'))
            {
                string line = raw.Trim();
                if (line.Length == 0) continue;
                int eq = line.LastIndexOf('=');
                if (eq <= 0 || !double.TryParse(line.Substring(eq + 1).Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out double z))
                { badLine = line; return list; }
                list.Add(new KeyValuePair<string, double>(line.Substring(0, eq).Trim(), z));
            }
            list.Sort((a, b) => a.Value.CompareTo(b.Value));
            return list;
        }
    }
}
