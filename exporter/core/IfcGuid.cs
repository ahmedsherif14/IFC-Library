using System;
using System.Security.Cryptography;
using System.Text;

namespace IfcLibraryExport
{
    /// <summary>IFC GlobalId helpers: the 22-character compressed form, and stable ids made from a name.</summary>
    public static class IfcGuid
    {
        const string Chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";

        /// <summary>Compress a GUID to the 22-character IFC form (buildingSMART algorithm).</summary>
        public static string Compress(Guid g)
        {
            byte[] b = BigEndian(g);
            var sb = new StringBuilder(22);
            Append(sb, b[0], 2);
            for (int i = 0; i < 5; i++)
                Append(sb, (b[1 + 3 * i] << 16) | (b[2 + 3 * i] << 8) | b[3 + 3 * i], 4);
            return sb.ToString();
        }

        /// <summary>Expand a 22-character IFC GlobalId back to a GUID.</summary>
        public static Guid Expand(string s)
        {
            if (s == null || s.Length != 22) throw new ArgumentException("IFC GlobalId must be 22 characters");
            var b = new byte[16];
            b[0] = (byte)Read(s, 0, 2);
            for (int i = 0; i < 5; i++)
            {
                int n = Read(s, 2 + 4 * i, 4);
                b[1 + 3 * i] = (byte)(n >> 16); b[2 + 3 * i] = (byte)(n >> 8); b[3 + 3 * i] = (byte)n;
            }
            var hex = new StringBuilder(32);
            foreach (var x in b) hex.Append(x.ToString("x2"));
            return Guid.ParseExact(hex.ToString(), "N");
        }

        /// <summary>A new random GlobalId.</summary>
        public static string New() => Compress(Guid.NewGuid());

        /// <summary>
        /// A GlobalId that is always the same for the same name, e.g. drawing id + entity handle.
        /// This keeps ids stable between exports, which Compare, comments and BCF rely on.
        /// </summary>
        public static string FromName(string name)
        {
            byte[] h;
            using (var md5 = MD5.Create()) h = md5.ComputeHash(Encoding.UTF8.GetBytes(name ?? ""));
            h[6] = (byte)((h[6] & 0x0F) | 0x30);   // version 3 (name based)
            h[8] = (byte)((h[8] & 0x3F) | 0x80);   // RFC 4122 variant
            var hex = new StringBuilder(32);
            foreach (var x in h) hex.Append(x.ToString("x2"));
            return Compress(Guid.ParseExact(hex.ToString(), "N"));
        }

        static byte[] BigEndian(Guid g)
        {
            string n = g.ToString("N");
            var b = new byte[16];
            for (int i = 0; i < 16; i++) b[i] = Convert.ToByte(n.Substring(i * 2, 2), 16);
            return b;
        }

        static void Append(StringBuilder sb, int n, int len)
        {
            var c = new char[len];
            for (int i = len - 1; i >= 0; i--) { c[i] = Chars[n % 64]; n /= 64; }
            sb.Append(c);
        }

        static int Read(string s, int start, int len)
        {
            int n = 0;
            for (int i = 0; i < len; i++)
            {
                int v = Chars.IndexOf(s[start + i]);
                if (v < 0) throw new ArgumentException("Bad IFC GlobalId character: " + s[start + i]);
                n = n * 64 + v;
            }
            return n;
        }
    }
}
