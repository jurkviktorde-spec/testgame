plugins {
    alias(libs.plugins.deutschland.android.library)
}

android {
    namespace = "de.deutschland.data.geography"
}

dependencies {
    api(project(":core:geography"))
    implementation(libs.kotlinx.serialization.json)
}
