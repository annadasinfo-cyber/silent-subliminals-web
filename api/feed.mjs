// Holt den Podcast-Feed von rss.com und macht daraus eine kleine, saubere Liste fuer die Seite.
// Laeuft bei Vercel. Die Seite selbst laedt dadurch keine Folgen-Datei: gezaehlt wird erst beim Abspielen.

// Hier die Feed-Adresse des Podcasts eintragen (rss.com -> Podcast -> RSS-Feed) oder in Vercel als FEED_URL setzen.
const FEED = process.env.FEED_URL || "https://media.rss.com/silent-subliminals/feed.xml";

function cdata(s) {
  return String(s || "").replace(/^\s*<!\[CDATA\[/, "").replace(/\]\]>\s*$/, "").trim();
}
function tag(xml, name) {
  const m = new RegExp("<" + name.replace(":", "\\:") + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name.replace(":", "\\:") + ">").exec(xml);
  return m ? cdata(m[1]) : "";
}
function attr(xml, name, a) {
  const m = new RegExp("<" + name.replace(":", "\\:") + "\\b[^>]*\\b" + a + "=\"([^\"]*)\"").exec(xml);
  return m ? m[1] : "";
}
function entities(s) {
  return s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}
function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
// nur Absaetze und Links bleiben stehen, alles andere wird zu reinem Text
function absaetze(html) {
  const teile = String(html || "").split(/<\/p>/i);
  const out = [];
  for (const t of teile) {
    const links = [];
    const roh = t.replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (m, href, txt) => {
      links.push({ href: entities(href), txt: entities(txt.replace(/<[^>]+>/g, "")) });
      return "\u0000" + (links.length - 1) + "\u0000";
    });
    const text = entities(roh.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();
    if (!text) continue;
    const plain = text.replace(/\u0000(\d+)\u0000/g, (m, i) => links[+i].txt);
    const html2 = escapeHtml(text).replace(/\u0000(\d+)\u0000/g, (m, i) => {
      const l = links[+i];
      if (!/^https?:\/\//.test(l.href)) return escapeHtml(l.txt);
      return "<a href=\"" + escapeHtml(l.href) + "\" target=\"_blank\" rel=\"noopener\">" + escapeHtml(l.txt) + "</a>";
    });
    out.push({ text: plain, html: html2 });
  }
  return out;
}
function autorinAus(text) {
  const m = /im Original von ([^.]+?)\./.exec(text) || /Geschichte: "[^"]+" von ([^.]+?)\./.exec(text);
  return m ? m[1].trim() : "";
}

export function parse(xml) {
  const kanal = xml.split("<item>")[0];
  const folgen = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(xml))) {
    const it = m[1];
    const ps = absaetze(tag(it, "description"));
    const alles = ps.map((p) => p.text).join("\n");
    const inhalt = ps.filter((p) => !/Sprachnachricht/.test(p.text));
    folgen.push({
      titel: tag(it, "title"),
      typ: tag(it, "itunes:episodeType") || "full",
      nummer: Number(tag(it, "itunes:episode")) || null,
      datum: new Date(tag(it, "pubDate")).toISOString(),
      dauer: Number(tag(it, "itunes:duration")) || 0,
      bild: attr(it, "itunes:image", "href"),
      mp3: attr(it, "enclosure", "url"),
      video: attr(it, "podcast:source", "uri"),
      link: tag(it, "link"),
      autorin: autorinAus(alles),
      anreisser: inhalt.slice(0, 2).map((p) => p.text),
      absaetze: ps.map((p) => p.html),
    });
  }
  return {
    titel: tag(kanal, "title"),
    link: tag(kanal, "link"),
    bild: attr(kanal, "itunes:image", "href"),
    folgen,
  };
}

export default async function handler(req, res) {
  try {
    const r = await fetch(FEED, { headers: { "User-Agent": "Silent-Subliminals-Webseite" } });
    if (!r.ok) throw new Error("Feed antwortet mit " + r.status);
    const daten = parse(await r.text());
    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=86400");
    res.status(200).json(daten);
  } catch (e) {
    res.status(502).json({ fehler: String((e && e.message) || e) });
  }
}
