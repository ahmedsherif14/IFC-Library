using System;
using System.Reflection;
using Autodesk.Revit.UI;

namespace IfcLibraryExport.Revit
{
    /// <summary>Adds the "IFC Library" ribbon tab with one Export button.</summary>
    public class App : IExternalApplication
    {
        public const string Tab = "IFC Library";

        public Result OnStartup(UIControlledApplication app)
        {
            try { app.CreateRibbonTab(Tab); } catch (Exception) { /* tab already made by another IFC Library add-in */ }
            RibbonPanel panel = app.CreateRibbonPanel(Tab, "Export");
            var button = new PushButtonData("IfcLibraryStandardExport", "Standard\nExport",
                Assembly.GetExecutingAssembly().Location, typeof(ExportCommand).FullName)
            {
                ToolTip = "Export this model to IFC with the IFC Library standard settings.",
                LongDescription = "One fixed setup: IFC4 Reference View, all 3D geometry, Revit and IFC property sets, " +
                                  "base quantities, rooms as spaces, shared coordinates and stable IDs. " +
                                  "Writes a report next to the IFC."
            };
            panel.AddItem(button);
            return Result.Succeeded;
        }

        public Result OnShutdown(UIControlledApplication app) => Result.Succeeded;
    }
}
