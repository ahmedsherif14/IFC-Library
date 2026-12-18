using System;
using System.Collections.Generic;
using System.IO;
using IfcLibraryExport;

// Core checks. Usage: CoreTests <outDir> [revitIfc]
// 1) writes sample.ifc with Ifc4Writer, 2) stamps and adds a property set to a copy of a real Revit IFC.
// tests/check-ifc.mjs then opens both with web-ifc (the app's own IFC reader).
static class Program
{
    static int fails;
    static void Check(bool ok, string what) { Console.WriteLine((ok ? "ok   " : "FAIL ") + what); if (!ok) fails++; }

    static Mesh Box(double x0, double y0, double z0, double x1, double y1, double z1, Colour c)
    {
        var m = new Mesh { Colour = c, Closed = true };
        double[][] v = {
            new[]{x0,y0,z0}, new[]{x1,y0,z0}, new[]{x1,y1,z0}, new[]{x0,y1,z0},
            new[]{x0,y0,z1}, new[]{x1,y0,z1}, new[]{x1,y1,z1}, new[]{x0,y1,z1} };
        foreach (var p in v) m.Positions.AddRange(p);
        int[] f = { 0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7 };
        m.Indices.AddRange(f);
        return m;
    }

    static int Main(string[] args)
    {
        string outDir = args.Length > 0 ? args[0] : "out";
        Directory.CreateDirectory(outDir);

        // GUID round trip and stability.
        var g = Guid.NewGuid();
        string c = IfcGuid.Compress(g);
        Check(c.Length == 22 && IfcGuid.Expand(c) == g, "GlobalId compress/expand round trip");
        Check(IfcGuid.FromName("a|1") == IfcGuid.FromName("a|1") && IfcGuid.FromName("a|1") != IfcGuid.FromName("a|2"), "name-based GlobalId is stable");
        Check(IfcGuid.Compress(Guid.Empty) == "0000000000000000000000", "empty GUID compresses to zeros");
        Check(Step.Real(1) == "1." && Step.Real(1e-5) == "1.E-05" && Step.Real(-2.5) == "-2.5", "STEP reals");
        Check(Step.Str("it's \\ é") == "'it''s \\\\ \\X2\\00E9\\X0\\'", "STEP strings escape quotes, backslash, non-ASCII");

        // AutoCAD class rules.
        string C(string dxf, string layer, string block = null, string attr = null) => IfcLibraryExport.AutoCAD.ClassMap.For(dxf, layer, block, attr);
        Check(C("3DSOLID", "A-WALL") == "IFCWALL" && C("3DSOLID", "S_COL_CONC") == "IFCCOLUMN" && C("3DSOLID", "M-DUCT-SUPPLY") == "IFCDUCTSEGMENT",
              "layer keywords pick the class");
        Check(C("INSERT", "0", "DOOR_SINGLE_900") == "IFCDOOR" && C("INSERT", "A-ROOM") == "IFCSPACE", "block names and room layers");
        Check(C("AEC_WALL", "0") == "IFCWALL" && C("AEC_OPENING", "0") == null && C("3DSOLID", "A-WALL", null, "Slab") == "IFCSLAB",
              "toolset objects, openings skipped, IFC_CLASS attribute wins");
        Check(C("3DSOLID", "WALLPAPER-X") == "IFCBUILDINGELEMENTPROXY" && C("3DSOLID", "0") == "IFCBUILDINGELEMENTPROXY", "no false keyword match, proxy fallback");
        Check(IfcLibraryExport.AutoCAD.ClassMap.LooksLikeRoomNumber("101") && IfcLibraryExport.AutoCAD.ClassMap.LooksLikeRoomNumber("G-03")
              && !IfcLibraryExport.AutoCAD.ClassMap.LooksLikeRoomNumber("Office"), "room number pattern");

        // 1) A small model: a wall, a room, a door with from/to rooms.
        var m = new ExportModel { ProjectName = "Test project", SourceApp = "CoreTests", Author = "test" };
        var l0 = new Storey { Name = "Level 0", Elevation = 0 };
        var l1 = new Storey { Name = "Level 1", Elevation = 3 };
        m.Storeys.Add(l0); m.Storeys.Add(l1);
        var room = new Space { Number = "101", LongName = "Office", Storey = l0, GlobalId = IfcGuid.FromName("room101") };
        room.Meshes.Add(Box(0, 0, 0, 5, 4, 3, new Colour(0.6, 0.8, 1, 0.7, "Room")));
        room.Quantities = new Quantities { Area = 20, Volume = 60 };
        m.Spaces.Add(room);
        var wall = new Element { IfcClass = "IFCWALL", Name = "Wall – north", Storey = l0, Material = "Brick", GlobalId = IfcGuid.FromName("wall1") };
        wall.Meshes.Add(Box(0, 4, 0, 5, 4.2, 3, new Colour(0.7, 0.3, 0.2, 0, "Brick")));
        wall.Quantities = new Quantities { Length = 5, Height = 3, Volume = 3 };
        wall.PropertySets.Add(new PropertySet("Pset_WallCommon").Add("IsExternal", true).Add("FireRating", "60"));
        m.Elements.Add(wall);
        var door = new Element { IfcClass = "IFCDOOR", Name = "Door D1", Tag = "D1", Storey = l0, GlobalId = IfcGuid.FromName("door1") };
        door.Meshes.Add(Box(2, 3.9, 0, 3, 4.3, 2.1, new Colour(0.5, 0.4, 0.3)));
        door.PropertySets.Add(new PropertySet(Standard.ExtraPset).Add("FromRoom", "101 Office").Add("ToRoom", "Corridor").Add("Count", 2).Add("Width", new PropValue("IFCLENGTHMEASURE", 0.9)));
        m.Elements.Add(door);
        var odd = new Element { IfcClass = "IFCSOMETHINGNEW", Name = "Unknown class → proxy" };   // no storey → fallback
        odd.Meshes.Add(Box(6, 0, 0, 7, 1, 1, null));
        m.Elements.Add(odd);
        string sample = Path.Combine(outDir, "sample.ifc");
        Ifc4Writer.Write(m, sample);
        Check(IfcPatch.ReadStamp(sample) == Standard.StampText("CoreTests"), "sample.ifc carries the stamp");
        var cls = IfcPatch.CountClasses(sample);
        Check(cls.GetValueOrDefault("IFCWALL") == 1 && cls.GetValueOrDefault("IFCDOOR") == 1 && cls.GetValueOrDefault("IFCSPACE") == 1
              && cls.GetValueOrDefault("IFCBUILDINGELEMENTPROXY") == 1, "sample.ifc class counts");

        // 2) Patch a real Revit export.
        if (args.Length > 1 && File.Exists(args[1]))
        {
            string copy = Path.Combine(outDir, "revit-patched.ifc");
            File.Copy(args[1], copy, true);
            Check(IfcPatch.ReadStamp(copy) == null, "Revit file starts without a stamp");
            IfcPatch.Stamp(copy, "Revit 2026");
            IfcPatch.Stamp(copy, "Revit 2026");   // second call must not add a second stamp
            Check(IfcPatch.ReadStamp(copy) == Standard.StampText("Revit 2026"), "Revit file stamped once");
            // Find the first IfcBuildingElementProxy / wall / slab guid in the file to attach a test pset to.
            string guid = null;
            foreach (var line in File.ReadLines(copy))
            {
                var mm = System.Text.RegularExpressions.Regex.Match(line, @"^#\d+=\s*IFC(?:BUILDINGELEMENTPROXY|WALL|SLAB|MEMBER|PLATE|COVERING)\w*\('([^']{22})'");
                if (mm.Success) { guid = mm.Groups[1].Value; break; }
            }
            Check(guid != null, "found an element GlobalId in the Revit file");
            int n = IfcPatch.AddPropertySets(copy, new Dictionary<string, List<PropertySet>> {
                [guid] = new List<PropertySet> { new PropertySet(Standard.ExtraPset).Add("FromRoom", "A01").Add("ToRoom", "A02") },
                ["0000000000000000000000"] = new List<PropertySet> { new PropertySet("Nope").Add("x", 1) } });
            Check(n == 1, "property set added to exactly the one element that exists");
            File.WriteAllText(Path.Combine(outDir, "revit-patched.guid"), guid);
        }

        var rep = new ExportReport { SourceApp = "CoreTests", IfcFile = sample, Success = true };
        foreach (var kv in IfcPatch.CountClasses(sample)) rep.Classes[kv.Key] = kv.Value;
        rep.Settings["IFCVersion"] = "IFC4RV"; rep.Skip("Region", 2); rep.CheckStandard();
        string json = rep.Save();
        Check(File.Exists(json) && File.ReadAllText(json).Contains("\"IFCWALL\": 1") && rep.Warnings.Count == 0, "report written, no warnings for a full model");
        Console.WriteLine(rep.Summary());

        Console.WriteLine(fails == 0 ? "ALL CORE CHECKS PASSED" : fails + " CORE CHECK(S) FAILED");
        return fails == 0 ? 0 : 1;
    }
}
