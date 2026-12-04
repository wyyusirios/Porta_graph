import { gzipSync } from 'node:zlib'
export function archiveFixture(files) {
  const chunks = []
  for (const [name, text] of Object.entries(files)) {
    const body = Buffer.from(text), header = Buffer.alloc(512)
    header.write(`fixture/${name}`, 0, 100)
    for (const [offset, length, value] of [[100,8,420],[108,8,1000],[116,8,1000],[124,12,body.length],[136,12,0]]) header.write(value.toString(8).padStart(length - 1, '0') + '\0', offset, length)
    header.fill(32,148,156); header.write('0',156); header.write('ustar\0',257)
    const sum = header.reduce((n,b) => n + b, 0)
    header.write(sum.toString(8).padStart(6,'0') + '\0 ',148,8)
    chunks.push(header, body, Buffer.alloc((512 - body.length % 512) % 512))
  }
  return gzipSync(Buffer.concat([...chunks, Buffer.alloc(1024)]))
}
