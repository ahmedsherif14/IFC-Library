using System.Collections.Generic;

namespace IfcLibraryExport
{
    /// <summary>
    /// Neutral model the custom exporters (AutoCAD) fill in and Ifc4Writer turns into IFC4.
    /// All coordinates are in metres, in the project's world frame (Z up).
    /// </summary>
    public sealed class ExportModel
    {
        public string ProjectName = "Project";
        public string SiteName = "Site";
        public string BuildingName = "Building";
        /// <summary>Application that made the source, e.g. "AutoCAD 2026". Goes in the header and the stamp.</summary>
        public string SourceApp = "";
        public string Author = "";
        public string Organization = "";
        /// <summary>Optional survey point. When set, an IfcMapConversion is written.</summary>
        public Survey Survey;
        public readonly List<Storey> Storeys = new List<Storey>();
        public readonly List<Space> Spaces = new List<Space>();
        public readonly List<Element> Elements = new List<Element>();
    }

    public sealed class Survey
    {
        public double Eastings, Northings, OrthogonalHeight;
        /// <summary>Angle from project Y to true north, radians, counter-clockwise.</summary>
        public double TrueNorth;
        public string CrsName = "Unknown";
    }

    public sealed class Storey
    {
        public string GlobalId;
        public string Name;
        public double Elevation;
    }

    /// <summary>One triangle mesh. Positions are x,y,z triples (metres); Indices are 0-based triangles.</summary>
    public sealed class Mesh
    {
        public readonly List<double> Positions = new List<double>();
        public readonly List<int> Indices = new List<int>();
        public Colour Colour;
        public bool Closed;
        public int VertexCount => Positions.Count / 3;
        public int TriangleCount => Indices.Count / 3;
    }

    public sealed class Colour
    {
        public double R, G, B;        // 0..1
        public double Transparency;   // 0 = opaque
        public string Name;
        public Colour(double r, double g, double b, double t = 0, string name = null) { R = r; G = g; B = b; Transparency = t; Name = name; }
        public string Key => Name + "|" + R + "|" + G + "|" + B + "|" + Transparency;
    }

    /// <summary>A typed property value. Type is an IFC measure type such as IFCLABEL, IFCREAL, IFCLENGTHMEASURE.</summary>
    public sealed class PropValue
    {
        public string Type;
        public object Value;
        public PropValue(string type, object value) { Type = type; Value = value; }
        public static PropValue Of(object v)
        {
            switch (v)
            {
                case PropValue p: return p;
                case bool b: return new PropValue("IFCBOOLEAN", b);
                case int i: return new PropValue("IFCINTEGER", i);
                case long l: return new PropValue("IFCINTEGER", l);
                case double d: return new PropValue("IFCREAL", d);
                case float f: return new PropValue("IFCREAL", (double)f);
                default:
                    string s = v?.ToString() ?? "";
                    return new PropValue(s.Length > 255 ? "IFCTEXT" : "IFCLABEL", s);
            }
        }
    }

    public sealed class PropertySet
    {
        public string Name;
        public readonly List<KeyValuePair<string, PropValue>> Props = new List<KeyValuePair<string, PropValue>>();
        public PropertySet(string name) { Name = name; }
        public PropertySet Add(string name, object value)
        {
            if (value == null) return this;
            if (value is string s && s.Length == 0) return this;
            Props.Add(new KeyValuePair<string, PropValue>(name, PropValue.Of(value)));
            return this;
        }
    }

    /// <summary>Base quantities in metres, square metres and cubic metres. Null = not known.</summary>
    public sealed class Quantities
    {
        public double? Length, Width, Height, Area, Volume;
    }

    public class Product
    {
        public string GlobalId;
        public string Name;
        public string Description;
        public string ObjectType;
        public Storey Storey;
        public readonly List<Mesh> Meshes = new List<Mesh>();
        public readonly List<PropertySet> PropertySets = new List<PropertySet>();
        public Quantities Quantities;
        public string Material;
    }

    public sealed class Element : Product
    {
        /// <summary>IFC class, e.g. IFCWALL. Unknown classes are written as IFCBUILDINGELEMENTPROXY.</summary>
        public string IfcClass = "IFCBUILDINGELEMENTPROXY";
        public string Tag;
    }

    public sealed class Space : Product
    {
        /// <summary>Room number (IFC Name). The room name goes in LongName.</summary>
        public string Number;
        public string LongName;
    }
}
