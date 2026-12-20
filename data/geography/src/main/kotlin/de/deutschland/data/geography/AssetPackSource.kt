package de.deutschland.data.geography

import android.content.res.AssetManager
import java.io.InputStream

class AssetPackSource(private val assets: AssetManager) : BundledPackSource {
    override fun ids(): List<String> = assets.list(GeoPackRepository.BUNDLED_DIR)?.toList().orEmpty()
    override fun open(path: String): InputStream = assets.open(path)
}
