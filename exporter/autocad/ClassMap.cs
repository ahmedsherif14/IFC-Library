using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace IfcLibraryExport.AutoCAD
{
    /// <summary>
    /// Picks the IFC class for an AutoCAD object. Order: an IFC_CLASS block attribute, the object type
    /// of the Architecture / MEP toolsets (AEC_WALL, ...), then keywords in the layer and block names.
    /// Anything else becomes IfcBuildingElementProxy. Fixed rules, so every export classifies the same way.
    /// </summary>
    public static class ClassMap
    {
        static readonly Dictionary<string, string> Aec = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["AEC_WALL"] = "IFCWALL", ["AEC_DOOR"] = "IFCDOOR", ["AEC_WINDOW"] = "IFCWINDOW", ["AEC_SLAB"] = "IFCSLAB",
            ["AEC_ROOFSLAB"] = "IFCROOF", ["AEC_ROOF"] = "IFCROOF", ["AEC_STAIR"] = "IFCSTAIR", ["AEC_RAILING"] = "IFCRAILING",
            ["AEC_CURTAIN_WALL_LAYOUT"] = "IFCCURTAINWALL", ["AEC_CURTAIN_WALL_UNIT"] = "IFCCURTAINWALL", ["AEC_WINDOW_ASSEMBLY"] = "IFCWINDOW",
            ["AEC_OPENING"] = null, ["AEC_SPACE"] = "IFCSPACE",
            ["AECB_DUCT"] = "IFCDUCTSEGMENT", ["AECB_DUCT_FITTING"] = "IFCDUCTFITTING", ["AECB_PIPE"] = "IFCPIPESEGMENT",
            ["AECB_PIPE_FITTING"] = "IFCPIPEFITTING", ["AECB_CABLETRAY"] = "IFCCABLECARRIERSEGMENT", ["AECB_CONDUIT"] = "IFCCABLECARRIERSEGMENT",
            ["AECB_DEVICE"] = "IFCFLOWTERMINAL", ["AECB_MVPART"] = "IFCFLOWTERMINAL",
        };

        // Keyword -> class. Checked against "LAYER BLOCKNAME" split into words (A-WALL, S_COL, M-DUCT-SUPPLY ...).
        static readonly (Regex re, string cls)[] Words =
        {
            (W("ROOM|ROOMS|SPACE|SPACES|AREA-ROOM"), "IFCSPACE"),
            (W("CURTAIN|CW|MULLION"), "IFCCURTAINWALL"),
            (W("WALL|WALLS|PARTITION"), "IFCWALL"),
            (W("DOOR|DOORS|DR"), "IFCDOOR"),
            (W("WINDOW|WINDOWS|WIN|GLAZ|GLAZING"), "IFCWINDOW"),
            (W("COLUMN|COLUMNS|COL|COLS"), "IFCCOLUMN"),
            (W("BEAM|BEAMS|BM|GIRDER|JOIST"), "IFCBEAM"),
            (W("SLAB|SLABS|FLOOR|FLOORS|DECK"), "IFCSLAB"),
            (W("ROOF|ROOFS"), "IFCROOF"),
            (W("STAIR|STAIRS|STEP|STEPS"), "IFCSTAIR"),
            (W("RAMP"), "IFCRAMP"),
            (W("RAIL|RAILING|HANDRAIL|BALUSTRADE"), "IFCRAILING"),
            (W("CEILING|CLG|COVERING|CLADDING|FINISH"), "IFCCOVERING"),
            (W("FOOTING|FOUNDATION|FDN|PILECAP"), "IFCFOOTING"),
            (W("PILE|PILES"), "IFCPILE"),
            (W("BRACE|BRACING|MEMBER|PURLIN|STUD"), "IFCMEMBER"),
            (W("PLATE"), "IFCPLATE"),
            (W("FURN|FURNITURE|FF&E|EQPM"), "IFCFURNITURE"),
            (W("DUCT|DUCTS|DUCTWORK"), "IFCDUCTSEGMENT"),
            (W("PIPE|PIPES|PIPING|PLUMB|PLUMBING|SANITARY|DRAIN"), "IFCPIPESEGMENT"),
            (W("TRAY|CABLETRAY|CONDUIT|TRUNKING|LADDER"), "IFCCABLECARRIERSEGMENT"),
            (W("LIGHT|LIGHTS|LIGHTING|LUMINAIRE"), "IFCLIGHTFIXTURE"),
            (W("DIFFUSER|GRILLE|TERMINAL"), "IFCAIRTERMINAL"),
        };

        static Regex W(string words) => new Regex(@"(?:^|[^A-Z0-9])(?:" + words + @")(?:$|[^A-Z0-9])", RegexOptions.IgnoreCase | RegexOptions.Compiled);

        /// <summary>The IFC class, or null when the object should not be exported (e.g. openings).</summary>
        public static string For(string dxfName, string layer, string blockName, string attributeClass)
        {
            if (!string.IsNullOrWhiteSpace(attributeClass))
            {
                string a = attributeClass.Trim().ToUpperInvariant();
                if (!a.StartsWith("IFC")) a = "IFC" + a;
                if (a == "IFCSPACE" || Ifc4Writer.KnowsClass(a)) return a;
            }
            if (dxfName != null && Aec.TryGetValue(dxfName, out string aec)) return aec;
            string text = (layer ?? "") + " " + (blockName ?? "");
            foreach (var (re, cls) in Words) if (re.IsMatch(text)) return cls;
            return "IFCBUILDINGELEMENTPROXY";
        }

        /// <summary>A room number looks like 101, A12, 1.04, G-03.</summary>
        public static bool LooksLikeRoomNumber(string s) =>
            !string.IsNullOrWhiteSpace(s) && Regex.IsMatch(s.Trim(), @"^[A-Z]{0,3}[-_.]?\d{1,4}([.\-]\d{1,3})?[A-Z]?$", RegexOptions.IgnoreCase);
    }
}
