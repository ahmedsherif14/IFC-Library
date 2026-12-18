using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using DialogResult = System.Windows.Forms.DialogResult;
using TaskDialog = Autodesk.Revit.UI.TaskDialog;
using Autodesk.Revit.Attributes;
using Autodesk.Revit.DB;
using Autodesk.Revit.UI;

namespace IfcLibraryExport.Revit
{
    [Transaction(TransactionMode.Manual)]
    [Regeneration(RegenerationOption.Manual)]
    public class ExportCommand : IExternalCommand
    {
        public Result Execute(ExternalCommandData data, ref string message, ElementSet elements)
        {
            UIDocument uidoc = data.Application.ActiveUIDocument;
            if (uidoc == null) { message = "Open a project first."; return Result.Failed; }
            Document doc = uidoc.Document;
            if (doc.IsFamilyDocument) { message = "Open a project, not a family."; return Result.Failed; }

            var view3d = doc.ActiveView as View3D;
            if (view3d != null && view3d.IsTemplate) view3d = null;

            var phases = new List<KeyValuePair<long, string>>();
            foreach (Phase p in doc.Phases) phases.Add(new KeyValuePair<long, string>(RevitIds.Value(p.Id), p.Name));

            bool hasLinks = new FilteredElementCollector(doc).OfClass(typeof(RevitLinkInstance)).Any();
            string folder = string.IsNullOrEmpty(doc.PathName) ? Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)
                                                               : Path.GetDirectoryName(doc.PathName);
            string baseName = string.IsNullOrEmpty(doc.Title) ? "Model" : Path.GetFileNameWithoutExtension(doc.Title);
            string fileName = Naming.Safe(baseName) + "_" + DateTime.Now.ToString("yyyy-MM-dd");

            ExportChoice choice;
            using (var form = new ExportForm(view3d?.Name, phases, hasLinks, folder, fileName))
            {
                if (form.ShowDialog() != DialogResult.OK) return Result.Cancelled;
                choice = form.Choice;
            }
            if (choice.Scope == ExportScope.ActiveView && view3d == null)
            {
                message = "Open a 3D view to export what it shows, or pick Whole model.";
                return Result.Failed;
            }

            ExportReport report;
            try
            {
                report = RevitStandardExporter.Run(doc, choice, view3d, "Revit " + data.Application.Application.VersionNumber);
            }
            catch (Exception ex)
            {
                message = "IFC Library export failed: " + ex.Message;
                return Result.Failed;
            }
            var td = new TaskDialog("IFC Library Export")
            {
                MainInstruction = report.Success ? "Export finished" : "Export failed",
                MainContent = report.Summary(),
            };
            td.Show();
            return report.Success ? Result.Succeeded : Result.Failed;
        }
    }

    static class Naming
    {
        public static string Safe(string s)
        {
            foreach (char c in Path.GetInvalidFileNameChars()) s = s.Replace(c, '_');
            return s.Trim();
        }
    }

    static class RevitIds
    {
#if REVIT2024_OR_GREATER
        public static long Value(ElementId id) => id.Value;
        public static ElementId Make(long v) => new ElementId(v);
#else
        public static long Value(ElementId id) => id.IntegerValue;
        public static ElementId Make(long v) => new ElementId((int)v);
#endif
    }
}
