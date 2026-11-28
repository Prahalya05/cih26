// A resume made by Disha from her record. Skills shown by her own work (tests, tasks, work samples, teacher ratings,
// paid jobs) are marked verified; things she only said are listed as "says she can". Only her first name goes out.

import { formatResumeText, type Profile, type ResumeFormatLabels } from "@disha/engine";
import type { Student } from "./db";
import { kb } from "./kb";
import type { Analysis } from "./profile";

export { formatResumeText, type ResumeFormatLabels };

export interface ResumeSkill { id: string; level?: number; verified: boolean; quote?: string }
export interface Resume { source: "disha" | "upload"; first_name: string; headline?: string; skills: ResumeSkill[]; education: string[]; experience: string[]; languages: string[] }

/** Extra lines she added (or that came from an uploaded resume), kept on the phone. */
export interface ResumeExtras { education: string[]; experience: string[]; languages: string[]; hidden: string[]; uploaded_skills: { id: string; quote: string }[] }

const key = (id: string) => `disha.resume.${id}`;
export function loadExtras(id: string): ResumeExtras {
  try { return { education: [], experience: [], languages: [], hidden: [], uploaded_skills: [], ...JSON.parse(localStorage.getItem(key(id)) ?? "{}") }; }
  catch { return { education: [], experience: [], languages: [], hidden: [], uploaded_skills: [] }; }
}
export function saveExtras(id: string, x: ResumeExtras) { try { localStorage.setItem(key(id), JSON.stringify(x)); } catch { /* full */ } }

const LANG_NAMES: Record<string, string> = { ta: "Tamil", hi: "Hindi", en: "English" };

export function buildResume(student: Student, a: Analysis, profile: Profile, extras: ResumeExtras): Resume {
  const levelOfSkill = (skill: string) => {
    const subs = kb.graph?.bySkill?.[skill] ?? [skill];
    const units = subs.map((u) => profile.units[u]).filter(Boolean);
    if (!units.length) return { level: undefined as number | undefined, shown: false };
    return { level: Math.max(...units.map((u) => u.level)), shown: units.some((u) => u.performance) };
  };
  const skills: ResumeSkill[] = a.skills.filter((s) => !extras.hidden.includes(s.id)).map((s) => {
    const l = levelOfSkill(s.id);
    return { id: s.id, level: l.level, verified: l.shown || s.endorsed, quote: s.evidence[0]?.text };
  });
  for (const u of extras.uploaded_skills) if (!skills.some((s) => s.id === u.id) && !extras.hidden.includes(u.id)) skills.push({ id: u.id, verified: false, quote: u.quote });
  skills.sort((x, y) => Number(y.verified) - Number(x.verified) || (y.level ?? 0) - (x.level ?? 0));
  const top = a.careers.careers[0];
  const education = [
    ...(student.current_class ? [`Class ${student.current_class} (studying)`] : a.persona.education ? [`Education: ${a.persona.education}`] : []),
    ...extras.education,
  ];
  const experience = [
    ...Object.values(student.answers).flatMap((ans) => (ans.experiences ?? []).map((e) => e.what)).filter(Boolean),
    ...extras.experience,
  ];
  return {
    source: "disha",
    first_name: student.name.split(" ")[0],
    headline: top && a.skills.length ? `Aiming for: ${kb.occupations[top.occupation_id]?.name.en}` : undefined,
    skills: skills.slice(0, 20),
    education: [...new Set(education)].slice(0, 8),
    experience: [...new Set(experience)].slice(0, 8),
    languages: extras.languages.length ? extras.languages : [LANG_NAMES.ta, LANG_NAMES.en],
  };
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) { out.push(line); line = w; }
    else line = test;
  }
  if (line) out.push(line);
  return out;
}

/** Render a WhatsApp-sized (1080×1350) PNG resume card with first name only and verified vs "says she can" marks. */
export async function renderResumeImage(resume: Resume, labels: ResumeFormatLabels & { madeByDisha: string }): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Background + card
  ctx.fillStyle = "#f3f6f9";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(48, 48, 984, 1254);

  // Header band
  ctx.fillStyle = "#0b2a5b";
  ctx.fillRect(48, 48, 984, 170);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 52px system-ui, sans-serif";
  const firstName = resume.first_name.trim().split(/\s+/)[0] || "";
  ctx.fillText(firstName, 90, 125);
  ctx.font = "600 24px system-ui, sans-serif";
  ctx.fillStyle = "#a5f3fc";
  ctx.fillText(labels.madeByDisha, 90, 175);
  if (resume.headline) {
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "24px system-ui, sans-serif";
    ctx.fillText(resume.headline.slice(0, 64), 380, 175);
  }

  let y = 275;
  const drawHeading = (text: string) => {
    ctx.fillStyle = "#0a8497";
    ctx.font = "bold 24px system-ui, sans-serif";
    ctx.fillText(text.toUpperCase(), 90, y);
    y += 38;
  };

  drawHeading(labels.skills);
  for (const s of resume.skills.slice(0, 10)) {
    const name = labels.skillName(s.id);
    const lvl = s.level ? ` · L${s.level}` : "";
    const tag = s.verified ? `✓ ${labels.verified}` : labels.says;
    ctx.fillStyle = s.verified ? "#0d7d57" : "#5a6b80";
    ctx.font = "bold 26px system-ui, sans-serif";
    ctx.fillText(`${s.verified ? "✓" : "•"} ${name}${lvl}`, 90, y);
    ctx.font = "22px system-ui, sans-serif";
    ctx.fillText(tag, 730, y);
    y += 42;
  }

  if (resume.education.length && y < 1100) {
    y += 18;
    drawHeading(labels.education);
    ctx.fillStyle = "#0b1f3a";
    ctx.font = "26px system-ui, sans-serif";
    for (const e of resume.education.slice(0, 3)) {
      for (const ln of wrapLines(ctx, `• ${e}`, 890)) { ctx.fillText(ln, 90, y); y += 36; }
    }
  }

  if (resume.experience.length && y < 1200) {
    y += 18;
    drawHeading(labels.experience);
    ctx.fillStyle = "#0b1f3a";
    ctx.font = "26px system-ui, sans-serif";
    for (const e of resume.experience.slice(0, 3)) {
      for (const ln of wrapLines(ctx, `• ${e}`, 890)) { ctx.fillText(ln, 90, y); y += 36; }
    }
  }

  if (resume.languages.length && y < 1260) {
    y += 18;
    drawHeading(labels.languages);
    ctx.fillStyle = "#0b1f3a";
    ctx.font = "26px system-ui, sans-serif";
    ctx.fillText(resume.languages.join(", "), 90, y);
  }

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));
}

export async function downloadResumeImage(resume: Resume, labels: ResumeFormatLabels & { madeByDisha: string }) {
  const blob = await renderResumeImage(resume, labels);
  if (!blob) return;
  const firstName = (resume.first_name.trim().split(/\s+/)[0] || "resume").toLowerCase();
  const file = new File([blob], `${firstName}-disha-resume.png`, { type: "image/png" });
  if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: `${firstName} · Disha` }); return; } catch { /* fallback to download */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${firstName}-disha-resume.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
