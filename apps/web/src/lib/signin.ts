import type { AccountRole } from "./auth";
import type { StringKey } from "./i18n";

export interface OtpSent {
  sent_to: string;
  kind: "phone" | "email";
  new_account: boolean;
  known_role?: AccountRole | null;
  delivery: "email" | "sms" | "demo";
  minutes: number;
  demo_code?: string;
}

export const ROLE_LABEL_KEY: Record<AccountRole, StringKey> = {
  student: "roleStudent",
  teacher: "roleTeacher",
  funder: "roleFunder",
  employer: "roleEmployer",
};

/** Returns the existing account's role when it differs from the role picked on screen, else null. */
export function roleMismatchFromOtp(sent: OtpSent, picked: AccountRole): AccountRole | null {
  return sent.known_role && sent.known_role !== picked ? sent.known_role : null;
}

/** True when local student/offline data must be wiped before storing the newly signed-in account. */
export function shouldClearLocalData(prevAccountId: string | undefined, nextAccount: { id: string; role: AccountRole }): boolean {
  if (prevAccountId && prevAccountId !== nextAccount.id) return true;
  if (!prevAccountId && nextAccount.role !== "student") return true;
  return false;
}
