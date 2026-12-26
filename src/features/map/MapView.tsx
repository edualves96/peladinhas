import { AttributionControl, Map as MapLibre, Marker, NavigationControl, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import type { Feature, Polygon } from 'geojson'
import { useEffect, useRef } from 'react'
import type { Point } from '@/data/players'

setWorkerUrl(workerUrl)

// Free, without an account or a key, and it asks nothing about who's looking: https://openfreemap.org
const STYLE = 'https://tiles.openfreemap.org/styles/bright'

export interface MapViewProps {
  point: Point | null
  /** What to show before there's a point. */
  center: Point
  zoom: number
  /** Draws the area of about 1 km around the point, instead of a pin. */
  area?: boolean
  onPick(point: Point): void
  /** The map itself couldn't be loaded: no signal, or the service is down. */
  onFail(): void
  label: string
}

/**
 * The map: tap to choose a point. Only downloaded on the two screens that need it (see LazyMap), because
 * it's bigger than the rest of the app put together.
 */
export default function MapView({ point, center, zoom, area = false, onPick, onFail, label }: MapViewProps) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibre | null>(null)
  const ready = useRef(false)
  const latest = useRef({ onPick, onFail })
  const start = useRef({ at: point ?? center, zoom })

  useEffect(() => {
    latest.current = { onPick, onFail }
  })

  useEffect(() => {
    const { at } = start.current
    const view = new MapLibre({ container: box.current!, style: STYLE, center: [at.lon, at.lat], zoom: start.current.zoom, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false })
    view.touchZoomRotate.disableRotation()
    view.addControl(new AttributionControl({ compact: false }))
    view.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    view.on('click', (e) => latest.current.onPick({ lat: e.lngLat.lat, lon: e.lngLat.lng }))
    view.once('style.load', () => showLocalNames(view))
    view.once('load', () => (ready.current = true))
    // A single missing tile isn't worth a word. Not getting the map at all is.
    view.on('error', (e) => !ready.current && !('tile' in e) && latest.current.onFail())
    map.current = view
    return () => {
      map.current = null
      ready.current = false
      view.remove()
    }
  }, [])

  const { lat, lon } = point ?? {}
  useEffect(() => {
    const view = map.current
    if (!view || lat === undefined || lon === undefined) return
    // Close enough to see if it's the right place, and to correct it.
    const closest = area ? 12 : 15
    if (view.getZoom() < closest - 1 || !view.getBounds().contains([lon, lat])) view.easeTo({ center: [lon, lat], zoom: Math.max(view.getZoom(), closest) })
    if (!area) {
      const pin = new Marker({ color: '#11210f' }).setLngLat([lon, lat]).addTo(view)
      return () => void pin.remove()
    }
    const draw = () => {
      const data = circle({ lat, lon })
      const source = view.getSource<GeoJSONSource>('area')
      if (source) return void source.setData(data)
      view.addSource('area', { type: 'geojson', data })
      view.addLayer({ id: 'area', type: 'fill', source: 'area', paint: { 'fill-color': '#3f7d20', 'fill-opacity': 0.35 } })
      view.addLayer({ id: 'area-edge', type: 'line', source: 'area', paint: { 'line-color': '#2c5a15', 'line-width': 2 } })
    }
    if (ready.current) return draw()
    view.once('load', draw)
    return () => void view.off('load', draw)
  }, [lat, lon, area])

  return <div ref={box} role="application" aria-label={label} className="h-full w-full text-[#333]" />
}

/** The style writes places in English ("Lisbon"). Here they have the name people use. */
function showLocalNames(view: MapLibre) {
  for (const layer of view.getStyle().layers) {
    if (layer.type === 'symbol' && JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name')) view.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:pt'], ['get', 'name']])
  }
}

const AREA_KM = 0.8

function circle({ lat, lon }: Point): Feature<Polygon> {
  const step = (i: number) => (i / 48) * 2 * Math.PI
  const ring = Array.from({ length: 49 }, (_, i) => [lon + (AREA_KM / (111.32 * Math.cos((lat * Math.PI) / 180))) * Math.cos(step(i)), lat + (AREA_KM / 110.57) * Math.sin(step(i))])
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }
}
