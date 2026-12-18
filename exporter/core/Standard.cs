namespace IfcLibraryExport
{
    /// <summary>
    /// The one standard every IFC Library export follows. The stamp below is written into the
    /// IFC header (FILE_DESCRIPTION) so the app can tell a standard export from any other IFC.
    /// Bump SettingsId whenever a locked setting changes, so old and new exports can be told apart.
    /// </summary>
    public static class Standard
    {
        public const string Name = "IfcLibraryExport";
        public const string Version = "1.0.0";
        public const string SettingsId = "ILS-1";

        /// <summary>Text placed in FILE_DESCRIPTION, e.g. IfcLibraryExport [ILS-1;1.0.0;Revit 2026].</summary>
        public static string StampText(string sourceApp) =>
            Name + " [" + SettingsId + ";" + Version + ";" + (sourceApp ?? "") + "]";

        /// <summary>Property set the exporters add for data the IFC schema has no slot for (door rooms, AutoCAD layer, ...).</summary>
        public const string ExtraPset = "IfcLibrary_Export";
    }
}
