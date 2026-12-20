plugins {
    alias(libs.plugins.deutschland.android.application)
    alias(libs.plugins.deutschland.android.compose)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "de.deutschland.app"

    defaultConfig {
        applicationId = "de.deutschland.game"
        versionCode = 2
        versionName = "0.2.0-stage2"
    }

    splits {
        // One APK per CPU architecture keeps the download small (MapLibre ships native libraries);
        // the universal APK contains all three.
        abi {
            isEnable = true
            reset()
            include("arm64-v8a", "armeabi-v7a", "x86_64")
            isUniversalApk = true
        }
    }

    androidResources {
        // Map packs are already compressed (gzip tiles); storing them uncompressed allows streaming copy.
        noCompress += listOf("pmtiles", "pbf")
    }

    testOptions {
        // Robolectric UI smoke tests need merged resources and assets (reference data).
        unitTests.isIncludeAndroidResources = true
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // Local builds are signed with the debug key so the release APK can be installed for testing.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

dependencies {
    implementation(project(":core:common"))
    implementation(project(":core:ui"))
    implementation(project(":data:game"))
    implementation(project(":feature:mainmenu"))
    implementation(project(":feature:campaign"))
    implementation(project(":feature:game"))
    implementation(project(":feature:settings"))
    implementation(project(":feature:sandbox"))
    implementation(project(":feature:map"))
    implementation(project(":data:geography"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.process)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.kotlinx.serialization.json)

    testImplementation(platform(libs.androidx.compose.bom))
    testImplementation(libs.androidx.compose.ui.test.junit4)
    testImplementation(libs.androidx.test.ext.junit)
    testImplementation(libs.robolectric)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
}
