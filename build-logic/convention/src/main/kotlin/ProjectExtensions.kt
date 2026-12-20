import com.android.build.api.dsl.CommonExtension
import org.gradle.api.JavaVersion
import org.gradle.api.Project
import org.gradle.api.artifacts.VersionCatalog
import org.gradle.api.artifacts.VersionCatalogsExtension
import org.gradle.kotlin.dsl.getByType

internal val Project.libs: VersionCatalog
    get() = extensions.getByType<VersionCatalogsExtension>().named("libs")

internal fun VersionCatalog.lib(alias: String) = findLibrary(alias).get()

internal object BuildConfig {
    const val COMPILE_SDK = 37
    /** Current AndroidX releases require the 37.1 minor SDK. */
    const val COMPILE_SDK_MINOR = 1
    const val MIN_SDK = 26
    const val TARGET_SDK = 36
    val JAVA_VERSION = JavaVersion.VERSION_21
}

/** Shared Android settings for application and library modules (AGP 9 built-in Kotlin). */
internal fun Project.configureAndroidCommon(extension: CommonExtension) {
    extension.apply {
        compileSdk = BuildConfig.COMPILE_SDK
        compileSdkMinor = BuildConfig.COMPILE_SDK_MINOR
        defaultConfig.minSdk = BuildConfig.MIN_SDK
        compileOptions.sourceCompatibility = BuildConfig.JAVA_VERSION
        compileOptions.targetCompatibility = BuildConfig.JAVA_VERSION
    }
    dependencies.add("implementation", libs.lib("kotlinx-coroutines-core"))
    dependencies.add("testImplementation", libs.lib("junit"))
    dependencies.add("testImplementation", libs.lib("kotlinx-coroutines-test"))
}
