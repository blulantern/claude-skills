import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  Monitor, Tablet, Smartphone, RotateCcw, Palette, ChevronUp, ChevronDown,
  Layers, Component as CompIcon, Check, Star, X, Search, Plus, Minus,
  Play, Pause, MapPin, Quote, ChevronLeft, ChevronRight, Mail, Calendar,
  Phone, ArrowRight, Heart, Sparkles,
  Video, Download, Truck, Clock, Filter, MessageCircle, Send, Users,
  Upload, FileText, ShoppingCart, CreditCard, Bell, Briefcase, CheckCircle2,
  Circle, Image as ImageIcon, Lock,
  Gift, Award, Shield, BadgeCheck, Globe, Share2, Link2, Copy, Instagram,
  Ruler, User, Tag, Percent, Zap, ThumbsUp, Smile, Meh, Frown, Leaf, Medal
} from "lucide-react";

/* ============================================================
   Lumen & Larch — Redesign POC  (SAMPLE)
   Modern apothecary + treatment studio. Hybrid: retail + appointments.
   Demonstrates the new Component Library tab living inside the
   Template Explorer, sharing one theming context.
   (Illustrative content / numbers, flagged where invented.)
   ============================================================ */

const FONT_IMPORT =
  "@import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;0,9..144,600;1,9..144,400;1,9..144,500&family=Outfit:wght@300;400;500;600&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Jost:wght@300;400;500;600&family=Spectral:ital,wght@0,400;0,500;0,600;1,400&family=Archivo:wght@400;500;600;700&display=swap');";

/* ---------- color helpers (graceful with picker edits) ---------- */
function lum(hex) {
  if (!hex || hex[0] !== "#") return 0.5;
  const c = hex.replace("#", "");
  const f = c.length === 3 ? c.split("").map((x) => x + x).join("") : c;
  const r = parseInt(f.slice(0, 2), 16),
    g = parseInt(f.slice(2, 4), 16),
    b = parseInt(f.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
const isDark = (hex) => lum(hex) < 0.5;
const onColor = (hex) => (isDark(hex) ? "#fbf8f2" : "#15110e");

/* ============================================================
   TEMPLATES — three committed, distinct directions
   ============================================================ */
const TEMPLATES = {
  meridian: {
    name: "Meridian",
    description: "Cool botanical. Calm, clinical-but-warm.",
    mood: "Botanical · Considered · Clean",
    themeMode: "light",
    swatchPreview: ["#eef1ee", "#2f6f5e", "#c2724a", "#1d2a26", "#f7faf7"],
    fonts: {
      display: '"Fraunces", Georgia, serif',
      body: '"Outfit", system-ui, sans-serif',
    },
    displayEmphasis: "weight",
    displayWeight: 600,
    displayTracking: "-0.015em",
    radius: "14px",
    btnRadius: "999px",
    colors: {
      bg: "#eef1ee", bgDeep: "#1d2a26", bgSoft: "#f7faf7", surface: "#ffffff",
      text: "#19211e", textSoft: "rgba(25,33,30,0.66)", textFaint: "rgba(25,33,30,0.45)",
      accent: "#2f6f5e", accentBright: "#3c8a74", secondary: "#c2724a",
      border: "rgba(25,33,30,0.12)", borderStrong: "rgba(25,33,30,0.3)",
    },
  },
  obsidian: {
    name: "Obsidian",
    description: "Dark apothecary luxe. Gold on near-black.",
    mood: "Nocturne · Rare · Quiet luxury",
    themeMode: "dark",
    swatchPreview: ["#0f0f0e", "#d4a24c", "#9a8c74", "#f3ede1", "#181715"],
    fonts: {
      display: '"Cormorant Garamond", Georgia, serif',
      body: '"Jost", system-ui, sans-serif',
    },
    displayEmphasis: "italic",
    displayWeight: 500,
    displayTracking: "0em",
    radius: "2px",
    btnRadius: "2px",
    colors: {
      bg: "#0f0f0e", bgDeep: "#060605", bgSoft: "#181715", surface: "rgba(255,255,255,0.045)",
      text: "#f3ede1", textSoft: "rgba(243,237,225,0.62)", textFaint: "rgba(243,237,225,0.4)",
      accent: "#d4a24c", accentBright: "#e6b86a", secondary: "#9a8c74",
      border: "rgba(243,237,225,0.14)", borderStrong: "rgba(243,237,225,0.32)",
    },
  },
  pressroom: {
    name: "Pressroom",
    description: "Colored editorial. Confident, ingredient-forward.",
    mood: "Editorial · Bold · Two-tone",
    themeMode: "light",
    swatchPreview: ["#ffffff", "#d6442f", "#1f4e46", "#15110e", "#f4f3f0"],
    fonts: {
      display: '"Spectral", Georgia, serif',
      body: '"Archivo", system-ui, sans-serif',
    },
    displayEmphasis: "weight",
    displayWeight: 600,
    displayTracking: "-0.01em",
    radius: "4px",
    btnRadius: "4px",
    colors: {
      bg: "#ffffff", bgDeep: "#15110e", bgSoft: "#f4f3f0", surface: "#ffffff",
      text: "#15110e", textSoft: "rgba(21,17,14,0.66)", textFaint: "rgba(21,17,14,0.45)",
      accent: "#d6442f", accentBright: "#e85b45", secondary: "#1f4e46",
      border: "rgba(21,17,14,0.14)", borderStrong: "rgba(21,17,14,0.32)",
    },
  },
};

const EDITABLE = ["bg", "bgDeep", "bgSoft", "text", "textSoft", "accent", "accentBright", "secondary"];
const TOKEN_LABELS = {
  bg: "Background", bgDeep: "Deep / footer", bgSoft: "Soft surface",
  text: "Text", textSoft: "Text soft", accent: "Accent",
  accentBright: "Accent bright", secondary: "Secondary",
};

const PAGES = [
  { slug: "home", label: "Home" },
  { slug: "apothecary", label: "Apothecary" },
  { slug: "treatments", label: "Treatments" },
  { slug: "contact", label: "Contact" },
];

/* ============================================================
   SHARED THEMED PRIMITIVES  (every color derived from t)
   ============================================================ */
const acc = (t) => t.colors.accent;
const accTx = (t) => onColor(t.colors.accent);

function H({ t, children, size = 30, style }) {
  return (
    <span style={{
      fontFamily: t.fonts.display, fontWeight: t.displayWeight,
      fontStyle: t.displayEmphasis === "italic" ? "italic" : "normal",
      letterSpacing: t.displayTracking, color: t.colors.text,
      fontSize: size, lineHeight: 1.08, display: "block", ...style,
    }}>{children}</span>
  );
}
function P({ t, children, soft = true, size = 15, style }) {
  return (
    <p style={{
      fontFamily: t.fonts.body, color: soft ? t.colors.textSoft : t.colors.text,
      fontSize: size, lineHeight: 1.6, margin: 0, ...style,
    }}>{children}</p>
  );
}
function Eyebrow({ t, children, color }) {
  return (
    <div style={{
      fontFamily: t.fonts.body, fontSize: 11.5, fontWeight: 600,
      letterSpacing: "0.18em", textTransform: "uppercase",
      color: color || t.colors.secondary, marginBottom: 12,
    }}>{children}</div>
  );
}
function Btn({ t, children, kind = "primary", onClick, style, full }) {
  const base = {
    fontFamily: t.fonts.body, fontWeight: 500, fontSize: 14, cursor: "pointer",
    padding: "12px 22px", borderRadius: t.btnRadius, transition: "filter .15s, background .15s",
    border: "1px solid transparent", letterSpacing: "0.01em",
    width: full ? "100%" : "auto", display: "inline-flex", alignItems: "center",
    justifyContent: "center", gap: 8,
  };
  const kinds = {
    primary: { background: acc(t), color: accTx(t) },
    ghost: { background: "transparent", color: t.colors.text, border: `1px solid ${t.colors.borderStrong}` },
    soft: { background: t.colors.bgSoft, color: t.colors.text, border: `1px solid ${t.colors.border}` },
  };
  return (
    <button onClick={onClick}
      onMouseDown={(e) => e.currentTarget.style.filter = "brightness(0.94)"}
      onMouseUp={(e) => e.currentTarget.style.filter = "none"}
      onMouseLeave={(e) => e.currentTarget.style.filter = "none"}
      style={{ ...base, ...kinds[kind], ...style }}>{children}</button>
  );
}
function Card({ t, children, style, pad = 22 }) {
  return (
    <div style={{
      background: t.colors.surface, border: `1px solid ${t.colors.border}`,
      borderRadius: t.radius, padding: pad, ...style,
    }}>{children}</div>
  );
}
function Input({ t, placeholder, type = "text", style }) {
  return (
    <input type={type} placeholder={placeholder} style={{
      width: "100%", padding: "12px 14px", borderRadius: t.btnRadius === "999px" ? "12px" : t.btnRadius,
      border: `1px solid ${t.colors.border}`, background: t.themeMode === "dark" ? "rgba(255,255,255,0.04)" : "#fff",
      color: t.colors.text, fontFamily: t.fonts.body, fontSize: 14, outline: "none",
      boxSizing: "border-box", ...style,
    }} />
  );
}
function Field({ t, label, children }) {
  return (
    <label style={{ display: "block" }}>
      <span style={{ fontFamily: t.fonts.body, fontSize: 12.5, fontWeight: 600, color: t.colors.text, letterSpacing: "0.03em", display: "block", marginBottom: 6 }}>{label}</span>
      {children}
    </label>
  );
}
function Textarea({ t, placeholder, minHeight = 90 }) {
  return (
    <textarea placeholder={placeholder} style={{
      width: "100%", minHeight, padding: "12px 14px", borderRadius: t.btnRadius === "999px" ? "12px" : t.btnRadius,
      border: `1px solid ${t.colors.border}`, background: t.themeMode === "dark" ? "rgba(255,255,255,0.04)" : "#fff",
      color: t.colors.text, fontFamily: t.fonts.body, fontSize: 14, outline: "none", boxSizing: "border-box", resize: "vertical",
    }} />
  );
}
function Photo({ t, label, h = 160, style }) {
  return (
    <div style={{
      height: h, borderRadius: t.radius, border: `1px dashed ${t.colors.borderStrong}`,
      background: `repeating-linear-gradient(45deg, ${t.colors.bgSoft}, ${t.colors.bgSoft} 12px, ${t.colors.bg} 12px, ${t.colors.bg} 24px)`,
      display: "flex", alignItems: "center", justifyContent: "center",
      color: t.colors.textFaint, fontFamily: t.fonts.body, fontSize: 11.5,
      letterSpacing: "0.05em", textTransform: "uppercase", ...style,
    }}>{label}</div>
  );
}

/* ============================================================
   SITE PREVIEW — page renderers
   ============================================================ */
function SiteHeader({ t, page, setPage }) {
  const dark = t.themeMode === "dark";
  return (
    <header style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "18px 30px", borderBottom: `1px solid ${t.colors.border}`,
      background: dark ? "rgba(15,15,14,0.7)" : "rgba(255,255,255,0.7)",
      backdropFilter: "blur(10px)", position: "sticky", top: 0, zIndex: 5,
    }}>
      <div style={{ fontFamily: t.fonts.display, fontWeight: t.displayWeight, fontStyle: t.displayEmphasis === "italic" ? "italic" : "normal", fontSize: 21, color: t.colors.text, letterSpacing: t.displayTracking }}>
        Lumen <span style={{ color: t.colors.secondary }}>&</span> Larch
      </div>
      <nav className="hide-sm" style={{ display: "flex", gap: 26 }}>
        {PAGES.map((p) => (
          <button key={p.slug} onClick={() => setPage(p.slug)} style={{
            background: "none", border: "none", cursor: "pointer", fontFamily: t.fonts.body,
            fontSize: 14, color: page === p.slug ? t.colors.text : t.colors.textSoft,
            fontWeight: page === p.slug ? 600 : 400, padding: 0,
            borderBottom: page === p.slug ? `2px solid ${acc(t)}` : "2px solid transparent", paddingBottom: 3,
          }}>{p.label}</button>
        ))}
      </nav>
      <Btn t={t} style={{ padding: "9px 16px", fontSize: 13 }}>Book a visit</Btn>
    </header>
  );
}

function HomePage({ t }) {
  return (
    <div>
      {/* hero */}
      <section style={{ padding: "62px 30px 50px", background: t.colors.bg }}>
        <div style={{ maxWidth: 620 }}>
          <Eyebrow t={t}>Apothecary &amp; Treatment Studio · Est. 2019</Eyebrow>
          <H t={t} size={52} style={{ marginBottom: 18 }}>
            Plant-led skincare,<br />made and measured by hand.
          </H>
          <P t={t} size={17} style={{ marginBottom: 26, maxWidth: 480 }}>
            A small studio formulating in micro-batches, with a treatment room open by appointment. Walk in for the shelf, book in for the bespoke.
          </P>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Btn t={t}>Shop the apothecary <ArrowRight size={16} /></Btn>
            <Btn t={t} kind="ghost">Book a treatment</Btn>
          </div>
        </div>
      </section>
      {/* three pillars */}
      <section style={{ padding: "10px 30px 50px", background: t.colors.bg }}>
        <div className="grid-auto">
          {[
            ["Micro-batched", "Nothing sits on a shelf for a year. Small runs, dated, fresh."],
            ["Single-origin botanicals", "Traceable inputs, named growers, no mystery blends."],
            ["Studio treatments", "A private room for facials and consults, by appointment only."],
          ].map(([h, b], i) => (
            <Card t={t} key={i}>
              <div style={{ width: 38, height: 38, borderRadius: t.btnRadius === "999px" ? "50%" : t.radius, background: t.colors.bgSoft, border: `1px solid ${t.colors.border}`, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 14, color: acc(t) }}><Sparkles size={18} /></div>
              <H t={t} size={20} style={{ marginBottom: 8 }}>{h}</H>
              <P t={t}>{b}</P>
            </Card>
          ))}
        </div>
      </section>
      {/* feature split */}
      <section style={{ padding: "46px 30px", background: t.colors.bgSoft }}>
        <div className="split" style={{ display: "flex", gap: 34, alignItems: "center" }}>
          <div style={{ flex: 1 }}><Photo t={t} label="Studio bench · macro" h={240} /></div>
          <div style={{ flex: 1 }}>
            <Eyebrow t={t}>The bench</Eyebrow>
            <H t={t} size={32} style={{ marginBottom: 14 }}>Every bottle traceable to a date and a hand.</H>
            <P t={t} style={{ marginBottom: 18 }}>We formulate in the same room we treat clients in. Batch numbers tie back to the grower, the press date, and the formulator who poured it.</P>
            <Btn t={t} kind="soft">Read our sourcing notes</Btn>
          </div>
        </div>
      </section>
      <FooterBar t={t} />
    </div>
  );
}

function SimplePage({ t, eyebrow, title, blurb, children }) {
  return (
    <div>
      <section style={{ padding: "52px 30px 34px", background: t.colors.bg }}>
        <Eyebrow t={t}>{eyebrow}</Eyebrow>
        <H t={t} size={42} style={{ marginBottom: 14 }}>{title}</H>
        <P t={t} size={16} style={{ maxWidth: 540 }}>{blurb}</P>
      </section>
      <section style={{ padding: "8px 30px 50px", background: t.colors.bg }}>{children}</section>
      <FooterBar t={t} />
    </div>
  );
}

function FooterBar({ t }) {
  const dark = isDark(t.colors.bgDeep);
  const fc = {
    text: dark ? "#fbf8f2" : t.colors.text,
    soft: dark ? "rgba(251,248,242,0.66)" : t.colors.textSoft,
    border: dark ? "rgba(251,248,242,0.18)" : t.colors.border,
    accent: dark ? t.colors.accentBright : acc(t),
  };
  return (
    <footer style={{ background: t.colors.bgDeep, padding: "40px 30px", color: fc.text }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 40, justifyContent: "space-between" }}>
        <div style={{ maxWidth: 260 }}>
          <div style={{ fontFamily: t.fonts.display, fontSize: 22, fontStyle: t.displayEmphasis === "italic" ? "italic" : "normal", marginBottom: 10 }}>Lumen <span style={{ color: fc.accent }}>&</span> Larch</div>
          <div style={{ fontFamily: t.fonts.body, fontSize: 13.5, color: fc.soft, lineHeight: 1.6 }}>Apothecary and treatment studio. Made in small batches, by appointment.</div>
        </div>
        {[["Shop", ["Apothecary", "Gift sets", "Refills"]], ["Studio", ["Treatments", "Consults", "Memberships"]], ["More", ["Sourcing", "Journal", "Contact"]]].map(([head, links]) => (
          <div key={head} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontFamily: t.fonts.body, fontSize: 12, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: fc.accent, marginBottom: 4 }}>{head}</div>
            {links.map((l) => <span key={l} style={{ fontFamily: t.fonts.body, fontSize: 13.5, color: fc.soft }}>{l}</span>)}
          </div>
        ))}
      </div>
      <div style={{ borderTop: `1px solid ${fc.border}`, marginTop: 30, paddingTop: 18, fontFamily: t.fonts.body, fontSize: 12, color: fc.soft }}>© 2025 Lumen &amp; Larch · Pittsburgh, PA · Illustrative POC content</div>
    </footer>
  );
}

function SitePreview({ t, page, setPage }) {
  return (
    <div style={{ background: t.colors.bg, color: t.colors.text }}>
      <SiteHeader t={t} page={page} setPage={setPage} />
      {page === "home" && <HomePage t={t} />}
      {page === "apothecary" && (
        <SimplePage t={t} eyebrow="Retail" title="The apothecary" blurb="Micro-batched skincare and herbal goods. Dated, traceable, and small.">
          <div className="grid-auto">
            {["Calendula balm", "Rosehip serum", "Clay mask", "Beard oil", "Bath steep", "Lip salve"].map((n, i) => (
              <Card t={t} key={i} pad={0} style={{ overflow: "hidden" }}>
                <Photo t={t} label="Product" h={150} style={{ borderRadius: 0, border: "none", borderBottom: `1px solid ${t.colors.border}` }} />
                <div style={{ padding: 16 }}>
                  <H t={t} size={17}>{n}</H>
                  <P t={t} size={13} style={{ margin: "4px 0 12px" }}>Batch 0{i + 1} · 50ml</P>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontFamily: t.fonts.body, fontWeight: 600, color: t.colors.text }}>${24 + i * 4}</span>
                    <Btn t={t} style={{ padding: "8px 14px", fontSize: 13 }}>Add</Btn>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </SimplePage>
      )}
      {page === "treatments" && (
        <SimplePage t={t} eyebrow="By appointment" title="Studio treatments" blurb="A private room for facials, consults, and bespoke formulation. Lead time is typically one to two weeks.">
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {[["Signature facial", "60 min", "$135"], ["Bespoke formulation consult", "45 min", "$90"], ["Seasonal skin reset", "90 min", "$190"]].map(([n, d, p], i) => (
              <Card t={t} key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
                <div>
                  <H t={t} size={20}>{n}</H>
                  <P t={t} size={13.5} style={{ marginTop: 4 }}>{d} · private room</P>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontFamily: t.fonts.body, fontWeight: 600, color: t.colors.text, marginBottom: 8 }}>{p}</div>
                  <Btn t={t} style={{ padding: "8px 16px", fontSize: 13 }}>Book</Btn>
                </div>
              </Card>
            ))}
          </div>
        </SimplePage>
      )}
      {page === "contact" && (
        <SimplePage t={t} eyebrow="Say hello" title="Visit or write" blurb="The studio is open Thursday to Sunday. For treatments, please book ahead.">
          <div style={{ maxWidth: 460 }}><CF_Simple t={t} /></div>
        </SimplePage>
      )}
    </div>
  );
}

/* ============================================================
   COMPONENT LIBRARY — components, each with variants
   ============================================================ */

/* ---- Lead Capture ---- */
function CF_Simple({ t }) {
  return (
    <Card t={t}>
      <H t={t} size={22} style={{ marginBottom: 4 }}>Get in touch</H>
      <P t={t} size={13.5} style={{ marginBottom: 18 }}>We reply within two business days.</P>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Field t={t} label="Name"><Input t={t} placeholder="Your name" /></Field>
        <Field t={t} label="Email"><Input t={t} type="email" placeholder="you@email.com" /></Field>
        <Field t={t} label="Message"><textarea placeholder="How can we help?" style={{ width: "100%", minHeight: 90, padding: "12px 14px", borderRadius: t.btnRadius === "999px" ? "12px" : t.btnRadius, border: `1px solid ${t.colors.border}`, background: t.themeMode === "dark" ? "rgba(255,255,255,0.04)" : "#fff", color: t.colors.text, fontFamily: t.fonts.body, fontSize: 14, outline: "none", boxSizing: "border-box", resize: "vertical" }} /></Field>
        <Btn t={t} full>Send message</Btn>
      </div>
    </Card>
  );
}
function CF_Split({ t }) {
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div className="split" style={{ display: "flex" }}>
        <div style={{ flex: 1, background: t.colors.bgDeep, color: onColor(t.colors.bgDeep), padding: 26, minWidth: 200 }}>
          <div style={{ fontFamily: t.fonts.display, fontSize: 24, fontStyle: t.displayEmphasis === "italic" ? "italic" : "normal", marginBottom: 18 }}>Reach the studio</div>
          {[[<Phone size={15} key="p" />, "(412) 555 0147"], [<Mail size={15} key="m" />, "hello@lumenlarch.co"], [<MapPin size={15} key="l" />, "21 Larch Row, Pittsburgh"]].map(([ic, tx], i) => (
            <div key={i} style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 12, fontFamily: t.fonts.body, fontSize: 13.5, opacity: 0.85 }}>{ic}{tx}</div>
          ))}
        </div>
        <div style={{ flex: 1.2, padding: 26 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Field t={t} label="Name"><Input t={t} placeholder="Your name" /></Field>
            <Field t={t} label="Email"><Input t={t} type="email" placeholder="you@email.com" /></Field>
            <Field t={t} label="Message"><Input t={t} placeholder="A line or two" /></Field>
            <Btn t={t} full>Send</Btn>
          </div>
        </div>
      </div>
    </Card>
  );
}

function SCH_ServiceTime({ t }) {
  const [svc, setSvc] = useState("Signature facial");
  const [slot, setSlot] = useState("10:30");
  const svcs = ["Signature facial", "Consult", "Skin reset"];
  const slots = ["9:00", "10:30", "12:00", "13:30", "15:00", "16:30"];
  return (
    <Card t={t}>
      <Eyebrow t={t}>Book a treatment</Eyebrow>
      <H t={t} size={22} style={{ marginBottom: 16 }}>Pick a service and time</H>
      <P t={t} size={12.5} style={{ marginBottom: 8 }}>Service</P>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {svcs.map((s) => <Chip t={t} key={s} active={svc === s} onClick={() => setSvc(s)}>{s}</Chip>)}
      </div>
      <P t={t} size={12.5} style={{ marginBottom: 8 }}>Thursday, June 26</P>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 18 }}>
        {slots.map((s) => <Chip t={t} key={s} active={slot === s} onClick={() => setSlot(s)} center>{s}</Chip>)}
      </div>
      <Btn t={t} full><Calendar size={15} /> Confirm {svc} · {slot}</Btn>
    </Card>
  );
}
function SCH_Calendar({ t }) {
  const [day, setDay] = useState(26);
  const days = Array.from({ length: 30 }, (_, i) => i + 1);
  const open = [20, 21, 26, 27, 28];
  return (
    <Card t={t}>
      <H t={t} size={20} style={{ marginBottom: 14 }}>June 2025</H>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 6, marginBottom: 16 }}>
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i} style={{ textAlign: "center", fontFamily: t.fonts.body, fontSize: 11, color: t.colors.textFaint, paddingBottom: 4 }}>{d}</div>)}
        {days.map((d) => {
          const avail = open.includes(d);
          const sel = day === d;
          return (
            <button key={d} disabled={!avail} onClick={() => setDay(d)} style={{
              aspectRatio: "1", borderRadius: t.btnRadius === "999px" ? "50%" : t.radius, cursor: avail ? "pointer" : "default",
              border: `1px solid ${sel ? acc(t) : avail ? t.colors.border : "transparent"}`,
              background: sel ? acc(t) : "transparent",
              color: sel ? accTx(t) : avail ? t.colors.text : t.colors.textFaint,
              fontFamily: t.fonts.body, fontSize: 13, fontWeight: avail ? 500 : 400, opacity: avail ? 1 : 0.4,
            }}>{d}</button>
          );
        })}
      </div>
      <Btn t={t} full>See times for June {day}</Btn>
    </Card>
  );
}

function NL_Bar({ t }) {
  return (
    <div style={{ background: t.colors.bgDeep, color: onColor(t.colors.bgDeep), padding: 22, borderRadius: t.radius, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 180 }}>
        <div style={{ fontFamily: t.fonts.display, fontSize: 20, fontStyle: t.displayEmphasis === "italic" ? "italic" : "normal" }}>Batch drops, first.</div>
        <div style={{ fontFamily: t.fonts.body, fontSize: 13, opacity: 0.75, marginTop: 4 }}>New micro-batches sell out fast. Get the heads-up.</div>
      </div>
      <div style={{ display: "flex", gap: 8, flex: 1, minWidth: 220 }}>
        <Input t={t} placeholder="you@email.com" style={{ background: "rgba(255,255,255,0.1)", color: onColor(t.colors.bgDeep), border: "1px solid rgba(255,255,255,0.2)" }} />
        <Btn t={t} style={{ background: t.colors.accentBright, color: onColor(t.colors.accentBright), whiteSpace: "nowrap" }}>Notify me</Btn>
      </div>
    </div>
  );
}
function NL_Card({ t }) {
  return (
    <Card t={t} style={{ textAlign: "center", maxWidth: 380, margin: "0 auto" }}>
      <div style={{ width: 44, height: 44, borderRadius: "50%", background: t.colors.bgSoft, border: `1px solid ${t.colors.border}`, display: "inline-flex", alignItems: "center", justifyContent: "center", color: acc(t), marginBottom: 14 }}><Mail size={20} /></div>
      <H t={t} size={22} style={{ marginBottom: 6 }}>Join the list</H>
      <P t={t} size={13.5} style={{ marginBottom: 18 }}>One short note a month. Drops, refills, and the occasional formulation note.</P>
      <Input t={t} placeholder="you@email.com" style={{ marginBottom: 10, textAlign: "center" }} />
      <Btn t={t} full>Subscribe</Btn>
    </Card>
  );
}

/* ---- Commerce ---- */
function Chip({ t, children, active, onClick, center }) {
  return (
    <button onClick={onClick} style={{
      padding: "8px 14px", borderRadius: t.btnRadius === "999px" ? "999px" : t.radius, cursor: "pointer",
      border: `1px solid ${active ? acc(t) : t.colors.border}`,
      background: active ? acc(t) : "transparent", color: active ? accTx(t) : t.colors.text,
      fontFamily: t.fonts.body, fontSize: 13, fontWeight: active ? 600 : 400,
      width: center ? "100%" : "auto",
    }}>{children}</button>
  );
}
function PG_Uniform({ t }) {
  const items = [["Calendula balm", 24], ["Rosehip serum", 38], ["Clay mask", 28], ["Bath steep", 22]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 14 }}>
      {items.map(([n, p], i) => (
        <Card t={t} key={i} pad={0} style={{ overflow: "hidden" }}>
          <Photo t={t} label="Product" h={120} style={{ borderRadius: 0, border: "none" }} />
          <div style={{ padding: 14 }}>
            <H t={t} size={16}>{n}</H>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
              <span style={{ fontFamily: t.fonts.body, fontWeight: 600, color: t.colors.text }}>${p}</span>
              <Btn t={t} style={{ padding: "7px 13px", fontSize: 12.5 }}>Add</Btn>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
function PG_Editorial({ t }) {
  const items = [["Rosehip serum", "The hero. Cold-pressed, single-origin.", 38], ["Clay mask", "French green clay, weekly reset.", 28]];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {items.map(([n, d, p], i) => (
        <Card t={t} key={i} pad={0} style={{ overflow: "hidden" }}>
          <div className="split" style={{ display: "flex", flexDirection: i % 2 ? "row-reverse" : "row" }}>
            <Photo t={t} label="Product" h={180} style={{ flex: 1, borderRadius: 0, border: "none", minWidth: 160 }} />
            <div style={{ flex: 1, padding: 22, display: "flex", flexDirection: "column", justifyContent: "center" }}>
              <Eyebrow t={t}>0{i + 1} · Bestseller</Eyebrow>
              <H t={t} size={24} style={{ marginBottom: 8 }}>{n}</H>
              <P t={t} size={13.5} style={{ marginBottom: 16 }}>{d}</P>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <Btn t={t}>Add · ${p}</Btn>
              </div>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

function PR_Tiers({ t }) {
  const tiers = [["Shelf", "39", ["10% off retail", "Member drops", "Free refills station"]], ["Studio", "89", ["Everything in Shelf", "One treatment / quarter", "Priority booking"], true], ["Atelier", "159", ["Everything in Studio", "Monthly treatment", "Bespoke formulation"]]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14 }} className="col2">
      {tiers.map(([n, p, feats, feat], i) => (
        <Card t={t} key={i} style={{ border: feat ? `2px solid ${acc(t)}` : `1px solid ${t.colors.border}`, position: "relative" }}>
          {feat && <div style={{ position: "absolute", top: -10, left: 20, background: acc(t), color: accTx(t), fontFamily: t.fonts.body, fontSize: 10.5, fontWeight: 600, letterSpacing: "0.08em", padding: "3px 10px", borderRadius: 999, textTransform: "uppercase" }}>Most chosen</div>}
          <H t={t} size={18}>{n}</H>
          <div style={{ margin: "10px 0 16px", display: "flex", alignItems: "baseline", gap: 3 }}>
            <span style={{ fontFamily: t.fonts.display, fontSize: 36, fontWeight: t.displayWeight, color: t.colors.text }}>${p}</span>
            <span style={{ fontFamily: t.fonts.body, fontSize: 12, color: t.colors.textSoft }}>/mo</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 9, marginBottom: 18 }}>
            {feats.map((f) => <div key={f} style={{ display: "flex", gap: 8, fontFamily: t.fonts.body, fontSize: 13, color: t.colors.textSoft }}><Check size={15} color={acc(t)} style={{ flexShrink: 0, marginTop: 1 }} />{f}</div>)}
          </div>
          <Btn t={t} full kind={feat ? "primary" : "soft"}>Choose {n}</Btn>
        </Card>
      ))}
    </div>
  );
}
function PR_Toggle({ t }) {
  const [annual, setAnnual] = useState(false);
  const tiers = [["Shelf", 39], ["Studio", 89], ["Atelier", 159]];
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12, marginBottom: 20 }}>
        <span style={{ fontFamily: t.fonts.body, fontSize: 13, color: annual ? t.colors.textSoft : t.colors.text, fontWeight: annual ? 400 : 600 }}>Monthly</span>
        <button onClick={() => setAnnual((a) => !a)} style={{ width: 46, height: 26, borderRadius: 999, border: "none", cursor: "pointer", background: annual ? acc(t) : t.colors.border, position: "relative", transition: "background .2s" }}>
          <span style={{ position: "absolute", top: 3, left: annual ? 23 : 3, width: 20, height: 20, borderRadius: "50%", background: "#fff", transition: "left .2s", boxShadow: "0 1px 3px rgba(0,0,0,0.3)" }} />
        </button>
        <span style={{ fontFamily: t.fonts.body, fontSize: 13, color: annual ? t.colors.text : t.colors.textSoft, fontWeight: annual ? 600 : 400 }}>Annual <span style={{ color: t.colors.secondary }}>(2 mo free)</span></span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14 }} className="col2">
        {tiers.map(([n, p], i) => (
          <Card t={t} key={i} style={{ textAlign: "center" }}>
            <H t={t} size={17}>{n}</H>
            <div style={{ margin: "10px 0 14px" }}>
              <span style={{ fontFamily: t.fonts.display, fontSize: 32, fontWeight: t.displayWeight, color: t.colors.text }}>${annual ? Math.round(p * 10 / 12) : p}</span>
              <span style={{ fontFamily: t.fonts.body, fontSize: 12, color: t.colors.textSoft }}>/mo</span>
            </div>
            <Btn t={t} full kind="soft">Select</Btn>
          </Card>
        ))}
      </div>
    </div>
  );
}

function DN_Tiered({ t }) {
  const [amt, setAmt] = useState(40);
  const [rec, setRec] = useState(true);
  return (
    <Card t={t}>
      <Eyebrow t={t}>Community fund</Eyebrow>
      <H t={t} size={22} style={{ marginBottom: 6 }}>Sponsor a free clinic class</H>
      <P t={t} size={13.5} style={{ marginBottom: 18 }}>Your gift funds our monthly free skincare clinic for neighbors.</P>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 12 }}>
        {[20, 40, 75, 150].map((a) => <Chip t={t} key={a} active={amt === a} onClick={() => setAmt(a)} center>${a}</Chip>)}
      </div>
      <div onClick={() => setRec((r) => !r)} style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 18, cursor: "pointer" }}>
        <div style={{ width: 20, height: 20, borderRadius: 5, border: `1px solid ${rec ? acc(t) : t.colors.borderStrong}`, background: rec ? acc(t) : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>{rec && <Check size={13} color={accTx(t)} />}</div>
        <span style={{ fontFamily: t.fonts.body, fontSize: 13.5, color: t.colors.text }}>Make this monthly</span>
      </div>
      <Btn t={t} full><Heart size={15} /> Give ${amt}{rec ? "/mo" : ""}</Btn>
    </Card>
  );
}
function DN_Goal({ t }) {
  const raised = 6800, goal = 10000, pct = Math.round((raised / goal) * 100);
  const [amt, setAmt] = useState(50);
  return (
    <Card t={t}>
      <H t={t} size={22} style={{ marginBottom: 14 }}>Build-out the clinic room</H>
      <div style={{ display: "flex", justifyContent: "space-between", fontFamily: t.fonts.body, fontSize: 13, marginBottom: 8 }}>
        <span style={{ color: t.colors.text, fontWeight: 600 }}>${raised.toLocaleString()} raised</span>
        <span style={{ color: t.colors.textSoft }}>of ${goal.toLocaleString()}</span>
      </div>
      <div style={{ height: 10, borderRadius: 999, background: t.colors.bgSoft, border: `1px solid ${t.colors.border}`, overflow: "hidden", marginBottom: 6 }}>
        <div style={{ width: pct + "%", height: "100%", background: acc(t) }} />
      </div>
      <P t={t} size={12} style={{ marginBottom: 18 }}>{pct}% funded · 42 neighbors gave</P>
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        {[25, 50, 100].map((a) => <Chip t={t} key={a} active={amt === a} onClick={() => setAmt(a)} center>${a}</Chip>)}
      </div>
      <Btn t={t} full>Chip in ${amt}</Btn>
    </Card>
  );
}

/* ---- Media ---- */
function AP_Mini({ t }) {
  const [play, setPlay] = useState(false);
  return (
    <Card t={t} style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <button onClick={() => setPlay((p) => !p)} style={{ width: 46, height: 46, borderRadius: "50%", border: "none", background: acc(t), color: accTx(t), cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{play ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: 2 }} />}</button>
      <div style={{ flex: 1 }}>
        <div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 14, color: t.colors.text }}>A guided five-minute reset</div>
        <div style={{ fontFamily: t.fonts.body, fontSize: 12, color: t.colors.textSoft, marginBottom: 8 }}>Studio meditations · 5:12</div>
        <div style={{ height: 5, borderRadius: 999, background: t.colors.bgSoft, overflow: "hidden" }}><div style={{ width: play ? "44%" : "12%", height: "100%", background: acc(t), transition: "width .4s" }} /></div>
      </div>
    </Card>
  );
}
function AP_Wave({ t }) {
  const [play, setPlay] = useState(false);
  const bars = useMemo(() => Array.from({ length: 48 }, () => 0.2 + Math.random() * 0.8), []);
  return (
    <Card t={t}>
      <div style={{ fontFamily: t.fonts.body, fontSize: 12, color: t.colors.secondary, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 6 }}>Now playing</div>
      <H t={t} size={20} style={{ marginBottom: 16 }}>The ingredient diaries · Ep. 4</H>
      <div style={{ display: "flex", alignItems: "center", gap: 2, height: 56, marginBottom: 16 }}>
        {bars.map((h, i) => <div key={i} style={{ flex: 1, height: (h * 100) + "%", borderRadius: 2, background: i < (play ? 24 : 8) ? acc(t) : t.colors.border }} />)}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <button onClick={() => setPlay((p) => !p)} style={{ width: 50, height: 50, borderRadius: "50%", border: "none", background: acc(t), color: accTx(t), cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>{play ? <Pause size={20} /> : <Play size={20} style={{ marginLeft: 2 }} />}</button>
        <span style={{ fontFamily: t.fonts.body, fontSize: 13, color: t.colors.textSoft }}>{play ? "3:24" : "0:00"} / 14:08</span>
      </div>
    </Card>
  );
}

function GAL_Grid({ t }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10 }}>
      {Array.from({ length: 6 }).map((_, i) => <Photo t={t} key={i} label={`Studio ${i + 1}`} h={i % 3 === 1 ? 150 : 110} />)}
    </div>
  );
}
function GAL_Carousel({ t }) {
  const [idx, setIdx] = useState(0);
  const n = 4;
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ position: "relative" }}>
        <Photo t={t} label={`Gallery image ${idx + 1} of ${n}`} h={240} style={{ borderRadius: 0, border: "none" }} />
        {[["left", () => setIdx((i) => (i - 1 + n) % n), <ChevronLeft size={18} key="l" />], ["right", () => setIdx((i) => (i + 1) % n), <ChevronRight size={18} key="r" />]].map(([side, fn, ic]) => (
          <button key={side} onClick={fn} style={{ position: "absolute", top: "50%", [side]: 12, transform: "translateY(-50%)", width: 38, height: 38, borderRadius: "50%", border: "none", background: t.colors.surface, color: t.colors.text, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 10px rgba(0,0,0,0.18)" }}>{ic}</button>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "center", gap: 6, padding: 14 }}>
        {Array.from({ length: n }).map((_, i) => <button key={i} onClick={() => setIdx(i)} style={{ width: i === idx ? 22 : 8, height: 8, borderRadius: 999, border: "none", background: i === idx ? acc(t) : t.colors.border, cursor: "pointer", transition: "width .2s" }} />)}
      </div>
    </Card>
  );
}

/* ---- Trust ---- */
const QUOTES = [
  ["The serum is the only thing that's calmed my skin in years. And it's made twenty minutes from my house.", "Dana R.", "Member since 2021"],
  ["I booked a consult expecting a sales pitch and got an actual education. Bought nothing, came back twice.", "Marcus T.", "Studio client"],
  ["You can tell someone's hand is on every bottle. The batch numbers aren't a gimmick.", "Priya N.", "Apothecary regular"],
];
function TS_Slider({ t }) {
  const [i, setI] = useState(0);
  const [q, who, role] = QUOTES[i];
  return (
    <Card t={t} style={{ textAlign: "center" }}>
      <Quote size={26} color={acc(t)} style={{ marginBottom: 14 }} />
      <div style={{ fontFamily: t.fonts.display, fontSize: 22, fontStyle: "italic", color: t.colors.text, lineHeight: 1.4, marginBottom: 18, minHeight: 100 }}>"{q}"</div>
      <div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 14, color: t.colors.text }}>{who}</div>
      <div style={{ fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.textSoft, marginBottom: 18 }}>{role}</div>
      <div style={{ display: "flex", justifyContent: "center", gap: 6 }}>
        {QUOTES.map((_, k) => <button key={k} onClick={() => setI(k)} style={{ width: k === i ? 22 : 8, height: 8, borderRadius: 999, border: "none", background: k === i ? acc(t) : t.colors.border, cursor: "pointer", transition: "width .2s" }} />)}
      </div>
    </Card>
  );
}
function TS_Wall({ t }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 12 }} className="col2">
      {QUOTES.concat([QUOTES[0]]).map(([q, who, role], i) => (
        <Card t={t} key={i}>
          <div style={{ display: "flex", gap: 2, marginBottom: 10 }}>{Array.from({ length: 5 }).map((_, s) => <Star key={s} size={13} fill={acc(t)} color={acc(t)} />)}</div>
          <P t={t} size={13.5} style={{ marginBottom: 14, color: t.colors.text }}>"{q}"</P>
          <div style={{ fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.textSoft }}><b style={{ color: t.colors.text }}>{who}</b> · {role}</div>
        </Card>
      ))}
    </div>
  );
}

function ST_Counters({ t }) {
  const stats = [["2019", "Studio founded"], ["140+", "Micro-batches a year"], ["6", "Named growers"], ["4.9", "Average rating"]];
  return (
    <Card t={t} style={{ background: t.colors.bgDeep, border: "none" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16 }} className="col2">
        {stats.map(([n, l], i) => (
          <div key={i} style={{ textAlign: "center" }}>
            <div style={{ fontFamily: t.fonts.display, fontSize: 34, fontWeight: t.displayWeight, fontStyle: t.displayEmphasis === "italic" ? "italic" : "normal", color: isDark(t.colors.bgDeep) ? t.colors.accentBright : acc(t) }}>{n}</div>
            <div style={{ fontFamily: t.fonts.body, fontSize: 12, color: onColor(t.colors.bgDeep), opacity: 0.7, marginTop: 4 }}>{l}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}
function ST_Icons({ t }) {
  const stats = [[<Sparkles size={20} key="a" />, "Hand-poured", "Every batch"], [<MapPin size={20} key="b" />, "Local", "6 named growers"], [<Heart size={20} key="c" />, "Free clinic", "Monthly"]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12 }} className="col2">
      {stats.map(([ic, h, s], i) => (
        <Card t={t} key={i} style={{ textAlign: "center" }}>
          <div style={{ color: acc(t), marginBottom: 10, display: "flex", justifyContent: "center" }}>{ic}</div>
          <H t={t} size={16}>{h}</H>
          <P t={t} size={12.5} style={{ marginTop: 3 }}>{s}</P>
        </Card>
      ))}
    </div>
  );
}

/* ---- Utility ---- */
function MapArt({ t, pins }) {
  return (
    <div style={{ position: "relative", height: 200, borderRadius: t.radius, overflow: "hidden", background: t.colors.bgSoft, border: `1px solid ${t.colors.border}` }}>
      <svg width="100%" height="100%" viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice">
        {Array.from({ length: 8 }).map((_, i) => <line key={"h" + i} x1="0" y1={i * 28} x2="400" y2={i * 28} stroke={t.colors.border} strokeWidth="1" />)}
        {Array.from({ length: 14 }).map((_, i) => <line key={"v" + i} x1={i * 30} y1="0" x2={i * 30} y2="200" stroke={t.colors.border} strokeWidth="1" />)}
        <path d="M0,120 Q120,90 200,130 T400,110" fill="none" stroke={t.colors.secondary} strokeWidth="3" opacity="0.5" />
        {pins.map((p, i) => (
          <g key={i} transform={`translate(${p[0]},${p[1]})`}>
            <circle r="13" fill={acc(t)} opacity="0.2" />
            <circle r="6" fill={acc(t)} stroke={onColor(acc(t))} strokeWidth="1.5" />
          </g>
        ))}
      </svg>
    </div>
  );
}
function LOC_Single({ t }) {
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <MapArt t={t} pins={[[200, 100]]} />
      <div style={{ padding: 20 }}>
        <H t={t} size={20} style={{ marginBottom: 6 }}>The studio</H>
        <P t={t} size={13.5} style={{ marginBottom: 4 }}>21 Larch Row, Pittsburgh, PA 15201</P>
        <P t={t} size={13.5} style={{ marginBottom: 16 }}>Thu to Sun · 10am to 6pm</P>
        <div style={{ display: "flex", gap: 10 }}>
          <Btn t={t} style={{ padding: "9px 16px", fontSize: 13 }}>Get directions</Btn>
          <Btn t={t} kind="soft" style={{ padding: "9px 16px", fontSize: 13 }}>Call</Btn>
        </div>
      </div>
    </Card>
  );
}
function LOC_Multi({ t }) {
  const locs = [["Larch Row studio", "21 Larch Row", "Open now"], ["Strip District stall", "Penn Ave market", "Sat only"], ["Lawrenceville kiosk", "Butler St", "Opens July"]];
  const [sel, setSel] = useState(0);
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <MapArt t={t} pins={[[120, 80], [220, 130], [300, 70]]} />
      <div style={{ display: "flex", flexDirection: "column" }}>
        {locs.map(([n, a, s], i) => (
          <button key={i} onClick={() => setSel(i)} style={{ textAlign: "left", padding: "14px 18px", border: "none", borderBottom: i < 2 ? `1px solid ${t.colors.border}` : "none", background: sel === i ? t.colors.bgSoft : "transparent", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 14, color: t.colors.text }}>{n}</div>
              <div style={{ fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.textSoft }}>{a}</div>
            </div>
            <span style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: acc(t), fontWeight: 600 }}>{s}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}

function CALC_Simple({ t }) {
  const [visits, setVisits] = useState(2);
  const perVisit = 135, memberRate = 89;
  const payg = visits * perVisit;
  const member = memberRate + Math.max(0, visits - 1) * (perVisit * 0.6);
  const save = Math.max(0, payg - member);
  return (
    <Card t={t}>
      <Eyebrow t={t}>Membership calculator</Eyebrow>
      <H t={t} size={22} style={{ marginBottom: 18 }}>Does a membership pay off?</H>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontFamily: t.fonts.body, fontSize: 13, color: t.colors.text }}>Treatments / month</span>
        <span style={{ fontFamily: t.fonts.body, fontSize: 13, fontWeight: 600, color: acc(t) }}>{visits}</span>
      </div>
      <input type="range" min="1" max="6" value={visits} onChange={(e) => setVisits(+e.target.value)} style={{ width: "100%", accentColor: acc(t), marginBottom: 20 }} />
      <div style={{ display: "flex", gap: 12 }}>
        <div style={{ flex: 1, padding: 14, borderRadius: t.radius, background: t.colors.bgSoft, textAlign: "center" }}>
          <div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.textSoft, marginBottom: 4 }}>Pay as you go</div>
          <div style={{ fontFamily: t.fonts.display, fontSize: 24, fontWeight: t.displayWeight, color: t.colors.text }}>${payg}</div>
        </div>
        <div style={{ flex: 1, padding: 14, borderRadius: t.radius, background: acc(t), textAlign: "center" }}>
          <div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: accTx(t), opacity: 0.8, marginBottom: 4 }}>As a member</div>
          <div style={{ fontFamily: t.fonts.display, fontSize: 24, fontWeight: t.displayWeight, color: accTx(t) }}>${Math.round(member)}</div>
        </div>
      </div>
      {save > 0 && <P t={t} size={13} style={{ textAlign: "center", marginTop: 14, color: t.colors.secondary, fontWeight: 600 }}>You'd save about ${Math.round(save)} a month</P>}
    </Card>
  );
}
function CALC_Detailed({ t }) {
  const [visits, setVisits] = useState(2);
  const [retail, setRetail] = useState(60);
  const perVisit = 135;
  const payg = visits * perVisit + retail;
  const member = 89 + Math.max(0, visits - 1) * (perVisit * 0.6) + retail * 0.9;
  const save = Math.max(0, payg - member);
  return (
    <Card t={t}>
      <H t={t} size={22} style={{ marginBottom: 18 }}>Build your year</H>
      {[["Treatments / month", visits, 1, 6, setVisits, ""], ["Retail spend / month", retail, 0, 200, setRetail, "$"]].map(([lab, val, mn, mx, fn, pre], i) => (
        <div key={i} style={{ marginBottom: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontFamily: t.fonts.body, fontSize: 13, color: t.colors.text }}>{lab}</span>
            <span style={{ fontFamily: t.fonts.body, fontSize: 13, fontWeight: 600, color: acc(t) }}>{pre}{val}</span>
          </div>
          <input type="range" min={mn} max={mx} value={val} onChange={(e) => fn(+e.target.value)} style={{ width: "100%", accentColor: acc(t) }} />
        </div>
      ))}
      <div style={{ borderTop: `1px solid ${t.colors.border}`, paddingTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
        {[["Pay as you go", "$" + payg, false], ["As an Atelier member", "$" + Math.round(member), true], ["Estimated yearly saving", "$" + Math.round(save * 12), false]].map(([l, v, hl], i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", fontFamily: t.fonts.body, fontSize: hl ? 15 : 13.5, fontWeight: hl ? 600 : 400, color: i === 2 ? t.colors.secondary : t.colors.text }}>
            <span style={{ color: i === 2 ? t.colors.secondary : t.colors.textSoft }}>{l}</span><span>{v}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

const FAQS = [
  ["Do I need an appointment?", "Retail is walk-in Thursday to Sunday. Treatments and consults are by appointment, usually one to two weeks out."],
  ["How fresh are the products?", "Everything is micro-batched. Each bottle carries a batch number and a pour date you can trace back to the grower."],
  ["Can I return something?", "Unopened goods within 30 days. For anything that reacted with your skin, bring it back and we'll make it right."],
  ["Do you ship?", "Within the US, yes. Cold-sensitive items pause shipping in peak summer to protect the formula."],
];
function FAQ_Accordion({ t }) {
  const [open, setOpen] = useState(0);
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      {FAQS.map(([q, a], i) => (
        <div key={i} style={{ borderBottom: i < FAQS.length - 1 ? `1px solid ${t.colors.border}` : "none" }}>
          <button onClick={() => setOpen(open === i ? -1 : i)} style={{ width: "100%", textAlign: "left", padding: "16px 20px", background: "none", border: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <span style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 14.5, color: t.colors.text }}>{q}</span>
            {open === i ? <Minus size={17} color={acc(t)} /> : <Plus size={17} color={t.colors.textSoft} />}
          </button>
          {open === i && <div style={{ padding: "0 20px 18px" }}><P t={t} size={13.5}>{a}</P></div>}
        </div>
      ))}
    </Card>
  );
}
function FAQ_Categorized({ t }) {
  const cats = [["Visiting", [FAQS[0], FAQS[3]]], ["Products", [FAQS[1], FAQS[2]]]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 14 }} className="col2">
      {cats.map(([cat, qs], i) => (
        <Card t={t} key={i}>
          <Eyebrow t={t}>{cat}</Eyebrow>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {qs.map(([q, a], k) => (
              <div key={k}>
                <div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 13.5, color: t.colors.text, marginBottom: 4 }}>{q}</div>
                <P t={t} size={12.5}>{a}</P>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

/* ============================================================
   ADDITIONAL LIBRARY COMPONENTS (20)
   ============================================================ */

/* ---- Lead Capture ---- */
function INT_Single({ t }) {
  return (
    <Card t={t}>
      <Eyebrow t={t}>New client intake</Eyebrow>
      <H t={t} size={22} style={{ marginBottom: 16 }}>Tell us about your skin</H>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="split" style={{ display: "flex", gap: 12 }}>
          <Field t={t} label="First name"><Input t={t} placeholder="First" /></Field>
          <Field t={t} label="Last name"><Input t={t} placeholder="Last" /></Field>
        </div>
        <Field t={t} label="Skin type"><Input t={t} placeholder="Dry / oily / combination" /></Field>
        <Field t={t} label="Allergies or sensitivities"><Input t={t} placeholder="Anything we should avoid" /></Field>
        <Field t={t} label="Goals"><Textarea t={t} placeholder="What are you hoping to change?" /></Field>
        <Btn t={t} full>Submit intake</Btn>
      </div>
    </Card>
  );
}
function INT_Wizard({ t }) {
  const [step, setStep] = useState(0);
  const steps = ["About you", "Your skin", "Goals"];
  const types = ["Dry", "Oily", "Combination", "Sensitive"];
  const [type, setType] = useState("Combination");
  return (
    <Card t={t}>
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {steps.map((s, i) => (
          <div key={i} style={{ flex: 1 }}>
            <div style={{ height: 4, borderRadius: 999, background: i <= step ? acc(t) : t.colors.border }} />
            <div style={{ fontFamily: t.fonts.body, fontSize: 11, marginTop: 6, color: i === step ? t.colors.text : t.colors.textFaint, fontWeight: i === step ? 600 : 400 }}>{s}</div>
          </div>
        ))}
      </div>
      {step === 0 && <div style={{ display: "flex", flexDirection: "column", gap: 12 }}><Field t={t} label="Name"><Input t={t} placeholder="Your name" /></Field><Field t={t} label="Email"><Input t={t} type="email" placeholder="you@email.com" /></Field></div>}
      {step === 1 && <div><P t={t} size={12.5} style={{ marginBottom: 8 }}>Skin type</P><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{types.map((x) => <Chip t={t} key={x} active={type === x} onClick={() => setType(x)}>{x}</Chip>)}</div></div>}
      {step === 2 && <Field t={t} label="What are you hoping to change?"><Textarea t={t} placeholder="A line or two" /></Field>}
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 22 }}>
        <Btn t={t} kind="soft" onClick={() => setStep((s) => Math.max(0, s - 1))} style={{ opacity: step === 0 ? 0.4 : 1 }}>Back</Btn>
        {step < 2 ? <Btn t={t} onClick={() => setStep((s) => s + 1)}>Continue</Btn> : <Btn t={t}>Submit intake</Btn>}
      </div>
    </Card>
  );
}

function QT_Short({ t }) {
  return (
    <Card t={t}>
      <Eyebrow t={t}>Request a quote</Eyebrow>
      <H t={t} size={22} style={{ marginBottom: 16 }}>Bespoke formulation</H>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Field t={t} label="What are you making?"><Input t={t} placeholder="A facial oil, a gift set..." /></Field>
        <Field t={t} label="Quantity"><Input t={t} placeholder="e.g. 50 units" /></Field>
        <Field t={t} label="Email"><Input t={t} type="email" placeholder="you@email.com" /></Field>
        <Btn t={t} full>Get an estimate</Btn>
      </div>
    </Card>
  );
}
function QT_Builder({ t }) {
  const adds = [["Custom label", 4], ["Gift box", 8], ["Hand-numbered", 3], ["Rush (1 wk)", 25]];
  const [qty, setQty] = useState(50);
  const [on, setOn] = useState({});
  const base = 14;
  const addSum = adds.reduce((s, [n, p]) => s + (on[n] ? p : 0), 0);
  const total = qty * (base) + addSum * Math.max(1, Math.round(qty / 10));
  return (
    <Card t={t}>
      <H t={t} size={22} style={{ marginBottom: 16 }}>Build your quote</H>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontFamily: t.fonts.body, fontSize: 13, color: t.colors.text }}>Units</span>
        <span style={{ fontFamily: t.fonts.body, fontSize: 13, fontWeight: 600, color: acc(t) }}>{qty}</span>
      </div>
      <input type="range" min="10" max="200" step="10" value={qty} onChange={(e) => setQty(+e.target.value)} style={{ width: "100%", accentColor: acc(t), marginBottom: 16 }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
        {adds.map(([n, p]) => (
          <div key={n} onClick={() => setOn((o) => ({ ...o, [n]: !o[n] }))} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <div style={{ width: 18, height: 18, borderRadius: 5, border: `1px solid ${on[n] ? acc(t) : t.colors.borderStrong}`, background: on[n] ? acc(t) : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>{on[n] && <Check size={12} color={accTx(t)} />}</div>
              <span style={{ fontFamily: t.fonts.body, fontSize: 13.5, color: t.colors.text }}>{n}</span>
            </div>
            <span style={{ fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.textSoft }}>+${p}/ea</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderTop: `1px solid ${t.colors.border}`, paddingTop: 14 }}>
        <span style={{ fontFamily: t.fonts.body, fontSize: 13, color: t.colors.textSoft }}>Estimated total</span>
        <span style={{ fontFamily: t.fonts.display, fontSize: 28, fontWeight: t.displayWeight, color: t.colors.text }}>${total.toLocaleString()}</span>
      </div>
    </Card>
  );
}

function CB_Inline({ t }) {
  return (
    <Card t={t} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ width: 44, height: 44, borderRadius: "50%", background: t.colors.bgSoft, display: "flex", alignItems: "center", justifyContent: "center", color: acc(t), flexShrink: 0 }}><Phone size={18} /></div>
      <div style={{ flex: 1, minWidth: 160 }}>
        <H t={t} size={18}>Prefer a call?</H>
        <P t={t} size={12.5}>Leave a number, we ring back same day.</P>
      </div>
      <div style={{ display: "flex", gap: 8, flex: 1, minWidth: 200 }}>
        <Input t={t} placeholder="(412) 000 0000" />
        <Btn t={t} style={{ whiteSpace: "nowrap" }}>Call me</Btn>
      </div>
    </Card>
  );
}
function CB_Card({ t }) {
  const times = ["Morning", "Afternoon", "Evening"];
  const [tm, setTm] = useState("Afternoon");
  return (
    <Card t={t} style={{ maxWidth: 380, margin: "0 auto" }}>
      <Eyebrow t={t}>Request a callback</Eyebrow>
      <H t={t} size={21} style={{ marginBottom: 14 }}>When suits you?</H>
      <Input t={t} placeholder="Phone number" style={{ marginBottom: 12 }} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 16 }}>
        {times.map((x) => <Chip t={t} key={x} active={tm === x} onClick={() => setTm(x)} center>{x}</Chip>)}
      </div>
      <Btn t={t} full>Request {tm.toLowerCase()} call</Btn>
    </Card>
  );
}

/* ---- Commerce ---- */
function CFG_Chips({ t }) {
  const sizes = ["30ml", "50ml", "100ml"];
  const scents = ["Unscented", "Rose", "Cedar"];
  const [sz, setSz] = useState("50ml");
  const [sc, setSc] = useState("Rose");
  const price = { "30ml": 22, "50ml": 32, "100ml": 54 }[sz];
  return (
    <Card t={t}>
      <H t={t} size={22} style={{ marginBottom: 4 }}>Rosehip facial oil</H>
      <P t={t} size={13} style={{ marginBottom: 18 }}>Cold-pressed, single-origin.</P>
      {[["Size", sizes, sz, setSz], ["Scent", scents, sc, setSc]].map(([lab, opts, val, fn]) => (
        <div key={lab} style={{ marginBottom: 16 }}>
          <P t={t} size={12.5} style={{ marginBottom: 8 }}>{lab}</P>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{opts.map((o) => <Chip t={t} key={o} active={val === o} onClick={() => fn(o)}>{o}</Chip>)}</div>
        </div>
      ))}
      <Btn t={t} full style={{ marginTop: 6 }}>Add to bag · ${price}</Btn>
    </Card>
  );
}
function CFG_Accordion({ t }) {
  const groups = [["Size", ["30ml", "50ml", "100ml"]], ["Scent", ["Unscented", "Rose", "Cedar"]], ["Strength", ["Daily", "Concentrate"]]];
  const [open, setOpen] = useState(0);
  const [sel, setSel] = useState({ Size: "50ml", Scent: "Rose", Strength: "Daily" });
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ padding: 20, borderBottom: `1px solid ${t.colors.border}` }}><H t={t} size={20}>Configure your oil</H></div>
      {groups.map(([g, opts], i) => (
        <div key={g} style={{ borderBottom: i < groups.length - 1 ? `1px solid ${t.colors.border}` : "none" }}>
          <button onClick={() => setOpen(open === i ? -1 : i)} style={{ width: "100%", padding: "14px 20px", background: "none", border: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 14, color: t.colors.text }}>{g}</span>
            <span style={{ fontFamily: t.fonts.body, fontSize: 13, color: t.colors.textSoft }}>{sel[g]} {open === i ? <ChevronUp size={14} style={{ verticalAlign: "middle" }} /> : <ChevronDown size={14} style={{ verticalAlign: "middle" }} />}</span>
          </button>
          {open === i && <div style={{ padding: "0 20px 16px", display: "flex", gap: 8, flexWrap: "wrap" }}>{opts.map((o) => <Chip t={t} key={o} active={sel[g] === o} onClick={() => setSel((s) => ({ ...s, [g]: o }))}>{o}</Chip>)}</div>}
        </div>
      ))}
      <div style={{ padding: 16 }}><Btn t={t} full>Add to bag · $32</Btn></div>
    </Card>
  );
}
function CFG_Preview({ t }) {
  const colors = [["Amber", t.colors.secondary], ["Clear", t.colors.bgSoft], ["Rose", t.colors.accentBright]];
  const [c, setC] = useState(0);
  return (
    <Card t={t}>
      <div className="split" style={{ display: "flex", gap: 20, alignItems: "center" }}>
        <div style={{ width: 110, height: 150, borderRadius: 14, background: colors[c][1], border: `1px solid ${t.colors.borderStrong}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "background .3s" }}>
          <div style={{ width: 44, height: 90, borderRadius: 6, background: "rgba(255,255,255,0.25)", border: "1px solid rgba(255,255,255,0.4)" }} />
        </div>
        <div style={{ flex: 1 }}>
          <H t={t} size={20} style={{ marginBottom: 4 }}>Custom serum</H>
          <P t={t} size={12.5} style={{ marginBottom: 14 }}>Live preview · {colors[c][0]}</P>
          <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>{colors.map((col, i) => <button key={i} onClick={() => setC(i)} style={{ width: 30, height: 30, borderRadius: "50%", background: col[1], border: `2px solid ${c === i ? acc(t) : t.colors.border}`, cursor: "pointer" }} />)}</div>
          <Btn t={t} full>Add · $44</Btn>
        </div>
      </div>
    </Card>
  );
}

function CK_Drawer({ t }) {
  const items = [["Rosehip serum", 38], ["Clay mask", 28], ["Calendula balm", 24]];
  const sub = items.reduce((s, [, p]) => s + p, 0);
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ padding: "16px 20px", borderBottom: `1px solid ${t.colors.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <H t={t} size={18}>Your bag</H><span style={{ fontFamily: t.fonts.body, fontSize: 13, color: t.colors.textSoft }}>3 items</span>
      </div>
      <div style={{ padding: 12 }}>
        {items.map(([n, p], i) => (
          <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", padding: 8 }}>
            <Photo t={t} label="" h={48} style={{ width: 48, flexShrink: 0 }} />
            <div style={{ flex: 1 }}><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 13.5, color: t.colors.text }}>{n}</div><div style={{ fontFamily: t.fonts.body, fontSize: 12, color: t.colors.textSoft }}>Qty 1</div></div>
            <span style={{ fontFamily: t.fonts.body, fontWeight: 600, color: t.colors.text }}>${p}</span>
          </div>
        ))}
      </div>
      <div style={{ padding: 16, borderTop: `1px solid ${t.colors.border}`, background: t.colors.bgSoft }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}><span style={{ fontFamily: t.fonts.body, fontSize: 14, color: t.colors.text }}>Subtotal</span><span style={{ fontFamily: t.fonts.body, fontWeight: 600, color: t.colors.text }}>${sub}</span></div>
        <Btn t={t} full><ShoppingCart size={15} /> Checkout</Btn>
      </div>
    </Card>
  );
}
function CK_Express({ t }) {
  return (
    <Card t={t}>
      <H t={t} size={20} style={{ marginBottom: 4 }}>Express checkout</H>
      <P t={t} size={12.5} style={{ marginBottom: 18 }}>Rosehip serum · $38</P>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Field t={t} label="Email"><Input t={t} type="email" placeholder="you@email.com" /></Field>
        <Field t={t} label="Card"><div style={{ position: "relative" }}><Input t={t} placeholder="0000 0000 0000 0000" /><CreditCard size={16} style={{ position: "absolute", right: 12, top: 13, color: t.colors.textFaint }} /></div></Field>
        <div className="split" style={{ display: "flex", gap: 12 }}><Field t={t} label="Expiry"><Input t={t} placeholder="MM / YY" /></Field><Field t={t} label="CVC"><Input t={t} placeholder="123" /></Field></div>
        <Btn t={t} full><Lock size={14} /> Pay $38</Btn>
        <P t={t} size={11} style={{ textAlign: "center" }}>Secured checkout · illustrative</P>
      </div>
    </Card>
  );
}

function DL_License({ t }) {
  return (
    <Card t={t}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 16 }}>
        <div style={{ width: 46, height: 46, borderRadius: t.radius, background: t.colors.bgSoft, display: "flex", alignItems: "center", justifyContent: "center", color: acc(t) }}><FileText size={20} /></div>
        <div><H t={t} size={18}>Skincare ritual guide</H><P t={t} size={12.5}>PDF · 24 pages · 8 MB</P></div>
      </div>
      <div style={{ padding: 12, borderRadius: t.radius, background: t.colors.bgSoft, border: `1px solid ${t.colors.border}`, marginBottom: 16 }}>
        <div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.textSoft, marginBottom: 4 }}>License key</div>
        <div style={{ fontFamily: "monospace", fontSize: 13, color: t.colors.text, letterSpacing: "0.05em" }}>LL-7K42-9XQ1-RITU</div>
      </div>
      <Btn t={t} full><Download size={15} /> Download</Btn>
    </Card>
  );
}
function DL_Unlock({ t }) {
  const [paid, setPaid] = useState(false);
  return (
    <Card t={t} style={{ textAlign: "center" }}>
      <div style={{ width: 52, height: 52, borderRadius: "50%", background: t.colors.bgSoft, display: "inline-flex", alignItems: "center", justifyContent: "center", color: acc(t), marginBottom: 14 }}>{paid ? <Check size={22} /> : <Lock size={20} />}</div>
      <H t={t} size={20} style={{ marginBottom: 6 }}>{paid ? "Unlocked" : "Premium meditations"}</H>
      <P t={t} size={13} style={{ marginBottom: 18 }}>{paid ? "Your download is ready below." : "12 guided tracks · instant access after purchase."}</P>
      {paid ? <Btn t={t} full><Download size={15} /> Download all</Btn> : <Btn t={t} full onClick={() => setPaid(true)}>Unlock for $9</Btn>}
    </Card>
  );
}

/* ---- Pricing & Conversion ---- */
function OT_Stepper({ t }) {
  const steps = [["Ordered", true], ["Made", true], ["Shipped", true], ["Delivered", false]];
  return (
    <Card t={t}>
      <H t={t} size={20} style={{ marginBottom: 4 }}>Order LL-2841</H>
      <P t={t} size={12.5} style={{ marginBottom: 22 }}>Estimated arrival Friday</P>
      <div style={{ display: "flex", justifyContent: "space-between", position: "relative" }}>
        <div style={{ position: "absolute", top: 13, left: 14, right: 14, height: 2, background: t.colors.border }} />
        <div style={{ position: "absolute", top: 13, left: 14, width: "62%", height: 2, background: acc(t) }} />
        {steps.map(([s, done], i) => (
          <div key={i} style={{ position: "relative", textAlign: "center", flex: 1 }}>
            <div style={{ width: 28, height: 28, borderRadius: "50%", margin: "0 auto", background: done ? acc(t) : t.colors.surface, border: `2px solid ${done ? acc(t) : t.colors.border}`, display: "flex", alignItems: "center", justifyContent: "center" }}>{done ? <Check size={14} color={accTx(t)} /> : <Circle size={8} color={t.colors.textFaint} />}</div>
            <div style={{ fontFamily: t.fonts.body, fontSize: 11.5, marginTop: 6, color: done ? t.colors.text : t.colors.textFaint, fontWeight: done ? 600 : 400 }}>{s}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}
function OT_Status({ t }) {
  return (
    <Card t={t}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
        <div><H t={t} size={20}>Order LL-2841</H><P t={t} size={12.5}>Placed June 22</P></div>
        <span style={{ fontFamily: t.fonts.body, fontSize: 11.5, fontWeight: 600, color: accTx(t), background: acc(t), padding: "5px 12px", borderRadius: 999 }}>In transit</span>
      </div>
      <div style={{ display: "flex", gap: 12, padding: 14, borderRadius: t.radius, background: t.colors.bgSoft, alignItems: "center" }}>
        <Truck size={20} color={acc(t)} />
        <div style={{ flex: 1 }}><div style={{ fontFamily: t.fonts.body, fontSize: 13.5, fontWeight: 600, color: t.colors.text }}>Out for delivery</div><div style={{ fontFamily: t.fonts.body, fontSize: 12, color: t.colors.textSoft }}>Arriving by 6pm today</div></div>
      </div>
      <Btn t={t} kind="soft" full style={{ marginTop: 14 }}>Track shipment</Btn>
    </Card>
  );
}

function RV_Party({ t }) {
  const [size, setSize] = useState(2);
  const [day, setDay] = useState("Sat");
  const days = ["Thu", "Fri", "Sat", "Sun"];
  return (
    <Card t={t}>
      <Eyebrow t={t}>Reserve a chair</Eyebrow>
      <H t={t} size={22} style={{ marginBottom: 18 }}>Group facial session</H>
      <P t={t} size={12.5} style={{ marginBottom: 8 }}>Party size</P>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 18 }}>
        <button onClick={() => setSize((s) => Math.max(1, s - 1))} style={{ width: 36, height: 36, borderRadius: "50%", border: `1px solid ${t.colors.borderStrong}`, background: "transparent", color: t.colors.text, cursor: "pointer" }}><Minus size={15} /></button>
        <span style={{ fontFamily: t.fonts.display, fontSize: 26, fontWeight: t.displayWeight, color: t.colors.text, minWidth: 30, textAlign: "center" }}>{size}</span>
        <button onClick={() => setSize((s) => Math.min(8, s + 1))} style={{ width: 36, height: 36, borderRadius: "50%", border: `1px solid ${t.colors.borderStrong}`, background: "transparent", color: t.colors.text, cursor: "pointer" }}><Plus size={15} /></button>
      </div>
      <P t={t} size={12.5} style={{ marginBottom: 8 }}>Day</P>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 18 }}>{days.map((d) => <Chip t={t} key={d} active={day === d} onClick={() => setDay(d)} center>{d}</Chip>)}</div>
      <Btn t={t} full>Reserve for {size}</Btn>
    </Card>
  );
}
function RV_Deposit({ t }) {
  return (
    <Card t={t}>
      <H t={t} size={21} style={{ marginBottom: 6 }}>Hold your slot</H>
      <P t={t} size={13} style={{ marginBottom: 18 }}>A refundable deposit reserves the treatment room. Applied to your final total.</P>
      <div style={{ display: "flex", justifyContent: "space-between", padding: 14, borderRadius: t.radius, background: t.colors.bgSoft, marginBottom: 8 }}><span style={{ fontFamily: t.fonts.body, fontSize: 13.5, color: t.colors.text }}>Deposit</span><span style={{ fontFamily: t.fonts.body, fontWeight: 600, color: t.colors.text }}>$40</span></div>
      <div style={{ display: "flex", justifyContent: "space-between", padding: "0 14px", marginBottom: 18 }}><span style={{ fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.textSoft }}>Applied to treatment</span><span style={{ fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.secondary }}>- $40</span></div>
      <Btn t={t} full><Lock size={14} /> Pay deposit &amp; hold</Btn>
    </Card>
  );
}

function useCountdown(target) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const diff = Math.max(0, target - now);
  return { d: Math.floor(diff / 86400000), h: Math.floor(diff / 3600000) % 24, m: Math.floor(diff / 60000) % 60, s: Math.floor(diff / 1000) % 60 };
}
function CD_Banner({ t }) {
  const target = useMemo(() => Date.now() + 3 * 86400000 + 7 * 3600000 + 22 * 60000, []);
  const c = useCountdown(target);
  return (
    <Card t={t} style={{ background: t.colors.bgDeep, border: "none", textAlign: "center", color: onColor(t.colors.bgDeep) }}>
      <div style={{ fontFamily: t.fonts.body, fontSize: 11.5, fontWeight: 600, letterSpacing: "0.18em", textTransform: "uppercase", opacity: 0.7, marginBottom: 10 }}>Spring batch drops in</div>
      <div style={{ display: "flex", justifyContent: "center", gap: 12 }}>
        {[["Days", c.d], ["Hrs", c.h], ["Min", c.m], ["Sec", c.s]].map(([l, v]) => (
          <div key={l} style={{ minWidth: 56 }}>
            <div style={{ fontFamily: t.fonts.display, fontSize: 34, fontWeight: t.displayWeight, fontStyle: t.displayEmphasis === "italic" ? "italic" : "normal", color: isDark(t.colors.bgDeep) ? t.colors.accentBright : acc(t) }}>{String(v).padStart(2, "0")}</div>
            <div style={{ fontFamily: t.fonts.body, fontSize: 10.5, opacity: 0.65, letterSpacing: "0.1em", textTransform: "uppercase" }}>{l}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}
function CD_Inline({ t }) {
  const target = useMemo(() => Date.now() + 1 * 86400000 + 4 * 3600000, []);
  const c = useCountdown(target);
  return (
    <Card t={t} style={{ display: "flex", alignItems: "center", gap: 12, justifyContent: "center" }}>
      <Clock size={18} color={acc(t)} />
      <span style={{ fontFamily: t.fonts.body, fontSize: 14, color: t.colors.text }}>Members' early access ends in</span>
      <span style={{ fontFamily: t.fonts.body, fontSize: 14, fontWeight: 700, color: acc(t) }}>{String(c.d * 24 + c.h).padStart(2, "0")}:{String(c.m).padStart(2, "0")}:{String(c.s).padStart(2, "0")}</span>
    </Card>
  );
}
function CD_RSVP({ t }) {
  const target = useMemo(() => Date.now() + 5 * 86400000, []);
  const c = useCountdown(target);
  return (
    <Card t={t} style={{ textAlign: "center" }}>
      <Eyebrow t={t}>Open studio night</Eyebrow>
      <H t={t} size={22} style={{ marginBottom: 14 }}>Save your spot</H>
      <div style={{ display: "flex", justifyContent: "center", gap: 16, marginBottom: 18 }}>
        {[["d", c.d], ["h", c.h], ["m", c.m]].map(([l, v]) => <div key={l}><span style={{ fontFamily: t.fonts.display, fontSize: 28, fontWeight: t.displayWeight, color: t.colors.text }}>{v}</span><span style={{ fontFamily: t.fonts.body, fontSize: 13, color: t.colors.textSoft }}>{l}</span></div>)}
      </div>
      <div style={{ display: "flex", gap: 8 }}><Input t={t} placeholder="you@email.com" /><Btn t={t} style={{ whiteSpace: "nowrap" }}>RSVP</Btn></div>
    </Card>
  );
}

/* ---- Media ---- */
function VID_Hero({ t }) {
  const [play, setPlay] = useState(false);
  return (
    <div style={{ position: "relative", height: 240, borderRadius: t.radius, overflow: "hidden", border: `1px solid ${t.colors.border}` }}>
      <Photo t={t} label="" h={240} style={{ borderRadius: 0, border: "none", height: "100%" }} />
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0.1), rgba(0,0,0,0.55))", display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: 24 }}>
        <button onClick={() => setPlay((p) => !p)} style={{ position: "absolute", top: "42%", left: "50%", transform: "translate(-50%,-50%)", width: 60, height: 60, borderRadius: "50%", border: "none", background: acc(t), color: accTx(t), cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>{play ? <Pause size={24} /> : <Play size={24} style={{ marginLeft: 3 }} />}</button>
        <div style={{ fontFamily: t.fonts.display, fontSize: 24, color: "#fff", fontStyle: t.displayEmphasis === "italic" ? "italic" : "normal" }}>Inside the studio</div>
        <div style={{ fontFamily: t.fonts.body, fontSize: 13, color: "rgba(255,255,255,0.8)" }}>2:14 · A morning of micro-batching</div>
      </div>
    </div>
  );
}
function VID_Modal({ t }) {
  const [open, setOpen] = useState(false);
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden", position: "relative" }}>
      <div style={{ position: "relative", cursor: "pointer" }} onClick={() => setOpen(true)}>
        <Photo t={t} label="Watch the film" h={200} style={{ borderRadius: 0, border: "none" }} />
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}><div style={{ width: 56, height: 56, borderRadius: "50%", background: acc(t), color: accTx(t), display: "flex", alignItems: "center", justifyContent: "center" }}><Play size={22} style={{ marginLeft: 3 }} /></div></div>
      </div>
      {open && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <button onClick={() => setOpen(false)} style={{ position: "absolute", top: 12, right: 12, background: "none", border: "none", color: "#fff", cursor: "pointer" }}><X size={22} /></button>
          <div style={{ textAlign: "center", color: "#fff" }}><Video size={40} style={{ marginBottom: 10 }} /><div style={{ fontFamily: t.fonts.body, fontSize: 13 }}>Video would play here</div></div>
        </div>
      )}
    </Card>
  );
}
function VID_Inline({ t }) {
  const vids = ["Sourcing the rosehips", "Pouring a batch", "A facial, start to finish"];
  const [i, setI] = useState(0);
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <Photo t={t} label={vids[i]} h={170} style={{ borderRadius: 0, border: "none" }} />
      <div style={{ display: "flex", borderTop: `1px solid ${t.colors.border}` }}>
        {vids.map((v, k) => (
          <button key={k} onClick={() => setI(k)} style={{ flex: 1, padding: "12px 10px", border: "none", borderRight: k < 2 ? `1px solid ${t.colors.border}` : "none", background: i === k ? t.colors.bgSoft : "transparent", cursor: "pointer", fontFamily: t.fonts.body, fontSize: 11.5, color: i === k ? t.colors.text : t.colors.textSoft, fontWeight: i === k ? 600 : 400 }}>{v}</button>
        ))}
      </div>
    </Card>
  );
}

function POD_List({ t }) {
  const eps = [["The ingredient diaries", "Ep. 12 · Rosehip", "28 min"], ["On slow beauty", "Ep. 11 · Guest: a herbalist", "41 min"], ["Why batch numbers matter", "Ep. 10", "19 min"]];
  const [p, setP] = useState(0);
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ padding: "16px 20px", borderBottom: `1px solid ${t.colors.border}` }}><H t={t} size={19}>The Lumen podcast</H></div>
      {eps.map(([n, sub, dur], i) => (
        <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 16px", borderBottom: i < eps.length - 1 ? `1px solid ${t.colors.border}` : "none", background: p === i ? t.colors.bgSoft : "transparent" }}>
          <button onClick={() => setP(i)} style={{ width: 38, height: 38, borderRadius: "50%", border: "none", background: p === i ? acc(t) : t.colors.bgSoft, color: p === i ? accTx(t) : t.colors.text, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{p === i ? <Pause size={15} /> : <Play size={15} style={{ marginLeft: 2 }} />}</button>
          <div style={{ flex: 1 }}><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 13.5, color: t.colors.text }}>{n}</div><div style={{ fontFamily: t.fonts.body, fontSize: 12, color: t.colors.textSoft }}>{sub}</div></div>
          <span style={{ fontFamily: t.fonts.body, fontSize: 12, color: t.colors.textFaint }}>{dur}</span>
        </div>
      ))}
    </Card>
  );
}
function POD_Featured({ t }) {
  return (
    <div>
      <Card t={t} pad={0} style={{ overflow: "hidden", marginBottom: 14 }}>
        <div className="split" style={{ display: "flex" }}>
          <Photo t={t} label="Latest" h={140} style={{ flex: 1, borderRadius: 0, border: "none", minWidth: 140 }} />
          <div style={{ flex: 1.4, padding: 20 }}>
            <Eyebrow t={t}>Latest episode</Eyebrow>
            <H t={t} size={20} style={{ marginBottom: 6 }}>The ingredient diaries</H>
            <P t={t} size={12.5} style={{ marginBottom: 14 }}>Ep. 12 · 28 min</P>
            <Btn t={t}><Play size={14} /> Play</Btn>
          </div>
        </div>
      </Card>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10 }} className="col2">
        {["Slow beauty", "Batch numbers", "Sourcing"].map((n, i) => (
          <Card t={t} key={i} pad={14}><Photo t={t} label="" h={70} style={{ marginBottom: 10 }} /><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 12.5, color: t.colors.text }}>{n}</div></Card>
        ))}
      </div>
    </div>
  );
}

/* ---- Trust ---- */
function PF_Grid({ t }) {
  const work = ["Brand refresh", "Label system", "Studio build", "Gift set", "Market stall", "Packaging"];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10 }} className="col2">
      {work.map((w, i) => (
        <div key={i} style={{ borderRadius: t.radius, overflow: "hidden", border: `1px solid ${t.colors.border}` }}>
          <Photo t={t} label="" h={i % 2 ? 120 : 90} style={{ borderRadius: 0, border: "none" }} />
          <div style={{ padding: 10, background: t.colors.surface }}><div style={{ fontFamily: t.fonts.body, fontSize: 12.5, fontWeight: 600, color: t.colors.text }}>{w}</div></div>
        </div>
      ))}
    </div>
  );
}
function PF_Filter({ t }) {
  const tags = ["All", "Branding", "Retail", "Studio"];
  const [tag, setTag] = useState("All");
  const work = [["Brand refresh", "Branding"], ["Label system", "Branding"], ["Market stall", "Retail"], ["Gift set", "Retail"], ["Studio build", "Studio"]];
  const shown = work.filter((w) => tag === "All" || w[1] === tag);
  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>{tags.map((x) => <Chip t={t} key={x} active={tag === x} onClick={() => setTag(x)}>{x}</Chip>)}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 10 }} className="col2">
        {shown.map(([n, c], i) => (
          <div key={i} style={{ borderRadius: t.radius, overflow: "hidden", border: `1px solid ${t.colors.border}` }}>
            <Photo t={t} label="" h={100} style={{ borderRadius: 0, border: "none" }} />
            <div style={{ padding: 12, background: t.colors.surface }}><div style={{ fontFamily: t.fonts.body, fontSize: 13, fontWeight: 600, color: t.colors.text }}>{n}</div><div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.secondary }}>{c}</div></div>
          </div>
        ))}
      </div>
    </div>
  );
}
function PF_Featured({ t }) {
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <Photo t={t} label="Featured case study" h={180} style={{ borderRadius: 0, border: "none" }} />
      <div style={{ padding: 22 }}>
        <Eyebrow t={t}>Case study</Eyebrow>
        <H t={t} size={24} style={{ marginBottom: 8 }}>A whole-shelf rebrand in six weeks</H>
        <P t={t} size={13.5} style={{ marginBottom: 16 }}>From a tired label system to a traceable, batch-numbered identity that lifted retail sell-through.</P>
        <Btn t={t} kind="soft">Read the story <ArrowRight size={14} /></Btn>
      </div>
    </Card>
  );
}

function TM_Grid({ t }) {
  const team = [["Ana M.", "Formulator"], ["Theo R.", "Esthetician"], ["Priya K.", "Sourcing"], ["Lou B.", "Studio host"]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }} className="col2">
      {team.map(([n, r], i) => (
        <div key={i} style={{ textAlign: "center" }}>
          <div style={{ width: "100%", aspectRatio: "1", borderRadius: t.btnRadius === "999px" ? "50%" : t.radius, overflow: "hidden", marginBottom: 10 }}><Photo t={t} label="" h={90} style={{ height: "100%", borderRadius: 0, border: "none" }} /></div>
          <div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 13.5, color: t.colors.text }}>{n}</div>
          <div style={{ fontFamily: t.fonts.body, fontSize: 12, color: t.colors.textSoft }}>{r}</div>
        </div>
      ))}
    </div>
  );
}
function TM_Detail({ t }) {
  const team = [["Ana M.", "Formulator", "Fifteen years in cosmetic chemistry, now pouring small batches."], ["Theo R.", "Lead esthetician", "Runs the treatment room and the consult intake."], ["Priya K.", "Sourcing", "Knows every grower by name."]];
  const [sel, setSel] = useState(0);
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div className="split" style={{ display: "flex" }}>
        <div style={{ width: 150, flexShrink: 0, borderRight: `1px solid ${t.colors.border}` }}>
          {team.map(([n, r], i) => (
            <button key={i} onClick={() => setSel(i)} style={{ width: "100%", textAlign: "left", padding: "12px 14px", border: "none", borderBottom: `1px solid ${t.colors.border}`, background: sel === i ? t.colors.bgSoft : "transparent", cursor: "pointer" }}>
              <div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 13, color: t.colors.text }}>{n}</div>
              <div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.textSoft }}>{r}</div>
            </button>
          ))}
        </div>
        <div style={{ flex: 1, padding: 22 }}>
          <Photo t={t} label="" h={90} style={{ marginBottom: 14, width: 90 }} />
          <H t={t} size={20}>{team[sel][0]}</H>
          <P t={t} size={12.5} style={{ margin: "2px 0 12px", color: t.colors.secondary }}>{team[sel][1]}</P>
          <P t={t} size={13.5}>{team[sel][2]}</P>
        </div>
      </div>
    </Card>
  );
}

function PW_Row({ t }) {
  const logos = ["VOGUE", "Kinfolk", "MONOCLE", "GOOP", "Cereal"];
  return (
    <Card t={t}>
      <P t={t} size={11.5} style={{ textAlign: "center", letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 16 }}>As seen in</P>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
        {logos.map((l) => <span key={l} style={{ fontFamily: t.fonts.display, fontSize: 18, color: t.colors.textFaint, letterSpacing: "0.05em" }}>{l}</span>)}
      </div>
    </Card>
  );
}
function PW_Marquee({ t }) {
  const logos = ["VOGUE", "Kinfolk", "MONOCLE", "GOOP", "Cereal", "Apartamento"];
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ padding: "14px 0", overflow: "hidden", position: "relative" }}>
        <div style={{ display: "flex", gap: 48, animation: "marquee 16s linear infinite", whiteSpace: "nowrap", width: "max-content" }}>
          {logos.concat(logos).map((l, i) => <span key={i} style={{ fontFamily: t.fonts.display, fontSize: 20, color: t.colors.textFaint, letterSpacing: "0.05em" }}>{l}</span>)}
        </div>
      </div>
    </Card>
  );
}

function BA_Drag({ t }) {
  const [p, setP] = useState(50);
  const panel = (label, bg) => <div style={{ position: "absolute", inset: 0, background: bg, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: t.fonts.body, fontSize: 11.5, letterSpacing: "0.12em", color: t.colors.textFaint }}>{label}</div>;
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ position: "relative", height: 220 }}>
        {panel("AFTER", t.colors.bgSoft)}
        <div style={{ position: "absolute", inset: 0, clipPath: `inset(0 ${100 - p}% 0 0)` }}>{panel("BEFORE", t.colors.bgDeep)}</div>
        <div style={{ position: "absolute", top: 0, bottom: 0, left: `${p}%`, width: 2, background: acc(t) }}>
          <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: 30, height: 30, borderRadius: "50%", background: acc(t), color: accTx(t), display: "flex", alignItems: "center", justifyContent: "center" }}><ChevronLeft size={11} /><ChevronRight size={11} /></div>
        </div>
      </div>
      <div style={{ padding: 16 }}><input type="range" min="0" max="100" value={p} onChange={(e) => setP(+e.target.value)} style={{ width: "100%", accentColor: acc(t) }} /></div>
    </Card>
  );
}
function BA_Toggle({ t }) {
  const [after, setAfter] = useState(false);
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ position: "relative", height: 220, background: after ? t.colors.bgSoft : t.colors.bgDeep, display: "flex", alignItems: "center", justifyContent: "center", transition: "background .3s" }}>
        <span style={{ fontFamily: t.fonts.body, fontSize: 12, letterSpacing: "0.12em", color: after ? t.colors.textFaint : onColor(t.colors.bgDeep), opacity: 0.7 }}>{after ? "AFTER · 8 weeks" : "BEFORE"}</span>
      </div>
      <div style={{ display: "flex" }}>
        {[["Before", false], ["After", true]].map(([l, val]) => (
          <button key={l} onClick={() => setAfter(val)} style={{ flex: 1, padding: 12, border: "none", borderTop: `2px solid ${after === val ? acc(t) : "transparent"}`, background: after === val ? t.colors.bgSoft : "transparent", cursor: "pointer", fontFamily: t.fonts.body, fontSize: 13, fontWeight: after === val ? 600 : 400, color: after === val ? t.colors.text : t.colors.textSoft }}>{l}</button>
        ))}
      </div>
    </Card>
  );
}

/* ---- Utility ---- */
function FS_Sidebar({ t }) {
  const facets = [["Type", ["Serum", "Balm", "Mask"]], ["Skin", ["Dry", "Oily", "All"]]];
  const [on, setOn] = useState({ Serum: true });
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div className="split" style={{ display: "flex" }}>
        <div style={{ width: 150, flexShrink: 0, borderRight: `1px solid ${t.colors.border}`, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 14, color: t.colors.text }}><Filter size={14} /><span style={{ fontFamily: t.fonts.body, fontSize: 13, fontWeight: 600 }}>Filter</span></div>
          {facets.map(([g, opts]) => (
            <div key={g} style={{ marginBottom: 14 }}>
              <div style={{ fontFamily: t.fonts.body, fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: t.colors.textFaint, marginBottom: 8 }}>{g}</div>
              {opts.map((o) => (
                <div key={o} onClick={() => setOn((s) => ({ ...s, [o]: !s[o] }))} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 7, cursor: "pointer" }}>
                  <div style={{ width: 16, height: 16, borderRadius: 4, border: `1px solid ${on[o] ? acc(t) : t.colors.borderStrong}`, background: on[o] ? acc(t) : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>{on[o] && <Check size={11} color={accTx(t)} />}</div>
                  <span style={{ fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.text }}>{o}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div style={{ flex: 1, padding: 16 }}>
          <P t={t} size={12} style={{ marginBottom: 12 }}>{Object.values(on).filter(Boolean).length ? "8" : "24"} results</P>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>{Array.from({ length: 4 }).map((_, i) => <Photo t={t} key={i} label="" h={70} />)}</div>
        </div>
      </div>
    </Card>
  );
}
function FS_TopBar({ t }) {
  const filters = ["Type", "Skin", "Price", "In stock"];
  const [open, setOpen] = useState("");
  return (
    <Card t={t}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 160 }}><Search size={14} style={{ position: "absolute", left: 12, top: 13, color: t.colors.textFaint }} /><Input t={t} placeholder="Search products" style={{ paddingLeft: 34 }} /></div>
        {filters.map((f) => <button key={f} onClick={() => setOpen(open === f ? "" : f)} style={{ padding: "9px 14px", borderRadius: t.btnRadius === "999px" ? 999 : t.btnRadius, border: `1px solid ${open === f ? acc(t) : t.colors.border}`, background: open === f ? acc(t) : "transparent", color: open === f ? accTx(t) : t.colors.text, cursor: "pointer", fontFamily: t.fonts.body, fontSize: 12.5, display: "flex", alignItems: "center", gap: 5 }}>{f}<ChevronDown size={12} /></button>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10 }} className="col2">{Array.from({ length: 6 }).map((_, i) => <Photo t={t} key={i} label="" h={72} />)}</div>
    </Card>
  );
}
function FS_Chips({ t }) {
  const all = ["Serum", "Balm", "Mask", "Oil", "Dry skin", "Oily skin", "Under $30"];
  const [on, setOn] = useState(["Serum", "Under $30"]);
  const toggle = (x) => setOn((s) => s.includes(x) ? s.filter((y) => y !== x) : [...s, x]);
  return (
    <Card t={t}>
      <P t={t} size={12.5} style={{ marginBottom: 10 }}>Refine</P>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>{all.map((x) => <Chip t={t} key={x} active={on.includes(x)} onClick={() => toggle(x)}>{x}</Chip>)}</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `1px solid ${t.colors.border}`, paddingTop: 14 }}>
        <span style={{ fontFamily: t.fonts.body, fontSize: 13, color: t.colors.textSoft }}>{on.length ? 12 - on.length * 2 : 24} matches</span>
        <button onClick={() => setOn([])} style={{ background: "none", border: "none", color: acc(t), cursor: "pointer", fontFamily: t.fonts.body, fontSize: 12.5, fontWeight: 600 }}>Clear all</button>
      </div>
    </Card>
  );
}

function LC_Bubble({ t }) {
  const [open, setOpen] = useState(true);
  return (
    <div style={{ position: "relative", height: open ? 320 : 80 }}>
      {open && (
        <Card t={t} pad={0} style={{ position: "absolute", bottom: 70, right: 0, width: 280, overflow: "hidden", boxShadow: "0 12px 40px rgba(0,0,0,0.2)" }}>
          <div style={{ padding: "14px 16px", background: acc(t), color: accTx(t) }}><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 14 }}>Chat with the studio</div><div style={{ fontFamily: t.fonts.body, fontSize: 11.5, opacity: 0.85 }}>Usually replies in minutes</div></div>
          <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ alignSelf: "flex-start", maxWidth: "85%", background: t.colors.bgSoft, padding: "8px 12px", borderRadius: 12, fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.text }}>Hi! Looking for something in particular?</div>
            <div style={{ alignSelf: "flex-end", maxWidth: "85%", background: acc(t), color: accTx(t), padding: "8px 12px", borderRadius: 12, fontFamily: t.fonts.body, fontSize: 12.5 }}>Do you ship the serum?</div>
          </div>
          <div style={{ padding: 10, borderTop: `1px solid ${t.colors.border}`, display: "flex", gap: 8 }}><Input t={t} placeholder="Type a message" style={{ fontSize: 12.5 }} /><button style={{ width: 36, height: 36, borderRadius: "50%", border: "none", background: acc(t), color: accTx(t), cursor: "pointer", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}><Send size={14} /></button></div>
        </Card>
      )}
      <button onClick={() => setOpen((o) => !o)} style={{ position: "absolute", bottom: 0, right: 0, width: 58, height: 58, borderRadius: "50%", border: "none", background: acc(t), color: accTx(t), cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 6px 20px rgba(0,0,0,0.25)" }}>{open ? <X size={22} /> : <MessageCircle size={24} />}</button>
    </div>
  );
}
function LC_Docked({ t }) {
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ padding: "14px 18px", borderBottom: `1px solid ${t.colors.border}`, display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 36, height: 36, borderRadius: "50%", background: t.colors.bgSoft, display: "flex", alignItems: "center", justifyContent: "center", color: acc(t) }}><MessageCircle size={17} /></div>
        <div><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 14, color: t.colors.text }}>Studio concierge</div><div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.secondary }}>● Online now</div></div>
      </div>
      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8, minHeight: 120 }}>
        <div style={{ alignSelf: "flex-start", maxWidth: "80%", background: t.colors.bgSoft, padding: "9px 13px", borderRadius: 12, fontFamily: t.fonts.body, fontSize: 13, color: t.colors.text }}>How can we help today?</div>
      </div>
      <div style={{ padding: 12, borderTop: `1px solid ${t.colors.border}`, display: "flex", gap: 8 }}><Input t={t} placeholder="Write a message" /><Btn t={t}><Send size={14} /></Btn></div>
    </Card>
  );
}

function HR_Week({ t }) {
  const today = new Date().getDay();
  const days = [["Sun", "Closed"], ["Mon", "Closed"], ["Tue", "Closed"], ["Wed", "Closed"], ["Thu", "10 – 6"], ["Fri", "10 – 6"], ["Sat", "9 – 5"]];
  return (
    <Card t={t}>
      <H t={t} size={20} style={{ marginBottom: 16 }}>Studio hours</H>
      <div style={{ display: "flex", flexDirection: "column" }}>
        {days.map(([d, h], i) => {
          const isToday = i === today;
          return (
            <div key={d} style={{ display: "flex", justifyContent: "space-between", padding: "9px 12px", borderRadius: t.radius, background: isToday ? t.colors.bgSoft : "transparent" }}>
              <span style={{ fontFamily: t.fonts.body, fontSize: 13.5, fontWeight: isToday ? 700 : 400, color: isToday ? acc(t) : t.colors.text }}>{d}{isToday ? " · Today" : ""}</span>
              <span style={{ fontFamily: t.fonts.body, fontSize: 13.5, color: h === "Closed" ? t.colors.textFaint : t.colors.textSoft }}>{h}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
function HR_Today({ t }) {
  const day = new Date().getDay();
  const openToday = day >= 4 || day === 0;
  return (
    <Card t={t} style={{ textAlign: "center" }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 14px", borderRadius: 999, background: openToday ? acc(t) : t.colors.bgSoft, color: openToday ? accTx(t) : t.colors.textSoft, marginBottom: 14 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: openToday ? accTx(t) : t.colors.textFaint }} />
        <span style={{ fontFamily: t.fonts.body, fontSize: 12.5, fontWeight: 600 }}>{openToday ? "Open now" : "Closed today"}</span>
      </div>
      <H t={t} size={22} style={{ marginBottom: 6 }}>{openToday ? "Until 6pm" : "Back Thursday"}</H>
      <P t={t} size={13}>21 Larch Row · Thu to Sun</P>
    </Card>
  );
}

function PR_Vertical({ t }) {
  const steps = [["Consult", "We talk through your skin and goals."], ["Formulate", "We build and pour your batch."], ["Follow up", "A check-in two weeks later."]];
  return (
    <Card t={t}>
      <H t={t} size={20} style={{ marginBottom: 20 }}>How bespoke works</H>
      {steps.map(([h, b], i) => (
        <div key={i} style={{ display: "flex", gap: 14, paddingBottom: i < steps.length - 1 ? 20 : 0, position: "relative" }}>
          {i < steps.length - 1 && <div style={{ position: "absolute", left: 15, top: 32, bottom: 0, width: 2, background: t.colors.border }} />}
          <div style={{ width: 32, height: 32, borderRadius: "50%", background: acc(t), color: accTx(t), display: "flex", alignItems: "center", justifyContent: "center", fontFamily: t.fonts.body, fontWeight: 600, fontSize: 14, flexShrink: 0, zIndex: 1 }}>{i + 1}</div>
          <div><H t={t} size={16}>{h}</H><P t={t} size={13} style={{ marginTop: 3 }}>{b}</P></div>
        </div>
      ))}
    </Card>
  );
}
function PR_Horizontal({ t }) {
  const steps = [["Consult", Phone], ["Formulate", Sparkles], ["Follow up", Heart]];
  return (
    <Card t={t}>
      <div style={{ display: "flex", justifyContent: "space-between", position: "relative" }}>
        <div style={{ position: "absolute", top: 22, left: "16%", right: "16%", height: 2, background: t.colors.border }} />
        {steps.map(([h, Ic], i) => (
          <div key={i} style={{ textAlign: "center", flex: 1, position: "relative" }}>
            <div style={{ width: 46, height: 46, borderRadius: "50%", margin: "0 auto 10px", background: t.colors.surface, border: `2px solid ${acc(t)}`, color: acc(t), display: "flex", alignItems: "center", justifyContent: "center" }}><Ic size={18} /></div>
            <div style={{ fontFamily: t.fonts.body, fontSize: 12, fontWeight: 600, color: t.colors.text }}>{h}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function CC_Bar({ t }) {
  const [done, setDone] = useState(false);
  if (done) return <Card t={t} style={{ textAlign: "center" }}><P t={t} size={13}>Preferences saved.</P></Card>;
  return (
    <div style={{ background: t.colors.bgDeep, color: onColor(t.colors.bgDeep), padding: 18, borderRadius: t.radius, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 180, fontFamily: t.fonts.body, fontSize: 13, lineHeight: 1.5, opacity: 0.9 }}>We use cookies to keep the studio running smoothly and remember your bag.</div>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => setDone(true)} style={{ padding: "9px 16px", borderRadius: t.btnRadius === "999px" ? 999 : t.btnRadius, border: `1px solid ${onColor(t.colors.bgDeep)}`, background: "transparent", color: onColor(t.colors.bgDeep), cursor: "pointer", fontFamily: t.fonts.body, fontSize: 12.5, opacity: 0.7 }}>Only essential</button>
        <button onClick={() => setDone(true)} style={{ padding: "9px 16px", borderRadius: t.btnRadius === "999px" ? 999 : t.btnRadius, border: "none", background: isDark(t.colors.bgDeep) ? t.colors.accentBright : acc(t), color: onColor(isDark(t.colors.bgDeep) ? t.colors.accentBright : acc(t)), cursor: "pointer", fontFamily: t.fonts.body, fontSize: 12.5, fontWeight: 600 }}>Accept all</button>
      </div>
    </div>
  );
}
function CC_Modal({ t }) {
  const [done, setDone] = useState(false);
  if (done) return <Card t={t} style={{ textAlign: "center" }}><P t={t} size={13}>Preferences saved.</P></Card>;
  return (
    <Card t={t} style={{ maxWidth: 360, margin: "0 auto" }}>
      <H t={t} size={20} style={{ marginBottom: 8 }}>Your privacy</H>
      <P t={t} size={13} style={{ marginBottom: 16 }}>Choose what we remember. You can change this any time in the footer.</P>
      {[["Essential", "Always on", true], ["Analytics", "Helps us improve", false], ["Marketing", "Personalized drops", false]].map(([n, d, lock], i) => (
        <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: i < 2 ? `1px solid ${t.colors.border}` : "none" }}>
          <div><div style={{ fontFamily: t.fonts.body, fontSize: 13.5, fontWeight: 600, color: t.colors.text }}>{n}</div><div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.textSoft }}>{d}</div></div>
          <div style={{ width: 38, height: 22, borderRadius: 999, background: lock || i === 0 ? acc(t) : t.colors.border, position: "relative", opacity: lock ? 0.6 : 1 }}><span style={{ position: "absolute", top: 2, left: lock || i === 0 ? 18 : 2, width: 18, height: 18, borderRadius: "50%", background: "#fff" }} /></div>
        </div>
      ))}
      <Btn t={t} full style={{ marginTop: 16 }} onClick={() => setDone(true)}>Save preferences</Btn>
    </Card>
  );
}

/* ============================================================
   LIBRARY COMPONENTS — SET 3 (to 50)
   ============================================================ */

/* ---- Lead Capture ---- */
function FB_Stars({ t }) {
  const [r, setR] = useState(4);
  return (
    <Card t={t}>
      <H t={t} size={22} style={{ marginBottom: 16 }}>How was your visit?</H>
      <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
        {[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => setR(n)} style={{ background: "none", border: "none", cursor: "pointer", padding: 2 }}><Star size={30} fill={n <= r ? acc(t) : "none"} color={n <= r ? acc(t) : t.colors.borderStrong} /></button>)}
      </div>
      <Textarea t={t} placeholder="Anything you'd like to share?" />
      <Btn t={t} full style={{ marginTop: 12 }}>Submit feedback</Btn>
    </Card>
  );
}
function FB_NPS({ t }) {
  const [v, setV] = useState(9);
  return (
    <Card t={t}>
      <H t={t} size={20} style={{ marginBottom: 16 }}>How likely are you to recommend us?</H>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(11,1fr)", gap: 4, marginBottom: 8 }}>
        {Array.from({ length: 11 }, (_, i) => i).map((n) => (
          <button key={n} onClick={() => setV(n)} style={{ aspectRatio: "1", borderRadius: t.btnRadius === "999px" ? "50%" : t.radius, border: `1px solid ${v === n ? acc(t) : t.colors.border}`, background: v === n ? acc(t) : "transparent", color: v === n ? accTx(t) : t.colors.text, cursor: "pointer", fontFamily: t.fonts.body, fontSize: 12, fontWeight: v === n ? 600 : 400 }}>{n}</button>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 18 }}><span style={{ fontFamily: t.fonts.body, fontSize: 11, color: t.colors.textFaint }}>Not likely</span><span style={{ fontFamily: t.fonts.body, fontSize: 11, color: t.colors.textFaint }}>Very likely</span></div>
      <Btn t={t} full>Submit</Btn>
    </Card>
  );
}
function FB_Emoji({ t }) {
  const faces = [[Frown, "Poor"], [Meh, "Okay"], [Smile, "Great"]];
  const [i, setI] = useState(2);
  return (
    <Card t={t} style={{ textAlign: "center" }}>
      <H t={t} size={20} style={{ marginBottom: 20 }}>How did we do?</H>
      <div style={{ display: "flex", justifyContent: "center", gap: 18, marginBottom: 20 }}>
        {faces.map(([Ic, lab], k) => (
          <button key={lab} onClick={() => setI(k)} style={{ background: "none", border: "none", cursor: "pointer", textAlign: "center", opacity: i === k ? 1 : 0.45 }}>
            <Ic size={40} color={i === k ? acc(t) : t.colors.textSoft} />
            <div style={{ fontFamily: t.fonts.body, fontSize: 12, marginTop: 6, color: i === k ? t.colors.text : t.colors.textSoft, fontWeight: i === k ? 600 : 400 }}>{lab}</div>
          </button>
        ))}
      </div>
      <Btn t={t} full>Send</Btn>
    </Card>
  );
}

function WL_Inline({ t }) {
  return (
    <Card t={t} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ width: 44, height: 44, borderRadius: "50%", background: t.colors.bgSoft, display: "flex", alignItems: "center", justifyContent: "center", color: acc(t), flexShrink: 0 }}><Bell size={18} /></div>
      <div style={{ flex: 1, minWidth: 160 }}><H t={t} size={18}>Join the waitlist</H><P t={t} size={12.5}>The next batch is small. Reserve your place.</P></div>
      <div style={{ display: "flex", gap: 8, flex: 1, minWidth: 200 }}><Input t={t} placeholder="you@email.com" /><Btn t={t} style={{ whiteSpace: "nowrap" }}>Notify me</Btn></div>
    </Card>
  );
}
function WL_Card({ t }) {
  return (
    <Card t={t} style={{ textAlign: "center", maxWidth: 380, margin: "0 auto" }}>
      <Eyebrow t={t}>Early access</Eyebrow>
      <H t={t} size={22} style={{ marginBottom: 8 }}>Be first in line</H>
      <P t={t} size={13} style={{ marginBottom: 16 }}>The winter serum drops in limited quantity. Waitlisted members shop a day early.</P>
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8, marginBottom: 18 }}>
        <div style={{ display: "flex" }}>{[0, 1, 2, 3].map((i) => <div key={i} style={{ width: 26, height: 26, borderRadius: "50%", background: t.colors.bgSoft, border: `2px solid ${t.colors.surface}`, marginLeft: i ? -8 : 0, display: "flex", alignItems: "center", justifyContent: "center", color: t.colors.textFaint }}><User size={12} /></div>)}</div>
        <span style={{ fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.textSoft }}>312 already waiting</span>
      </div>
      <div style={{ display: "flex", gap: 8 }}><Input t={t} placeholder="you@email.com" /><Btn t={t}>Join</Btn></div>
    </Card>
  );
}

/* ---- Commerce ---- */
function WI_Grid({ t }) {
  const items = [["Rosehip serum", 38], ["Clay mask", 28], ["Calendula balm", 24], ["Bath steep", 22]];
  const [fav, setFav] = useState({ 0: true, 2: true });
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}><Heart size={18} color={acc(t)} fill={acc(t)} /><H t={t} size={20}>Saved items</H></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 12 }} className="col2">
        {items.map(([n, p], i) => (
          <Card t={t} key={i} pad={0} style={{ overflow: "hidden", position: "relative" }}>
            <button onClick={() => setFav((f) => ({ ...f, [i]: !f[i] }))} style={{ position: "absolute", top: 8, right: 8, width: 30, height: 30, borderRadius: "50%", border: "none", background: t.colors.surface, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 6px rgba(0,0,0,0.15)", zIndex: 1 }}><Heart size={15} color={acc(t)} fill={fav[i] ? acc(t) : "none"} /></button>
            <Photo t={t} label="" h={90} style={{ borderRadius: 0, border: "none" }} />
            <div style={{ padding: 12 }}><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 13, color: t.colors.text }}>{n}</div><div style={{ fontFamily: t.fonts.body, fontSize: 13, color: t.colors.textSoft, marginTop: 2 }}>${p}</div></div>
          </Card>
        ))}
      </div>
    </div>
  );
}
function WI_Drawer({ t }) {
  const items = [["Rosehip serum", 38], ["Clay mask", 28], ["Bath steep", 22]];
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ padding: "16px 20px", borderBottom: `1px solid ${t.colors.border}`, display: "flex", alignItems: "center", gap: 8 }}><Heart size={17} color={acc(t)} fill={acc(t)} /><H t={t} size={18}>Wishlist</H><span style={{ marginLeft: "auto", fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.textSoft }}>3 saved</span></div>
      {items.map(([n, p], i) => (
        <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 16px", borderBottom: i < items.length - 1 ? `1px solid ${t.colors.border}` : "none" }}>
          <Photo t={t} label="" h={44} style={{ width: 44, flexShrink: 0 }} />
          <div style={{ flex: 1 }}><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 13.5, color: t.colors.text }}>{n}</div><div style={{ fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.textSoft }}>${p}</div></div>
          <Btn t={t} style={{ padding: "7px 12px", fontSize: 12 }}>Add to bag</Btn>
        </div>
      ))}
    </Card>
  );
}

function GC_Amount({ t }) {
  const [amt, setAmt] = useState(50);
  return (
    <Card t={t}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 16 }}><div style={{ width: 42, height: 42, borderRadius: t.radius, background: t.colors.bgSoft, display: "flex", alignItems: "center", justifyContent: "center", color: acc(t) }}><Gift size={20} /></div><H t={t} size={21}>Gift card</H></div>
      <P t={t} size={12.5} style={{ marginBottom: 8 }}>Amount</P>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 16 }}>{[25, 50, 100, 150].map((a) => <Chip t={t} key={a} active={amt === a} onClick={() => setAmt(a)} center>${a}</Chip>)}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Field t={t} label="Recipient email"><Input t={t} type="email" placeholder="them@email.com" /></Field>
        <Field t={t} label="Message"><Input t={t} placeholder="A little note" /></Field>
        <Btn t={t} full>Send ${amt} gift card</Btn>
      </div>
    </Card>
  );
}
function GC_Design({ t }) {
  const designs = [["Botanical", t.colors.bgSoft], ["Deep", t.colors.bgDeep], ["Accent", acc(t)]];
  const [d, setD] = useState(0);
  const [amt, setAmt] = useState(50);
  const cardText = d === 1 ? onColor(t.colors.bgDeep) : d === 2 ? accTx(t) : t.colors.text;
  return (
    <Card t={t}>
      <H t={t} size={21} style={{ marginBottom: 16 }}>Design your gift card</H>
      <div style={{ height: 130, borderRadius: 14, background: designs[d][1], border: `1px solid ${t.colors.border}`, padding: 18, display: "flex", flexDirection: "column", justifyContent: "space-between", marginBottom: 14, transition: "background .3s" }}>
        <div style={{ fontFamily: t.fonts.display, fontSize: 18, fontStyle: t.displayEmphasis === "italic" ? "italic" : "normal", color: cardText }}>Lumen &amp; Larch</div>
        <div style={{ fontFamily: t.fonts.body, fontSize: 24, fontWeight: 600, color: cardText }}>${amt}</div>
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>{designs.map((dz, i) => <button key={i} onClick={() => setD(i)} style={{ flex: 1, height: 34, borderRadius: t.radius, background: dz[1], border: `2px solid ${d === i ? acc(t) : t.colors.border}`, cursor: "pointer" }} />)}</div>
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>{[25, 50, 100].map((a) => <Chip t={t} key={a} active={amt === a} onClick={() => setAmt(a)} center>${a}</Chip>)}</div>
      <Btn t={t} full>Continue</Btn>
    </Card>
  );
}

function BD_Pick3({ t }) {
  const opts = ["Rosehip serum", "Clay mask", "Calendula balm", "Bath steep", "Lip salve", "Beard oil"];
  const [sel, setSel] = useState(["Rosehip serum", "Clay mask"]);
  const toggle = (x) => setSel((s) => s.includes(x) ? s.filter((y) => y !== x) : s.length < 3 ? [...s, x] : s);
  return (
    <Card t={t}>
      <Eyebrow t={t}>Build a kit</Eyebrow>
      <H t={t} size={21} style={{ marginBottom: 4 }}>Pick any 3 for $72</H>
      <P t={t} size={12.5} style={{ marginBottom: 16 }}>{sel.length} of 3 chosen</P>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8, marginBottom: 16 }} className="col2">
        {opts.map((o) => {
          const on = sel.includes(o);
          return (
            <button key={o} onClick={() => toggle(o)} style={{ textAlign: "left", padding: "12px 14px", borderRadius: t.radius, cursor: "pointer", border: `1px solid ${on ? acc(t) : t.colors.border}`, background: on ? t.colors.bgSoft : "transparent", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ fontFamily: t.fonts.body, fontSize: 13, color: t.colors.text }}>{o}</span>
              <span style={{ width: 18, height: 18, borderRadius: "50%", border: `1px solid ${on ? acc(t) : t.colors.borderStrong}`, background: on ? acc(t) : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{on && <Check size={12} color={accTx(t)} />}</span>
            </button>
          );
        })}
      </div>
      <Btn t={t} full style={{ opacity: sel.length === 3 ? 1 : 0.5 }}>Add kit to bag</Btn>
    </Card>
  );
}
function BD_Tiers({ t }) {
  const kits = [["Starter", "$48", "3 essentials"], ["Full ritual", "$92", "6 pieces + guide", true], ["Atelier", "$160", "Everything + a consult"]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12 }} className="col2">
      {kits.map(([n, p, d, feat], i) => (
        <Card t={t} key={i} style={{ border: feat ? `2px solid ${acc(t)}` : `1px solid ${t.colors.border}`, textAlign: "center" }}>
          <Photo t={t} label="" h={80} style={{ marginBottom: 12 }} />
          <H t={t} size={17}>{n}</H>
          <div style={{ fontFamily: t.fonts.display, fontSize: 26, fontWeight: t.displayWeight, color: t.colors.text, margin: "6px 0" }}>{p}</div>
          <P t={t} size={12} style={{ marginBottom: 14 }}>{d}</P>
          <Btn t={t} full kind={feat ? "primary" : "soft"}>Choose</Btn>
        </Card>
      ))}
    </div>
  );
}

/* ---- Conversion ---- */
function CMP_Matrix({ t }) {
  const rows = [["Micro-batched", true, false, true], ["Named growers", true, false, false], ["In-studio treatments", true, false, false], ["Mass produced", false, true, false]];
  const cols = ["Us", "Big brand", "Local rival"];
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ display: "grid", gridTemplateColumns: "1.6fr repeat(3, 1fr)", borderBottom: `1px solid ${t.colors.border}` }}>
        <div style={{ padding: "12px 16px" }} />
        {cols.map((c, i) => <div key={c} style={{ padding: "12px 8px", textAlign: "center", fontFamily: t.fonts.body, fontSize: 12.5, fontWeight: 600, color: i === 0 ? acc(t) : t.colors.textSoft, background: i === 0 ? t.colors.bgSoft : "transparent" }}>{c}</div>)}
      </div>
      {rows.map(([label, ...vals], r) => (
        <div key={r} style={{ display: "grid", gridTemplateColumns: "1.6fr repeat(3, 1fr)", borderBottom: r < rows.length - 1 ? `1px solid ${t.colors.border}` : "none" }}>
          <div style={{ padding: "12px 16px", fontFamily: t.fonts.body, fontSize: 13, color: t.colors.text }}>{label}</div>
          {vals.map((v, i) => <div key={i} style={{ padding: "12px 8px", display: "flex", justifyContent: "center", background: i === 0 ? t.colors.bgSoft : "transparent" }}>{v ? <Check size={16} color={acc(t)} /> : <X size={15} color={t.colors.textFaint} />}</div>)}
        </div>
      ))}
    </Card>
  );
}
function CMP_TwoCol({ t }) {
  const cols = [["The studio", [["Made in micro-batches", true], ["Traceable to a grower", true], ["Treatment room on site", true]]], ["The usual shelf", [["Made by the pallet", false], ["Mystery supply chain", false], ["No human to ask", false]]]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }} className="col2">
      {cols.map(([title, list], c) => (
        <Card t={t} key={c} style={{ border: c === 0 ? `2px solid ${acc(t)}` : `1px solid ${t.colors.border}` }}>
          <H t={t} size={17} style={{ marginBottom: 14, color: c === 0 ? acc(t) : t.colors.text }}>{title}</H>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {list.map(([txt, yes], i) => (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                {yes ? <Check size={15} color={acc(t)} style={{ flexShrink: 0, marginTop: 2 }} /> : <X size={14} color={t.colors.textFaint} style={{ flexShrink: 0, marginTop: 2 }} />}
                <span style={{ fontFamily: t.fonts.body, fontSize: 13, color: yes ? t.colors.text : t.colors.textSoft }}>{txt}</span>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}
function CMP_Highlight({ t }) {
  const points = ["Every bottle carries a batch number", "Single-origin, named-grower botanicals", "Formulated in the room we treat clients in", "Free monthly clinic for neighbors"];
  return (
    <Card t={t}>
      <Eyebrow t={t}>What only we do</Eyebrow>
      <H t={t} size={22} style={{ marginBottom: 18 }}>The difference, in four lines</H>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {points.map((p, i) => (
          <div key={i} style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <div style={{ width: 30, height: 30, borderRadius: "50%", background: acc(t), color: accTx(t), display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Check size={16} /></div>
            <span style={{ fontFamily: t.fonts.body, fontSize: 14, color: t.colors.text }}>{p}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function PB_TopBar({ t }) {
  const [show, setShow] = useState(true);
  if (!show) return <Card t={t} style={{ textAlign: "center" }}><P t={t} size={13}>Banner dismissed.</P></Card>;
  return (
    <div style={{ background: acc(t), color: accTx(t), padding: "12px 18px", borderRadius: t.radius, display: "flex", alignItems: "center", gap: 12, justifyContent: "center", position: "relative" }}>
      <Zap size={16} />
      <span style={{ fontFamily: t.fonts.body, fontSize: 13.5, fontWeight: 500 }}>Free shipping on orders over $60 this week</span>
      <button onClick={() => setShow(false)} style={{ position: "absolute", right: 12, background: "none", border: "none", color: accTx(t), cursor: "pointer", opacity: 0.8 }}><X size={16} /></button>
    </div>
  );
}
function PB_Strip({ t }) {
  return (
    <div style={{ background: t.colors.bgDeep, color: onColor(t.colors.bgDeep), padding: "10px 18px", borderRadius: t.radius, display: "flex", alignItems: "center", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
      <span style={{ fontFamily: t.fonts.body, fontSize: 13 }}>Spring sale, 15% off serums.</span>
      <span style={{ fontFamily: "monospace", fontSize: 12.5, padding: "3px 10px", borderRadius: 6, border: `1px dashed ${onColor(t.colors.bgDeep)}`, letterSpacing: "0.08em" }}>SPRING15</span>
    </div>
  );
}
function PB_Ribbon({ t }) {
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden", position: "relative" }}>
      <div style={{ position: "absolute", top: 14, left: -34, transform: "rotate(-45deg)", background: acc(t), color: accTx(t), padding: "5px 40px", fontFamily: t.fonts.body, fontSize: 11.5, fontWeight: 600, letterSpacing: "0.08em", zIndex: 1 }}>NEW</div>
      <Photo t={t} label="" h={130} style={{ borderRadius: 0, border: "none" }} />
      <div style={{ padding: 16 }}><H t={t} size={18}>Winter serum</H><P t={t} size={12.5} style={{ marginTop: 3 }}>Just dropped · 50ml · $42</P></div>
    </Card>
  );
}

function RF_Link({ t }) {
  const [copied, setCopied] = useState(false);
  return (
    <Card t={t} style={{ textAlign: "center" }}>
      <div style={{ width: 48, height: 48, borderRadius: "50%", background: t.colors.bgSoft, display: "inline-flex", alignItems: "center", justifyContent: "center", color: acc(t), marginBottom: 14 }}><Share2 size={20} /></div>
      <H t={t} size={21} style={{ marginBottom: 6 }}>Give $10, get $10</H>
      <P t={t} size={13} style={{ marginBottom: 18 }}>Share your link. When a friend's first order ships, you both get $10.</P>
      <div style={{ display: "flex", gap: 8, padding: 6, borderRadius: t.radius, border: `1px solid ${t.colors.border}`, background: t.colors.bgSoft }}>
        <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8, paddingLeft: 8, fontFamily: "monospace", fontSize: 12.5, color: t.colors.textSoft, overflow: "hidden" }}><Link2 size={14} />lumenlarch.co/r/ANA21</div>
        <Btn t={t} onClick={() => setCopied(true)} style={{ padding: "8px 14px", fontSize: 12.5 }}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}</Btn>
      </div>
    </Card>
  );
}
function RF_Email({ t }) {
  return (
    <Card t={t}>
      <Eyebrow t={t}>Refer a friend</Eyebrow>
      <H t={t} size={21} style={{ marginBottom: 6 }}>Invite by email</H>
      <P t={t} size={13} style={{ marginBottom: 16 }}>Send up to three invites at once. They get $10 off, you get $10 in credit.</P>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
        {[0, 1, 2].map((i) => <div key={i} style={{ position: "relative" }}><Mail size={15} style={{ position: "absolute", left: 12, top: 13, color: t.colors.textFaint }} /><Input t={t} placeholder={`friend${i + 1}@email.com`} style={{ paddingLeft: 34 }} /></div>)}
      </div>
      <Btn t={t} full>Send invites</Btn>
    </Card>
  );
}

/* ---- Media ---- */
function LB_Hotspots({ t }) {
  const spots = [[30, 40, "Serum · $38"], [62, 65, "Balm · $24"]];
  const [open, setOpen] = useState(0);
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ position: "relative" }}>
        <Photo t={t} label="Shoppable look" h={240} style={{ borderRadius: 0, border: "none" }} />
        {spots.map(([x, y, lab], i) => (
          <div key={i} style={{ position: "absolute", left: `${x}%`, top: `${y}%` }}>
            <button onClick={() => setOpen(i)} style={{ width: 26, height: 26, borderRadius: "50%", border: `2px solid ${accTx(t)}`, background: acc(t), color: accTx(t), cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.3)" }}><Plus size={14} /></button>
            {open === i && <div style={{ position: "absolute", top: 32, left: "50%", transform: "translateX(-50%)", whiteSpace: "nowrap", background: t.colors.surface, border: `1px solid ${t.colors.border}`, borderRadius: 8, padding: "6px 12px", fontFamily: t.fonts.body, fontSize: 12, color: t.colors.text, boxShadow: "0 4px 16px rgba(0,0,0,0.15)" }}>{lab}</div>}
          </div>
        ))}
      </div>
    </Card>
  );
}
function LB_Editorial({ t }) {
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div className="split" style={{ display: "flex" }}>
        <Photo t={t} label="The winter edit" h={220} style={{ flex: 1.3, borderRadius: 0, border: "none", minWidth: 160 }} />
        <div style={{ flex: 1, padding: 22, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <Eyebrow t={t}>Lookbook</Eyebrow>
          <H t={t} size={24} style={{ marginBottom: 10 }}>The winter edit</H>
          <P t={t} size={13} style={{ marginBottom: 16 }}>Three pieces for cold, dry months. Shot at the studio.</P>
          {["Rosehip serum · $38", "Calendula balm · $24"].map((x) => <div key={x} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderTop: `1px solid ${t.colors.border}`, fontFamily: t.fonts.body, fontSize: 13, color: t.colors.text }}>{x}<ShoppingCart size={15} color={acc(t)} /></div>)}
        </div>
      </div>
    </Card>
  );
}
function LB_Grid({ t }) {
  const looks = [["Morning", 42], ["Evening", 38], ["Weekly", 28], ["Travel", 54]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 12 }} className="col2">
      {looks.map(([n, p], i) => (
        <div key={i} style={{ position: "relative", borderRadius: t.radius, overflow: "hidden", border: `1px solid ${t.colors.border}` }}>
          <Photo t={t} label="" h={140} style={{ borderRadius: 0, border: "none" }} />
          <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: 12, background: "linear-gradient(transparent, rgba(0,0,0,0.6))", display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
            <span style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 13, color: "#fff" }}>{n}</span>
            <span style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: accTx(t), background: acc(t), padding: "3px 8px", borderRadius: 999 }}>${p}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function SF_Grid({ t }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}><Instagram size={18} color={acc(t)} /><H t={t} size={18}>@lumenlarch</H></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6 }}>
        {Array.from({ length: 9 }).map((_, i) => <Photo t={t} key={i} label="" h={80} style={{ borderRadius: 4 }} />)}
      </div>
    </div>
  );
}
function SF_Masonry({ t }) {
  const hs = [120, 80, 100, 90, 130, 70];
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}><Instagram size={18} color={acc(t)} /><H t={t} size={18}>Latest from the studio</H></div>
      <div style={{ columnCount: 3, columnGap: 8 }}>
        {hs.map((h, i) => <div key={i} style={{ breakInside: "avoid", marginBottom: 8 }}><Photo t={t} label="" h={h} style={{ borderRadius: 6 }} /></div>)}
      </div>
    </div>
  );
}

/* ---- Trust ---- */
function CR_Row({ t }) {
  const seals = [[Leaf, "Organic"], [BadgeCheck, "Cruelty-free"], [Shield, "Dermatologist-tested"], [Award, "B-Corp"]];
  return (
    <Card t={t}>
      <div style={{ display: "flex", justifyContent: "space-around", flexWrap: "wrap", gap: 16 }}>
        {seals.map(([Ic, l], i) => (
          <div key={i} style={{ textAlign: "center" }}>
            <div style={{ width: 48, height: 48, borderRadius: "50%", border: `1px solid ${t.colors.border}`, display: "flex", alignItems: "center", justifyContent: "center", color: acc(t), margin: "0 auto 8px" }}><Ic size={22} /></div>
            <div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.textSoft }}>{l}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}
function CR_Grid({ t }) {
  const seals = [[Leaf, "Certified organic", "USDA"], [BadgeCheck, "Cruelty-free", "Leaping Bunny"], [Shield, "Dermatologist-tested", "Independent lab"], [Award, "B-Corporation", "Since 2022"]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 12 }} className="col2">
      {seals.map(([Ic, h, s], i) => (
        <Card t={t} key={i} style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ width: 40, height: 40, borderRadius: t.radius, background: t.colors.bgSoft, display: "flex", alignItems: "center", justifyContent: "center", color: acc(t), flexShrink: 0 }}><Ic size={20} /></div>
          <div><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 13, color: t.colors.text }}>{h}</div><div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.textSoft }}>{s}</div></div>
        </Card>
      ))}
    </div>
  );
}

function AW_List({ t }) {
  const aw = [["Best Indie Skincare", "Beauty Edit", "2024"], ["Sustainability award", "Local Makers", "2023"], ["Editor's pick", "Kinfolk", "2023"]];
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      {aw.map(([n, src, yr], i) => (
        <div key={i} style={{ display: "flex", gap: 14, alignItems: "center", padding: "14px 18px", borderBottom: i < aw.length - 1 ? `1px solid ${t.colors.border}` : "none" }}>
          <Medal size={22} color={acc(t)} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 14, color: t.colors.text }}>{n}</div><div style={{ fontFamily: t.fonts.body, fontSize: 12, color: t.colors.textSoft }}>{src}</div></div>
          <span style={{ fontFamily: t.fonts.display, fontSize: 16, color: t.colors.textFaint }}>{yr}</span>
        </div>
      ))}
    </Card>
  );
}
function AW_Wall({ t }) {
  const aw = ["Best Indie Skincare 2024", "Sustainability 2023", "Editor's Pick", "Top 50 Makers"];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 12 }} className="col2">
      {aw.map((a, i) => (
        <Card t={t} key={i} style={{ textAlign: "center" }}>
          <Award size={26} color={acc(t)} style={{ marginBottom: 10 }} />
          <P t={t} size={13} style={{ color: t.colors.text, fontWeight: 600 }}>{a}</P>
        </Card>
      ))}
    </div>
  );
}

function GT_Cards({ t }) {
  const g = [[Truck, "Free returns", "30 days, no questions."], [Shield, "Made to last", "Dated freshness guarantee."], [Heart, "Loved or refunded", "We'll make it right."]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12 }} className="col2">
      {g.map(([Ic, h, s], i) => (
        <Card t={t} key={i} style={{ textAlign: "center" }}>
          <div style={{ color: acc(t), marginBottom: 10, display: "flex", justifyContent: "center" }}><Ic size={22} /></div>
          <H t={t} size={15}>{h}</H>
          <P t={t} size={12} style={{ marginTop: 4 }}>{s}</P>
        </Card>
      ))}
    </div>
  );
}
function GT_Single({ t }) {
  return (
    <Card t={t} style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ width: 64, height: 64, borderRadius: "50%", background: t.colors.bgSoft, display: "flex", alignItems: "center", justifyContent: "center", color: acc(t), flexShrink: 0 }}><Shield size={28} /></div>
      <div style={{ flex: 1, minWidth: 200 }}>
        <H t={t} size={22} style={{ marginBottom: 6 }}>Our promise</H>
        <P t={t} size={13.5}>If a product doesn't agree with your skin, return it opened or not within 60 days for a full refund. We pour by hand and we stand behind every bottle.</P>
      </div>
    </Card>
  );
}

/* ---- Utility ---- */
function QZ_Steps({ t }) {
  const qs = [["What's your skin like?", ["Dry", "Oily", "Combination"]], ["Main concern?", ["Dullness", "Redness", "Fine lines"]], ["Routine size?", ["Minimal", "The works"]]];
  const [step, setStep] = useState(0);
  const done = step >= qs.length;
  return (
    <Card t={t}>
      {!done ? (
        <>
          <div style={{ display: "flex", gap: 6, marginBottom: 18 }}>{qs.map((_, i) => <div key={i} style={{ flex: 1, height: 4, borderRadius: 999, background: i <= step ? acc(t) : t.colors.border }} />)}</div>
          <H t={t} size={20} style={{ marginBottom: 16 }}>{qs[step][0]}</H>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {qs[step][1].map((o) => (
              <button key={o} onClick={() => setStep((s) => s + 1)} style={{ textAlign: "left", padding: "13px 16px", borderRadius: t.radius, border: `1px solid ${t.colors.border}`, background: "transparent", cursor: "pointer", fontFamily: t.fonts.body, fontSize: 14, color: t.colors.text, display: "flex", justifyContent: "space-between", alignItems: "center" }}>{o}<ArrowRight size={15} color={acc(t)} /></button>
            ))}
          </div>
        </>
      ) : (
        <div style={{ textAlign: "center" }}>
          <Sparkles size={28} color={acc(t)} style={{ marginBottom: 12 }} />
          <H t={t} size={22} style={{ marginBottom: 8 }}>Your match: Rosehip serum</H>
          <P t={t} size={13} style={{ marginBottom: 18 }}>Based on your answers, start here.</P>
          <Btn t={t} full onClick={() => setStep(0)}>Shop it · Retake</Btn>
        </div>
      )}
    </Card>
  );
}
function QZ_Single({ t }) {
  const [c, setC] = useState("Dry");
  const recs = { Dry: "Rosehip serum", Oily: "Clay mask", Sensitive: "Calendula balm" };
  return (
    <Card t={t}>
      <Eyebrow t={t}>Find your match</Eyebrow>
      <H t={t} size={20} style={{ marginBottom: 16 }}>My skin tends to be...</H>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>{Object.keys(recs).map((x) => <Chip t={t} key={x} active={c === x} onClick={() => setC(x)}>{x}</Chip>)}</div>
      <div style={{ padding: 16, borderRadius: t.radius, background: t.colors.bgSoft, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div><div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.textSoft }}>We'd start you with</div><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 15, color: t.colors.text }}>{recs[c]}</div></div>
        <Btn t={t} style={{ padding: "8px 14px", fontSize: 13 }}>Shop</Btn>
      </div>
    </Card>
  );
}
function QZ_Result({ t }) {
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ padding: 22, textAlign: "center", background: t.colors.bgSoft, borderBottom: `1px solid ${t.colors.border}` }}>
        <Sparkles size={26} color={acc(t)} style={{ marginBottom: 8 }} />
        <P t={t} size={12} style={{ marginBottom: 4 }}>Your routine</P>
        <H t={t} size={22}>The Calm Set</H>
      </div>
      <div style={{ padding: 16 }}>
        {[["Cleanse", "Oat milk wash"], ["Treat", "Rosehip serum"], ["Seal", "Calendula balm"]].map(([step, prod], i) => (
          <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", padding: "10px 0", borderBottom: i < 2 ? `1px solid ${t.colors.border}` : "none" }}>
            <span style={{ width: 26, height: 26, borderRadius: "50%", background: acc(t), color: accTx(t), display: "flex", alignItems: "center", justifyContent: "center", fontFamily: t.fonts.body, fontSize: 12, fontWeight: 600, flexShrink: 0 }}>{i + 1}</span>
            <div style={{ flex: 1 }}><div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.textSoft }}>{step}</div><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 13.5, color: t.colors.text }}>{prod}</div></div>
          </div>
        ))}
        <Btn t={t} full style={{ marginTop: 14 }}>Add the set · $84</Btn>
      </div>
    </Card>
  );
}

function SZ_Table({ t }) {
  const rows = [["Travel", "15ml", "2 weeks"], ["Standard", "50ml", "2 months"], ["Value", "100ml", "4 months"]];
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ padding: "14px 18px", borderBottom: `1px solid ${t.colors.border}`, display: "flex", alignItems: "center", gap: 8 }}><Ruler size={16} color={acc(t)} /><H t={t} size={18}>Size guide</H></div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.4fr", padding: "10px 18px", borderBottom: `1px solid ${t.colors.border}`, background: t.colors.bgSoft }}>
        {["Size", "Volume", "Lasts"].map((h) => <span key={h} style={{ fontFamily: t.fonts.body, fontSize: 11.5, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: t.colors.textFaint }}>{h}</span>)}
      </div>
      {rows.map((r, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.4fr", padding: "12px 18px", borderBottom: i < rows.length - 1 ? `1px solid ${t.colors.border}` : "none" }}>
          {r.map((c, k) => <span key={k} style={{ fontFamily: t.fonts.body, fontSize: 13.5, color: k === 0 ? t.colors.text : t.colors.textSoft, fontWeight: k === 0 ? 600 : 400 }}>{c}</span>)}
        </div>
      ))}
    </Card>
  );
}
function SZ_Selector({ t }) {
  const sizes = [["15ml", "Travel"], ["50ml", "Standard"], ["100ml", "Value"]];
  const [s, setS] = useState(1);
  return (
    <Card t={t}>
      <H t={t} size={20} style={{ marginBottom: 16 }}>Choose your size</H>
      <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
        {sizes.map(([v, l], i) => (
          <button key={i} onClick={() => setS(i)} style={{ flex: 1, padding: "16px 8px", borderRadius: t.radius, border: `1px solid ${s === i ? acc(t) : t.colors.border}`, background: s === i ? t.colors.bgSoft : "transparent", cursor: "pointer", textAlign: "center" }}>
            <div style={{ fontFamily: t.fonts.display, fontSize: 20, fontWeight: t.displayWeight, color: s === i ? acc(t) : t.colors.text }}>{v}</div>
            <div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.textSoft, marginTop: 2 }}>{l}</div>
          </button>
        ))}
      </div>
      <div style={{ padding: 12, borderRadius: t.radius, background: t.colors.bgSoft, fontFamily: t.fonts.body, fontSize: 12.5, color: t.colors.textSoft, marginBottom: 14 }}>The {sizes[s][1].toLowerCase()} size lasts roughly {["2 weeks", "2 months", "4 months"][s]} with daily use.</div>
      <Btn t={t} full>Add {sizes[s][0]} to bag</Btn>
    </Card>
  );
}

function AC_Overview({ t }) {
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ padding: 18, borderBottom: `1px solid ${t.colors.border}`, display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 44, height: 44, borderRadius: "50%", background: acc(t), color: accTx(t), display: "flex", alignItems: "center", justifyContent: "center" }}><User size={20} /></div>
        <div><H t={t} size={18}>Hi, Ana</H><P t={t} size={12}>Atelier member · since 2021</P></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)" }}>
        {[["Orders", "14"], ["Credit", "$30"], ["Next visit", "Jun 28"]].map(([l, v], i) => (
          <div key={i} style={{ padding: 16, textAlign: "center", borderRight: i < 2 ? `1px solid ${t.colors.border}` : "none" }}>
            <div style={{ fontFamily: t.fonts.display, fontSize: 22, fontWeight: t.displayWeight, color: t.colors.text }}>{v}</div>
            <div style={{ fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.textSoft }}>{l}</div>
          </div>
        ))}
      </div>
      <div style={{ padding: 14, borderTop: `1px solid ${t.colors.border}` }}><Btn t={t} kind="soft" full>Manage account</Btn></div>
    </Card>
  );
}
function AC_Bookings({ t }) {
  const bk = [["Signature facial", "Thu Jun 26, 10:30", "Confirmed"], ["Formulation consult", "Tue Jul 8, 14:00", "Pending"]];
  return (
    <Card t={t} pad={0} style={{ overflow: "hidden" }}>
      <div style={{ padding: "16px 18px", borderBottom: `1px solid ${t.colors.border}`, display: "flex", alignItems: "center", gap: 8 }}><Calendar size={16} color={acc(t)} /><H t={t} size={18}>My bookings</H></div>
      {bk.map(([n, when, st], i) => (
        <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 18px", borderBottom: i < bk.length - 1 ? `1px solid ${t.colors.border}` : "none" }}>
          <div><div style={{ fontFamily: t.fonts.body, fontWeight: 600, fontSize: 13.5, color: t.colors.text }}>{n}</div><div style={{ fontFamily: t.fonts.body, fontSize: 12, color: t.colors.textSoft }}>{when}</div></div>
          <span style={{ fontFamily: t.fonts.body, fontSize: 11, fontWeight: 600, padding: "4px 10px", borderRadius: 999, color: st === "Confirmed" ? accTx(t) : t.colors.text, background: st === "Confirmed" ? acc(t) : t.colors.bgSoft, border: st === "Confirmed" ? "none" : `1px solid ${t.colors.border}` }}>{st}</span>
        </div>
      ))}
    </Card>
  );
}

function LG_Dropdown({ t }) {
  const opts = [["English", "USD $"], ["Español", "EUR €"], ["Français", "EUR €"]];
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  return (
    <Card t={t} style={{ maxWidth: 320, margin: "0 auto" }}>
      <P t={t} size={12.5} style={{ marginBottom: 8 }}>Region &amp; currency</P>
      <div style={{ position: "relative" }}>
        <button onClick={() => setOpen((o) => !o)} style={{ width: "100%", padding: "12px 14px", borderRadius: t.radius, border: `1px solid ${t.colors.border}`, background: t.colors.surface, cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: t.fonts.body, fontSize: 14, color: t.colors.text }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}><Globe size={15} color={acc(t)} />{opts[sel][0]} · {opts[sel][1]}</span>
          {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
        {open && (
          <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, background: t.colors.surface, border: `1px solid ${t.colors.border}`, borderRadius: t.radius, overflow: "hidden", zIndex: 2, boxShadow: "0 8px 24px rgba(0,0,0,0.12)" }}>
            {opts.map(([l, c], i) => (
              <button key={i} onClick={() => { setSel(i); setOpen(false); }} style={{ width: "100%", textAlign: "left", padding: "11px 14px", border: "none", borderBottom: i < opts.length - 1 ? `1px solid ${t.colors.border}` : "none", background: sel === i ? t.colors.bgSoft : "transparent", cursor: "pointer", fontFamily: t.fonts.body, fontSize: 13.5, color: t.colors.text, display: "flex", justifyContent: "space-between" }}>{l} · {c}{sel === i && <Check size={15} color={acc(t)} />}</button>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
function LG_Toggle({ t }) {
  const [lang, setLang] = useState("EN");
  const [cur, setCur] = useState("USD");
  const seg = (val, setter, opts) => (
    <div style={{ display: "flex", background: t.colors.bgSoft, borderRadius: t.btnRadius === "999px" ? 999 : t.radius, padding: 3, border: `1px solid ${t.colors.border}` }}>
      {opts.map((o) => <button key={o} onClick={() => setter(o)} style={{ padding: "7px 14px", borderRadius: t.btnRadius === "999px" ? 999 : t.radius, border: "none", cursor: "pointer", background: val === o ? acc(t) : "transparent", color: val === o ? accTx(t) : t.colors.textSoft, fontFamily: t.fonts.body, fontSize: 12.5, fontWeight: val === o ? 600 : 400 }}>{o}</button>)}
    </div>
  );
  return (
    <Card t={t} style={{ display: "flex", gap: 24, justifyContent: "center", flexWrap: "wrap" }}>
      <div style={{ textAlign: "center" }}><P t={t} size={11.5} style={{ marginBottom: 8 }}>Language</P>{seg(lang, setLang, ["EN", "ES", "FR"])}</div>
      <div style={{ textAlign: "center" }}><P t={t} size={11.5} style={{ marginBottom: 8 }}>Currency</P>{seg(cur, setCur, ["USD", "EUR", "GBP"])}</div>
    </Card>
  );
}

const LIBRARY = [
  { cat: "Lead Capture", items: [
    { slug: "contact", name: "Contact form", desc: "Inbound message capture.", variants: [{ id: "simple", label: "Simple", C: CF_Simple }, { id: "split", label: "Split + info", C: CF_Split }] },
    { slug: "intake", name: "Client intake", desc: "Qualify new clients.", variants: [{ id: "single", label: "Single screen", C: INT_Single }, { id: "wizard", label: "Step wizard", C: INT_Wizard }] },
    { slug: "scheduler", name: "Appointment scheduler", desc: "Book a service and time.", variants: [{ id: "service", label: "Service + time", C: SCH_ServiceTime }, { id: "calendar", label: "Calendar grid", C: SCH_Calendar }] },
    { slug: "quote", name: "Quote / estimate", desc: "Bespoke pricing request.", variants: [{ id: "short", label: "Short form", C: QT_Short }, { id: "builder", label: "Builder", C: QT_Builder }] },
    { slug: "callback", name: "Callback request", desc: "Ask for a phone call.", variants: [{ id: "inline", label: "Inline", C: CB_Inline }, { id: "card", label: "Card", C: CB_Card }] },
    { slug: "newsletter", name: "Newsletter capture", desc: "Grow the email list.", variants: [{ id: "bar", label: "Inline bar", C: NL_Bar }, { id: "card", label: "Card", C: NL_Card }] },
    { slug: "feedback", name: "Feedback / rating", desc: "Capture satisfaction.", variants: [{ id: "stars", label: "Stars", C: FB_Stars }, { id: "nps", label: "NPS scale", C: FB_NPS }, { id: "emoji", label: "Emoji", C: FB_Emoji }] },
    { slug: "waitlist", name: "Waitlist / early access", desc: "Reserve a place.", variants: [{ id: "inline", label: "Inline", C: WL_Inline }, { id: "card", label: "Card", C: WL_Card }] },
  ]},
  { cat: "Commerce", items: [
    { slug: "products", name: "Product grid", desc: "Shoppable catalog block.", variants: [{ id: "uniform", label: "Uniform", C: PG_Uniform }, { id: "editorial", label: "Editorial", C: PG_Editorial }] },
    { slug: "configurator", name: "Product configurator", desc: "Pick options, build a SKU.", variants: [{ id: "chips", label: "Chips", C: CFG_Chips }, { id: "accordion", label: "Accordion", C: CFG_Accordion }, { id: "preview", label: "Live preview", C: CFG_Preview }] },
    { slug: "checkout", name: "Cart & checkout", desc: "Bag summary to payment.", variants: [{ id: "drawer", label: "Bag summary", C: CK_Drawer }, { id: "express", label: "Express", C: CK_Express }] },
    { slug: "download", name: "Digital download", desc: "Deliver digital goods.", variants: [{ id: "license", label: "License card", C: DL_License }, { id: "unlock", label: "Unlock after pay", C: DL_Unlock }] },
    { slug: "donation", name: "Donation widget", desc: "Community giving.", variants: [{ id: "tiered", label: "Tiered amounts", C: DN_Tiered }, { id: "goal", label: "Goal progress", C: DN_Goal }] },
    { slug: "wishlist", name: "Wishlist / favorites", desc: "Save for later.", variants: [{ id: "grid", label: "Grid", C: WI_Grid }, { id: "drawer", label: "Drawer list", C: WI_Drawer }] },
    { slug: "giftcard", name: "Gift card", desc: "Sell a gift card.", variants: [{ id: "amount", label: "Amount", C: GC_Amount }, { id: "design", label: "Design picker", C: GC_Design }] },
    { slug: "bundle", name: "Bundle / kit builder", desc: "Group products to save.", variants: [{ id: "pick3", label: "Pick any 3", C: BD_Pick3 }, { id: "tiers", label: "Kit tiers", C: BD_Tiers }] },
  ]},
  { cat: "Conversion", items: [
    { slug: "pricing", name: "Membership pricing", desc: "Plan comparison.", variants: [{ id: "tiers", label: "Tiers", C: PR_Tiers }, { id: "toggle", label: "Monthly / annual", C: PR_Toggle }] },
    { slug: "order", name: "Order tracking", desc: "Post-purchase status.", variants: [{ id: "stepper", label: "Stepper", C: OT_Stepper }, { id: "status", label: "Status card", C: OT_Status }] },
    { slug: "reservation", name: "Reservation / deposit", desc: "Hold a slot or table.", variants: [{ id: "party", label: "Party + day", C: RV_Party }, { id: "deposit", label: "Deposit hold", C: RV_Deposit }] },
    { slug: "countdown", name: "Countdown timer", desc: "Drops, launches, events.", variants: [{ id: "banner", label: "Banner", C: CD_Banner }, { id: "inline", label: "Inline ticker", C: CD_Inline }, { id: "rsvp", label: "RSVP", C: CD_RSVP }] },
    { slug: "comparison", name: "Comparison table", desc: "Us vs the alternatives.", variants: [{ id: "matrix", label: "Matrix", C: CMP_Matrix }, { id: "twocol", label: "Two column", C: CMP_TwoCol }, { id: "highlight", label: "Highlight", C: CMP_Highlight }] },
    { slug: "promo", name: "Promo / announcement", desc: "Drive a timely action.", variants: [{ id: "topbar", label: "Top bar", C: PB_TopBar }, { id: "strip", label: "Code strip", C: PB_Strip }, { id: "ribbon", label: "Ribbon", C: PB_Ribbon }] },
    { slug: "referral", name: "Referral / invite", desc: "Give $10, get $10.", variants: [{ id: "link", label: "Share link", C: RF_Link }, { id: "email", label: "Email invite", C: RF_Email }] },
  ]},
  { cat: "Media", items: [
    { slug: "audio", name: "Audio player", desc: "Meditations, podcast.", variants: [{ id: "mini", label: "Mini", C: AP_Mini }, { id: "wave", label: "Full + waveform", C: AP_Wave }] },
    { slug: "video", name: "Video player", desc: "Brand film, reels.", variants: [{ id: "hero", label: "Hero", C: VID_Hero }, { id: "modal", label: "Modal", C: VID_Modal }, { id: "inline", label: "Inline tabs", C: VID_Inline }] },
    { slug: "podcast", name: "Podcast library", desc: "Episode browsing.", variants: [{ id: "list", label: "Episode list", C: POD_List }, { id: "featured", label: "Featured + grid", C: POD_Featured }] },
    { slug: "gallery", name: "Image gallery", desc: "Studio imagery.", variants: [{ id: "grid", label: "Grid", C: GAL_Grid }, { id: "carousel", label: "Carousel", C: GAL_Carousel }] },
    { slug: "portfolio", name: "Portfolio / work", desc: "Case studies, projects.", variants: [{ id: "grid", label: "Grid", C: PF_Grid }, { id: "filter", label: "Filterable", C: PF_Filter }, { id: "featured", label: "Featured", C: PF_Featured }] },
    { slug: "lookbook", name: "Lookbook / shoppable", desc: "Shop the imagery.", variants: [{ id: "hotspots", label: "Hotspots", C: LB_Hotspots }, { id: "editorial", label: "Editorial", C: LB_Editorial }, { id: "grid", label: "Grid", C: LB_Grid }] },
    { slug: "social", name: "Social feed", desc: "Instagram-style grid.", variants: [{ id: "grid", label: "Grid", C: SF_Grid }, { id: "masonry", label: "Masonry", C: SF_Masonry }] },
  ]},
  { cat: "Trust", items: [
    { slug: "testimonials", name: "Testimonials", desc: "Social proof.", variants: [{ id: "slider", label: "Slider", C: TS_Slider }, { id: "wall", label: "Wall", C: TS_Wall }] },
    { slug: "team", name: "Team directory", desc: "The people behind it.", variants: [{ id: "grid", label: "Grid", C: TM_Grid }, { id: "detail", label: "Detail", C: TM_Detail }] },
    { slug: "stats", name: "Stats band", desc: "Numbers that build trust.", variants: [{ id: "counters", label: "Counters", C: ST_Counters }, { id: "icons", label: "Icon stats", C: ST_Icons }] },
    { slug: "press", name: "Press / logo wall", desc: "As-seen-in credibility.", variants: [{ id: "row", label: "Row", C: PW_Row }, { id: "marquee", label: "Marquee", C: PW_Marquee }] },
    { slug: "beforeafter", name: "Before / after", desc: "Show the result.", variants: [{ id: "drag", label: "Drag slider", C: BA_Drag }, { id: "toggle", label: "Toggle", C: BA_Toggle }] },
    { slug: "certifications", name: "Certifications / badges", desc: "Trust seals.", variants: [{ id: "row", label: "Row", C: CR_Row }, { id: "grid", label: "Grid", C: CR_Grid }] },
    { slug: "awards", name: "Awards / recognition", desc: "Press and accolades.", variants: [{ id: "list", label: "List", C: AW_List }, { id: "wall", label: "Wall", C: AW_Wall }] },
    { slug: "guarantee", name: "Guarantee / promise", desc: "Reduce purchase risk.", variants: [{ id: "cards", label: "Cards", C: GT_Cards }, { id: "single", label: "Single", C: GT_Single }] },
  ]},
  { cat: "Utility", items: [
    { slug: "locator", name: "Store locator / map", desc: "Where to find us.", variants: [{ id: "single", label: "Single", C: LOC_Single }, { id: "multi", label: "Multi-location", C: LOC_Multi }] },
    { slug: "calculator", name: "Cost calculator", desc: "Membership math.", variants: [{ id: "simple", label: "Simple", C: CALC_Simple }, { id: "detailed", label: "Detailed", C: CALC_Detailed }] },
    { slug: "faq", name: "FAQ", desc: "Answer the obvious.", variants: [{ id: "accordion", label: "Accordion", C: FAQ_Accordion }, { id: "categorized", label: "Categorized", C: FAQ_Categorized }] },
    { slug: "search", name: "Search & filter", desc: "Faceted product search.", variants: [{ id: "sidebar", label: "Sidebar facets", C: FS_Sidebar }, { id: "topbar", label: "Top bar", C: FS_TopBar }, { id: "chips", label: "Chips", C: FS_Chips }] },
    { slug: "livechat", name: "Live chat", desc: "Inquiry launcher.", variants: [{ id: "bubble", label: "Bubble", C: LC_Bubble }, { id: "docked", label: "Docked", C: LC_Docked }] },
    { slug: "hours", name: "Hours & availability", desc: "When you're open.", variants: [{ id: "week", label: "Week grid", C: HR_Week }, { id: "today", label: "Today status", C: HR_Today }] },
    { slug: "process", name: "Process / steps", desc: "Explain how it works.", variants: [{ id: "vertical", label: "Vertical", C: PR_Vertical }, { id: "horizontal", label: "Horizontal", C: PR_Horizontal }] },
    { slug: "cookie", name: "Cookie consent", desc: "Privacy compliance.", variants: [{ id: "bar", label: "Bar", C: CC_Bar }, { id: "modal", label: "Modal", C: CC_Modal }] },
    { slug: "quiz", name: "Product finder quiz", desc: "Guide to a recommendation.", variants: [{ id: "steps", label: "Multi-step", C: QZ_Steps }, { id: "single", label: "Single question", C: QZ_Single }, { id: "result", label: "Result", C: QZ_Result }] },
    { slug: "sizeguide", name: "Size / fit guide", desc: "Help pick the right size.", variants: [{ id: "table", label: "Table", C: SZ_Table }, { id: "selector", label: "Selector", C: SZ_Selector }] },
    { slug: "account", name: "Account dashboard", desc: "Logged-in home.", variants: [{ id: "overview", label: "Overview", C: AC_Overview }, { id: "bookings", label: "Bookings", C: AC_Bookings }] },
    { slug: "language", name: "Language / currency", desc: "Region switcher.", variants: [{ id: "dropdown", label: "Dropdown", C: LG_Dropdown }, { id: "toggle", label: "Toggle", C: LG_Toggle }] },
  ]},
];
const FLAT = LIBRARY.flatMap((g) => g.items);

/* ============================================================
   COMPONENT LIBRARY — CONTROL CHROME
   The component list + variant switcher live in the chassis UI
   (dark control surface), NOT inside the themed viewport. Only the
   accent color is borrowed from the active theme for active states,
   exactly like the rest of the toolbar.
   ============================================================ */
function ComponentSidebar({ t, UI, active, setActive, setVariant, selections }) {
  const [query, setQuery] = useState("");
  const comp = FLAT.find((c) => c.slug === active) || FLAT[0];
  const filtered = LIBRARY
    .map((g) => ({ ...g, items: g.items.filter((it) => it.name.toLowerCase().includes(query.toLowerCase())) }))
    .filter((g) => g.items.length);
  return (
    <aside className="lib-pane" style={{ width: 244, flexShrink: 0, background: UI.panel, borderRight: `1px solid ${UI.line}`, display: "flex", flexDirection: "column", alignSelf: "stretch", minHeight: 0 }}>
      <div style={{ padding: 12, borderBottom: `1px solid ${UI.line}` }}>
        <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: UI.txSoft, marginBottom: 10 }}>Components</div>
        <div style={{ position: "relative" }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: 9, color: UI.txSoft }} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" style={{ width: "100%", padding: "8px 10px 8px 30px", borderRadius: 8, border: `1px solid ${UI.line}`, background: UI.panel2, color: UI.tx, fontFamily: "inherit", fontSize: 12.5, outline: "none", boxSizing: "border-box" }} />
        </div>
      </div>
      <div style={{ overflowY: "auto", flex: 1, padding: "6px 0", minHeight: 0 }}>
        {filtered.map((g) => (
          <div key={g.cat} style={{ marginBottom: 4 }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: UI.txSoft, opacity: 0.65, padding: "10px 14px 4px" }}>{g.cat}</div>
            {g.items.map((it) => {
              const on = it.slug === comp.slug;
              const has = selections[it.slug];
              return (
                <button key={it.slug} onClick={() => { setActive(it.slug); setVariant(it.variants[0].id); }} style={{
                  width: "100%", textAlign: "left", padding: "9px 14px", border: "none", cursor: "pointer",
                  background: on ? "rgba(255,255,255,0.06)" : "transparent",
                  borderLeft: `2px solid ${on ? acc(t) : "transparent"}`,
                  display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6,
                }}>
                  <span style={{ fontFamily: "inherit", fontSize: 13, fontWeight: on ? 600 : 400, color: on ? UI.tx : UI.txSoft }}>{it.name}</span>
                  {has && <Star size={12} fill={acc(t)} color={acc(t)} />}
                </button>
              );
            })}
          </div>
        ))}
        {filtered.length === 0 && <div style={{ padding: 18, fontSize: 12, color: UI.txSoft, textAlign: "center" }}>No matches.</div>}
      </div>
      <div style={{ padding: "10px 14px", borderTop: `1px solid ${UI.line}`, fontSize: 11, color: UI.txSoft }}>{FLAT.length} components · {FLAT.reduce((n, c) => n + c.variants.length, 0)} variants</div>
    </aside>
  );
}

function VariantBar({ t, UI, comp, v, setVariant, pinned, togglePin }) {
  return (
    <div style={{ padding: "12px 18px", borderBottom: `1px solid ${UI.line}`, background: UI.panel, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
      <div>
        <div style={{ fontSize: 14, fontWeight: 600, color: UI.tx }}>{comp.name}</div>
        <div style={{ fontSize: 12, color: UI.txSoft }}>{comp.desc}</div>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ display: "flex", background: UI.panel2, borderRadius: 9, padding: 3, border: `1px solid ${UI.line}` }}>
          {comp.variants.map((vr) => (
            <button key={vr.id} onClick={() => setVariant(vr.id)} style={{ padding: "7px 14px", borderRadius: 6, border: "none", cursor: "pointer", background: vr.id === v.id ? acc(t) : "transparent", color: vr.id === v.id ? accTx(t) : UI.txSoft, fontFamily: "inherit", fontSize: 12.5, fontWeight: vr.id === v.id ? 600 : 500 }}>{vr.label}</button>
          ))}
        </div>
        <button onClick={togglePin} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, cursor: "pointer", border: `1px solid ${pinned ? acc(t) : UI.line}`, background: pinned ? acc(t) : UI.panel2, color: pinned ? accTx(t) : UI.tx, fontFamily: "inherit", fontSize: 12.5, fontWeight: 500 }}>{pinned ? <><Check size={14} /> Selected</> : <><Plus size={14} /> Use this variant</>}</button>
      </div>
    </div>
  );
}

/* ============================================================
   ROOT APP — chassis
   ============================================================ */
export default function App() {
  const [mode, setMode] = useState("site"); // 'site' | 'library'
  const [template, setTemplate] = useState("meridian");
  const [page, setPage] = useState("home");
  const [viewport, setViewport] = useState("desktop");
  const [orientation, setOrientation] = useState("portrait");
  const [optionsOpen, setOptionsOpen] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingEdits, setPendingEdits] = useState({});
  const [customVariants, setCustomVariants] = useState({});
  const [variantCounter, setVariantCounter] = useState(1);

  // library state
  const [active, setActive] = useState("contact");
  const [variant, setVariant] = useState("simple");
  const [selections, setSelections] = useState({});
  const [selOpen, setSelOpen] = useState(false);

  const allTemplates = { ...TEMPLATES, ...customVariants };
  const t = useMemo(() => {
    const base = allTemplates[template] || TEMPLATES.meridian;
    const edits = pendingEdits[template] || {};
    return Object.keys(edits).length ? { ...base, colors: { ...base.colors, ...edits } } : base;
  }, [template, pendingEdits, customVariants]);

  const hasEdits = Object.keys(pendingEdits[template] || {}).length > 0;
  const previewWidth = viewport === "desktop" ? "100%"
    : viewport === "tablet" && orientation === "landscape" ? 1024
    : viewport === "tablet" ? 768
    : viewport === "mobile" && orientation === "landscape" ? 667 : 390;

  // active library component
  const comp = FLAT.find((c) => c.slug === active) || FLAT[0];
  const v = comp.variants.find((x) => x.id === variant) || comp.variants[0];
  const Cmp = v.C;
  const pinned = selections[comp.slug] === v.id;
  const togglePin = () => setSelections((s) => { const n = { ...s }; if (pinned) delete n[comp.slug]; else n[comp.slug] = v.id; return n; });

  const saveVariant = () => {
    const slug = `${template}-v${variantCounter}`;
    const base = allTemplates[template];
    setCustomVariants((p) => ({ ...p, [slug]: { ...base, name: `${base.name} (custom)`, isCustom: true, colors: { ...base.colors, ...(pendingEdits[template] || {}) } } }));
    setVariantCounter((c) => c + 1);
    setPendingEdits((p) => ({ ...p, [template]: {} }));
    setTemplate(slug);
  };
  const editToken = (tok, val) => setPendingEdits((p) => ({ ...p, [template]: { ...(p[template] || {}), [tok]: val } }));

  const UI = {
    bg: "#0c0c0d", panel: "#161618", panel2: "#1e1e21", line: "rgba(255,255,255,0.1)",
    tx: "#e8e8ea", txSoft: "rgba(232,232,234,0.55)",
  };

  return (
    <div style={{ fontFamily: '"Outfit", system-ui, sans-serif', background: UI.bg, minHeight: "100vh", color: UI.tx }}>
      <style>{FONT_IMPORT + `
        * { box-sizing: border-box; }
        .tf { container-type: inline-size; }
        .grid-auto { display:grid; gap:16px; grid-template-columns: repeat(auto-fill, minmax(200px,1fr)); }
        input[type=range]{ height: 4px; }
        @keyframes marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        .lib-pane::-webkit-scrollbar { width: 8px; }
        @container (max-width: 720px){
          .split{ flex-direction:column !important; }
          .col2{ grid-template-columns:1fr 1fr !important; }
          .hide-sm{ display:none !important; }
        }
        @container (max-width: 460px){
          .grid-auto{ grid-template-columns:1fr 1fr; }
          .col2{ grid-template-columns:1fr !important; }
        }
      `}</style>

      {/* TOOLBAR */}
      <div style={{ position: "sticky", top: 0, zIndex: 40, background: UI.panel, borderBottom: `1px solid ${UI.line}` }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 18px", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: "0.01em" }}>Lumen &amp; Larch</div>
              <div style={{ fontSize: 11, color: UI.txSoft }}>Redesign POC · sample</div>
            </div>
            {/* MODE TABS */}
            <div style={{ display: "flex", background: UI.panel2, borderRadius: 10, padding: 3, border: `1px solid ${UI.line}` }}>
              {[["site", "Site Preview", Layers], ["library", "Component Library", CompIcon]].map(([m, label, Ic]) => (
                <button key={m} onClick={() => setMode(m)} style={{
                  display: "flex", alignItems: "center", gap: 7, padding: "7px 14px", borderRadius: 8, border: "none", cursor: "pointer",
                  background: mode === m ? acc(t) : "transparent", color: mode === m ? accTx(t) : UI.txSoft,
                  fontFamily: "inherit", fontSize: 13, fontWeight: mode === m ? 600 : 500,
                }}><Ic size={15} />{label}</button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {/* device switcher */}
            <div style={{ display: "flex", background: UI.panel2, borderRadius: 9, padding: 3, border: `1px solid ${UI.line}` }}>
              {[["desktop", Monitor], ["tablet", Tablet], ["mobile", Smartphone]].map(([d, Ic]) => (
                <button key={d} onClick={() => setViewport(d)} title={d} style={{ padding: "7px 10px", borderRadius: 6, border: "none", cursor: "pointer", background: viewport === d ? "rgba(255,255,255,0.12)" : "transparent", color: viewport === d ? UI.tx : UI.txSoft }}><Ic size={15} /></button>
              ))}
            </div>
            {viewport !== "desktop" && (
              <button onClick={() => setOrientation((o) => o === "portrait" ? "landscape" : "portrait")} style={{ padding: "8px 10px", borderRadius: 8, border: `1px solid ${UI.line}`, background: UI.panel2, color: UI.txSoft, cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontFamily: "inherit" }}><RotateCcw size={13} />{orientation === "portrait" ? "Portrait" : "Landscape"}</button>
            )}
            <button onClick={() => setPickerOpen((p) => !p)} style={{ padding: "8px 12px", borderRadius: 8, border: `1px solid ${hasEdits ? acc(t) : UI.line}`, background: pickerOpen ? acc(t) : UI.panel2, color: pickerOpen ? accTx(t) : UI.tx, cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontFamily: "inherit", position: "relative" }}>
              <Palette size={14} />Colors{hasEdits && <span style={{ position: "absolute", top: -4, right: -4, width: 9, height: 9, borderRadius: "50%", background: "#e0533b", border: `2px solid ${UI.panel}` }} />}
            </button>
            {/* selections badge */}
            <button onClick={() => setSelOpen((s) => !s)} style={{ padding: "8px 12px", borderRadius: 8, border: `1px solid ${UI.line}`, background: UI.panel2, color: UI.tx, cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontFamily: "inherit" }}>
              <Star size={14} color={acc(t)} fill={Object.keys(selections).length ? acc(t) : "none"} />Selections
              <span style={{ background: acc(t), color: accTx(t), borderRadius: 999, fontSize: 11, fontWeight: 700, minWidth: 18, height: 18, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 5px" }}>{Object.keys(selections).length}</span>
            </button>
            <button onClick={() => setOptionsOpen((o) => !o)} style={{ padding: "8px 12px", borderRadius: 8, border: `1px solid ${UI.line}`, background: UI.panel2, color: UI.txSoft, cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontFamily: "inherit" }}>{optionsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}{optionsOpen ? "Hide" : "Show"}</button>
          </div>
        </div>

        {/* COLLAPSIBLE SELECTORS */}
        <div style={{ overflow: "hidden", maxHeight: optionsOpen ? 360 : 0, opacity: optionsOpen ? 1 : 0, transition: "max-height .4s cubic-bezier(0.16,1,0.3,1), opacity .3s ease" }}>
          <div style={{ padding: "14px 18px", borderTop: `1px solid ${UI.line}` }}>
            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: UI.txSoft, marginBottom: 10 }}>Design direction</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: mode === "site" ? 16 : 0 }}>
              {Object.entries(allTemplates).map(([slug, tpl]) => {
                const on = slug === template;
                return (
                  <button key={slug} onClick={() => setTemplate(slug)} style={{ textAlign: "left", padding: 12, borderRadius: 10, cursor: "pointer", width: 188, border: `1px solid ${on ? acc(t) : UI.line}`, background: on ? "rgba(255,255,255,0.05)" : UI.panel2, position: "relative" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 600, color: UI.tx, fontStyle: tpl.isCustom ? "italic" : "normal" }}>{tpl.name}</span>
                      {tpl.isCustom && <Sparkles size={12} color={acc(t)} />}
                    </div>
                    <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
                      {(tpl.swatchPreview || Object.values(tpl.colors).slice(0, 5)).map((c, i) => <span key={i} style={{ width: 20, height: 20, borderRadius: 4, background: c, border: "1px solid rgba(255,255,255,0.12)" }} />)}
                    </div>
                    <div style={{ fontSize: 11, color: UI.txSoft, lineHeight: 1.4 }}>{tpl.mood}</div>
                  </button>
                );
              })}
            </div>

            {mode === "site" && (
              <>
                <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: UI.txSoft, margin: "4px 0 10px" }}>Page</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {PAGES.map((p) => (
                    <button key={p.slug} onClick={() => setPage(p.slug)} style={{ padding: "8px 16px", borderRadius: 8, cursor: "pointer", border: `1px solid ${page === p.slug ? acc(t) : UI.line}`, background: page === p.slug ? acc(t) : UI.panel2, color: page === p.slug ? accTx(t) : UI.txSoft, fontSize: 13, fontFamily: "inherit", fontWeight: page === p.slug ? 600 : 400 }}>{p.label}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* STATUS STRIP (always visible) */}
        <div style={{ padding: "7px 18px", borderTop: `1px solid ${UI.line}`, fontSize: 12, color: UI.txSoft, display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: acc(t) }} />
          Viewing: <b style={{ color: UI.tx, fontWeight: 600 }}>{t.name}</b>
          {mode === "site" ? <> / {PAGES.find((p) => p.slug === page)?.label}</> : <> / Component Library / {(FLAT.find((c) => c.slug === active) || FLAT[0]).name}</>}
          <span style={{ marginLeft: "auto", textTransform: "capitalize" }}>{viewport}{viewport !== "desktop" ? ` · ${orientation}` : ""}</span>
        </div>
      </div>

      {/* SELECTIONS POPOVER */}
      {selOpen && (
        <div style={{ position: "fixed", top: 64, right: 16, zIndex: 60, width: 300, background: UI.panel, border: `1px solid ${UI.line}`, borderRadius: 12, boxShadow: "0 12px 40px rgba(0,0,0,0.5)", overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: `1px solid ${UI.line}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>Selected components</span>
            <button onClick={() => setSelOpen(false)} style={{ background: "none", border: "none", color: UI.txSoft, cursor: "pointer" }}><X size={16} /></button>
          </div>
          <div style={{ maxHeight: 280, overflowY: "auto", padding: 8 }}>
            {Object.keys(selections).length === 0 ? (
              <div style={{ padding: 18, fontSize: 12.5, color: UI.txSoft, textAlign: "center", lineHeight: 1.5 }}>Nothing selected yet. In the Component Library, pick a variant and hit <b style={{ color: UI.tx }}>Use this variant</b> to assemble the client's page on the fly.</div>
            ) : Object.entries(selections).map(([slug, vid]) => {
              const c = FLAT.find((x) => x.slug === slug);
              const vl = c?.variants.find((x) => x.id === vid)?.label;
              return (
                <div key={slug} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 10px", borderRadius: 8, background: UI.panel2, marginBottom: 6 }}>
                  <div><div style={{ fontSize: 13, fontWeight: 600 }}>{c?.name}</div><div style={{ fontSize: 11.5, color: UI.txSoft }}>{vl}</div></div>
                  <button onClick={() => { setMode("library"); setActive(slug); setVariant(vid); setSelOpen(false); }} style={{ fontSize: 11.5, color: acc(t), background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}>View</button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* COLOR PICKER */}
      {pickerOpen && (
        <div style={{ position: "fixed", top: 64, right: 16, zIndex: 60, width: 264, background: UI.panel, border: `1px solid ${UI.line}`, borderRadius: 12, boxShadow: "0 12px 40px rgba(0,0,0,0.5)" }}>
          <div style={{ padding: "14px 16px", borderBottom: `1px solid ${UI.line}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>Live palette</span>
            <button onClick={() => setPickerOpen(false)} style={{ background: "none", border: "none", color: UI.txSoft, cursor: "pointer" }}><X size={16} /></button>
          </div>
          <div style={{ padding: 12 }}>
            {EDITABLE.map((tok) => {
              const val = (pendingEdits[template]?.[tok]) ?? allTemplates[template].colors[tok];
              const hex = val[0] === "#" ? val : "#888888";
              return (
                <div key={tok} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "5px 4px" }}>
                  <span style={{ fontSize: 12, color: UI.txSoft }}>{TOKEN_LABELS[tok]}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 11, color: UI.txSoft, fontFamily: "monospace" }}>{hex}</span>
                    <input type="color" value={hex} onChange={(e) => editToken(tok, e.target.value)} style={{ width: 26, height: 26, border: "none", borderRadius: 6, background: "none", cursor: "pointer", padding: 0 }} />
                  </div>
                </div>
              );
            })}
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button onClick={() => setPendingEdits((p) => ({ ...p, [template]: {} }))} disabled={!hasEdits} style={{ flex: 1, padding: "9px", borderRadius: 8, border: `1px solid ${UI.line}`, background: UI.panel2, color: hasEdits ? UI.tx : UI.txSoft, cursor: hasEdits ? "pointer" : "default", fontSize: 12.5, fontFamily: "inherit", opacity: hasEdits ? 1 : 0.5 }}>Reset</button>
              <button onClick={saveVariant} disabled={!hasEdits} style={{ flex: 1.4, padding: "9px", borderRadius: 8, border: "none", background: hasEdits ? acc(t) : UI.panel2, color: hasEdits ? accTx(t) : UI.txSoft, cursor: hasEdits ? "pointer" : "default", fontSize: 12.5, fontWeight: 600, fontFamily: "inherit", opacity: hasEdits ? 1 : 0.5 }}>Save as variant</button>
            </div>
          </div>
        </div>
      )}

      {/* PREVIEW STAGE */}
      {mode === "site" ? (
        <div style={{ padding: viewport === "desktop" ? 0 : 22, display: "flex", justifyContent: "center", background: "#0c0c0d" }}>
          <div className="tf" style={{
            width: previewWidth, maxWidth: "100%", margin: "0 auto", background: t.colors.bg,
            borderRadius: viewport === "desktop" ? 0 : 16, overflow: "hidden", minHeight: 400,
            border: viewport === "desktop" ? "none" : `1px solid ${UI.line}`,
            boxShadow: viewport === "desktop" ? "none" : "0 20px 60px rgba(0,0,0,0.5)",
            transition: "width .35s cubic-bezier(0.16,1,0.3,1)",
          }}>
            <SitePreview t={t} page={page} setPage={setPage} />
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "stretch", background: "#0c0c0d", height: "calc(100vh - 92px)", minHeight: 460, overflow: "hidden" }}>
          {/* component list — part of the controlling chrome, not the template */}
          <ComponentSidebar t={t} UI={UI} active={active} setActive={setActive} setVariant={setVariant} selections={selections} />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
            {/* variant switcher + pin — also chassis chrome */}
            <VariantBar t={t} UI={UI} comp={comp} v={v} setVariant={setVariant} pinned={pinned} togglePin={togglePin} />
            {/* the device frame holds ONLY the themed component */}
            <div style={{ padding: 24, display: "flex", justifyContent: "center", flex: 1, overflowY: "auto" }}>
              <div className="tf" style={{
                width: previewWidth, maxWidth: "100%", background: t.colors.bg,
                borderRadius: 16, overflow: "hidden", alignSelf: "flex-start",
                border: `1px solid ${UI.line}`, boxShadow: "0 20px 60px rgba(0,0,0,0.4)",
                transition: "width .35s cubic-bezier(0.16,1,0.3,1)",
              }}>
                <div style={{ padding: 28, display: "flex", justifyContent: "center" }}>
                  <div style={{ width: "100%", maxWidth: 640 }}>
                    <Cmp t={t} />
                    <p style={{ textAlign: "center", marginTop: 18, fontFamily: t.fonts.body, fontSize: 11.5, color: t.colors.textFaint }}>Rendered live in the {t.name} theme. Change template or edit colors above and the component re-themes instantly.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
