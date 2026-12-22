package app.internetsim

import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import com.getcapacitor.BridgeActivity
import com.getcapacitor.WebViewListener

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(SimNative::class.java)
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) intent?.getStringExtra("open")?.let { SimNative.waiting = it }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) { override fun handleOnBackPressed() { SimNative.me?.back() } })
        // when Android takes the memory of the page away, the game starts again from its last save
        bridge.addWebViewListener(object : WebViewListener() { override fun onRenderProcessGone(v: WebView?, d: RenderProcessGoneDetail?): Boolean { Log.w("InternetSim", "the page was stopped by the system"); recreate(); return true } })
    }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); intent.getStringExtra("open")?.takeIf { it.isNotEmpty() }?.let { SimNative.me?.opened(it) } }
    override fun onStart() { super.onStart(); visible = true }
    override fun onStop() { visible = false; super.onStop() }
    companion object { @Volatile var visible = false }
}
