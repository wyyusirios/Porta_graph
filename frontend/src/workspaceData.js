import { createContext, useContext } from 'react'

export const WorkspaceData = createContext(null)

export function useWorkspaceData() {
  return useContext(WorkspaceData)
}

export const documentStatuses = { approved: 'утверждён', draft: 'черновик', outdated: 'устарел' }

export function includesText(value, query) {
  const normalize = (text) => text.toLocaleLowerCase('ru').replaceAll('ё', 'е')
  return normalize(value).includes(normalize(query.trim()))
}
