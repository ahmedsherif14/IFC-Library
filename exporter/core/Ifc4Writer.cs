using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;

namespace IfcLibraryExport
{
    /// <summary>
    /// Writes an ExportModel as IFC4 Reference View: triangulated geometry (IfcTriangulatedFaceSet),
    /// colours, materials, property sets, base quantities, storeys and rooms (IfcSpace), and the export stamp.
    /// </summary>
    public static class Ifc4Writer
    {
        /// <summary>Classes this writer knows the attribute layout of. Anything else becomes a proxy.</summary>
        static readonly HashSet<string> NineAttr = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "IFCWALL","IFCSLAB","IFCCOLUMN","IFCBEAM","IFCROOF","IFCSTAIR","IFCSTAIRFLIGHT","IFCRAILING","IFCCOVERING",
            "IFCMEMBER","IFCPLATE","IFCFOOTING","IFCFURNITURE","IFCCURTAINWALL","IFCRAMP","IFCBUILDINGELEMENTPROXY",
            "IFCDUCTSEGMENT","IFCPIPESEGMENT","IFCCABLECARRIERSEGMENT","IFCDUCTFITTING","IFCPIPEFITTING",
            "IFCFLOWTERMINAL","IFCAIRTERMINAL","IFCLIGHTFIXTURE","IFCSANITARYTERMINAL","IFCPILE","IFCCHIMNEY","IFCSHADINGDEVICE"
        };
        static readonly HashSet<string> ThirteenAttr = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "IFCDOOR", "IFCWINDOW" };

        public static bool KnowsClass(string ifcClass) => ifcClass != null && (NineAttr.Contains(ifcClass) || ThirteenAttr.Contains(ifcClass));

        public static void Write(ExportModel m, string path)
        {
            using (var w = new StreamWriter(path, false, new System.Text.UTF8Encoding(false)))
                Write(m, w, Path.GetFileName(path));
        }

        public static void Write(ExportModel m, TextWriter tw, string fileName)
        {
            string S(string s) => Step.Str(s);
            const string N = "$";

            tw.Write("ISO-10303-21;\nHEADER;\n");
            tw.Write("FILE_DESCRIPTION((" + S("ViewDefinition [ReferenceView_V1.2]") + "," + S(Standard.StampText(m.SourceApp)) + "),'2;1');\n");
            tw.Write("FILE_NAME(" + S(fileName) + "," + S(DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture)) + ",(" + S(m.Author ?? "") + "),(" + S(m.Organization ?? "") + ")," +
                     S(Standard.Name + " " + Standard.Version) + "," + S(m.SourceApp ?? "") + ",'');\n");
            tw.Write("FILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n");

            var w = new StepWriter(tw);

            // Units: metre, square metre, cubic metre, radian.
            int uLen = w.Add("IFCSIUNIT", "*", ".LENGTHUNIT.", N, ".METRE.");
            int uArea = w.Add("IFCSIUNIT", "*", ".AREAUNIT.", N, ".SQUARE_METRE.");
            int uVol = w.Add("IFCSIUNIT", "*", ".VOLUMEUNIT.", N, ".CUBIC_METRE.");
            int uAng = w.Add("IFCSIUNIT", "*", ".PLANEANGLEUNIT.", N, ".RADIAN.");
            int units = w.Add("IFCUNITASSIGNMENT", Step.Refs(new[] { uLen, uArea, uVol, uAng }));

            int origin = w.Add("IFCCARTESIANPOINT", "(0.,0.,0.)");
            int axis = w.Add("IFCAXIS2PLACEMENT3D", Step.Ref(origin), N, N);
            double tn = m.Survey?.TrueNorth ?? 0;
            int north = w.Add("IFCDIRECTION", "(" + Step.Real(-Math.Sin(tn)) + "," + Step.Real(Math.Cos(tn)) + ")");
            int ctx = w.Add("IFCGEOMETRICREPRESENTATIONCONTEXT", N, S("Model"), "3", Step.Real(1e-5), Step.Ref(axis), Step.Ref(north));
            int body = w.Add("IFCGEOMETRICREPRESENTATIONSUBCONTEXT", S("Body"), S("Model"), "*", "*", "*", "*", Step.Ref(ctx), N, ".MODEL_VIEW.", N);

            int project = w.Add("IFCPROJECT", S(IfcGuid.FromName("project|" + m.ProjectName)), N, S(m.ProjectName), N, N, N, N, Step.Refs(new[] { ctx }), Step.Ref(units));

            if (m.Survey != null)
            {
                var sv = m.Survey;
                int crs = w.Add("IFCPROJECTEDCRS", S(sv.CrsName), N, N, N, N, N, N);
                w.Add("IFCMAPCONVERSION", Step.Ref(ctx), Step.Ref(crs), Step.Real(sv.Eastings), Step.Real(sv.Northings), Step.Real(sv.OrthogonalHeight),
                      Step.Real(Math.Cos(sv.TrueNorth)), Step.Real(Math.Sin(sv.TrueNorth)), N);
            }

            int place0 = w.Add("IFCLOCALPLACEMENT", N, Step.Ref(axis));
            int site = w.Add("IFCSITE", S(IfcGuid.FromName("site|" + m.ProjectName)), N, S(m.SiteName), N, N, Step.Ref(place0), N, N, ".ELEMENT.", N, N, N, N, N);
            int bPlace = w.Add("IFCLOCALPLACEMENT", Step.Ref(place0), Step.Ref(axis));
            int building = w.Add("IFCBUILDING", S(IfcGuid.FromName("building|" + m.ProjectName)), N, S(m.BuildingName), N, N, Step.Ref(bPlace), N, N, ".ELEMENT.", N, N, N);
            w.Add("IFCRELAGGREGATES", S(IfcGuid.New()), N, N, N, Step.Ref(project), Step.Refs(new[] { site }));
            w.Add("IFCRELAGGREGATES", S(IfcGuid.New()), N, N, N, Step.Ref(site), Step.Refs(new[] { building }));

            // Every element and space needs a storey; add a default one if none were given.
            var storeys = m.Storeys.ToList();
            Storey fallback = null;
            if (storeys.Count == 0 || m.Elements.Any(e => e.Storey == null) || m.Spaces.Any(s => s.Storey == null))
            {
                fallback = storeys.FirstOrDefault() ?? new Storey { Name = "Level 0", Elevation = 0 };
                if (!storeys.Contains(fallback)) storeys.Add(fallback);
            }
            var storeyIds = new Dictionary<Storey, int>();
            var storeyPlace = new Dictionary<Storey, int>();
            foreach (var st in storeys.OrderBy(s => s.Elevation))
            {
                int sp = w.Add("IFCLOCALPLACEMENT", Step.Ref(bPlace), Step.Ref(axis));
                storeyPlace[st] = sp;
                storeyIds[st] = w.Add("IFCBUILDINGSTOREY", S(st.GlobalId ?? IfcGuid.FromName("storey|" + st.Name)), N, S(st.Name), N, N, Step.Ref(sp), N, N, ".ELEMENT.", Step.Real(st.Elevation));
            }
            w.Add("IFCRELAGGREGATES", S(IfcGuid.New()), N, N, N, Step.Ref(building), Step.Refs(storeyIds.Values));

            var styleCache = new Dictionary<string, int>();
            var materials = new Dictionary<string, List<int>>();

            int Shape(Product p)
            {
                var items = new List<int>();
                foreach (var mesh in p.Meshes)
                {
                    if (mesh.TriangleCount == 0) continue;
                    var pts = new List<string>(mesh.VertexCount);
                    for (int i = 0; i < mesh.Positions.Count; i += 3)
                        pts.Add("(" + Step.Real(mesh.Positions[i]) + "," + Step.Real(mesh.Positions[i + 1]) + "," + Step.Real(mesh.Positions[i + 2]) + ")");
                    int pl = w.Add("IFCCARTESIANPOINTLIST3D", Step.List(pts));
                    var tris = new List<string>(mesh.TriangleCount);
                    for (int i = 0; i + 2 < mesh.Indices.Count; i += 3)
                        tris.Add("(" + (mesh.Indices[i] + 1) + "," + (mesh.Indices[i + 1] + 1) + "," + (mesh.Indices[i + 2] + 1) + ")");
                    int fs = w.Add("IFCTRIANGULATEDFACESET", Step.Ref(pl), N, Step.Bool(mesh.Closed), Step.List(tris), N);
                    items.Add(fs);
                    if (mesh.Colour != null)
                    {
                        string key = mesh.Colour.Key;
                        if (!styleCache.TryGetValue(key, out int style))
                        {
                            int rgb = w.Add("IFCCOLOURRGB", N, Step.Real(mesh.Colour.R), Step.Real(mesh.Colour.G), Step.Real(mesh.Colour.B));
                            int shading = w.Add("IFCSURFACESTYLESHADING", Step.Ref(rgb), Step.Real(mesh.Colour.Transparency));
                            style = w.Add("IFCSURFACESTYLE", S(mesh.Colour.Name ?? "Colour"), ".BOTH.", Step.Refs(new[] { shading }));
                            styleCache[key] = style;
                        }
                        w.Add("IFCSTYLEDITEM", Step.Ref(fs), Step.Refs(new[] { style }), N);
                    }
                }
                if (items.Count == 0) return 0;
                int rep = w.Add("IFCSHAPEREPRESENTATION", Step.Ref(body), S("Body"), S("Tessellation"), Step.Refs(items));
                return w.Add("IFCPRODUCTDEFINITIONSHAPE", N, N, Step.Refs(new[] { rep }));
            }

            void Data(Product p, int id)
            {
                foreach (var ps in p.PropertySets)
                {
                    if (ps.Props.Count == 0) continue;
                    var props = ps.Props.Select(kv => w.Add("IFCPROPERTYSINGLEVALUE", S(kv.Key), N, Value(kv.Value), N)).ToList();
                    int pset = w.Add("IFCPROPERTYSET", S(IfcGuid.FromName("pset|" + p.GlobalId + "|" + ps.Name)), N, S(ps.Name), N, Step.Refs(props));
                    w.Add("IFCRELDEFINESBYPROPERTIES", S(IfcGuid.FromName("relpset|" + p.GlobalId + "|" + ps.Name)), N, N, N, Step.Refs(new[] { id }), Step.Ref(pset));
                }
                var q = p.Quantities;
                if (q != null)
                {
                    var qs = new List<int>();
                    void QL(string n, double? v) { if (v.HasValue) qs.Add(w.Add("IFCQUANTITYLENGTH", S(n), N, N, Step.Real(v.Value), N)); }
                    QL("Length", q.Length); QL("Width", q.Width); QL("Height", q.Height);
                    if (q.Area.HasValue) qs.Add(w.Add("IFCQUANTITYAREA", S("Area"), N, N, Step.Real(q.Area.Value), N));
                    if (q.Volume.HasValue) qs.Add(w.Add("IFCQUANTITYVOLUME", S("Volume"), N, N, Step.Real(q.Volume.Value), N));
                    if (qs.Count > 0)
                    {
                        int eq = w.Add("IFCELEMENTQUANTITY", S(IfcGuid.FromName("qto|" + p.GlobalId)), N, S("BaseQuantities"), N, N, Step.Refs(qs));
                        w.Add("IFCRELDEFINESBYPROPERTIES", S(IfcGuid.FromName("relqto|" + p.GlobalId)), N, N, N, Step.Refs(new[] { id }), Step.Ref(eq));
                    }
                }
                if (!string.IsNullOrEmpty(p.Material))
                {
                    if (!materials.TryGetValue(p.Material, out var l)) materials[p.Material] = l = new List<int>();
                    l.Add(id);
                }
            }

            // Rooms (IfcSpace), aggregated under their storey.
            var spacesByStorey = new Dictionary<Storey, List<int>>();
            foreach (var sp in m.Spaces)
            {
                var st = sp.Storey ?? fallback;
                sp.GlobalId = sp.GlobalId ?? IfcGuid.New();
                int pl = w.Add("IFCLOCALPLACEMENT", Step.Ref(storeyPlace[st]), Step.Ref(axis));
                int shape = Shape(sp);
                int id = w.Add("IFCSPACE", S(sp.GlobalId), N, S(sp.Number ?? sp.Name), S(sp.Description), S(sp.ObjectType), Step.Ref(pl),
                               shape == 0 ? N : Step.Ref(shape), S(sp.LongName ?? sp.Name), ".ELEMENT.", ".SPACE.", N);
                Data(sp, id);
                if (!spacesByStorey.TryGetValue(st, out var l)) spacesByStorey[st] = l = new List<int>();
                l.Add(id);
            }
            foreach (var kv in spacesByStorey)
                w.Add("IFCRELAGGREGATES", S(IfcGuid.New()), N, N, N, Step.Ref(storeyIds[kv.Key]), Step.Refs(kv.Value));

            // Elements, contained in their storey.
            var byStorey = new Dictionary<Storey, List<int>>();
            foreach (var e in m.Elements)
            {
                var st = e.Storey ?? fallback;
                e.GlobalId = e.GlobalId ?? IfcGuid.New();
                string cls = KnowsClass(e.IfcClass) ? e.IfcClass.ToUpperInvariant() : "IFCBUILDINGELEMENTPROXY";
                int pl = w.Add("IFCLOCALPLACEMENT", Step.Ref(storeyPlace[st]), Step.Ref(axis));
                int shape = Shape(e);
                string rep = shape == 0 ? N : Step.Ref(shape);
                var args = new List<string> { S(e.GlobalId), N, S(e.Name), S(e.Description), S(e.ObjectType), Step.Ref(pl), rep, S(e.Tag) };
                if (ThirteenAttr.Contains(cls)) args.AddRange(new[] { N, N, N, N, N });
                else args.Add(N);
                int id = w.Add(cls, args.ToArray());
                Data(e, id);
                if (!byStorey.TryGetValue(st, out var l)) byStorey[st] = l = new List<int>();
                l.Add(id);
            }
            foreach (var kv in byStorey)
                w.Add("IFCRELCONTAINEDINSPATIALSTRUCTURE", S(IfcGuid.New()), N, N, N, Step.Refs(kv.Value), Step.Ref(storeyIds[kv.Key]));

            foreach (var kv in materials)
            {
                int mat = w.Add("IFCMATERIAL", S(kv.Key), N, N);
                w.Add("IFCRELASSOCIATESMATERIAL", S(IfcGuid.New()), N, N, N, Step.Refs(kv.Value), Step.Ref(mat));
            }

            tw.Write("ENDSEC;\nEND-ISO-10303-21;\n");
        }

        internal static string Value(PropValue v)
        {
            string t = (v.Type ?? "IFCLABEL").ToUpperInvariant();
            string inner;
            switch (v.Value)
            {
                case bool b: inner = Step.Bool(b); break;
                case int i: inner = t == "IFCINTEGER" ? i.ToString(CultureInfo.InvariantCulture) : Step.Real(i); break;
                case long l: inner = t == "IFCINTEGER" ? l.ToString(CultureInfo.InvariantCulture) : Step.Real(l); break;
                case double d: inner = t == "IFCINTEGER" ? ((long)Math.Round(d)).ToString(CultureInfo.InvariantCulture) : Step.Real(d); break;
                default: inner = Step.Str(v.Value?.ToString() ?? ""); break;
            }
            return t + "(" + inner + ")";
        }
    }
}
