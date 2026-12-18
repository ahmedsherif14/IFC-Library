using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using Autodesk.AutoCAD.ApplicationServices;
using Autodesk.AutoCAD.DatabaseServices;
using Autodesk.AutoCAD.Geometry;
using Autodesk.AutoCAD.Runtime;
using AcColor = Autodesk.AutoCAD.Colors.Color;

namespace IfcLibraryExport.AutoCAD
{
    /// <summary>
    /// Reads the 3D objects of a drawing and writes them as IFC4 with the IFC Library standard:
    /// every 3D object becomes one IFC element (a block reference = one element), triangulated geometry with
    /// its colour, layer / block / attribute data as property sets, rooms from room solids, levels by height,
    /// stable GlobalIds from the drawing id + handle, and the header stamp and report.
    /// </summary>
    public static class AcadStandardExporter
    {
        sealed class LayerInfo { public AcColor Color; public bool Hidden; public string Material; }

        sealed class RoomLabel { public Point3d At; public string Number, Name; }

        public static ExportReport Run(Document doc, ExportChoice c, ObjectId[] only, string sourceApp)
        {
            var sw = Stopwatch.StartNew();
            Database db = doc.Database;
            string ifcPath = Path.Combine(c.Folder, c.FileName + ".ifc");
            var report = new ExportReport { SourceApp = sourceApp, SourceFile = db.Filename, IfcFile = ifcPath };
            report.Settings["Units"] = c.UnitName;
            report.Settings["Scope"] = c.SelectionOnly ? "Selection (" + (only?.Length ?? 0) + " objects)" : "Model space";
            report.Settings["Levels"] = c.Levels.Count == 0 ? "One level" : string.Join("; ", c.Levels.Select(l => l.Key + "=" + l.Value));
            report.Settings["Geometry"] = "Triangulated (IfcTriangulatedFaceSet), visible layers only";
            report.Settings["Classes"] = "IFC_CLASS attribute > toolset object type > layer / block name keywords > proxy";

            var model = new ExportModel
            {
                ProjectName = Path.GetFileNameWithoutExtension(doc.Name),
                SourceApp = sourceApp,
                Author = Environment.UserName,
            };
            var storeys = new List<KeyValuePair<double, Storey>>();
            foreach (var l in c.Levels)
            {
                var st = new Storey { Name = l.Key, Elevation = l.Value * c.UnitScale, GlobalId = IfcGuid.FromName(db.FingerprintGuid + "|level|" + l.Key) };
                model.Storeys.Add(st);
                storeys.Add(new KeyValuePair<double, Storey>(l.Value, st));
            }
            if (storeys.Count == 0)
            {
                var st = new Storey { Name = "Level 0", Elevation = 0, GlobalId = IfcGuid.FromName(db.FingerprintGuid + "|level|0") };
                model.Storeys.Add(st);
                storeys.Add(new KeyValuePair<double, Storey>(0, st));
            }

            double s = c.UnitScale;
            Faceter = MakeFaceter(s);
            report.Settings["Faceting"] = "5 mm surface deviation, 30 degrees, triangles";
            using (doc.LockDocument())
            using (var tr = db.TransactionManager.StartOpenCloseTransaction())
            {
                var layers = new Dictionary<string, LayerInfo>(StringComparer.OrdinalIgnoreCase);
                var lt = (LayerTable)tr.GetObject(db.LayerTableId, OpenMode.ForRead);
                foreach (ObjectId lid in lt)
                {
                    var ltr = (LayerTableRecord)tr.GetObject(lid, OpenMode.ForRead);
                    string mat = null;
                    try { if (!ltr.MaterialId.IsNull) mat = ((Material)tr.GetObject(ltr.MaterialId, OpenMode.ForRead)).Name; } catch (System.Exception) { }
                    layers[ltr.Name] = new LayerInfo { Color = ltr.Color, Hidden = ltr.IsOff || ltr.IsFrozen, Material = mat };
                }

                var ms = (BlockTableRecord)tr.GetObject(SymbolUtilityServices.GetBlockModelSpaceId(db), OpenMode.ForRead);
                var ids = only ?? ms.Cast<ObjectId>().ToArray();
                var labels = RoomLabels(tr, ms, layers);

                var meter = new ProgressMeter();
                meter.SetLimit(ids.Length);
                meter.Start("IFC Library export");
                try
                {
                    foreach (ObjectId id in ids)
                    {
                        meter.MeterProgress();
                        if (id.IsErased) continue;
                        var ent = tr.GetObject(id, OpenMode.ForRead) as Entity;
                        if (ent == null) continue;
                        string typeName = id.ObjectClass.DxfName;
                        if (layers.TryGetValue(ent.Layer, out var li) && li.Hidden) { report.Skip("On a hidden layer"); continue; }
                        if (!ent.Visible) { report.Skip("Invisible object"); continue; }
                        if (Is2D(ent)) { report.Skip("2D (" + typeName + ")"); continue; }

                        var br = ent as BlockReference;
                        string blockName = br != null ? EffectiveName(tr, br) : null;
                        var attrs = br != null ? Attributes(tr, br) : new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                        attrs.TryGetValue("IFC_CLASS", out string attrClass);
                        string cls = ClassMap.For(typeName, ent.Layer, blockName, attrClass);
                        if (cls == null) { report.Skip("Not exported (" + typeName + ")"); continue; }

                        var meshes = new List<Mesh>();
                        double volume = 0;
                        Collect(ent, ResolveColour(ent, ent.Color, null, layers), layers, s, meshes, ref volume, 0);
                        if (meshes.Count == 0) { report.Skip("No 3D geometry (" + typeName + ")"); continue; }

                        Extents3d ext;
                        try { ext = ent.GeometricExtents; } catch (System.Exception) { ext = MeshExtents(meshes, s); }
                        Storey storey = StoreyFor(storeys, ext.MinPoint.Z);
                        string handle = ent.Handle.ToString();

                        Product p;
                        if (cls == "IFCSPACE")
                        {
                            var label = BestLabel(labels, ext);
                            attrs.TryGetValue("NUMBER", out string num);
                            attrs.TryGetValue("NAME", out string nm);
                            var sp = new Space
                            {
                                Number = num ?? label?.Number ?? "Room " + handle,
                                LongName = nm ?? label?.Name,
                            };
                            foreach (var m in meshes) { m.Colour = new Colour(m.Colour?.R ?? 0.6, m.Colour?.G ?? 0.8, m.Colour?.B ?? 1, 0.7, "Room"); }
                            model.Spaces.Add(sp);
                            p = sp;
                        }
                        else
                        {
                            attrs.TryGetValue("TAG", out string tag);
                            if (tag == null) attrs.TryGetValue("MARK", out tag);
                            var el = new Element { IfcClass = cls, Tag = tag ?? handle };
                            model.Elements.Add(el);
                            p = el;
                        }
                        attrs.TryGetValue("NAME", out string name);
                        p.GlobalId = IfcGuid.FromName(db.FingerprintGuid + "|" + handle);
                        p.Name = cls == "IFCSPACE" ? null : (name ?? blockName ?? ent.Layer);
                        p.ObjectType = blockName ?? typeName;
                        p.Storey = storey;
                        p.Meshes.AddRange(meshes);
                        p.Material = MaterialName(ent, li);
                        p.Quantities = new Quantities
                        {
                            Height = (ext.MaxPoint.Z - ext.MinPoint.Z) * s,
                            Volume = volume > 0 ? volume : (double?)null,
                        };
                        var acad = new PropertySet("AutoCAD")
                            .Add("Layer", ent.Layer).Add("Handle", handle).Add("ObjectType", typeName)
                            .Add("BlockName", blockName).Add("Linetype", ent.Linetype).Add("Color", ent.Color.ToString());
                        p.PropertySets.Add(acad);
                        if (attrs.Count > 0)
                        {
                            var ap = new PropertySet("Attributes");
                            foreach (var kv in attrs) ap.Add(kv.Key, kv.Value);
                            p.PropertySets.Add(ap);
                        }
                        if (br != null && br.IsDynamicBlock)
                        {
                            var dp = new PropertySet("Dynamic block");
                            foreach (DynamicBlockReferenceProperty prop in br.DynamicBlockReferencePropertyCollection)
                                if (prop.PropertyName != "Origin" && prop.Value != null) dp.Add(prop.PropertyName, prop.Value is double d ? (object)d : prop.Value.ToString());
                            p.PropertySets.Add(dp);
                        }
                        p.PropertySets.Add(new PropertySet(Standard.ExtraPset)
                            .Add("SourceHandle", handle).Add("SourceFile", Path.GetFileName(db.Filename)).Add("Level", storey.Name));
                    }
                }
                finally { meter.Stop(); }
                tr.Commit();
            }

            Ifc4Writer.Write(model, ifcPath);
            foreach (var kv in IfcPatch.CountClasses(ifcPath))
                if (ExportReport.IsReportClass(kv.Key)) report.Classes[kv.Key] = kv.Value;
            report.Files.Add(ifcPath);
            report.CheckStandard();
            if (model.Spaces.Count == 0)
                report.Warnings.Add("Tip: draw each room as a closed 3D solid on a layer with ROOM or SPACE in its name, with its number and name as text inside it.");
            report.Success = true;
            report.Seconds = sw.Elapsed.TotalSeconds;
            report.Files.Add(report.Save());
            return report;
        }

        static bool Is2D(Entity e) =>
            e is DBText || e is MText || e is Dimension || e is Hatch || e is Leader || e is MLeader || e is Table ||
            e is DBPoint || e is Viewport || e is RasterImage || e is Wipeout || e is AttributeDefinition ||
            (e is Curve && !(e is Polyline3d) ) || e is Region;

        /// <summary>Triangulate an entity into meshes. Blocks, and toolset / proxy objects that cannot be meshed directly, are exploded (at most 6 levels deep).</summary>
        static void Collect(Entity e, Colour colour, Dictionary<string, LayerInfo> layers, double s, List<Mesh> outp, ref double volume, int depth)
        {
            if (depth > 6) return;
            if (depth > 0 && Is2D(e)) return;
            if (e is BlockReference) { ExplodeInto(e, colour, layers, s, outp, ref volume, depth); return; }
            if (e is Solid3d so)
            {
                try { volume += Math.Abs(so.MassProperties.Volume) * s * s * s; } catch (System.Exception) { }
            }
            if (TryMesh(e, colour, s, outp)) return;
            if (!(e is Solid3d)) ExplodeInto(e, colour, layers, s, outp, ref volume, depth);
        }

        static void ExplodeInto(Entity e, Colour colour, Dictionary<string, LayerInfo> layers, double s, List<Mesh> outp, ref double volume, int depth)
        {
            var parts = new DBObjectCollection();
            try { e.Explode(parts); } catch (System.Exception) { return; }
            foreach (DBObject o in parts)
            {
                using (o)
                {
                    if (o is Entity pe && !Is2D(pe))
                        Collect(pe, ResolveColour(pe, pe.Color, colour, layers), layers, s, outp, ref volume, depth + 1);
                }
            }
        }

        /// <summary>Faceting for curved surfaces: at most 5 mm off the true surface and 30 degrees between facets, triangles only.</summary>
        [ThreadStatic] static MeshFaceterData Faceter;
        static MeshFaceterData MakeFaceter(double metresPerUnit) => new MeshFaceterData
        {
            FaceterDevSurface = 0.005 / metresPerUnit,
            FaceterDevNormal = Math.PI / 6,    // radians
            FaceterGridRatio = 0,
            FaceterMaxEdgeLength = 0,
            FaceterMaxGrid = 256,
            FaceterMinUGrid = 0,
            FaceterMinVGrid = 0,
            FaceterMeshType = 2,
        };

        static bool TryMesh(Entity e, Colour colour, double s, List<Mesh> outp)
        {
            MeshDataCollection data;
            try { data = SubDMesh.GetObjectMesh(e, Faceter); }
            catch (System.Exception) { return false; }
            if (data.VertexArray == null || data.VertexArray.Count == 0 || data.FaceArray == null) return false;
            var m = new Mesh { Colour = colour, Closed = e is Solid3d };
            foreach (Point3d p in data.VertexArray) { m.Positions.Add(p.X * s); m.Positions.Add(p.Y * s); m.Positions.Add(p.Z * s); }
            var f = data.FaceArray;
            for (int i = 0; i < f.Count;)
            {
                int n = f[i];                       // face list: count, then that many vertex indices
                if (n < 3 || i + n >= f.Count) break;
                for (int k = 1; k < n - 1; k++) { m.Indices.Add(f[i + 1]); m.Indices.Add(f[i + 1 + k]); m.Indices.Add(f[i + 2 + k]); }
                i += n + 1;
            }
            if (m.TriangleCount == 0) return false;
            outp.Add(m);
            return true;
        }

        static Colour ResolveColour(Entity e, AcColor c, Colour inherited, Dictionary<string, LayerInfo> layers)
        {
            if (c.IsByBlock && inherited != null) return inherited;
            if (c.IsByLayer && layers.TryGetValue(e.Layer, out var li)) c = li.Color;
            System.Drawing.Color rgb;
            try { rgb = c.ColorValue; } catch (System.Exception) { rgb = System.Drawing.Color.LightGray; }
            double t = 0;
            try { if (e.Transparency.IsByAlpha) t = 1 - e.Transparency.Alpha / 255.0; } catch (System.Exception) { }
            return new Colour(rgb.R / 255.0, rgb.G / 255.0, rgb.B / 255.0, t, e.Layer);
        }

        static string MaterialName(Entity e, LayerInfo li)
        {
            string m = e.Material;
            if (string.IsNullOrEmpty(m) || m.Equals("ByLayer", StringComparison.OrdinalIgnoreCase)) m = li?.Material;
            if (string.IsNullOrEmpty(m) || m.Equals("Global", StringComparison.OrdinalIgnoreCase) || m.Equals("ByBlock", StringComparison.OrdinalIgnoreCase)) return null;
            return m;
        }

        static string EffectiveName(Transaction tr, BlockReference br)
        {
            var id = br.IsDynamicBlock ? br.DynamicBlockTableRecord : br.BlockTableRecord;
            return ((BlockTableRecord)tr.GetObject(id, OpenMode.ForRead)).Name;
        }

        static Dictionary<string, string> Attributes(Transaction tr, BlockReference br)
        {
            var d = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (ObjectId aid in br.AttributeCollection)
            {
                if (tr.GetObject(aid, OpenMode.ForRead) is AttributeReference ar && !string.IsNullOrEmpty(ar.Tag))
                    d[ar.Tag] = ar.IsMTextAttribute ? ar.MTextAttribute.Text : ar.TextString;
            }
            return d;
        }

        /// <summary>Texts and tag blocks on room layers: their position and number / name, to name room solids.</summary>
        static List<RoomLabel> RoomLabels(Transaction tr, BlockTableRecord ms, Dictionary<string, LayerInfo> layers)
        {
            var list = new List<RoomLabel>();
            foreach (ObjectId id in ms)
            {
                var e = tr.GetObject(id, OpenMode.ForRead) as Entity;
                if (e == null || ClassMap.For(null, e.Layer, null, null) != "IFCSPACE") continue;
                if (e is DBText t) Add(t.Position, t.TextString);
                else if (e is MText mt) Add(mt.Location, mt.Text);
                else if (e is BlockReference br)
                {
                    var a = Attributes(tr, br);
                    a.TryGetValue("NUMBER", out string n); if (n == null) a.TryGetValue("NO", out n);
                    a.TryGetValue("NAME", out string nm);
                    if (n != null || nm != null) list.Add(new RoomLabel { At = br.Position, Number = n, Name = nm });
                }
            }
            return list;

            void Add(Point3d at, string text)
            {
                var lines = (text ?? "").Replace("\r", "").Split('\n').Select(x => x.Trim()).Where(x => x.Length > 0).ToList();
                if (lines.Count == 0) return;
                string num = lines.FirstOrDefault(ClassMap.LooksLikeRoomNumber);
                string name = string.Join(" ", lines.Where(x => x != num));
                list.Add(new RoomLabel { At = at, Number = num, Name = name.Length > 0 ? name : null });
            }
        }

        /// <summary>The label inside the room's plan extents, preferring ones at its height; merges a number-only and a name-only text.</summary>
        static RoomLabel BestLabel(List<RoomLabel> labels, Extents3d ext)
        {
            bool InPlan(RoomLabel l) => l.At.X >= ext.MinPoint.X && l.At.X <= ext.MaxPoint.X && l.At.Y >= ext.MinPoint.Y && l.At.Y <= ext.MaxPoint.Y;
            var inside = labels.Where(InPlan).ToList();
            var atHeight = inside.Where(l => l.At.Z >= ext.MinPoint.Z - 1e-6 && l.At.Z <= ext.MaxPoint.Z + 1e-6).ToList();
            if (atHeight.Count > 0) inside = atHeight;
            if (inside.Count == 0) return null;
            return new RoomLabel
            {
                Number = inside.Select(l => l.Number).FirstOrDefault(x => x != null),
                Name = inside.Select(l => l.Name).FirstOrDefault(x => x != null),
            };
        }

        static Storey StoreyFor(List<KeyValuePair<double, Storey>> storeys, double z)
        {
            const double tol = 1e-3;
            Storey best = storeys[0].Value;
            foreach (var kv in storeys) if (kv.Key <= z + tol) best = kv.Value;
            return best;
        }

        static Extents3d MeshExtents(List<Mesh> meshes, double s)
        {
            var ext = new Extents3d();
            bool any = false;
            foreach (var m in meshes)
                for (int i = 0; i < m.Positions.Count; i += 3)
                {
                    var p = new Point3d(m.Positions[i] / s, m.Positions[i + 1] / s, m.Positions[i + 2] / s);
                    if (!any) { ext = new Extents3d(p, p); any = true; } else ext.AddPoint(p);
                }
            return ext;
        }
    }
}
