namespace IfcLibraryExport.Revit
{
    public enum ExportScope { ActiveView, WholeModel }
    public enum LinkHandling { Skip, SeparateFiles }

    /// <summary>The four choices the user makes. Everything else is locked in RevitStandardExporter.</summary>
    public sealed class ExportChoice
    {
        public ExportScope Scope = ExportScope.ActiveView;
        /// <summary>Phase element id, used only for the whole model (a view brings its own phase).</summary>
        public long PhaseId = -1;
        public LinkHandling Links = LinkHandling.Skip;
        public string Folder;
        public string FileName;
    }
}
