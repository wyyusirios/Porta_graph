export const limits = Object.freeze({ tree: 10000, cloneBytes: 268435456, gitTimeout: 180000, files: 5000, fileBytes: 1048576, totalBytes: 33554432, projectBytes: 67108864, nodes: 512, edges: 4096, reports: 200, snippets: 200, snippetChars: 1200, documents: 16, snapshotBytes: 16777216 })
export const demoEnabled = () => process.env.ENABLE_DEMO_ACCOUNTS === 'true'
