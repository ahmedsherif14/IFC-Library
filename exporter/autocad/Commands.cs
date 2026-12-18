using System;
using System.IO;
using Autodesk.AutoCAD.ApplicationServices;
using Autodesk.AutoCAD.DatabaseServices;
using Autodesk.AutoCAD.EditorInput;
using Autodesk.AutoCAD.Runtime;
using AcApp = Autodesk.AutoCAD.ApplicationServices.Application;

[assembly: ExtensionApplication(typeof(IfcLibraryExport.AutoCAD.Plugin))]
[assembly: CommandClass(typeof(IfcLibraryExport.AutoCAD.Commands))]

namespace IfcLibraryExport.AutoCAD
{
    public class Plugin : IExtensionApplication
    {
        public void Initialize()
        {
            try { AcApp.DocumentManager.MdiActiveDocument?.Editor.WriteMessage("\nIFC Library Export loaded. Type IFCLIBEXPORT to export.\n"); }
            catch (System.Exception) { }
        }
        public void Terminate() { }
    }

    public class Commands
    {
        [CommandMethod("IFCLIB", "IFCLIBEXPORT", CommandFlags.Modal | CommandFlags.UsePickSet)]
        public void Export()
        {
            Document doc = AcApp.DocumentManager.MdiActiveDocument;
            if (doc == null) return;
            Editor ed = doc.Editor;
            Database db = doc.Database;

            var implied = ed.SelectImplied();
            bool hasSel = implied.Status == PromptStatus.OK && implied.Value != null && implied.Value.Count > 0;
            string folder = string.IsNullOrEmpty(db.Filename) || !File.Exists(db.Filename)
                ? Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments) : Path.GetDirectoryName(db.Filename);
            string baseName = Path.GetFileNameWithoutExtension(doc.Name);
            string fileName = baseName + "_" + DateTime.Now.ToString("yyyy-MM-dd");

            ExportChoice choice;
            using (var form = new ExportForm(hasSel, UnitIndex(db.Insunits), folder, fileName))
            {
                if (AcApp.ShowModalDialog(form) != System.Windows.Forms.DialogResult.OK) return;
                choice = form.Choice;
            }

            ObjectId[] ids = null;
            if (choice.SelectionOnly)
            {
                if (hasSel) ids = implied.Value.GetObjectIds();
                else
                {
                    var r = ed.GetSelection(new PromptSelectionOptions { MessageForAdding = "\nPick the objects to export: " });
                    if (r.Status != PromptStatus.OK) return;
                    ids = r.Value.GetObjectIds();
                }
            }

            try
            {
                var report = AcadStandardExporter.Run(doc, choice, ids, ProductName());
                ed.WriteMessage("\n" + report.Summary().Replace("\n", "\n") + "\n");
                AcApp.ShowAlertDialog(report.Summary());
            }
            catch (System.Exception ex)
            {
                ed.WriteMessage("\nIFC Library export failed: " + ex.Message + "\n");
                AcApp.ShowAlertDialog("IFC Library export failed:\n" + ex.Message);
            }
        }

        /// <summary>INSUNITS to the units list in the form (mm, cm, m, in, ft). Unitless = mm.</summary>
        static int UnitIndex(UnitsValue u)
        {
            switch (u)
            {
                case UnitsValue.Centimeters: return 1;
                case UnitsValue.Meters: return 2;
                case UnitsValue.Inches: return 3;
                case UnitsValue.Feet: return 4;
                default: return 0;
            }
        }

        static string ProductName()
        {
            string ver = Convert.ToString(AcApp.GetSystemVariable("ACADVER")) ?? "";
            string year = ver.StartsWith("24.2") ? "2023" : ver.StartsWith("24.3") ? "2024" : ver.StartsWith("25.0") ? "2025"
                        : ver.StartsWith("25.1") ? "2026" : ver.StartsWith("26.0") ? "2027" : ver;
            return "AutoCAD " + year;
        }
    }
}
