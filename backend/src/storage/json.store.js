import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const database = process.env.PORTAGRAPH_DATA_DIR ? pathToFileURL(resolve(process.env.PORTAGRAPH_DATA_DIR) + sep) : new URL('../../bd/', import.meta.url)

export function openJsonStore(name) {
  const file = new URL(`${name}.json`, database)
  const temporary = new URL(`${name}.tmp`, database)

  function read() {
    try {
      return JSON.parse(readFileSync(file, 'utf8'))
    } catch (error) {
      if (error.code === 'ENOENT') return []
      throw error
    }
  }

  function write(records) {
    mkdirSync(database, { recursive: true })
    writeFileSync(temporary, JSON.stringify(records, null, 2) + '\n', { mode: 0o600 })
    renameSync(temporary, file)
  }

  function save(record) {
    const records = read()
    const index = records.findIndex(({ id }) => id === record.id)
    if (index < 0) records.push(record)
    else records[index] = record
    write(records)
  }

  return { read, write, save }
}
