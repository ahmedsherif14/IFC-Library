using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;

namespace IfcLibraryExport
{
    /// <summary>Formatting for the IFC text (STEP, ISO 10303-21) format.</summary>
    public static class Step
    {
        /// <summary>A quoted STEP string. Quotes and backslashes are escaped, non-ASCII is written as \X2\...\X0\.</summary>
        public static string Str(string s)
        {
            if (s == null) return "$";
            var sb = new StringBuilder(s.Length + 2);
            sb.Append('\'');
            int i = 0;
            while (i < s.Length)
            {
                char c = s[i];
                if (c >= 32 && c <= 126)
                {
                    if (c == '\'') sb.Append("''");
                    else if (c == '\\') sb.Append("\\\\");
                    else sb.Append(c);
                    i++;
                }
                else
                {
                    sb.Append("\\X2\\");
                    while (i < s.Length && (s[i] < 32 || s[i] > 126)) { sb.Append(((int)s[i]).ToString("X4")); i++; }
                    sb.Append("\\X0\\");
                }
            }
            sb.Append('\'');
            return sb.ToString();
        }

        /// <summary>A STEP real: always has a decimal point (1. , 0.5 , 1.E-05).</summary>
        public static string Real(double v)
        {
            if (double.IsNaN(v) || double.IsInfinity(v)) v = 0;
            string s = v.ToString("R", CultureInfo.InvariantCulture);
            int e = s.IndexOfAny(new[] { 'E', 'e' });
            string mant = e < 0 ? s : s.Substring(0, e), exp = e < 0 ? "" : "E" + s.Substring(e + 1);
            if (mant.IndexOf('.') < 0) mant += ".";
            return mant + exp;
        }

        public static string Bool(bool b) => b ? ".T." : ".F.";
        public static string Ref(int id) => "#" + id.ToString(CultureInfo.InvariantCulture);
        public static string List(IEnumerable<string> items) => "(" + string.Join(",", items) + ")";
        public static string Refs(IEnumerable<int> ids)
        {
            var l = new List<string>();
            foreach (var i in ids) l.Add(Ref(i));
            return List(l);
        }
    }

    /// <summary>Writes numbered STEP entities (#1=IFC...;) one per line.</summary>
    public sealed class StepWriter
    {
        readonly TextWriter _w;
        int _next;

        public StepWriter(TextWriter w, int firstId = 1) { _w = w; _next = firstId; }

        public int LastId => _next - 1;

        /// <summary>Write an entity and return its id. args are already formatted STEP values.</summary>
        public int Add(string type, params string[] args)
        {
            int id = _next++;
            _w.Write('#'); _w.Write(id.ToString(CultureInfo.InvariantCulture)); _w.Write('=');
            _w.Write(type); _w.Write('('); _w.Write(string.Join(",", args)); _w.Write(");\n");
            return id;
        }
    }
}
