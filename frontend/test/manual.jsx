// Development-only visual smoke harness. Loads an actual, locally saved GitHub analysis.
import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { WorkspaceData } from '../src/workspaceData.js'
import { SystemMap } from '../src/pages/SystemMap.jsx'
import { Layout } from '../src/components/Layout.jsx'
import '../src/styles.css'
const snapshot = await fetch('/.verification/current.json').then((r) => { if (!r.ok) throw Error('Run live verification and stage its snapshot first.'); return r.json() })
const MapView = new URLSearchParams(location.search).get('before') ? (await import('../.verification/OldMap.jsx')).SystemMap : SystemMap
function Preview() {
  const [hash, setHash] = useState(location.hash)
  const [confirmed, setConfirmed] = useState(new Set())
  useEffect(() => { const changed = () => setHash(location.hash); window.addEventListener('hashchange', changed); return () => window.removeEventListener('hashchange', changed) }, [])
  return <WorkspaceData.Provider value={{ ...snapshot, nodesById: new Map(snapshot.nodes.map((n) => [n.id, n])) }}><Layout page="map" title="карта системы" projectName={snapshot.name} username="Проверка публичного репозитория">
    <MapView selectedId={hash.split('/')[2]} showWeak showShared analysis={{ id: 1 }} analysisAge="сохранённый реальный анализ" confirmed={confirmed} onConfirm={(id) => setConfirmed(new Set([...confirmed, id]))} />
  </Layout></WorkspaceData.Provider>
}
createRoot(document.getElementById('root')).render(<Preview />)
