export type DiligenceOption = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface LaudoOfficialMetadata {
  protocolNumber: string;
  expertName: string;
  expertRole: string;
  issueDate: string;
  signatureLine: string;
}

export interface MediaAttachment {
  name: string;
  mimeType: string;
  base64Data: string;
  sizeBytes: number;
  duration?: string;
  previewUrl?: string;
}

export interface GroundingLink {
  uri: string;
  title: string;
}

export interface DiligenceRecord {
  id: string;
  caseRef: string;
  timestamp: string;
  optionNumber: DiligenceOption | null;
  userPrompt: string;
  targetUrl?: string;
  mediaName?: string;
  operationalIntro: string;
  markdownBlock: string;
  closingQuestion: string;
  groundingUrls: GroundingLink[];
  laudoMeta?: LaudoOfficialMetadata;
  docxGenerated?: boolean;
  docxFileName?: string;
}

export interface QuotaStatus {
  date: string;
  limit: number;
  used: number;
  remaining: number;
  blocked: boolean;
  blockReason: 'none' | 'device_limit' | 'same_network_limit' | 'global_cost_cap';
  message: string;
  resetsAt: string;
  sameNetworkOtherDevice: boolean;
  devicesOnNetwork: number;
  deviceIdShort: string;
  usedByDevice: number;
  usedByNetwork: number;
  isAdmin?: boolean;
  isVip?: boolean;
  unlimited?: boolean;
  adminEmail?: string;
  bonusUsesToday?: number;
  baseDailyLimit?: number;
}

export interface AdminUserGrant {
  email: string;
  isVip: boolean;
  dailyLimit: number;
  bonusUsesToday: number;
  bonusDate: string;
  note?: string;
  updatedAt: string;
  updatedBy: string;
  usedToday: number;
}

export interface KnownUserSummary {
  email: string;
  uid: string;
  lastSeenAt: string;
  usedToday: number;
  hasGrant: boolean;
}
