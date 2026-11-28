// Pure resume text formatting helper (first name only, verified vs "says she can" skills, in the chosen language).

export interface ResumeSkillItem {
  id: string;
  level?: number;
  verified: boolean;
  quote?: string;
}

export interface ResumeData {
  source: "disha" | "upload";
  first_name: string;
  headline?: string;
  skills: ResumeSkillItem[];
  education: string[];
  experience: string[];
  languages: string[];
}

export interface ResumeFormatLabels {
  verified: string;
  says: string;
  skills: string;
  education: string;
  experience: string;
  languages: string;
  skillName: (id: string) => string;
}

export function formatResumeText(resume: ResumeData, labels: ResumeFormatLabels): string {
  const firstName = resume.first_name.trim().split(/\s+/)[0] || "";
  const lines: string[] = [firstName];
  if (resume.headline) lines.push(resume.headline);

  if (resume.skills.length) {
    lines.push("", labels.skills);
    for (const s of resume.skills) {
      const name = labels.skillName(s.id);
      const lvl = s.level ? ` · L${s.level}` : "";
      const mark = s.verified ? `✓ ${labels.verified}` : labels.says;
      lines.push(`- ${name}${lvl} (${mark})`);
    }
  }
  if (resume.education.length) {
    lines.push("", `${labels.education}: ${resume.education.join(" · ")}`);
  }
  if (resume.experience.length) {
    lines.push("", `${labels.experience}: ${resume.experience.join(" · ")}`);
  }
  if (resume.languages.length) {
    lines.push("", `${labels.languages}: ${resume.languages.join(", ")}`);
  }
  return lines.join("\n");
}
