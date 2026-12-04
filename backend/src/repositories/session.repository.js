import { openJsonStore } from '../storage/json.store.js'

const sessions = openJsonStore('sessions')

export const sessionRepository = {
  findActive(tokenHash, now) {
    return sessions.read().find((session) => session.tokenHash === tokenHash && session.expires > now)
  },
  replace(session, previousTokenHash, now) {
    const active = sessions.read().filter((entry) => entry.expires > now && entry.tokenHash !== previousTokenHash)
    sessions.write([...active, session])
  },
  remove(tokenHash) {
    sessions.write(sessions.read().filter((session) => session.tokenHash !== tokenHash))
  },
}
