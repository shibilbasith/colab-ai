/* ------------------------------------------------------------------ *
 * The teams I am in, and their folders — what the home rail lists.
 *
 * A thin cache over /api/teams: every change is made on the server and
 * the list re-read, so two tabs never disagree for longer than a click.
 * ------------------------------------------------------------------ */

import { create } from 'zustand'
import { api } from '../lib/api'

export type TeamRole = 'owner' | 'admin' | 'member'

export interface FolderSummary {
  id: string
  name: string
}

export interface TeamSummary {
  id: string
  name: string
  role: TeamRole
  plan: 'free' | 'pro' | 'team'
  members: number
  boards: number
  folders: FolderSummary[]
}

interface TeamsState {
  teams: TeamSummary[] | null
  load: () => Promise<void>
  createTeam: (name: string) => Promise<string>
  createFolder: (teamId: string, name: string) => Promise<string>
  renameFolder: (folderId: string, name: string) => Promise<void>
  deleteFolder: (folderId: string) => Promise<void>
}

export const useTeams = create<TeamsState>()((set, get) => ({
  teams: null,

  load: async () => {
    const { teams } = await api<{ teams: TeamSummary[] }>('/api/teams')
    set({ teams })
  },

  createTeam: async (name) => {
    const { team } = await api<{ team: { id: string } }>('/api/teams', { method: 'POST', body: { name } })
    await get().load()
    return team.id
  },

  createFolder: async (teamId, name) => {
    const { folder } = await api<{ folder: { id: string } }>(`/api/teams/${teamId}/folders`, {
      method: 'POST',
      body: { name },
    })
    await get().load()
    return folder.id
  },

  renameFolder: async (folderId, name) => {
    await api(`/api/folders/${folderId}`, { method: 'PATCH', body: { name } })
    await get().load()
  },

  deleteFolder: async (folderId) => {
    await api(`/api/folders/${folderId}`, { method: 'DELETE' })
    await get().load()
  },
}))

export const runsTeam = (role: TeamRole | undefined) => role === 'owner' || role === 'admin'
