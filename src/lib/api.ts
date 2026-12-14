import type {
  ApplicationStatus,
  InvitationStatus,
  MemberRequestStatus,
  MissionPriority,
  MissionStatus,
  NominationCategory,
  NominationStatus,
  ReportStage,
  ReportType,
  UserRole,
  UserStatus,
} from '../shared/types.ts';

let memorySessionToken: string | null = null;

export function setSessionToken(token: string | null) {
  memorySessionToken = token;
}

export function getSessionToken(): string | null {
  return memorySessionToken;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function resolveApiUrl(url: string): string {
  if (!API_BASE_URL || /^https?:\/\//i.test(url)) return url;
  return `${API_BASE_URL}${url.startsWith('/') ? url : `/${url}`}`;
}

export async function apiFetch<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (memorySessionToken) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(resolveApiUrl(url), { ...init, headers });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || 'Réponse serveur invalide.' };
  }

  if (!res.ok) {
    const errObj = data as { error?: string; needsVerification?: boolean; email?: string };
    const err = new Error(errObj.error || `Erreur HTTP ${res.status}`) as Error & {
      status?: number;
      needsVerification?: boolean;
      email?: string;
    };
    err.status = res.status;
    err.needsVerification = errObj.needsVerification;
    err.email = errObj.email;
    throw err;
  }

  return data as T;
}

export async function downloadProtectedFile(url: string, filename: string): Promise<void> {
  const headers = new Headers();
  if (memorySessionToken) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }
  const res = await fetch(resolveApiUrl(url), { headers });
  if (!res.ok) {
    throw new Error('Impossible de télécharger le fichier.');
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function fetchProtectedObjectUrl(url: string): Promise<string | null> {
  const headers = new Headers();
  if (memorySessionToken) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }
  const res = await fetch(resolveApiUrl(url), { headers });
  if (!res.ok) return null;
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function fileToUploadPayload(
  file: File
): Promise<{ originalName: string; mimeType: string; base64Data: string }> {
  return new Promise((resolve, reject) => {
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('Le fichier dépasse 5 Mo.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        originalName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data: String(reader.result || ''),
      });
    };
    reader.onerror = () => reject(new Error('Impossible de lire le fichier sélectionné.'));
    reader.readAsDataURL(file);
  });
}

export const ROLE_LABELS: Record<UserRole, string> = {
  drh: 'DRH — Administrateur principal',
  president_national: 'Président national',
  responsable_departement: 'Responsable de département',
  membre: 'Membre',
};

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  pending_verification: 'En attente de vérification',
  pending_activation: 'En attente d’activation',
  pending_drh_approval: 'En attente de validation DRH',
  active: 'Actif',
  suspended: 'Suspendu',
  archived: 'Archivé',
  rejected: 'Refusé',
};

export const INVITATION_STATUS_LABELS: Record<InvitationStatus, string> = {
  prepared: 'Invitation préparée',
  sent: 'Envoyée sur WhatsApp',
  accepted_pending_drh: 'Acceptée — Attente DRH',
  confirmed: 'Confirmée par la DRH',
  rejected: 'Refusée par la DRH',
  activated: 'Compte activé',
  expired: 'Expirée',
  revoked: 'Révoquée',
};

export const MISSION_STATUS_LABELS: Record<MissionStatus, string> = {
  a_faire: 'À faire',
  en_cours: 'En cours',
  en_attente: 'En attente',
  terminee: 'Terminée',
  annulee: 'Annulée',
};

export const MISSION_PRIORITY_LABELS: Record<MissionPriority, string> = {
  basse: 'Basse',
  moyenne: 'Moyenne',
  haute: 'Haute',
  critique: 'Critique',
};

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  hebdomadaire: 'Hebdomadaire',
  mensuel: 'Mensuel',
  national: 'National',
  departemental: 'Départemental',
  projet: 'Rapport de projet',
  exceptionnel: 'Rapport exceptionnel',
};

export const REPORT_STAGE_LABELS: Record<ReportStage, string> = {
  brouillon: 'Brouillon',
  en_attente_responsable: 'Attente Responsable',
  en_attente_president: 'Attente Président national',
  en_attente_drh: 'Attente DRH',
  valide: 'Validé',
  refuse: 'Refusé',
};

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  nouvelle: 'Nouvelle candidature',
  en_examen: 'En examen',
  entretien: 'Entretien',
  acceptee: 'Acceptée',
  refusee: 'Refusée',
};

export const MEMBER_REQUEST_STATUS_LABELS: Record<MemberRequestStatus, string> = {
  pending: 'En attente DRH',
  approved: 'Approuvée',
  rejected: 'Refusée',
  correction_requested: 'Correction demandée',
};

export const NOMINATION_CATEGORY_LABELS: Record<NominationCategory, string> = {
  president_national: 'Président national',
  responsable_departement: 'Responsable de département',
  coordinateur: 'Coordinateur',
  autre_responsable: 'Autre responsable',
};

export const NOMINATION_STATUS_LABELS: Record<NominationStatus, string> = {
  proposee: 'En attente DRH',
  validee: 'Validée',
  refusee: 'Refusée',
  revoquee: 'Révoquée',
};

export const LOGO_PATH = '/assets/aistudio/file_00000000d0348211903d761f5e35ef00_8b3348aa.png';
