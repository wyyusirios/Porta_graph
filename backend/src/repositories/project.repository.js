import { openJsonStore } from '../storage/json.store.js'

const projects = openJsonStore('projects')

export const projectRepository = {
  listByOwner(ownerId) {
    return projects.read().filter((project) => project.ownerId === ownerId && !project.deletedAt)
  },
  findByOwnerAndId(ownerId, id) {
    return projects.read().find((project) => project.ownerId === ownerId && project.id === id && !project.deletedAt)
  },
  save: projects.save,
}
