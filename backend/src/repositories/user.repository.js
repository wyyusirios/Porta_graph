import { openJsonStore } from '../storage/json.store.js'

const users = openJsonStore('users')

export const userRepository = {
  findById(id) {
    return users.read().find((user) => user.id === id)
  },
  findByUsername(username) {
    return users.read().find((user) => user.username === username)
  },
  save: users.save,
}
