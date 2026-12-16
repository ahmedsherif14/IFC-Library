using System.Collections.Generic;

namespace IfcLibraryExport.AutoCAD
{
    /// <summary>The four choices the user makes. Everything else is fixed in AcadStandardExporter.</summary>
    public sealed class ExportChoice
    {
        /// <summary>True: only the picked objects. False: everything in model space.</summary>
        public bool SelectionOnly;
        /// <summary>Level names and elevations in drawing units. Empty = one level at 0.</summary>
        public readonly List<KeyValuePair<string, double>> Levels = new List<KeyValuePair<string, double>>();
        /// <summary>Metres per drawing unit.</summary>
        public double UnitScale = 0.001;
        public string UnitName = "Millimetres";
        public string Folder;
        public string FileName;
    }
}
