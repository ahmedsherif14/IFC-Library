using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;

namespace IfcLibraryExport
{
    /// <summary>
    /// The report written next to every export (name.export.json): what was exported, with which settings,
    /// what was skipped and any warnings. Lets a bad export be caught before it is uploaded.
    /// </summary>
    public sealed class ExportReport
    {
        public string SourceApp = "";
        public string SourceFile = "";
        public string IfcFile = "";
        public DateTime StartedUtc = DateTime.UtcNow;
        public double Seconds;
        public bool Success;
        public readonly SortedDictionary<string, string> Settings = new SortedDictionary<string, string>();
        public readonly SortedDictionary<string, int> Classes = new SortedDictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        public readonly SortedDictionary<string, int> Skipped = new SortedDictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        public readonly List<string> Warnings = new List<string>();
        public readonly List<string> Files = new List<string>();

        public int Count(string cls) => Classes.TryGetValue(cls, out int n) ? n : 0;

        public void Skip(string what, int n = 1)
        {
            Skipped.TryGetValue(what, out int c);
            Skipped[what] = c + n;
        }

        /// <summary>Standard checks run on every export, whatever made it.</summary>
        public void CheckStandard()
        {
            if (Count("IFCSPACE") == 0)
                Warnings.Add("No rooms were exported. The app needs rooms (IfcSpace) to work out each element's room.");
            if (Count("IFCBUILDINGSTOREY") == 0)
                Warnings.Add("No levels were exported.");
            int elements = Classes.Where(kv => !NotElements.Contains(kv.Key)).Sum(kv => kv.Value);
            if (elements == 0)
                Warnings.Add("No model elements were exported. Check the view or selection.");
        }

        static readonly HashSet<string> NotElements = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "IFCPROJECT","IFCSITE","IFCBUILDING","IFCBUILDINGSTOREY","IFCSPACE","IFCZONE","IFCGRID",
            "IFCPROPERTYSET","IFCELEMENTQUANTITY","IFCRELAGGREGATES","IFCRELCONTAINEDINSPATIALSTRUCTURE",
            "IFCRELDEFINESBYPROPERTIES","IFCRELDEFINESBYTYPE","IFCRELASSOCIATESMATERIAL","IFCRELVOIDSELEMENT","IFCRELFILLSELEMENT",
            "IFCRELSPACEBOUNDARY","IFCRELASSIGNSTOGROUP","IFCRELASSOCIATESCLASSIFICATION","IFCOPENINGELEMENT","IFCRELCONNECTSPATHELEMENTS"
        };

        /// <summary>Classes that count as model content, for the report's class table.</summary>
        public static bool IsReportClass(string cls) =>
            cls.StartsWith("IFC", StringComparison.OrdinalIgnoreCase) && !cls.StartsWith("IFCREL", StringComparison.OrdinalIgnoreCase)
            && !cls.EndsWith("TYPE", StringComparison.OrdinalIgnoreCase) && !cls.StartsWith("IFCPROPERTY", StringComparison.OrdinalIgnoreCase)
            && cls != "IFCELEMENTQUANTITY" && cls != "IFCOWNERHISTORY";

        public string ToJson()
        {
            var sb = new StringBuilder();
            sb.Append("{\n");
            Kv(sb, "exporter", Standard.Name + " " + Standard.Version); sb.Append(",\n");
            Kv(sb, "settingsId", Standard.SettingsId); sb.Append(",\n");
            Kv(sb, "sourceApp", SourceApp); sb.Append(",\n");
            Kv(sb, "sourceFile", SourceFile); sb.Append(",\n");
            Kv(sb, "ifcFile", IfcFile); sb.Append(",\n");
            Kv(sb, "startedUtc", StartedUtc.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture)); sb.Append(",\n");
            sb.Append("  \"seconds\": ").Append(Seconds.ToString("0.0", CultureInfo.InvariantCulture)).Append(",\n");
            sb.Append("  \"success\": ").Append(Success ? "true" : "false").Append(",\n");
            Map(sb, "settings", Settings.ToDictionary(k => k.Key, k => Json(k.Value))); sb.Append(",\n");
            Map(sb, "classes", Classes.ToDictionary(k => k.Key, k => k.Value.ToString(CultureInfo.InvariantCulture))); sb.Append(",\n");
            Map(sb, "skipped", Skipped.ToDictionary(k => k.Key, k => k.Value.ToString(CultureInfo.InvariantCulture))); sb.Append(",\n");
            sb.Append("  \"files\": [").Append(string.Join(", ", Files.Select(Json))).Append("],\n");
            sb.Append("  \"warnings\": [").Append(string.Join(", ", Warnings.Select(Json))).Append("]\n");
            sb.Append("}\n");
            return sb.ToString();
        }

        /// <summary>Write the report next to the IFC as name.export.json and return its path.</summary>
        public string Save()
        {
            string p = Path.ChangeExtension(IfcFile, null) + ".export.json";
            File.WriteAllText(p, ToJson(), new UTF8Encoding(false));
            return p;
        }

        /// <summary>A few readable lines for the end-of-export message.</summary>
        public string Summary()
        {
            var sb = new StringBuilder();
            sb.AppendLine(Success ? "Export finished." : "Export failed.");
            if (Files.Count > 0) sb.AppendLine(string.Join("\n", Files));
            var top = Classes.Where(kv => IsReportClass(kv.Key)).OrderByDescending(kv => kv.Value).Take(8)
                             .Select(kv => kv.Key.Substring(3) + " " + kv.Value);
            sb.AppendLine(string.Join(", ", top));
            if (Skipped.Count > 0) sb.AppendLine("Skipped: " + string.Join(", ", Skipped.Select(kv => kv.Key + " " + kv.Value)));
            foreach (var wn in Warnings) sb.AppendLine("! " + wn);
            return sb.ToString().TrimEnd();
        }

        static void Kv(StringBuilder sb, string k, string v) => sb.Append("  ").Append(Json(k)).Append(": ").Append(Json(v));

        static void Map(StringBuilder sb, string name, Dictionary<string, string> rawValues)
        {
            sb.Append("  ").Append(Json(name)).Append(": {");
            sb.Append(string.Join(",", rawValues.Select(kv => "\n    " + Json(kv.Key) + ": " + kv.Value)));
            sb.Append(rawValues.Count > 0 ? "\n  }" : "}");
        }

        static string Json(string s)
        {
            if (s == null) return "null";
            var sb = new StringBuilder("\"");
            foreach (char c in s)
            {
                if (c == '"' || c == '\\') sb.Append('\\').Append(c);
                else if (c < 32) sb.Append("\\u").Append(((int)c).ToString("x4"));
                else sb.Append(c);
            }
            return sb.Append('"').ToString();
        }
    }
}
