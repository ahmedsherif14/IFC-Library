using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;
using Autodesk.Revit.UI;

namespace IfcLibraryExport.Revit
{
    /// <summary>
    /// Runs Revit's own IFC exporter with the IFC Library standard settings, then adds what the
    /// standard needs on top: room data on doors and family instances, the header stamp, and the report.
    /// </summary>
    public static class RevitStandardExporter
    {
        /// <summary>
        /// The locked settings. Keys are the option names of Autodesk's open-source IFC exporter
        /// (revit-ifc, IFCExportConfiguration). Changing any of these = bump Standard.SettingsId.
        /// </summary>
        public static Dictionary<string, string> LockedOptions(ExportChoice c) => new Dictionary<string, string>
        {
            ["ExportInternalRevitPropertySets"] = "true",   // every Revit parameter, as Revit property sets
            ["ExportIFCCommonPropertySets"] = "true",       // Pset_WallCommon etc. (IDS checks, COBie)
            ["ExportBaseQuantities"] = "true",              // length / area / volume (takeoff, cost, compare)
            ["ExportMaterialPsets"] = "true",
            ["ExportSchedulesAsPsets"] = "false",
            ["ExportUserDefinedPsets"] = "false",
            ["ExportRoomsInView"] = "true",                 // rooms are exported even from a 3D view
            ["Use2DRoomBoundaryForVolume"] = "false",       // true 3D room volumes
            ["SpaceBoundaries"] = "1",
            ["Export2DElements"] = "false",
            ["ExportPartsAsBuildingElements"] = "false",
            ["ExportSolidModelRep"] = "false",
            ["ExportBoundingBox"] = "false",
            ["UseActiveViewGeometry"] = "false",
            ["UseOnlyTriangulation"] = "false",
            ["TessellationLevelOfDetail"] = "0.5",
            ["ExportCeilingGrids"] = "false",
            ["IncludeSteelElements"] = "false",
            ["UseFamilyAndTypeNameForReference"] = "true",
            ["UseVisibleRevitNameAsEntityName"] = "false",
            ["UseTypeNameOnlyForIfcType"] = "false",
            ["ExportHostAsSingleEntity"] = "false",
            ["IncludeSiteElevation"] = "true",
            ["SitePlacement"] = "Shared",                   // shared coordinates (survey point, true north)
            ["StoreIFCGUID"] = "true",                      // same GlobalId every export (Compare, comments, BCF)
            ["OwnerHistoryLastModified"] = "false",
            ["VisibleElementsOfCurrentView"] = c.Scope == ExportScope.ActiveView ? "true" : "false",
            ["ExportLinkedFiles"] = c.Links == LinkHandling.SeparateFiles ? "ExportAsSeparate" : "DontExport",
            ["ConfigName"] = Standard.Name + " " + Standard.SettingsId,
        };

        public static ExportReport Run(Document doc, ExportChoice c, View3D view, string sourceApp)
        {
            var sw = Stopwatch.StartNew();
            string ifcPath = Path.Combine(c.Folder, c.FileName + ".ifc");
            var report = new ExportReport { SourceApp = sourceApp, SourceFile = doc.PathName, IfcFile = ifcPath };
            DateTime started = DateTime.UtcNow.AddSeconds(-2);

            EnsureRoomVolumes(doc, report);

            var opts = new IFCExportOptions
            {
                FileVersion = IFCVersion.IFC4RV,
                WallAndColumnSplitting = false,
                ExportBaseQuantities = true,
                SpaceBoundaryLevel = 1,
                FilterViewId = c.Scope == ExportScope.ActiveView && view != null ? view.Id : ElementId.InvalidElementId,
            };
            var locked = LockedOptions(c);
            if (c.Scope == ExportScope.WholeModel && c.PhaseId > 0) locked["ActivePhaseId"] = c.PhaseId.ToString();
            foreach (var kv in locked) opts.AddOption(kv.Key, kv.Value);
            report.Settings["IFCVersion"] = "IFC4RV";
            report.Settings["Scope"] = c.Scope == ExportScope.ActiveView ? "View: " + view?.Name : "Whole model";
            foreach (var kv in locked) report.Settings[kv.Key] = kv.Value;

            bool ok;
            using (var t = new Transaction(doc, "IFC Library export"))
            {
                t.Start();
                try
                {
                    ok = doc.Export(c.Folder, c.FileName + ".ifc", opts);
                    t.Commit();   // keeps the stored IFC GUIDs, so the next export reuses them
                }
                catch
                {
                    if (t.HasStarted() && !t.HasEnded()) t.RollBack();
                    throw;
                }
            }
            if (!ok || !File.Exists(ifcPath))
            {
                report.Warnings.Add("Revit's IFC exporter did not write the file.");
                report.Seconds = sw.Elapsed.TotalSeconds;
                return report;
            }

            // Room data the IFC exporter does not write: doors' from/to rooms and each family instance's room.
            Phase phase = PhaseFor(doc, c, view);
            int withRooms = 0;
            try { withRooms = IfcPatch.AddPropertySets(ifcPath, RoomData(doc, c, view, phase)); }
            catch (Exception ex) { report.Warnings.Add("Could not add room data: " + ex.Message); }
            report.Settings["RoomDataElements"] = withRooms.ToString();

            // Stamp every IFC this export wrote (the main file and any linked models).
            foreach (var f in Directory.GetFiles(c.Folder, "*.ifc").Where(f => File.GetLastWriteTimeUtc(f) >= started))
            {
                IfcPatch.Stamp(f, sourceApp);
                report.Files.Add(f);
            }
            foreach (var kv in IfcPatch.CountClasses(ifcPath))
                if (ExportReport.IsReportClass(kv.Key)) report.Classes[kv.Key] = kv.Value;

            report.CheckStandard();
            CheckCoordinates(doc, report);
            report.Success = true;
            report.Seconds = sw.Elapsed.TotalSeconds;
            report.Files.Add(report.Save());
            return report;
        }

        static void EnsureRoomVolumes(Document doc, ExportReport report)
        {
            var avs = AreaVolumeSettings.GetAreaVolumeSettings(doc);
            if (avs.ComputeVolumes) return;
            var ask = new TaskDialog("IFC Library Export")
            {
                MainInstruction = "Turn on room volumes?",
                MainContent = "Rooms only export with their full 3D shape when Revit computes volumes " +
                              "(Area and Volume Computations). The IFC Library app uses room volumes to find each element's room.",
                CommonButtons = TaskDialogCommonButtons.Yes | TaskDialogCommonButtons.No,
                DefaultButton = TaskDialogResult.Yes,
            };
            if (ask.Show() == TaskDialogResult.Yes)
            {
                using (var t = new Transaction(doc, "Turn on room volumes"))
                {
                    t.Start();
                    avs.ComputeVolumes = true;
                    t.Commit();
                }
                report.Settings["RoomVolumesTurnedOn"] = "true";
            }
            else report.Warnings.Add("Room volumes are off, so rooms were exported flat. Elements may not get a room in the app.");
        }

        static Phase PhaseFor(Document doc, ExportChoice c, View view)
        {
            if (c.Scope == ExportScope.ActiveView && view != null)
            {
                var p = view.get_Parameter(BuiltInParameter.VIEW_PHASE);
                if (p != null && doc.GetElement(p.AsElementId()) is Phase vp) return vp;
            }
            if (c.PhaseId > 0 && doc.GetElement(RevitIds.Make(c.PhaseId)) is Phase cp) return cp;
            return doc.Phases.Size > 0 ? doc.Phases.get_Item(doc.Phases.Size - 1) : null;
        }

        static string RoomText(Room r) => r == null ? null : (r.Number + " " + r.Name).Trim();

        /// <summary>FromRoom / ToRoom for doors and windows, Room for other family instances, keyed by stored IFC GUID.</summary>
        static Dictionary<string, List<PropertySet>> RoomData(Document doc, ExportChoice c, View view, Phase phase)
        {
            var result = new Dictionary<string, List<PropertySet>>();
            if (phase == null) return result;
            var col = c.Scope == ExportScope.ActiveView && view != null
                ? new FilteredElementCollector(doc, view.Id) : new FilteredElementCollector(doc);
            foreach (FamilyInstance fi in col.OfClass(typeof(FamilyInstance)).Cast<FamilyInstance>())
            {
                string guid = fi.get_Parameter(BuiltInParameter.IFC_GUID)?.AsString();
                if (string.IsNullOrEmpty(guid) || guid.Length != 22) continue;
                var ps = new PropertySet(Standard.ExtraPset);
                try
                {
                    Room from = fi.get_FromRoom(phase), to = fi.get_ToRoom(phase), room = fi.get_Room(phase);
                    ps.Add("FromRoom", from?.Number).Add("FromRoomName", from?.Name)
                      .Add("ToRoom", to?.Number).Add("ToRoomName", to?.Name)
                      .Add("Room", room?.Number).Add("RoomName", room?.Name);
                }
                catch (Autodesk.Revit.Exceptions.ArgumentException) { continue; }
                if (ps.Props.Count == 0) continue;
                ps.Add("PhaseName", phase.Name);
                result[guid] = new List<PropertySet> { ps };
            }
            return result;
        }

        static void CheckCoordinates(Document doc, ExportReport report)
        {
            try
            {
                var survey = new FilteredElementCollector(doc).OfCategory(BuiltInCategory.OST_SharedBasePoint).FirstElement();
                if (survey == null) return;
                double e = survey.get_Parameter(BuiltInParameter.BASEPOINT_EASTWEST_PARAM)?.AsDouble() ?? 0;
                double n = survey.get_Parameter(BuiltInParameter.BASEPOINT_NORTHSOUTH_PARAM)?.AsDouble() ?? 0;
                if (Math.Abs(e) < 1e-6 && Math.Abs(n) < 1e-6)
                    report.Warnings.Add("The survey point is at 0,0. If this model should be placed on site, set shared coordinates before exporting.");
            }
            catch (Exception) { /* survey point parameters differ between versions; the check is only advice */ }
        }
    }
}
