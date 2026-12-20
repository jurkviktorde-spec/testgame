plugins {
    alias(libs.plugins.deutschland.android.library)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "de.deutschland.data.reference"
}

dependencies {
    api(project(":core:common"))
    implementation(libs.kotlinx.serialization.json)
}
