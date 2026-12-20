package de.deutschland.core.map

import android.content.Context
import android.graphics.PointF
import android.util.Log
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.layers.Property
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Point

/** Holds the native map once it is ready. */
private class MapHolder {
    var map: MapLibreMap? = null
    var style: Style? = null
    var styleJson: String? = null
}

/**
 * Offline map (MapLibre Native + local PMTiles). All rendering happens in MapLibre's own GL thread;
 * Compose only pushes state changes (style, layer visibility, overlay data, camera requests).
 */
@Composable
fun DeutschlandMap(
    style: MapStyleFactory.Style,
    enabledGroups: Set<BaseLayerGroup>,
    overlay: List<OverlayPoint>,
    selection: MapSelection?,
    initialCamera: CameraTarget,
    cameraRequest: CameraTarget?,
    onCameraRequestHandled: () -> Unit,
    onSelect: (MapSelection?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val holder = remember { MapHolder() }
    var styleReady by remember { mutableStateOf(0) }
    val onSelectState = rememberUpdatedState(onSelect)
    val currentStyle = rememberUpdatedState(style)

    val mapView: MapView? = remember {
        try {
            createMapView(context)
        } catch (t: Throwable) {
            // E.g. native library unavailable (JVM tests, unsupported ABI): degrade gracefully.
            Log.w("DeutschlandMap", "MapLibre unavailable", t)
            null
        }
    }
    if (mapView == null) {
        Box(modifier.background(Color(0xFFF2EFE9)), contentAlignment = Alignment.Center) {
            Text("Картографический движок недоступен на этом устройстве", style = MaterialTheme.typography.bodyMedium)
        }
        return
    }

    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle, mapView) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> mapView.onStart()
                Lifecycle.Event.ON_RESUME -> mapView.onResume()
                Lifecycle.Event.ON_PAUSE -> mapView.onPause()
                Lifecycle.Event.ON_STOP -> mapView.onStop()
                else -> Unit
            }
        }
        lifecycle.addObserver(observer)
        mapView.getMapAsync { map ->
            holder.map = map
            map.uiSettings.isRotateGesturesEnabled = false
            map.uiSettings.isTiltGesturesEnabled = false
            map.uiSettings.isAttributionEnabled = true
            map.setMinZoomPreference(4.5)
            map.setMaxZoomPreference(18.0)
            map.setLatLngBoundsForCameraTarget(GERMANY_BOUNDS)
            map.cameraPosition = CameraPosition.Builder()
                .target(LatLng(initialCamera.latitude, initialCamera.longitude))
                .zoom(initialCamera.zoom)
                .build()
            map.addOnMapClickListener { latLng ->
                val point = map.projection.toScreenLocation(latLng)
                onSelectState.value(pick(map, point, currentStyle.value, latLng))
                true
            }
            loadStyle(holder, style) { styleReady++ }
        }
        onDispose {
            lifecycle.removeObserver(observer)
            mapView.onStop()
            mapView.onDestroy()
        }
    }

    // Style changes (e.g. a new region pack was installed).
    LaunchedEffect(style.json) {
        if (holder.map != null && holder.styleJson != style.json) loadStyle(holder, style) { styleReady++ }
    }
    // Layer toggles.
    LaunchedEffect(enabledGroups, styleReady) {
        val s = holder.style ?: return@LaunchedEffect
        for ((layerId, group) in style.groups) {
            s.getLayer(layerId)?.setProperties(
                PropertyFactory.visibility(if (group in enabledGroups) Property.VISIBLE else Property.NONE),
            )
        }
    }
    // Game overlay data.
    LaunchedEffect(overlay, styleReady) {
        val s = holder.style ?: return@LaunchedEffect
        s.getSourceAs<GeoJsonSource>(MapStyleFactory.OVERLAY_SOURCE)?.setGeoJson(
            FeatureCollection.fromFeatures(overlay.map { it.toFeature() }),
        )
    }
    LaunchedEffect(selection, styleReady) {
        val s = holder.style ?: return@LaunchedEffect
        val point = when (selection) {
            is MapSelection.GeoFeature -> Point.fromLngLat(selection.longitude, selection.latitude)
            is MapSelection.GameObject -> overlay.firstOrNull { it.id == selection.id }?.let { Point.fromLngLat(it.longitude, it.latitude) }
            null -> null
        }
        s.getSourceAs<GeoJsonSource>(MapStyleFactory.SELECTION_SOURCE)?.setGeoJson(
            FeatureCollection.fromFeatures(listOfNotNull(point?.let { Feature.fromGeometry(it) })),
        )
    }
    LaunchedEffect(cameraRequest, styleReady) {
        val target = cameraRequest ?: return@LaunchedEffect
        val map = holder.map ?: return@LaunchedEffect
        map.animateCamera(CameraUpdateFactory.newLatLngZoom(LatLng(target.latitude, target.longitude), target.zoom), 600)
        onCameraRequestHandled()
    }

    Box(modifier) {
        AndroidView(factory = { mapView }, modifier = Modifier.matchParentSize())
        Text(
            "© OpenStreetMap contributors",
            style = MaterialTheme.typography.labelSmall,
            modifier = Modifier.align(Alignment.BottomEnd).background(Color.White.copy(alpha = 0.7f)).padding(horizontal = 4.dp),
        )
    }
}

private fun createMapView(context: Context): MapView {
    MapLibre.getInstance(context)
    return MapView(context).apply { onCreate(null) }
}

private fun loadStyle(holder: MapHolder, style: MapStyleFactory.Style, onLoaded: () -> Unit) {
    val map = holder.map ?: return
    holder.styleJson = style.json
    holder.style = null
    map.setStyle(Style.Builder().fromJson(style.json)) { loaded ->
        holder.style = loaded
        onLoaded()
    }
}

/** Game objects first, then real geographic features in priority order. */
private fun pick(map: MapLibreMap, point: PointF, style: MapStyleFactory.Style, latLng: LatLng): MapSelection? {
    map.queryRenderedFeatures(point, MapStyleFactory.OVERLAY_CIRCLES).firstOrNull()?.let { f ->
        f.getStringProperty("id")?.let { return MapSelection.GameObject(it) }
    }
    for ((layer, kind) in style.selectableLayers) {
        if (map.style?.getLayer(layer)?.visibility?.value == Property.NONE) continue
        val feature = map.queryRenderedFeatures(point, layer).firstOrNull() ?: continue
        val props = feature.properties()?.entrySet()?.associate { (k, v) -> k to (if (v.isJsonPrimitive) v.asString else v.toString()) }.orEmpty()
        return MapSelection.GeoFeature(kind, props, latLng.latitude, latLng.longitude)
    }
    return null
}

private fun OverlayPoint.toFeature(): Feature = Feature.fromGeometry(Point.fromLngLat(longitude, latitude)).apply {
    addStringProperty("id", id)
    addStringProperty("name", name)
    addStringProperty("color", color)
    addNumberProperty("radius", radius)
    addStringProperty("label", label)
}

private val GERMANY_BOUNDS: LatLngBounds = LatLngBounds.Builder()
    .include(LatLng(46.8, 5.4))
    .include(LatLng(55.4, 15.6))
    .build()
