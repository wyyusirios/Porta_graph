import { readFileSync } from 'node:fs'
import { demoAccounts } from '../config/demo.config.js'

const snapshotNames = new Set([...demoAccounts.values()].map(({ snapshot }) => snapshot))
const snapshots = new Map([...snapshotNames].map((name) => [
  name, JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8')),
]))

export const snapshotRepository = {
  findByName(name) {
    return snapshots.get(name)
  },
}
