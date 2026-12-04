import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const result = spawnSync('docker', ['build', '-t', 'portagraph-checker:1', fileURLToPath(new URL('../backend/runner/', import.meta.url))], { stdio: 'inherit', shell: false })
if (result.error) console.error('Не удалось запустить Docker. Запустите Docker Desktop.')
process.exitCode = result.status ?? 1
