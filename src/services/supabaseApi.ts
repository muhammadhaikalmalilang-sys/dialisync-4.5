import {
  UserAccount,
  ShiftSchedule,
  HDMachine,
  MachineZoneConfig,
  MachineAssignment,
  SpecialTask,
  AppSettings,
} from '../types';

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export interface HealthResponse {
  ok: boolean;
  supabaseConfigured: boolean;
  schemaReady: boolean;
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
}

export const supabaseApi = {
  async getHealth(): Promise<HealthResponse> {
    return apiFetch<HealthResponse>('/api/health');
  },

  async getBootstrap(): Promise<BootstrapResponse> {
    return apiFetch<BootstrapResponse>('/api/bootstrap');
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

  async saveSpecialTasks(tasks: SpecialTask[]) {
    return apiFetch<{ ok: boolean }>('/api/special-tasks', {
      method: 'PUT',
      body: JSON.stringify({ tasks }),
    });
  },

  async saveSettings(settings: AppSettings) {
    return apiFetch<{ ok: boolean }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    });
  },

  async resetAllData() {
    return apiFetch<{ ok: boolean; seeded: boolean; counts?: any }>('/api/reset', {
      method: 'POST',
    });
  },
};
