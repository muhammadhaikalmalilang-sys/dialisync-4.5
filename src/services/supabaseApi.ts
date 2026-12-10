import {
  UserAccount,
  ShiftSchedule,
  HDMachine,
  MachineZoneConfig,
  MachineAssignment,
  SpecialTask,
  AppSettings,
} from '../types';

let inMemoryAccessToken: string | null = null;

export class ApiAuthError extends Error {
  pinRequired: boolean;
  constructor(message: string, pinRequired = true) {
    super(message);
    this.pinRequired = pinRequired;
  }
}

export function setApiAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(inMemoryAccessToken ? { Authorization: `Bearer ${inMemoryAccessToken}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && data?.pinRequired) {
      throw new ApiAuthError(data?.error || 'PIN akses diperlukan.', true);
    }
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export interface HealthResponse {
  ok: boolean;
  supabaseConfigured: boolean;
  schemaReady: boolean;
  pinRequired?: boolean;
  authError?: boolean;
  permissionError?: boolean;
  schemaMissing?: boolean;
  projectId: string;
  supabaseUrl: string;
  employeeCount?: number;
  schemaError?: string;
  exportCounts?: {
    employees: number;
    schedules: number;
    machines: number;
    zones: number;
    machineAssignments: number;
    specialTasks: number;
  } | null;
}

export interface BootstrapResponse {
  employees: UserAccount[];
  schedules: ShiftSchedule[];
  machines: HDMachine[];
  zones: MachineZoneConfig[];
  machineAssignments: MachineAssignment[];
  specialTasks: SpecialTask[];
  settings: AppSettings;
  meta?: {
    pinRequired?: boolean;
    projectId?: string;
    windowed?: boolean;
    from?: string;
    to?: string;
  };
}

export interface ArchiveBootstrapResponse {
  schedules: ShiftSchedule[];
  machineAssignments: MachineAssignment[];
  specialTasks: SpecialTask[];
}

export const supabaseApi = {
  async getHealth(): Promise<HealthResponse> {
    return apiFetch<HealthResponse>('/api/health');
  },

  async verifyAccessPin(pin: string): Promise<{ ok: boolean; pinRequired: boolean; token: string }> {
    const res = await apiFetch<{ ok: boolean; pinRequired: boolean; token: string }>('/api/auth/verify', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    });
    if (res.token) {
      inMemoryAccessToken = res.token;
    }
    return res;
  },

  async getBootstrap(window?: { from: string; to: string }): Promise<BootstrapResponse> {
    if (window?.from && window?.to) {
      const params = new URLSearchParams({ from: window.from, to: window.to });
      return apiFetch<BootstrapResponse>(`/api/bootstrap?${params.toString()}`);
    }
    return apiFetch<BootstrapResponse>('/api/bootstrap');
  },

  async getBootstrapArchive(from: string, to: string): Promise<ArchiveBootstrapResponse> {
    const params = new URLSearchParams({ scope: 'archive', from, to });
    return apiFetch<ArchiveBootstrapResponse>(`/api/bootstrap?${params.toString()}`);
  },

  async saveEmployees(employees: UserAccount[]) {
    return apiFetch<{ ok: boolean }>('/api/employees', {
      method: 'PUT',
      body: JSON.stringify({ employees }),
    });
  },

  async deleteEmployee(id: string) {
    return apiFetch<{ ok: boolean }>(`/api/employees/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async saveSchedules(schedules: ShiftSchedule[]) {
    return apiFetch<{ ok: boolean }>('/api/schedules', {
      method: 'PUT',
      body: JSON.stringify({ schedules }),
    });
  },

  async patchSchedules(payload: { upsert: ShiftSchedule[]; deleteIds: string[] }) {
    return apiFetch<{ ok: boolean; updated: number; deleted: number }>('/api/schedules', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async saveMachines(machines: HDMachine[]) {
    return apiFetch<{ ok: boolean }>('/api/machines', {
      method: 'PUT',
      body: JSON.stringify({ machines }),
    });
  },

  async saveZones(zones: MachineZoneConfig[]) {
    return apiFetch<{ ok: boolean }>('/api/zones', {
      method: 'PUT',
      body: JSON.stringify({ zones }),
    });
  },

  async saveMachineAssignments(assignments: MachineAssignment[]) {
    return apiFetch<{ ok: boolean }>('/api/machine-assignments', {
      method: 'PUT',
      body: JSON.stringify({ assignments }),
    });
  },

  async patchMachineAssignments(payload: { upsert: MachineAssignment[]; deleteIds: string[] }) {
    return apiFetch<{ ok: boolean; updated: number; deleted: number }>('/api/machine-assignments', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async saveSpecialTasks(tasks: SpecialTask[]) {
    return apiFetch<{ ok: boolean }>('/api/special-tasks', {
      method: 'PUT',
      body: JSON.stringify({ tasks }),
    });
  },

  async patchSpecialTasks(payload: { upsert: SpecialTask[]; deleteIds: string[] }) {
    return apiFetch<{ ok: boolean; updated: number; deleted: number }>('/api/special-tasks', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async saveSettings(settings: AppSettings) {
    return apiFetch<{ ok: boolean }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    });
  },
};
