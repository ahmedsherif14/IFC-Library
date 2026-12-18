using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace IfcLibraryExport
{
    /// <summary>
    /// Small, streaming edits to an IFC file written by another exporter (Revit's IFC exporter):
    /// add the export stamp to the header, add property sets to elements by GlobalId, count classes.
    /// Works line by line, so large files are never held in memory.
    /// </summary>
    public static class IfcPatch
    {
        static readonly Regex EntityLine = new Regex(@"^#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(\s*'([0-9A-Za-z_$]{22})'", RegexOptions.Compiled);
        static readonly Regex AnyEntity = new Regex(@"^#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(", RegexOptions.Compiled);

        /// <summary>The stamp in a header, e.g. "IfcLibraryExport [ILS-1;1.0.0;Revit 2026]", or null when the file has none.</summary>
        public static string ReadStamp(string path)
        {
            using (var r = new StreamReader(path))
            {
                string line;
                while ((line = r.ReadLine()) != null)
                {
                    if (line.Trim().StartsWith("DATA;", StringComparison.Ordinal)) break;
                    int i = line.IndexOf(Standard.Name + " [", StringComparison.Ordinal);
                    if (i >= 0)
                    {
                        int j = line.IndexOf(']', i);
                        if (j > i) return line.Substring(i, j - i + 1);
                    }
                }
            }
            return null;
        }

        /// <summary>Add the stamp to FILE_DESCRIPTION. Does nothing if the file already carries one.</summary>
        public static void Stamp(string path, string sourceApp)
        {
            if (ReadStamp(path) != null) return;
            string stamp = Step.Str(Standard.StampText(sourceApp));
            Rewrite(path, (line, inData, outp) =>
            {
                if (!inData)
                {
                    int i = line.IndexOf("FILE_DESCRIPTION((", StringComparison.Ordinal);
                    if (i >= 0)
                    {
                        int at = i + "FILE_DESCRIPTION((".Length;
                        bool empty = line.Length > at && line[at] == ')';
                        line = line.Substring(0, at) + stamp + (empty ? "" : ",") + line.Substring(at);
                    }
                }
                outp.Add(line);
            }, null);
        }

        /// <summary>
        /// Add property sets to elements, matched by IFC GlobalId. Elements not in the file are skipped.
        /// Returns how many elements got property sets.
        /// </summary>
        public static int AddPropertySets(string path, IDictionary<string, List<PropertySet>> byGuid)
        {
            if (byGuid == null || byGuid.Count == 0) return 0;
            var ids = new Dictionary<string, int>();
            int maxId = 0;
            using (var r = new StreamReader(path))
            {
                string line;
                while ((line = r.ReadLine()) != null)
                {
                    var m = AnyEntity.Match(line);
                    if (!m.Success) continue;
                    int id = int.Parse(m.Groups[1].Value);
                    if (id > maxId) maxId = id;
                    var g = EntityLine.Match(line);
                    if (g.Success && byGuid.ContainsKey(g.Groups[3].Value) && !ids.ContainsKey(g.Groups[3].Value))
                        ids[g.Groups[3].Value] = id;
                }
            }
            if (ids.Count == 0) return 0;

            var extra = new StringWriter();
            extra.NewLine = "\n";
            var w = new StepWriter(extra, maxId + 1);
            foreach (var kv in ids)
            {
                foreach (var ps in byGuid[kv.Key])
                {
                    if (ps.Props.Count == 0) continue;
                    var props = ps.Props.Select(p => w.Add("IFCPROPERTYSINGLEVALUE", Step.Str(p.Key), "$", Ifc4Writer.Value(p.Value), "$")).ToList();
                    int pset = w.Add("IFCPROPERTYSET", Step.Str(IfcGuid.FromName("pset|" + kv.Key + "|" + ps.Name)), "$", Step.Str(ps.Name), "$", Step.Refs(props));
                    w.Add("IFCRELDEFINESBYPROPERTIES", Step.Str(IfcGuid.FromName("relpset|" + kv.Key + "|" + ps.Name)), "$", "$", "$", Step.Refs(new[] { kv.Value }), Step.Ref(pset));
                }
            }
            string block = extra.ToString().TrimEnd('\n');
            Rewrite(path, (line, inData, outp) => outp.Add(line), block);
            return ids.Count;
        }

        /// <summary>Count entities per IFC class, e.g. IFCWALL = 120. Only classes in <paramref name="only"/> when given.</summary>
        public static Dictionary<string, int> CountClasses(string path, ICollection<string> only = null)
        {
            var counts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            using (var r = new StreamReader(path))
            {
                string line;
                while ((line = r.ReadLine()) != null)
                {
                    var m = EntityLine.Match(line);
                    if (!m.Success) continue;
                    string c = m.Groups[2].Value;
                    if (only != null && !only.Contains(c)) continue;
                    counts.TryGetValue(c, out int n);
                    counts[c] = n + 1;
                }
            }
            return counts;
        }

        /// <summary>
        /// Copy the file line by line through <paramref name="each"/>; insert <paramref name="beforeDataEnd"/>
        /// just before the ENDSEC; that closes the DATA section. Then replace the original.
        /// </summary>
        static void Rewrite(string path, Action<string, bool, List<string>> each, string beforeDataEnd)
        {
            string tmp = path + ".tmp";
            bool inData = false, inserted = false;
            var buf = new List<string>(1);
            using (var r = new StreamReader(path))
            using (var w = new StreamWriter(tmp, false, new UTF8Encoding(false)))
            {
                w.NewLine = "\n";
                string line;
                while ((line = r.ReadLine()) != null)
                {
                    string t = line.Trim();
                    if (!inData && t == "DATA;") inData = true;
                    else if (inData && !inserted && t == "ENDSEC;" && beforeDataEnd != null)
                    {
                        w.WriteLine(beforeDataEnd);
                        inserted = true;
                    }
                    buf.Clear();
                    each(line, inData, buf);
                    foreach (var l in buf) w.WriteLine(l);
                }
            }
            File.Copy(tmp, path, true);
            File.Delete(tmp);
        }
    }
}
