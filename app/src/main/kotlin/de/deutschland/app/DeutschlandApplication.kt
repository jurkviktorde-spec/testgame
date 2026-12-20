package de.deutschland.app

import android.app.Application
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import kotlinx.coroutines.launch

class DeutschlandApplication : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        // Install/verify the map packs shipped in the APK (background I/O, first start only copies).
        container.appScope.launch { container.geoPacks.initialize() }
        // App-wide background detection (not per Activity): save before the OS may kill the process.
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStop(owner: LifecycleOwner) = container.sessions.onAppBackground()
        })
    }
}
